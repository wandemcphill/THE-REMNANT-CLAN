/**
 * Process-level wiring for Penalty Clash.
 *
 * Persistence follows the Arena: with TRC_ARENA_DB_ENABLED=1 the service uses the Supabase store; otherwise it runs
 * on the in-memory rehearsal store, but only when the Arena itself is in explicit local rehearsal mode (never in
 * production). Nothing here reads or flips a feature flag on its own.
 */

import { NextResponse } from "next/server";
import { getRuntimeArenaService, resolveNextRequestArenaAuth, type ArenaRequestAuth } from "@/lib/arena/http-handlers";
import type { ArenaMatchRecord } from "@/lib/arena/server-service";
import { MemoryPcStore } from "./memory-store";
import { PenaltyClashService } from "./service";
import type { PcStore } from "./store";
import { supabasePcStore } from "./supabase-store";
import { PcError } from "./types";

let service: PenaltyClashService | null = null;
let rehearsalStore: MemoryPcStore | null = null;

export function pcPersistent(): boolean {
  return process.env.TRC_ARENA_DB_ENABLED === "1";
}

export function getPenaltyClashStore(): PcStore {
  if (pcPersistent()) return supabasePcStore;
  if (process.env.TRC_ARENA_REHEARSAL_MODE === "1" && process.env.NODE_ENV !== "production") {
    rehearsalStore ??= new MemoryPcStore();
    return rehearsalStore;
  }
  throw new PcError(
    "storage_unavailable",
    "Penalty Clash storage is not configured. Apply the reviewed migrations and set TRC_ARENA_DB_ENABLED=1, or use local TRC_ARENA_REHEARSAL_MODE=1.",
    503,
  );
}

export function getPenaltyClashService(): PenaltyClashService {
  if (service) return service;
  service = new PenaltyClashService({
    store: getPenaltyClashStore(),
    arena: () => getRuntimeArenaService(),
    rngSalt: process.env.TRC_ARENA_RNG_SALT,
  });
  return service;
}

/** Local rehearsal/tests only. */
export function getRehearsalStore(): MemoryPcStore | null {
  return rehearsalStore;
}

export function setPenaltyClashServiceForTests(next: PenaltyClashService | null) {
  service = next;
}

/** Arena `onMatchCompleted` hook target. Best effort: reads re-run it, so a failure here is never fatal. */
export async function penaltyClashOnMatchCompleted(record: ArenaMatchRecord): Promise<void> {
  if (record.gameType !== "penalty_clash") return;
  try {
    await getPenaltyClashService().finalizeFromRecord(record);
  } catch (err) {
    console.error("[penalty-clash] finalisation deferred (will be retried on next read):", err instanceof Error ? err.message : err);
  }
}

/* ───────────── HTTP helpers shared by /api/penalty-clash/* ───────────── */

export const MAX_BODY_BYTES = 16 * 1024;

export function pcErrorResponse(err: unknown): NextResponse {
  if (err instanceof PcError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  const message = err instanceof Error ? err.message : "Unexpected error";
  // Arena storage not configured etc.
  if (/not configured|storage/i.test(message)) {
    return NextResponse.json({ error: "Penalty Clash storage is not available on this deployment.", code: "storage_unavailable" }, { status: 503 });
  }
  console.error("[penalty-clash] request failed:", message);
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "internal" }, { status: 500 });
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new PcError("too_large", "Request body is too large.", 413);
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new PcError("invalid_json", "Request body must be valid JSON.", 400);
  }
}

/** Runs a handler with an authenticated member; maps every failure to a JSON response. */
export async function withMember(
  request: Request,
  handler: (ctx: { userId: string; auth: ArenaRequestAuth; svc: PenaltyClashService }) => Promise<unknown>,
  opts: { status?: number } = {},
): Promise<NextResponse> {
  try {
    const auth = await resolveNextRequestArenaAuth();
    if (!auth.userId) return NextResponse.json({ error: "Sign in to play Penalty Clash.", code: "unauthenticated" }, { status: 401 });
    const result = await handler({ userId: auth.userId, auth, svc: getPenaltyClashService() });
    return NextResponse.json(result ?? { ok: true }, { status: opts.status ?? 200 });
  } catch (err) {
    return pcErrorResponse(err);
  }
}
