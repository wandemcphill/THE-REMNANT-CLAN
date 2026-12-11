import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
  type ArenaRequestAuth,
} from "@/lib/arena/http-handlers";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  allReadyGroups,
  buildQueuedMatch,
  SERVER_QUEUE_RATING,
} from "@/lib/arena/queue-match";
import type { MatchmakingQueueMode } from "@/lib/arena/matchmaking-leaderboards";
import type { ArenaServerService } from "@/lib/arena/server-service";

const MODES = new Set<MatchmakingQueueMode>([
  "duel_1v1",
  "three_player",
  "chase_2p",
  "chase_3p",
  "chase_4p",
]);
const QUEUE_LOAD_LIMIT = 200;
const MAX_DRAIN_GROUPS_PER_REQUEST = 5;
const DEFAULT_STALE_TICKET_SECONDS = 900;

export interface QueueTicketRow {
  user_id: string;
  mode: MatchmakingQueueMode;
  collection_id: string;
  rating: number;
  enqueued_at: string;
}

export interface QueueServiceDbLike {
  rpc(
    fn: string,
    args?: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  from(table: string): {
    select(columns: string): {
      eq(col: string, val: unknown): unknown;
    };
    upsert(
      values: Record<string, unknown>,
      options?: Record<string, unknown>
    ): PromiseLike<{ data?: unknown; error: { message: string } | null }>;
    delete(): {
      eq(col: string, val: unknown): PromiseLike<{ data?: unknown; error: { message: string } | null }>;
    };
  };
}

export interface ArenaQueueHandlerDeps {
  resolveAuth?: () => Promise<ArenaRequestAuth>;
  getService?: () => ArenaServerService;
  getDb?: () => QueueServiceDbLike | null;
  getRngSalt?: () => string;
  nowMs?: () => number;
  newMatchId?: () => string;
  staleTicketSeconds?: number;
}

function unavailable(message: string) {
  return NextResponse.json(
    { ok: false, storageConfigured: false, error: message },
    { status: 503 }
  );
}

export function normalizeQueueCollectionId(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw || !/^[a-z0-9_-]{1,64}$/i.test(raw)) return "global";
  return raw;
}

async function activeQueueMatch(
  db: QueueServiceDbLike,
  userId: string
): Promise<{ matchId: string } | { error: string } | null> {
  const active = await db.rpc("trc_arena_active_queue_match", { p_user_id: userId });
  if (active.error) return { error: active.error.message };
  if (typeof active.data === "string" && active.data.length > 0) {
    return { matchId: active.data };
  }
  return null;
}

