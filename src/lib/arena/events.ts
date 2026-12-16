import { createHash } from "node:crypto";

/**
 * Supported interactive competition types across the unified TRC Live Arena.
 * Each game remains a distinct experience while emitting shared event envelopes.
 */
export type CompetitionGameType =
  | "quiz_arena"
  | "quiz_game_show"
  | "dice_race"
  | "drop_zone"
  | "roll_and_drop"
  | "penalty_clash"
  | "box_battle"
  | "chase"
  | "property_tycoon";

/** Canonical verified event types consumed by the universal Live Arena & replay log. */
export type ArenaEventType =
  | "match.started"
  | "match.cancelled"
  | "contestant.joined"
  | "question.presented"
  | "answer.submitted"
  | "score.updated"
  | "dice.rolled"
  | "token.moved"
  | "goal.scored"
  | "shot.saved"
  | "player.eliminated"
  | "round.completed"
  | "winner.confirmed"
  | "buzzer.opened"
  | "buzzer.pressed"
  | "buzzer.locked"
  | "penalty.choice_locked"
  | "penalty.choices_locked"
  | "penalty.substitution"diff --git a/src/lib/arena/http-handlers.ts b/src/lib/arena/http-handlers.ts
  | "drop.token_landed"
  | "chase.hot_seat_locked"
  | "chase.chaser_locked"
  | "chase.question_revealed"
  | "chase.turn_advanced"
  | "chase.stage_eliminated"
  | "chase.sudden_death_started"
  | "chase.forfeited"
  /** Lagos Property Tycoon: one envelope kind; the concrete game event is `payload.kind`. */
  | "tycoon.event"
  | "commentary.posted"
  | "sponsor.break_started";

export type EventVisibility = "public" | "player_only" | "host_only";

export interface VisualHints {
  animationPreset?: string;
  soundCue?: string;
  confettiBurst?: boolean;
  cameraShake?: boolean;
  bannerText?: string;
}

export interface ArenaEventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  type: ArenaEventType;
  seq: number;
  occurredAtMs: number;
  visibleAtMs: number;
  visibility: EventVisibility;
  idempotencyKey: string;
  payload: TPayload;
  visualHints?: VisualHints;
}

export interface CreateArenaEventInput<TPayload = Record<string, unknown>> {
  eventId?: string;
  matchId: string;
  tournamentId?: string;
  gameType: CompetitionGameType;
  type: ArenaEventType;
  seq: number;
  occurredAtMs: number;
  broadcastDelayMs?: number;
  visibility?: EventVisibility;
  idempotencyKey: string;
  payload: TPayload;
  visualHints?: VisualHints;
}

/**
 * Construct a normalized, monotonically sequenced Arena event envelope with deterministic
 * visibility scheduling and idempotency metadata.
 */
export function createArenaEvent<TPayload = Record<string, unknown>>(
  input: CreateArenaEventInput<TPayload>
): ArenaEventEnvelope<TPayload> {
  if (!input.matchId.trim()) {
    throw new Error("matchId is required");
  }
  if (!Number.isInteger(input.seq) || input.seq < 1) {
    throw new Error("seq must be a positive integer");
  }
  if (!Number.isFinite(input.occurredAtMs) || input.occurredAtMs < 0) {
    throw new Error("occurredAtMs must be a non-negative finite number");
  }
  if (!input.idempotencyKey.trim()) {
    throw new Error("idempotencyKey is required");
  }
  const delayMs = Math.max(0, input.broadcastDelayMs ?? 0);
  const eventId =
    input.eventId?.trim() ||
    `evt_${createHash("sha256")
      .update(`${input.matchId}|${input.seq}|${input.idempotencyKey}`)
      .digest("hex")
      .slice(0, 24)}`;

  return {
    eventId,
    matchId: input.matchId,
    ...(input.tournamentId ? { tournamentId: input.tournamentId } : {}),
    gameType: input.gameType,
    type: input.type,
    seq: input.seq,
    occurredAtMs: input.occurredAtMs,
    visibleAtMs: input.occurredAtMs + delayMs,
    visibility: input.visibility ?? "public",
    idempotencyKey: input.idempotencyKey,
    payload: input.payload,
    ...(input.visualHints ? { visualHints: input.visualHints } : {}),
  };
}

export interface SeqGapRange {
  fromSeq: number;
  toSeq: number;
}

export interface OrderedEventStreamResult<T extends ArenaEventEnvelope = ArenaEventEnvelope> {
  events: T[];
  duplicateCount: number;
  missingSeqRanges: SeqGapRange[];
  highestSeq: number;
}

/**
 * Deduplicate events by `eventId` and `idempotencyKey`, sort monotonically by `seq`,
 * and report missing sequence gaps so reconnecting clients know when to pull a snapshot.
 */
export function dedupeAndOrderEvents<T extends ArenaEventEnvelope>(
  events: readonly T[],
  lastAckSeq = 0
): OrderedEventStreamResult<T> {
  if (!Number.isInteger(lastAckSeq) || lastAckSeq < 0) {
    throw new Error("lastAckSeq must be a non-negative integer");
  }

  const seenEventIds = new Set<string>();
  const seenIdemKeys = new Set<string>();
  const bySeq = new Map<number, T>();
  let duplicateCount = 0;

  for (const evt of events) {
    if (seenEventIds.has(evt.eventId) || seenIdemKeys.has(evt.idempotencyKey)) {
      duplicateCount += 1;
      continue;
    }
    if (bySeq.has(evt.seq)) {
      duplicateCount += 1;
      continue;
    }
    seenEventIds.add(evt.eventId);
    seenIdemKeys.add(evt.idempotencyKey);
    bySeq.set(evt.seq, evt);
  }

  const sorted = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
  const missingSeqRanges: SeqGapRange[] = [];

  let expectedSeq = lastAckSeq + 1;
  for (const evt of sorted) {
    if (evt.seq > expectedSeq) {
      missingSeqRanges.push({ fromSeq: expectedSeq, toSeq: evt.seq - 1 });
    }
    if (evt.seq >= expectedSeq) {
      expectedSeq = evt.seq + 1;
    }
  }

  const highestSeq = sorted.length > 0 ? sorted[sorted.length - 1].seq : lastAckSeq;
  return {
    events: sorted,
    duplicateCount,
    missingSeqRanges,
    highestSeq,
  };
}
