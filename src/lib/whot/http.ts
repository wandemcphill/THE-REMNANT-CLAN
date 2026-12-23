/**
 * Runtime wiring + route helpers for /api/whot/*. Mirrors the Ludo runtime: a process singleton of services over
 * either the Supabase store (TRC_ARENA_DB_ENABLED=1, the only mode where TRC Coin can move) or an in-memory rehearsal
 * store (free play only, lost on restart).
 */
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { hasApprovedPrivateRoomRequest } from "@/lib/games/private-room-access";
import { noOpRoomRentalGateway, supabaseRoomRentalGateway } from "@/lib/games/private-room-rentals";
import { resolveNextRequestArenaAuth, type ArenaRequestAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import type { LedgerDeps } from "./ledger";
import { WhotMatchService } from "./match-service";
import { WhotMatchmakingService } from "./matchmaking";
import { InMemoryWhotStore } from "./memory-store";
import { WhotProfileService } from "./profile-service";
import { WhotRoomService, type NotifyFn } from "./room-service";
import { whotEnabledEnv, whotPersistentEnv, whotRealValueEnv } from "./settings";
import { WhotSocialService } from "./social-service";
import { supabaseWhotStore } from "./supabase-store";
import { WhotTournamentService } from "./tournament-service";
import type { ServiceResult, WhotStore } from "./types";

export const MAX_BODY_BYTES = 16 * 1024;

export class WhotUnavailableError extends Error {}

export interface WhotRuntime {
  store: WhotStore;
  persistent: boolean;
  matches: WhotMatchService;
  matchmaking: WhotMatchmakingService;
  rooms: WhotRoomService;
  tournaments: WhotTournamentService;
  profile: WhotProfileService;
  social: WhotSocialService;
  nameOf: (userId: string) => Promise<string | null>;
}

// ── best-effort side channels ────────────────────────────────────────────────

export interface WhotPublicIdentity {
  userId: string;
  username: string | null;
  displayName: string | null;
  profilePhotoUrl: string | null;
}

const publicIdentityCache = new Map<string, { value: WhotPublicIdentity; at: number }>();
const PUBLIC_IDENTITY_TTL_MS = 30_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Minimal member identity used in game tables. Never returns private profile or wallet fields. */
export async function publicIdentitiesOf(userIds: readonly string[]): Promise<WhotPublicIdentity[]> {
  const ids = [...new Set(userIds.filter((id) => typeof id === "string" && UUID_RE.test(id)))];
  if (ids.length === 0) return [];
  const now = Date.now();
  const missing = ids.filter((id) => {
    const hit = publicIdentityCache.get(id);
    return !hit || now - hit.at >= PUBLIC_IDENTITY_TTL_MS;
  });
  if (missing.length > 0) {
    const db = createServiceRoleClient();
    if (db) {
      const { data, error } = await db
        .from("profiles")
        .select("id, username, display_name, avatar_url, profile_photo_flagged")
        .in("id", missing);
      if (!error) {
        if (publicIdentityCache.size > 4000) publicIdentityCache.clear();
        for (const row of (data ?? []) as Array<Record<string, unknown>>) {
          const id = typeof row.id === "string" ? row.id : "";
          if (!id) continue;
          const photo = typeof row.avatar_url === "string" && /^https:\/\//i.test(row.avatar_url) && row.profile_photo_flagged !== true
            ? row.avatar_url
            : null;
          publicIdentityCache.set(id, {
            at: now,
            value: {
              userId: id,
              username: typeof row.username === "string" && row.username.trim() ? row.username.trim().replace(/^@/, "") : null,
              displayName: typeof row.display_name === "string" && row.display_name.trim() ? row.display_name.trim() : null,
              profilePhotoUrl: photo,
            },
          });
        }
      }
    }
  }
  return ids.flatMap((id) => {
    const hit = publicIdentityCache.get(id);
    return hit && now - hit.at < PUBLIC_IDENTITY_TTL_MS ? [hit.value] : [];
  });
}



const nameCache = new Map<string, { name: string | null; at: number }>();

export async function profileNameOf(userId: string): Promise<string | null> {
  const hit = nameCache.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.name;
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data } = await db.from("profiles").select("display_name, username").eq("id", userId).maybeSingle();
  const row = data as { display_name?: string | null; username?: string | null } | null;
  const name = row?.display_name || (row?.username ? `@${row.username}` : null);
  if (nameCache.size > 2000) nameCache.clear();
  nameCache.set(userId, { name, at: Date.now() });
  return name;
}

