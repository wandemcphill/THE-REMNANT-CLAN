/**
 * Production wiring for TRC Connections: Supabase store + the real adapters (notifications, private bucket, sharp,
 * Didit, platform challenges, stickers). Everything is behind TRC_CONNECTIONS_ENABLED (503 while off).
 */
import { NextResponse } from "next/server";
import sharp from "sharp";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { buildChallengePath, generateChallengeToken } from "@/lib/challenges/challenge-service";
import { findConnectionsActivity, getConnectionsActivityCatalog } from "./activity-registry";
import { resolveChallengeRedirect } from "./activity-adapters";
import { createClient } from "@/lib/supabase/server";
import { resolveSendableSticker } from "@/lib/stickers/sticker-access";
import {
  getAccountAgeStatus,
  recordAgeAttestation,
  syncCentralDobToLegacyConnections,
} from "@/lib/age";
import { route, type ApiResult } from "./api/router";
import { CONNECTIONS_MEDIA_BUCKET, ConnectionsError, connectionsEnabledEnv, connectionsPurchasesEnv, diditConfig, diditConfigured } from "./settings";
import type {
  CentralAgeGateway, ChallengeGateway, Deps, DiditProvider, ImageProcessor, MediaStorage, Notifier, StickerResolver,
} from "./services/deps";
import { seedQuestionBank } from "./services/questionnaire";
import { supabaseConnectionsStore } from "./supabase-store";

export class ConnectionsUnavailableError extends Error {}

// ---------------------------------------------------------------- notifications (existing trc_notify RPC)
const notifier: Notifier = {
  async notify(i) {
    const db = createServiceRoleClient();
    if (!db) throw new Error("notifications unavailable");
    const { error } = await db.rpc("trc_notify", {
      p_recipient: i.recipientId,
      p_actor: i.actorId ?? null,
      p_kind: i.kind,
      p_title: i.title.slice(0, 120),
      p_body: i.body.slice(0, 300),
      p_context_type: i.contextType ?? null,
      p_context_id: i.contextId ?? null,
      p_payload: { url: i.url, ...(i.payload ?? {}) },
    });
    if (error) throw new Error(`notify failed: ${error.message}`);
  },
};

// ---------------------------------------------------------------- private Supabase bucket
const storage: MediaStorage = {
  async put(key, bytes, mime) {
    const db = createServiceRoleClient();
    if (!db) throw new ConnectionsUnavailableError("Storage is unavailable");
    const { error } = await db.storage.from(CONNECTIONS_MEDIA_BUCKET).upload(key, bytes, { contentType: mime, upsert: false });
    if (error) throw new Error(`storage put failed: ${error.message}`);
  },
  async remove(keys) {
    const db = createServiceRoleClient();
    if (!db || keys.length === 0) return;
    await db.storage.from(CONNECTIONS_MEDIA_BUCKET).remove(keys);
  },
  async sign(key, ttl) {
    const db = createServiceRoleClient();
    if (!db) throw new ConnectionsUnavailableError("Storage is unavailable");
    const { data, error } = await db.storage.from(CONNECTIONS_MEDIA_BUCKET).createSignedUrl(key, ttl);
    if (error || !data?.signedUrl) throw new Error("could not sign media url");
    return data.signedUrl;
  },
  async get(key) {
    const db = createServiceRoleClient();
    if (!db) throw new ConnectionsUnavailableError("Storage is unavailable");
    const { data, error } = await db.storage.from(CONNECTIONS_MEDIA_BUCKET).download(key);
    if (error || !data) throw new Error("storage get failed");
    return new Uint8Array(await data.arrayBuffer());
  },
};