function heldMatchResponse(active: { matchId: string } | { error: string } | null) {
  if (!active) return null;
  if ("error" in active) {
    return NextResponse.json({ error: active.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status: "matched", matchId: active.matchId });
}

async function pruneStaleTicketsBestEffort(
  db: QueueServiceDbLike,
  maxAgeSeconds: number
): Promise<void> {
  try {
    await db.rpc("trc_arena_prune_stale_queue_tickets", {
      p_max_age_seconds: maxAgeSeconds,
    });
  } catch {
    // Best-effort until migration 20261292 is applied everywhere.
  }
}

interface SelectQueryResult<T> {
  data: T | null;
  error: { message: string } | null;
}

async function loadUserTicket(
  db: QueueServiceDbLike,
  userId: string
): Promise<SelectQueryResult<Pick<QueueTicketRow, "mode" | "collection_id" | "enqueued_at">>> {
  const chain = db
    .from("trc_arena_queue_tickets")
    .select("mode, collection_id, enqueued_at")
    .eq("user_id", userId) as {
    maybeSingle: () => PromiseLike<
      SelectQueryResult<Pick<QueueTicketRow, "mode" | "collection_id" | "enqueued_at">>
    >;
  };
  return chain.maybeSingle();
}

async function loadBucketTickets(
  db: QueueServiceDbLike,
  mode: MatchmakingQueueMode,
  collectionId: string
): Promise<SelectQueryResult<QueueTicketRow[]>> {
  const chain = db
    .from("trc_arena_queue_tickets")
    .select("user_id, mode, collection_id, rating, enqueued_at")
    .eq("mode", mode) as {
    eq: (
      col: string,
      val: unknown
    ) => {
      order: (
        col: string,
        opts: { ascending: boolean }
      ) => {
        limit: (n: number) => PromiseLike<SelectQueryResult<QueueTicketRow[]>>;
      };
    };
  };
  return chain
    .eq("collection_id", collectionId)
    .order("enqueued_at", { ascending: true })
    .limit(QUEUE_LOAD_LIMIT);
}

async function restoreClaimedGroup(
  db: QueueServiceDbLike,
  claimedRows: QueueTicketRow[],
  matchId: string
): Promise<void> {
  const payload = claimedRows.map((row) => ({
    user_id: row.user_id,
    mode: row.mode,
    collection_id: row.collection_id,
    rating: SERVER_QUEUE_RATING,
    enqueued_at: row.enqueued_at,
  }));
  const res = await db.rpc("trc_arena_restore_queue_group", {
    p_members: payload,
    p_match_id: matchId,
  });
  if (res.error && /function .* does not exist/i.test(res.error.message)) {
    // Fallback for pre-20261292 1-arg signature during rolling deploys.
    await db.rpc("trc_arena_restore_queue_group", { p_members: payload });
  }
}

export function createArenaQueueHandlers(deps: ArenaQueueHandlerDeps = {}) {
  const resolveAuth = deps.resolveAuth ?? resolveNextRequestArenaAuth;
  const getService = deps.getService ?? getRuntimeArenaService;
  const getDb =
    deps.getDb ?? (() => createServiceRoleClient() as unknown as QueueServiceDbLike | null);
  const getRngSalt = deps.getRngSalt ?? (() => process.env.TRC_ARENA_RNG_SALT ?? "");
  const nowMs = deps.nowMs ?? (() => Date.now());
  const newMatchId = deps.newMatchId ?? (() => randomUUID());
  const staleTicketSeconds = deps.staleTicketSeconds ?? DEFAULT_STALE_TICKET_SECONDS;

  function resolveRuntime():
    | { ok: true; service: ArenaServerService; db: QueueServiceDbLike }
    | { ok: false; response: Response } {
    let service: ArenaServerService;
    try {
      service = getService();
    } catch (err) {
      return { ok: false, response: arenaStorageUnavailableResponse(err) };
    }
    const db = getDb();
    if (!db) {
      return {
        ok: false,
        response: unavailable("Arena queue storage is not configured."),
      };
    }
    return { ok: true, service, db };
  }

  async function tryDrainReadyGroups(input: {
    db: QueueServiceDbLike;
    service: ArenaServerService;
    salt: string;
    mode: MatchmakingQueueMode;
    collectionId: string;
    callerUserId: string;
  }): Promise<
    | { kind: "matched"; matchId: string }
    | { kind: "queued"; enqueuedAt: string | null }
    | { kind: "error"; response: NextResponse }
  > {
    const loaded = await loadBucketTickets(input.db, input.mode, input.collectionId);
    if (loaded.error) {
      return {
        kind: "error",
        response: NextResponse.json({ error: loaded.error.message }, { status: 500 }),
      };
    }

    const rows = loaded.data ?? [];
    const currentNow = nowMs();
    const tickets = rows.map((row) => ({
      userId: row.user_id,
      rating: SERVER_QUEUE_RATING,
      mode: row.mode,
      collectionId: row.collection_id,
      enqueuedAtMs: Date.parse(row.enqueued_at),
    }));

    const readyGroups = allReadyGroups(tickets, currentNow);
    const mine = rows.find((row) => row.user_id === input.callerUserId);

    if (readyGroups.length === 0) {
      return { kind: "queued", enqueuedAt: mine?.enqueued_at ?? null };
    }

    // Prioritize any group containing the caller, then drain up to MAX_DRAIN_GROUPS_PER_REQUEST
    // stranded ready groups so rolled-back/raced pairs never starve.
    const orderedGroups = [
      ...readyGroups.filter((g) => g.participantIds.includes(input.callerUserId)),
      ...readyGroups.filter((g) => !g.participantIds.includes(input.callerUserId)),
    ].slice(0, MAX_DRAIN_GROUPS_PER_REQUEST);

    for (const group of orderedGroups) {
      const includesCaller = group.participantIds.includes(input.callerUserId);
      const claimedRows = group.participantIds
        .map((uid) => rows.find((candidate) => candidate.user_id === uid))
        .filter((row): row is QueueTicketRow => Boolean(row));

      if (claimedRows.length !== group.participantIds.length) {
        continue;
      }

      const matchId = newMatchId();
      const claim = await input.db.rpc("trc_arena_claim_queue_group", {
        p_members: claimedRows.map((row) => ({
          user_id: row.user_id,
          enqueued_at: row.enqueued_at,
        })),
        p_match_id: matchId,
      });

      if (claim.error) {
        if (includesCaller) {
          return {
            kind: "error",
            response: NextResponse.json({ error: claim.error.message }, { status: 500 }),
          };
        }
        continue;
      }

      if (claim.data !== true) {
        if (includesCaller) {
          const again = await activeQueueMatch(input.db, input.callerUserId);
          if (again && "error" in again) {
            return {
              kind: "error",
              response: NextResponse.json({ error: again.error }, { status: 500 }),
            };
          }
          if (again && "matchId" in again) {
            await input.db
              .from("trc_arena_queue_tickets")
              .delete()
              .eq("user_id", input.callerUserId);
            return { kind: "matched", matchId: again.matchId };
          }
        }
        continue;
      }

      try {
        const built = buildQueuedMatch({
          mode: input.mode,
          participantIds: group.participantIds,
          serverRngSalt: input.salt,
          nowMs: currentNow,
          matchId,
        });
        await input.service.registerMatch({
          matchId: built.matchId,
          status: "live",
          broadcastDelayMs: 0,
          initialEngine: built.initialEngine,
          initialEvents: built.initialEvents,
        });
      } catch (err) {
        await restoreClaimedGroup(input.db, claimedRows, matchId);
        if (includesCaller) {
          const message =
            err instanceof Error ? err.message : "Failed to create the Arena match.";
          return { kind: "error", response: unavailable(message) };
        }
        continue;
      }

      if (includesCaller) {
        return { kind: "matched", matchId };
      }
    }

    // Re-check whether a concurrent caller matched us while draining.
    const postCheck = await activeQueueMatch(input.db, input.callerUserId);
    if (postCheck && "error" in postCheck) {
      return {
        kind: "error",
        response: NextResponse.json({ error: postCheck.error }, { status: 500 }),
      };
    }
    if (postCheck && "matchId" in postCheck) {
      await input.db
        .from("trc_arena_queue_tickets")
        .delete()
        .eq("user_id", input.callerUserId);
      return { kind: "matched", matchId: postCheck.matchId };
    }

    return { kind: "queued", enqueuedAt: mine?.enqueued_at ?? null };
  }

  async function GET(): Promise<Response> {
    const auth = await resolveAuth();
    if (!auth.userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const runtime = resolveRuntime();
    if (!runtime.ok) return runtime.response;

    const held = heldMatchResponse(await activeQueueMatch(runtime.db, auth.userId));
    if (held) return held;

    await pruneStaleTicketsBestEffort(runtime.db, staleTicketSeconds);

    const ticket = await loadUserTicket(runtime.db, auth.userId);
    if (ticket.error) {
      return NextResponse.json({ error: ticket.error.message }, { status: 500 });
    }
    if (!ticket.data) {
      return NextResponse.json({ ok: true, status: "idle" });
    }

    // Opportunistically drain ready pairs on poll so rolled-back or raced tickets never strand.
    const salt = getRngSalt().trim();
    if (salt) {
      const drained = await tryDrainReadyGroups({
        db: runtime.db,
        service: runtime.service,
        salt,
        mode: ticket.data.mode,
        collectionId: ticket.data.collection_id,
        callerUserId: auth.userId,
      });
      if (drained.kind === "error") return drained.response;
      if (drained.kind === "matched") {
        return NextResponse.json({ ok: true, status: "matched", matchId: drained.matchId });
      }
    }

    return NextResponse.json({
      ok: true,
      status: "queued",
      mode: ticket.data.mode,
      collectionId: ticket.data.collection_id,
      enqueuedAt: ticket.data.enqueued_at,
    });
  }

  async function DELETE(): Promise<Response> {
    const auth = await resolveAuth();
    if (!auth.userId) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    const runtime = resolveRuntime();
    if (!runtime.ok) return runtime.response;

    const held = heldMatchResponse(await activeQueueMatch(runtime.db, auth.userId));
    if (held) return held;

    const del = await runtime.db
      .from("trc_arena_queue_tickets")
      .delete()
      .eq("user_id", auth.userId);
    if (del.error) {
      return NextResponse.json({ error: del.error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, status: "idle" });
  }

  async function POST(request: Request): Promise<Response> {
    const auth = await resolveAuth();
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
      return NextResponse.json(
        { error: "mode must be duel_1v1, three_player, chase_2p, chase_3p, or chase_4p" },
        { status: 400 }
      );
    }
    const mode = body.mode as MatchmakingQueueMode;
    const collectionId = normalizeQueueCollectionId(body.collectionId);

    const runtime = resolveRuntime();
    if (!runtime.ok) return runtime.response;

    // Fail closed before mutating any ticket so missing salt never strands orphan queue rows.
    const salt = getRngSalt().trim();
    if (!salt) {
      return unavailable("Competitive Arena matches require TRC_ARENA_RNG_SALT.");
    }

    const held = heldMatchResponse(await activeQueueMatch(runtime.db, auth.userId));
    if (held) return held;

    await pruneStaleTicketsBestEffort(runtime.db, staleTicketSeconds);

    const existing = await loadUserTicket(runtime.db, auth.userId);
    if (existing.error) {
      return NextResponse.json({ error: existing.error.message }, { status: 500 });
    }

    const sameTicket =
      existing.data &&
      existing.data.mode === mode &&
      existing.data.collection_id === collectionId;

    if (!sameTicket) {
      const upserted = await runtime.db.from("trc_arena_queue_tickets").upsert(
        {
          user_id: auth.userId,
          mode,
          collection_id: collectionId,
          rating: SERVER_QUEUE_RATING,
          enqueued_at: new Date(nowMs()).toISOString(),
        },
        { onConflict: "user_id" }
      );
      if (upserted.error) {
        return NextResponse.json({ error: upserted.error.message }, { status: 500 });
      }
    }

    const drained = await tryDrainReadyGroups({
      db: runtime.db,
      service: runtime.service,
      salt,
      mode,
      collectionId,
      callerUserId: auth.userId,
    });
    if (drained.kind === "error") return drained.response;
    if (drained.kind === "matched") {
      return NextResponse.json({ ok: true, status: "matched", matchId: drained.matchId });
    }

    return NextResponse.json({
      ok: true,
      status: "queued",
      mode,
      collectionId,
      enqueuedAt: drained.enqueuedAt,
    });
  }

  return { GET, POST, DELETE };
}