/** Realtime hint on `whot:<matchId>`; clients still poll, so a dropped broadcast only costs latency. */
export function broadcastMatchTick(matchId: string, version: number): void {
  const db = createServiceRoleClient();
  if (!db) return;
  void (async () => {
    try {
      const channel = db.channel(`whot:${matchId}`);
      await channel.send({ type: "broadcast", event: "tick", payload: { version } });
      await db.removeChannel(channel);
    } catch {
      /* polling is the guaranteed path */
    }
  })();
}

/** In-app notice through the existing notification inbox (kind `competition_status`). Idempotent per user+title+url. */
export const notifyUsers: NotifyFn = async (userIds, note) => {
  const db = createServiceRoleClient();
  if (!db || userIds.length === 0) return;
  const rows = [...new Set(userIds)].map((uid) => ({
    recipient_user_id: uid,
    kind: "competition_status",
    title: note.title.slice(0, 120),
    body: note.body.slice(0, 300),
    payload: { url: note.url, game: "whot_arena" },
    idempotency_key: `whot:${createHash("sha1").update(`${uid}|${note.title}|${note.url}`).digest("hex")}`,
  }));
  try {
    await db.from("trc_notifications").upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true });
  } catch {
    /* notifications never block gameplay or money */
  }
};

// ── runtime ──────────────────────────────────────────────────────────────────

export function buildWhotRuntime(store: WhotStore, opts: { nameOf?: (id: string) => Promise<string | null>; notify?: NotifyFn; tick?: (matchId: string, version: number) => void; now?: () => number } = {}): WhotRuntime {
  const nameOf = opts.nameOf ?? profileNameOf;
  const ledger: LedgerDeps = { store, now: opts.now };
  const profile = new WhotProfileService(store, nameOf);
  const matches = new WhotMatchService({ store, ledger, now: opts.now, notify: opts.tick });
  const persistent = store === supabaseWhotStore;
  const rooms = new WhotRoomService({ store, matches, ledger, profile: profile.lookup, nameOf, notify: opts.notify, now: opts.now, rentals: persistent ? supabaseRoomRentalGateway : noOpRoomRentalGateway, privateRoomAccess: persistent ? hasApprovedPrivateRoomRequest : undefined });
  const tournaments = new WhotTournamentService({ store, matches, ledger, profile: profile.lookup, nameOf, notify: opts.notify, now: opts.now });
  const matchmaking = new WhotMatchmakingService({ store, matches, ledger, profile: profile.lookup, now: opts.now });
  const social = new WhotSocialService({ store, nameOf, canSpectate: rooms.canSpectate, now: opts.now });
  matches.bind({ canSpectate: rooms.canSpectate, tournamentInfo: tournaments.tournamentInfo });
  matches.hooks = {
    onCompleted: async (m) => {
      await rooms.onMatchEnded(m);
      await tournaments.onTableMatchEnded(m);
    },
    onTerminated: async (m) => {
      await rooms.onMatchTerminated(m);
      await tournaments.onTableMatchEnded(m);
    },
  };
  return { store, persistent: store === supabaseWhotStore, matches, matchmaking, rooms, tournaments, profile, social, nameOf };
}

let runtime: WhotRuntime | null = null;
let rehearsalStore: InMemoryWhotStore | null = null;

export function whotEnabled(): boolean {
  return whotEnabledEnv();
}
export function whotPersistent(): boolean {
  return whotPersistentEnv();
}
export function realValueActive(): boolean {
  return whotPersistentEnv() && whotRealValueEnv();
}