// ---------------------------------------------------------------- sharp derivatives (server-side, never CSS)
/** A neutral placeholder: NOT derived from the member's pixels, so it cannot leak anything about them. */
function silhouetteSvg(w: number, h: number): string {
  const cx = w / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2f3a"/><stop offset="1" stop-color="#171a21"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${cx}" cy="${h * 0.36}" r="${Math.min(w, h) * 0.17}" fill="#4a5163"/><path d="M${cx - w * 0.3} ${h} C ${cx - w * 0.3} ${h * 0.66}, ${cx - w * 0.14} ${h * 0.58}, ${cx} ${h * 0.58} C ${cx + w * 0.14} ${h * 0.58}, ${cx + w * 0.3} ${h * 0.66}, ${cx + w * 0.3} ${h} Z" fill="#4a5163"/></svg>`;
}

const images: ImageProcessor = {
  async derive(original) {
    const src = sharp(Buffer.from(original), { failOn: "error", limitInputPixels: 50_000_000 });
    const meta = await src.metadata();
    if (!meta.width || !meta.height) throw new Error("not an image");
    // rotate() applies EXIF orientation; sharp drops all metadata (GPS, device, timestamps) unless withMetadata() is called.
    const base = sharp(Buffer.from(original), { failOn: "error", limitInputPixels: 50_000_000 }).rotate();
    const display = await base.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    const w = display.info.width, h = display.info.height;
    // Downscale first so no recognisable facial detail survives, then heavy blur, then back to display size.
    const small = await sharp(display.data).resize({ width: 48, height: 48, fit: "inside" }).blur(2).toBuffer();
    const blurred = await sharp(small).resize({ width: w, height: h, fit: "fill", kernel: "cubic" }).blur(24).jpeg({ quality: 70 }).toBuffer();
    const silhouette = await sharp(Buffer.from(silhouetteSvg(w, h))).jpeg({ quality: 80 }).toBuffer();
    return { display: new Uint8Array(display.data), blurred: new Uint8Array(blurred), silhouette: new Uint8Array(silhouette), width: w, height: h };
  },
};

