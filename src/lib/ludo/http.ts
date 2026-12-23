import { NextResponse } from "next/server";
import { hasApprovedPrivateRoomRequest } from "@/lib/games/private-room-access";
import { resolveNextRequestArenaAuth, type ArenaRequestAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import { LudoMatchService } from "./match-service";
import { LudoMatchmakingService } from "./matchmaking";
import { InMemoryLudoStore } from "./memory-store";
import { LudoRoomService } from "./room-service";
import { LudoThemeService } from "./theme-service";
import { LudoTournamentService } from "./tournament-service";
import { isRealValueEnabled, type LudoLedgerDeps } from "./ledger";
import { productionLudoLedgerDeps } from "./supabase-ledger";
import { supabaseLudoStore } from "./supabase-store";
import type { LudoStore, ServiceResult } from "./types";

export const MAX_BODY_BYTES = 8 * 1024;

export function ludoEnabled(): boolean {
  return process.env.TRC_LUDO_ENABLED === "1";
}

export function ludoPersistent(): boolean {
  return process.env.TRC_ARENA_DB_ENABLED === "1";
}

export class LudoUnavailableError extends Error {}

export interface LudoRuntime {
  store: LudoStore;
  matches: LudoMatchService;
  matchmaking: LudoMatchmakingService;
  rooms: LudoRoomService;
  tournaments: LudoTournamentService;
  themes: LudoThemeService;
  ledger: LudoLedgerDeps | null;
}

let runtime: LudoRuntime | null = null;
let rehearsalStore: InMemoryLudoStore | null = null;

function buildRuntime(store: LudoStore, ledger: LudoLedgerDeps | null): LudoRuntime {
  const matches = new LudoMatchService({ store });
  const rooms = new LudoRoomService({ store, matches, ledger, privateRoomAccess: store === supabaseLudoStore ? hasApprovedPrivateRoomRequest : undefined });
  const tournaments = new LudoTournamentService({ store, matches, ledger });
  const themes = new LudoThemeService({ store, matches, ledger });
  matches.hooks = { onCompleted: (m) => rooms.onMatchEnded(m) };
  tournaments.attach();
  return { store, matches, matchmaking: new LudoMatchmakingService({ store, matches }), rooms, tournaments, themes, ledger };
}

/** Throws (-> 503) when the feature is off. Without TRC_ARENA_DB_ENABLED it runs on an in-memory rehearsal store. */
export function getLudoRuntime(): LudoRuntime {
  if (!ludoEnabled()) throw new LudoUnavailableError("TRC Ludo 3D is not enabled on this deployment (TRC_LUDO_ENABLED).");
  if (runtime) return runtime;
  const persistent = ludoPersistent();
  rehearsalStore ??= new InMemoryLudoStore();
  // Real-value money only exists on the persistent (ledger-backed) path, and only with TRC_LUDO_REAL_VALUE=1.
  runtime = buildRuntime(persistent ? supabaseLudoStore : rehearsalStore, persistent ? productionLudoLedgerDeps() : null);
  return runtime;
}

let adminRuntime: LudoRuntime | null = null;

/** The admin desk works on the real database even while the player-facing feature flag is off (so an operator can configure before launch). */
export function getAdminLudoRuntime(): LudoRuntime {
  if (runtime && ludoPersistent()) return runtime;
  adminRuntime ??= buildRuntime(supabaseLudoStore, productionLudoLedgerDeps());
  return adminRuntime;
}

/** Everything the background worker does, in the order that keeps money consistent. */
export async function runLudoSweep(rt: LudoRuntime) {
  const matches = await rt.matches.processDue();
  const queue = await rt.matchmaking.sweep();
  const rooms = await rt.rooms.sweep();
  const tournaments = await rt.tournaments.sweep();
  const themes = await rt.themes.sweep();
  return { matches, queue, rooms, tournaments, themes };
}
/** Test seam: replace the process singleton. */
export function setLudoRuntimeForTests(next: LudoRuntime | null): void {
  runtime = next;
}

export function realValueActive(): boolean {
  return ludoPersistent() && isRealValueEnabled();
}

export function unavailable(err: unknown): Response {
  return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : "Ludo is unavailable" }, { status: 503 });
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

/** Per-IP+path guard for reads (120/min) and for writes (90/min). Process-local; enough to stop tight loops. */
export function readLimited(request: Request): Response | null {
  if (allowArenaRead(arenaReadKey(request), Date.now(), 120, 60_000)) return null;
  return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
}

export function writeLimited(request: Request, userId?: string): Response | null {
  const key = `w:${userId ?? arenaReadKey(request)}:${new URL(request.url).pathname.replace(/[0-9a-f-]{36}/gi, ":id")}`;
  if (allowArenaRead(key, Date.now(), 90, 60_000)) return null;
  return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
}

export async function requireUser(
  resolve: () => Promise<ArenaRequestAuth> = resolveNextRequestArenaAuth
): Promise<{ userId: string; isStaff: boolean } | Response> {
  const auth = await resolve();
  if (!auth.userId) return NextResponse.json({ ok: false, error: "Sign in required" }, { status: 401 });
  return { userId: auth.userId, isStaff: auth.isStaff };
}

/** Wraps a route body with the feature gate + auth so route files stay short. */
export async function withLudo(
  request: Request,
  opts: { write?: boolean },
  run: (rt: LudoRuntime, user: { userId: string; isStaff: boolean }) => Promise<Response>
): Promise<Response> {
  let rt: LudoRuntime;
  try {
    rt = getLudoRuntime();
  } catch (err) {
    return unavailable(err);
  }
  const user = await requireUser();
  if (user instanceof Response) return user;
  const limited = opts.write ? writeLimited(request, user.userId) : readLimited(request);
  if (limited) return limited;
  try {
    return await run(rt, user);
  } catch (err) {
    console.error("[ludo]", err);
    return NextResponse.json({ ok: false, error: "Ludo request failed" }, { status: 500 });
  }
}

export const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
export const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
