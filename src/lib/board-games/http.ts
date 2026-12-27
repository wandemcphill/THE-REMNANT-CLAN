import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { hasApprovedPrivateRoomRequest } from "@/lib/games/private-room-access";
import { noOpRoomRentalGateway, supabaseRoomRentalGateway } from "@/lib/games/private-room-rentals";
import { resolveNextRequestArenaAuth, type ArenaRequestAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import { MemoryBoardStore } from "./memory-store";
import { BoardGameService } from "./service";
import { BoardTournamentService } from "./tournament-service";
import { SupabaseBoardStore } from "./supabase-store";
import type { Step } from "./service";

export function boardEnabledEnv(): boolean {
  if (process.env.TRC_BOARD_GAMES_ENABLED === "1") return true;
  if (process.env.TRC_BOARD_GAMES_ENABLED === "0") return false;
  return process.env.NODE_ENV !== "production" && process.env.TRC_ARENA_REHEARSAL_MODE === "1";
}

export const boardPersistentEnv = () => process.env.TRC_ARENA_DB_ENABLED === "1";
export const boardRealValueEnv = () => process.env.TRC_BOARD_GAMES_REAL_VALUE === "1";

export interface BoardRuntime {
  games: BoardGameService;
  tournaments?: BoardTournamentService;
  persistent: boolean;
}

function buildBoardRuntime(store: MemoryBoardStore | SupabaseBoardStore, persistent: boolean): BoardRuntime {
  const realValue = () => persistent && boardRealValueEnv();
  const games = new BoardGameService(
    store,
    Date.now,
    realValue,
    broadcastBoardTick,
    persistent ? supabaseRoomRentalGateway : noOpRoomRentalGateway,
    persistent ? hasApprovedPrivateRoomRequest : undefined,
  );
  const tournaments = new BoardTournamentService({ store, games, realValue });
  games.setTournamentMatchHandler((boardMatchId) => tournaments.onMatchCompleted(boardMatchId));
  return { games, tournaments, persistent };
}

let runtime: BoardRuntime | null = null;
let adminRuntime: BoardRuntime | null = null;
let rehearsal: MemoryBoardStore | null = null;

/** Opaque Realtime invalidation hint; never carries private racks or tile bags. */
export function broadcastBoardTick(matchId: string, version: number): void {
  if (!boardPersistentEnv()) return;
  const db = createServiceRoleClient();
  if (!db) return;
  void (async () => {
    try {
      const channel = db.channel(`board:${matchId}`);
      await channel.send({ type: "broadcast", event: "tick", payload: { version } });
      await db.removeChannel(channel);
    } catch {
      /* polling is the authoritative fallback */
    }
  })();
}

export function getBoardRuntime(): BoardRuntime {
  if (!boardEnabledEnv()) {
    throw new Error("Scrabble and Checkers are not enabled on this deployment (TRC_BOARD_GAMES_ENABLED).");
  }
  if (runtime) return runtime;
  const persistent = boardPersistentEnv();
  rehearsal ??= new MemoryBoardStore(null);
  const store = persistent ? new SupabaseBoardStore() : rehearsal;
  runtime = buildBoardRuntime(store, persistent);
  return runtime;
}

/** The staff desk and background sweeper operate on the persistent DB even while the player gate is off. */
export function getAdminBoardRuntime(): BoardRuntime {
  if (runtime && runtime.persistent) return runtime;
  if (!boardPersistentEnv()) {
    rehearsal ??= new MemoryBoardStore(null);
    adminRuntime ??= buildBoardRuntime(rehearsal, false);
    return adminRuntime;
  }
  adminRuntime ??= buildBoardRuntime(new SupabaseBoardStore(), true);
  return adminRuntime;
}

export function setBoardRuntimeForTests(next: BoardRuntime | null): void {
  runtime = next;
  adminRuntime = next;
}

export function respond<T extends object>(result: Step<T>): Response {
  if (result.ok) return NextResponse.json(result);
  return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
}

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  const text = await request.text();
  if (text.length > 32_000) return NextResponse.json({ ok: false, error: "Body too large" }, { status: 413 });
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not object");
    return parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
}

async function requireUser(
  resolve: () => Promise<ArenaRequestAuth> = resolveNextRequestArenaAuth,
): Promise<{ userId: string; isStaff: boolean } | Response> {
  const auth = await resolve();
  if (!auth.userId) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  return { userId: auth.userId, isStaff: auth.isStaff };
}

export async function withBoard(
  request: Request,
  opts: { write?: boolean; staff?: boolean; anonymous?: boolean; optional?: boolean },
  run: (rt: BoardRuntime, user: { userId: string; isStaff: boolean }) => Promise<Response>,
): Promise<Response> {
  let rt: BoardRuntime;
  try {
    rt = opts.staff ? getAdminBoardRuntime() : getBoardRuntime();
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Board games are unavailable" },
      { status: 503 },
    );
  }
  const user = opts.anonymous ? { userId: "guest", isStaff: false } : await requireUser();
  if (user instanceof Response) {
    if (opts.optional) return run(rt, { userId: "guest", isStaff: false });
    return user;
  }
  if (opts.staff && !user.isStaff) return NextResponse.json({ ok: false, error: "Staff only" }, { status: 403 });
  const key = `board:${opts.write ? "w" : "r"}:${user.userId}:${new URL(request.url).pathname}`;
  if (!allowArenaRead(arenaReadKey(request) + key, Date.now(), opts.write ? 90 : 240, 60_000)) {
    return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
  }
  try {
    return await run(rt, user);
  } catch (error) {
    console.error("[board-games]", error);
    return NextResponse.json({ ok: false, error: "Board game request failed" }, { status: 500 });
  }
}

export const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
export const num = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);
export const bool = (value: unknown): boolean | undefined => (typeof value === "boolean" ? value : undefined);