// ---------------------------------------------------------------- Didit V3
const didit: DiditProvider = {
  configured: diditConfigured,
  async createSession({ userId, callbackUrl }) {
    const c = diditConfig();
    if (!diditConfigured()) throw new ConnectionsUnavailableError("Identity verification is not configured");
    const res = await fetch(`${c.baseUrl}/v3/session/`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": c.apiKey },
      body: JSON.stringify({ workflow_id: c.workflowId, vendor_data: userId, callback: callbackUrl, callback_method: "both" }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`didit session failed (${res.status})`);
    const j = (await res.json()) as { session_id?: string; url?: string };
    if (!j.session_id || !j.url) throw new Error("didit returned an unexpected response");
    return { sessionId: j.session_id, url: j.url };
  },
  async getDecision(sessionId) {
    const c = diditConfig();
    if (!c.apiKey) return null;
    const res = await fetch(`${c.baseUrl}/v3/session/${encodeURIComponent(sessionId)}/decision/`, {
      method: "GET",
      headers: { "x-api-key": c.apiKey },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`didit decision failed (${res.status})`);
    const j = (await res.json()) as {
      session_id?: string;
      status?: string;
      vendor_data?: string | null;
      decision?: { status?: string; reason?: string | null } | null;
    };
    const status = typeof j.status === "string" ? j.status : (typeof j.decision?.status === "string" ? j.decision.status : "");
    if (!status) return null;
    return {
      sessionId: typeof j.session_id === "string" ? j.session_id : sessionId,
      status,
      vendorData: typeof j.vendor_data === "string" ? j.vendor_data : null,
      decisionReason: typeof j.decision?.reason === "string" ? j.decision.reason : null,
    };
  },
};

// ---------------------------------------------------------------- platform challenges (existing trc_challenges)
const challenges: ChallengeGateway = {
  games: () =>
    getConnectionsActivityCatalog().map((a) => ({
      gameType: a.gameType,
      category: a.category,
      groupLabel: a.groupLabel,
      label: a.label,
      description: a.description,
      mainHubRoute: a.mainHubRoute,
      accent: a.accent,
      assetImage: a.assetImage,
      entryType: a.entryType,
      modes: [...a.modes],
    })),
  async create({ creatorId, targetUserId, gameType, mode, message, expiresHours }) {
    const db = createServiceRoleClient();
    if (!db) throw new ConnectionsUnavailableError("Challenges are unavailable");
    const activity = findConnectionsActivity(gameType);
    const modeCfg = activity?.modes.find((m) => m.id === mode);
    if (!modeCfg) throw new Error("unsupported challenge");
    const token = generateChallengeToken();
    const { data, error } = await db.from("trc_challenges").insert({
      token, creator_user_id: creatorId, game_type: gameType, mode: modeCfg.id, challenge_type: "direct", target_user_id: targetUserId,
      daring_message: message.replace(/[<>]/g, "").slice(0, 220), max_players: modeCfg.maxPlayers, entry_fee_trc: 0, status: "open",
      expires_at: new Date(Date.now() + expiresHours * 3_600_000).toISOString(),
    }).select("id").single();
    if (error || !data) throw new Error(error?.message ?? "challenge create failed");
    const { error: pe } = await db.from("trc_challenge_participants").insert({ challenge_id: data.id, user_id: creatorId });
    if (pe) {
      await db.from("trc_challenges").delete().eq("id", data.id);
      throw new Error(pe.message);
    }
    return { id: data.id as string, token, path: buildChallengePath(token) };
  },
  async cancel(id) {
    const db = createServiceRoleClient();
    if (!db) return;
    await db.from("trc_challenges").update({ status: "cancelled" }).eq("id", id).eq("status", "open");
  },
  async state(id) {
    const db = createServiceRoleClient();
    if (!db) return null;
    const { data } = await db.from("trc_challenges").select("status, game_type, mode, token, arena_match_id, activity_redirect_to").eq("id", id).maybeSingle();
    if (!data) return null;
    const row = data as { status: string; game_type: string; mode: string; token: string; arena_match_id: string | null; activity_redirect_to: string | null };
    const redirectTo =
      row.status === "started" || row.status === "completed"
        ? row.activity_redirect_to || resolveChallengeRedirect({ gameType: row.game_type, mode: row.mode, arenaMatchId: row.arena_match_id, token: row.token })
        : null;
    return { status: row.status, arenaMatchId: row.arena_match_id, redirectTo };
  },
};

const stickers: StickerResolver = {
  async resolve(userId, stickerId) {
    const db = createServiceRoleClient();
    if (!db) return null;
    const r = await resolveSendableSticker(db, userId, stickerId);
    return r.ok ? { phrase: r.sticker.phrase, assetUrl: r.sticker.asset_url, animatedUrl: r.sticker.animated_asset_url, packId: r.sticker.pack_id, version: r.sticker.version } : null;
  },
};

const ageGateway: CentralAgeGateway = {
  getStatus: (userId) => getAccountAgeStatus(userId),
  recordAttestation: (userId, dateOfBirth) =>
    recordAgeAttestation(userId, dateOfBirth, "connections", { syncConnectionsTable: true }),
  syncAdultDobToConnections: (userId) => syncCentralDobToLegacyConnections(userId),
};

// ---------------------------------------------------------------- singleton
let deps: Deps | null = null;
let seeded: Promise<unknown> | null = null;

export const connectionsEnabled = () => connectionsEnabledEnv();

export function getConnectionsDeps(opts: { admin?: boolean } = {}): Deps {
  if (!opts.admin && !connectionsEnabled()) throw new ConnectionsUnavailableError("TRC Connections is not enabled on this deployment.");
  if (!createServiceRoleClient()) throw new ConnectionsUnavailableError("TRC Connections needs the Supabase service role.");
  deps ??= { store: supabaseConnectionsStore, notifier, media: storage, images, didit, challenges, stickers, ageGateway, now: Date.now, flags: { purchases: connectionsPurchasesEnv } };
  return deps;
}

/** Seeds the question bank once per process (insert-only; admin edits are never overwritten). */
export async function ensureSeeded(d: Deps): Promise<void> {
  seeded ??= seedQuestionBank(d.store, d.now()).catch((e) => { seeded = null; throw e; });
  await seeded;
}

export const unavailable = (e: unknown) =>
  NextResponse.json({ ok: false, code: "unavailable", error: e instanceof Error ? e.message : "TRC Connections is unavailable" }, { status: 503 });

export interface ConnectionsSession { userId: string; role: string; isStaff: boolean }

export async function resolveSession(): Promise<ConnectionsSession | null> {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("role").eq("id", auth.userId).maybeSingle();
  return { userId: auth.userId, role: (data as { role?: string } | null)?.role ?? "member", isStaff: auth.isStaff };
}

const MAX_BODY = 64 * 1024;

export function toResponse(r: ApiResult): Response {
  return NextResponse.json(r.body, { status: r.status, headers: { "cache-control": "no-store" } });
}

/** Same gate as the JSON API (flag, session, rate limit, error mapping) for the multipart upload routes. */
export async function withConnectionsUser(
  request: Request, run: (d: Deps, s: ConnectionsSession) => Promise<unknown>,
): Promise<Response> {
  let d: Deps;
  try {
    d = getConnectionsDeps();
  } catch (e) {
    return unavailable(e);
  }
  const session = await resolveSession();
  if (!session) return NextResponse.json({ ok: false, code: "unauthenticated", error: "Sign in required" }, { status: 401 });
  if (!allowArenaRead(`connup:${session.userId}`, Date.now(), 30, 60_000)) {
    return NextResponse.json({ ok: false, code: "rate_limited", error: "Too many uploads. Wait a moment." }, { status: 429 });
  }
  try {
    await ensureSeeded(d);
    const out = await run(d, session);
    return NextResponse.json({ ok: true, ...(out as object) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ConnectionsError) return NextResponse.json({ ok: false, code: e.code, error: e.message }, { status: e.status });
    console.error("[connections:upload]", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, code: "internal", error: "Upload failed" }, { status: 500 });
  }
}

/** Authenticated, rate-limited, flag-gated entry used by the catch-all route. */
export async function handleConnectionsRequest(request: Request, path: string[]): Promise<Response> {
  let d: Deps;
  try {
    d = getConnectionsDeps();
  } catch (e) {
    return unavailable(e);
  }
  const session = await resolveSession();
  if (!session) return NextResponse.json({ ok: false, code: "unauthenticated", error: "Sign in required" }, { status: 401 });
  const method = request.method.toUpperCase();
  const write = method !== "GET";
  const key = `conn:${write ? "w" : "r"}:${session.userId}`;
  if (!allowArenaRead(key, Date.now(), write ? 90 : 300, 60_000) || !allowArenaRead(`connip:${arenaReadKey(request)}`, Date.now(), 900, 60_000)) {
    return NextResponse.json({ ok: false, code: "rate_limited", error: "Too many requests" }, { status: 429 });
  }
  let body: Record<string, unknown> = {};
  if (write) {
    const text = await request.text();
    if (text.length > MAX_BODY) return NextResponse.json({ ok: false, code: "too_large", error: "Body too large" }, { status: 413 });
    if (text.trim()) {
      try {
        const parsed = JSON.parse(text);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not object");
        body = parsed as Record<string, unknown>;
      } catch {
        return NextResponse.json({ ok: false, code: "invalid_json", error: "Invalid JSON" }, { status: 400 });
      }
    }
  }
  try {
    await ensureSeeded(d);
  } catch {
    return unavailable(new Error("TRC Connections is starting up. Try again shortly."));
  }
  const url = new URL(request.url);
  const result = await route(
    { deps: d, userId: session.userId, role: session.role, isStaff: session.isStaff, origin: process.env.NEXT_PUBLIC_SITE_URL || url.origin },
    { method, path, query: url.searchParams, body },
  );
  return toResponse(result);
}