/** Throws (-> 503) when the feature is off. Without TRC_ARENA_DB_ENABLED it runs free-play on an in-memory store. */
export function getWhotRuntime(): WhotRuntime {
  if (!whotEnabled()) throw new WhotUnavailableError("TRC Whot Arena is not enabled on this deployment (TRC_WHOT_ENABLED).");
  if (runtime) return runtime;
  const persistent = whotPersistent();
  rehearsalStore ??= new InMemoryWhotStore(undefined, { withLedger: false });
  runtime = buildWhotRuntime(persistent ? supabaseWhotStore : rehearsalStore, { notify: notifyUsers, tick: broadcastMatchTick });
  return runtime;
}

let adminRuntime: WhotRuntime | null = null;
/** The ops desk and sweeper work on the real database even while the player-facing flag is off. */
export function getAdminWhotRuntime(): WhotRuntime {
  if (runtime && runtime.persistent) return runtime;
  // Without the persistent database there is nothing durable to administer: use the (rehearsal) player runtime.
  if (!whotPersistent()) return getWhotRuntime();
  adminRuntime ??= buildWhotRuntime(supabaseWhotStore, { notify: notifyUsers, tick: broadcastMatchTick });
  return adminRuntime;
}

export function setWhotRuntimeForTests(next: WhotRuntime | null): void {
  runtime = next;
}

/** Everything the background worker does, ordered so money stays consistent. */
export async function runWhotSweep(rt: WhotRuntime) {
  const matches = await rt.matches.processDue();
  const queue = await rt.matchmaking.sweep();
  const rooms = await rt.rooms.sweep();
  const tournaments = await rt.tournaments.sweep();
  return { matches, queue, rooms, tournaments };
}

// ── route helpers ────────────────────────────────────────────────────────────

export function unavailable(err: unknown): Response {
  return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Whot Arena is unavailable" }, { status: 503 });
}

export function respond<T extends object>(result: ServiceResult<T>): Response {
  if (result.ok) return NextResponse.json(result);
  return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
}

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ ok: false, error: "Body too large" }, { status: 413 });
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not object");
    return parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
}

export function readLimited(request: Request): Response | null {
  if (allowArenaRead(arenaReadKey(request), Date.now(), 240, 60_000)) return null;
  return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
}

export function writeLimited(request: Request, userId?: string): Response | null {
  const key = `whotw:${userId ?? arenaReadKey(request)}:${new URL(request.url).pathname.replace(/[0-9a-f-]{36}/gi, ":id")}`;
  if (allowArenaRead(key, Date.now(), 90, 60_000)) return null;
  return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
}

export async function requireUser(resolve: () => Promise<ArenaRequestAuth> = resolveNextRequestArenaAuth): Promise<{ userId: string; isStaff: boolean } | Response> {
  const auth = await resolve();
  if (!auth.userId) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  return { userId: auth.userId, isStaff: auth.isStaff };
}

export interface WhotUser {
  userId: string;
  isStaff: boolean;
}

/** Feature gate + server-verified identity + rate limit, so route files stay short. Identity never comes from the body. */
export async function withWhot(
  request: Request,
  opts: { write?: boolean; staff?: boolean; anonymous?: boolean },
  run: (rt: WhotRuntime, user: WhotUser) => Promise<Response>
): Promise<Response> {
  let rt: WhotRuntime;
  try {
    rt = opts.staff ? getAdminWhotRuntime() : getWhotRuntime();
  } catch (err) {
    return unavailable(err);
  }
  const user = await requireUser();
  if (user instanceof Response) return user;
  if (opts.staff && !user.isStaff) return NextResponse.json({ ok: false, error: "Staff only" }, { status: 403 });
  const limited = opts.write ? writeLimited(request, user.userId) : readLimited(request);
  if (limited) return limited;
  try {
    return await run(rt, user);
  } catch (err) {
    console.error("[whot]", err);
    return NextResponse.json({ ok: false, error: "Whot request failed" }, { status: 500 });
  }
}

export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
export const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
export const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
