import { NextResponse } from "next/server";
import { getRuntimeArenaService, resolveNextRequestArenaAuth, type ArenaRequestAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import { productionTycoonLedgerDeps } from "@/lib/finance/property-tycoon-ledger-supabase";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { resolveSendableSticker } from "@/lib/stickers/sticker-access";
import { InMemoryChatStore, supabaseChatStore, TycoonChatService } from "./chat";
import { InMemoryRoomStore } from "./memory-store";
import { PropertyTycoonService, type ServiceResult } from "./service";
import { supabaseRoomStore } from "./supabase-room-store";
import { supabaseTournamentStore } from "./supabase-tournament-store";
import { InMemoryTournamentStore, TournamentService } from "./tournament-service";
import type { RoomStore } from "./types";

export const MAX_BODY_BYTES = 8 * 1024;

export function propertyTycoonEnabled(): boolean {
  return process.env.TRC_PROPERTY_TYCOON_ENABLED === "1";
}

let singleton: PropertyTycoonService | null = null;
let tournamentSingleton: TournamentService | null = null;
let rehearsalTournaments: InMemoryTournamentStore | null = null;
let runtimeRooms: RoomStore | null = null;
let rehearsalRooms: RoomStore | null = null;

/** Throws (-> 503) when the feature is off or storage is not configured. */
export function getRuntimeTycoonService(): PropertyTycoonService {
  if (!propertyTycoonEnabled()) {
    throw new TycoonUnavailableError("Property Tycoon is not enabled on this deployment (TRC_PROPERTY_TYCOON_ENABLED).");
  }
  if (singleton) return singleton;
  const arena = getRuntimeArenaService();
  const persistent = process.env.TRC_ARENA_DB_ENABLED === "1";
  let rooms: RoomStore;
  if (persistent) {
    rooms = supabaseRoomStore;
  } else {
    rehearsalRooms ??= new InMemoryRoomStore();
    rooms = rehearsalRooms;
  }
  runtimeRooms = rooms;
  singleton = new PropertyTycoonService({
    rooms,
    arena,
    // Real-value money only exists on the persistent (ledger-backed) path, and only with the flag on.
    ledger: persistent ? productionTycoonLedgerDeps() : null,
    displayNameFor: async (userId) => {
      const db = createServiceRoleClient();
      if (!db) return "Player";
      const { data } = await db.from("profiles").select("display_name, username").eq("id", userId).maybeSingle();
      const row = data as { display_name?: string; username?: string } | null;
      return row?.display_name || row?.username || "Player";
    },
  });
  return singleton;
}

let chatSingleton: TycoonChatService | null = null;
let rehearsalChat: InMemoryChatStore | null = null;

async function resolveChatSticker(userId: string, stickerId: unknown) {
  const db = createServiceRoleClient();
  if (!db) return { ok: false as const, status: 503, message: "Stickers are temporarily unavailable." };
  const r = await resolveSendableSticker(db, userId, stickerId);
  if (!r.ok) return { ok: false as const, status: r.status, message: r.error };
  return {
    ok: true as const,
    sticker: {
      id: r.sticker.id,
      phrase: r.sticker.phrase,
      assetUrl: r.sticker.asset_url,
      animatedAssetUrl: r.sticker.animated_asset_url,
    },
  };
}

/**
 * People a viewer may gift in a Property Tycoon match: the seated players other than the viewer.
 * Private rooms are only visible to their host, invitees and seated players.
 */
export async function giftRecipientsForMatch(
  matchId: string,
  viewerUserId: string | null | undefined,
): Promise<{ userId: string; name: string }[]> {
  if (!viewerUserId || !runtimeRooms) return [];
  const room = await runtimeRooms.getRoomByMatchId(matchId);
  if (!room) return [];
  const seats = (await runtimeRooms.listSeats(room.id)).filter((s) => s.leftAtMs === null);
  const seated = seats.some((s) => s.userId === viewerUserId);
  if (room.visibility !== "public" && !seated && room.hostUserId !== viewerUserId && !room.invitedUserIds.includes(viewerUserId)) {
    return [];
  }
  return seats.filter((s) => s.userId !== viewerUserId).map((s) => ({ userId: s.userId, name: s.displayName }));
}

export function getRuntimeChatService(): TycoonChatService {
  getRuntimeTycoonService(); // feature gate + room store initialisation
  if (chatSingleton) return chatSingleton;
  const persistent = process.env.TRC_ARENA_DB_ENABLED === "1";
  rehearsalChat ??= new InMemoryChatStore();
  chatSingleton = new TycoonChatService({ rooms: runtimeRooms as RoomStore, store: persistent ? supabaseChatStore() : rehearsalChat, resolveSticker: persistent ? resolveChatSticker : undefined });
  return chatSingleton;
}

export class TycoonUnavailableError extends Error {}

async function displayNameFor(userId: string): Promise<string> {
  const db = createServiceRoleClient();
  if (!db) return "Player";
  const { data } = await db.from("profiles").select("display_name, username").eq("id", userId).maybeSingle();
  const row = data as { display_name?: string; username?: string } | null;
  return row?.display_name || row?.username || "Player";
}

export function getRuntimeTournamentService(): TournamentService {
  const tycoon = getRuntimeTycoonService();
  if (tournamentSingleton) return tournamentSingleton;
  const persistent = process.env.TRC_ARENA_DB_ENABLED === "1";
  rehearsalTournaments ??= new InMemoryTournamentStore();
  tournamentSingleton = new TournamentService({
    store: persistent ? supabaseTournamentStore : rehearsalTournaments,
    rooms: runtimeRooms as RoomStore,
    arena: getRuntimeArenaService(),
    tycoon,
    displayNameFor,
  });
  return tournamentSingleton;
}

export function unavailable(err: unknown): Response {
  return NextResponse.json(
    { ok: false, error: err instanceof Error ? err.message : "Property Tycoon is unavailable" },
    { status: 503 }
  );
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
  if (allowArenaRead(arenaReadKey(request), Date.now(), 120, 60_000)) return null;
  return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
}

export async function requireUser(
  resolve: () => Promise<ArenaRequestAuth> = resolveNextRequestArenaAuth
): Promise<{ userId: string; isStaff: boolean } | Response> {
  const auth = await resolve();
  if (!auth.userId) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  return { userId: auth.userId, isStaff: auth.isStaff };
}

/** Wraps a handler body with the feature gate + auth so route files stay one-liners. */
export async function withService(
  run: (svc: PropertyTycoonService) => Promise<Response>
): Promise<Response> {
  let svc: PropertyTycoonService;
  try {
    svc = getRuntimeTycoonService();
  } catch (err) {
    return unavailable(err);
  }
  try {
    return await run(svc);
  } catch (err) {
    console.error("[property-tycoon]", err);
    return NextResponse.json({ ok: false, error: "Property Tycoon request failed" }, { status: 500 });
  }
}

export function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}


