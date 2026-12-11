import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  buildQueuedQuizMatch,
  groupForUser,
  SERVER_QUEUE_RATING,
} from "@/lib/arena/queue-match";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";

export const runtime = "nodejs";

const MODES = new Set<MatchmakingQueueMode>(["duel_1v1", "three_player"]);

interface TicketRow {
  user_id: string;
  mode: MatchmakingQueueMode;
  collection_id: string;
  rating: number;
  enqueued_at: string;
}

function unavailable(message: string) {
  return NextResponse.json(
    { ok: false, storageConfigured: false, error: message },
    { status: 503 }
  );
}

function collectionIdOf(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || !/^[a-z0-9_-]{1,64}$/i.test(raw)) return "global";
  return raw;
}

export async function GET() {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const db = createServiceRoleClient();
  if (!db) return unavailable("Arena queue storage is not configured.");
  const assigned = await db
    .from("trc_arena_queue_assignments")
    .select("match_id")
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (assigned.data && typeof assigned.data.match_id === "string") {
    return NextResponse.json({ ok: true, status: "matched", matchId: assigned.data.match_id });
  }
  const ticket = await db
    .from("trc_arena_queue_tickets")
    .select("mode, collection_id, enqueued_at")
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (!ticket.data) return NextResponse.json({ ok: true, status: "idle" });
  return NextResponse.json({
    ok: true,
    status: "queued",
    mode: ticket.data.mode,
    collectionId: ticket.data.collection_id,
    enqueuedAt: ticket.data.enqueued_at,
  });
}

export async function DELETE() {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const db = createServiceRoleClient();
  if (!db) return unavailable("Arena queue storage is not configured.");
  const assigned = await db
    .from("trc_arena_queue_assignments")
    .select("match_id")
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (assigned.data && typeof assigned.data.match_id === "string") {
    return NextResponse.json({ ok: true, status: "matched", matchId: assigned.data.match_id });
  }
  await db.from("trc_arena_queue_tickets").delete().eq("user_id", auth.userId);
  return NextResponse.json({ ok: true, status: "idle" });
}

export async function POST(request: Request) {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  let body: { mode?: string; collectionId?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  if (!body.mode || !MODES.has(body.mode as MatchmakingQueueMode)) {
    return NextResponse.json({ error: "mode must be duel_1v1 or three_player" }, { status: 400 });
  }
  const mode = body.mode as MatchmakingQueueMode;
  const collectionId = collectionIdOf(body.collectionId);

  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }
  const db = createServiceRoleClient();
  if (!db) return unavailable("Arena queue storage is not configured.");

  const assigned = await db
    .from("trc_arena_queue_assignments")
    .select("match_id")
    .eq("user_id", auth.userId)
    .maybeSingle();
  if (assigned.data && typeof assigned.data.match_id === "string") {
    return NextResponse.json({ ok: true, status: "matched", matchId: assigned.data.match_id });
  }

  const existing = await db
    .from("trc_arena_queue_tickets")
    .select("mode, collection_id, enqueued_at")
    .eq("user_id", auth.userId)
    .maybeSingle();
  const sameTicket =
    existing.data &&
    existing.data.mode === mode &&
    existing.data.collection_id === collectionId;
  if (!sameTicket) {
    const upserted = await db.from("trc_arena_queue_tickets").upsert(
      {
        user_id: auth.userId,
        mode,
        collection_id: collectionId,
        rating: SERVER_QUEUE_RATING,
        enqueued_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (upserted.error) {
      return NextResponse.json({ error: upserted.error.message }, { status: 500 });
    }
  }

  const loaded = await db
    .from("trc_arena_queue_tickets")
    .select("user_id, mode, collection_id, rating, enqueued_at")
    .eq("mode", mode)
    .eq("collection_id", collectionId);
  if (loaded.error) return NextResponse.json({ error: loaded.error.message }, { status: 500 });
  const rows = (loaded.data ?? []) as TicketRow[];
  const nowMs = Date.now();
  const tickets = rows.map((row) => ({
    userId: row.user_id,
    rating: SERVER_QUEUE_RATING,
    mode: row.mode,
    collectionId: row.collection_id,
    enqueuedAtMs: Date.parse(row.enqueued_at),
  }));
  const group = groupForUser(tickets, auth.userId, nowMs);
  if (!group) {
    const mine = rows.find((row) => row.user_id === auth.userId);
    return NextResponse.json({
      ok: true,
      status: "queued",
      mode,
      collectionId,
      enqueuedAt: mine?.enqueued_at ?? null,
    });
  }

  const salt = process.env.TRC_ARENA_RNG_SALT ?? "";
  if (!salt.trim()) {
    return unavailable("Competitive Arena matches require TRC_ARENA_RNG_SALT.");
  }

  const claimedRows = group.participantIds.map((userId) => {
    const row = rows.find((candidate) => candidate.user_id === userId);
    if (!row) throw new Error("Matched member is no longer in the loaded queue.");
    return row;
  });
  const matchId = randomUUID();
  const claim = await db.rpc("trc_arena_claim_queue_group", {
    p_members: claimedRows.map((row) => ({
      user_id: row.user_id,
      enqueued_at: row.enqueued_at,
    })),
    p_match_id: matchId,
  });
  if (claim.error) return NextResponse.json({ error: claim.error.message }, { status: 500 });
  if (claim.data !== true) {
    return NextResponse.json({ ok: true, status: "queued", mode, collectionId });
  }

  try {
    const built = buildQueuedQuizMatch({
      mode,
      participantIds: group.participantIds,
      serverRngSalt: salt,
      nowMs,
      matchId,
    });
    await service.registerMatch({
      matchId: built.matchId,
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: built.initialEngine,
      initialEvents: built.initialEvents,
    });
  } catch (err) {
    await db.rpc("trc_arena_restore_queue_group", {
      p_members: claimedRows.map((row) => ({
        user_id: row.user_id,
        mode: row.mode,
        collection_id: row.collection_id,
        rating: SERVER_QUEUE_RATING,
        enqueued_at: row.enqueued_at,
      })),
    });
    const message = err instanceof Error ? err.message : "Failed to create the Arena match.";
    return unavailable(message);
  }

  return NextResponse.json({ ok: true, status: "matched", matchId });
}
