import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import {
  createDropZoneState,
  executeTokenDrop,
  type DropZoneConfig,
  type DropZoneState,
  type ExecuteTokenDropResult,
} from "./drop-zone";
import { deriveDeterministicRoll } from "./rng";

export interface RollAndDropState {
  matchId: string;
  tournamentId?: string;
  status: "live" | "completed";
  phase: "awaiting_roll" | "awaiting_drops";
  activePlayerId: string;
  playerIds: string[];
  unlockedRolls: Record<string, number>;
  creditedQuestionIdsByPlayer: Record<string, string[]>;
  pendingDropsRemaining: number;
  activeMultiplier: number;
  rollCount: number;
  deck: DropZoneState;
  winnerId?: string | null;
}

export interface RollOutcomeMapping {
  die: 1 | 2 | 3 | 4 | 5 | 6;
  dropCount: number;
  multiplier: number;
}

/**
 * Deterministic dice-to-drop-opportunity mapping for Roll & Drop:
 * - 1..3 -> 1 token drop (1x)
 * - 4..5 -> 2 token drops (1x)
 * - 6    -> 3 token drops (2x Golden Roll)
 */
export function mapRollToDropOpportunities(
  die: 1 | 2 | 3 | 4 | 5 | 6
): RollOutcomeMapping {
  if (die <= 3) return { die, dropCount: 1, multiplier: 1 };
  if (die <= 5) return { die, dropCount: 2, multiplier: 1 };
  return { die, dropCount: 3, multiplier: 2 };
}

export function createRollAndDropState(input: {
  matchId: string;
  tournamentId?: string;
  playerIds: string[];
  deckConfig?: DropZoneConfig;
}): RollAndDropState {
  if (input.playerIds.length < 1) {
    throw new Error("At least 1 player required");
  }
  const deck = createDropZoneState({
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    playerIds: input.playerIds,
    gameType: "roll_and_drop",
    config: input.deckConfig,
  });

  const unlockedRolls: Record<string, number> = {};
  const creditedQuestionIdsByPlayer: Record<string, string[]> = {};
  for (const pid of input.playerIds) {
    unlockedRolls[pid] = 0;
    creditedQuestionIdsByPlayer[pid] = [];
  }

  return {
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    status: "live",
    phase: "awaiting_roll",
    activePlayerId: input.playerIds[0],
    playerIds: [...input.playerIds],
    unlockedRolls,
    creditedQuestionIdsByPlayer,
    pendingDropsRemaining: 0,
    activeMultiplier: 1,
    rollCount: 0,
    deck,
  };
}

/** Correct quiz answers unlock 1 hybrid Roll & Drop turn idempotently per questionId. */
export function unlockHybridRollFromQuiz(
  state: RollAndDropState,
  playerId: string,
  questionId: string
): RollAndDropState {
  if (state.status !== "live") return state;
  if (!(playerId in state.unlockedRolls)) {
    throw new Error(`Unknown player: ${playerId}`);
  }
  const seen = state.creditedQuestionIdsByPlayer[playerId] ?? [];
  if (seen.includes(questionId)) return state;

  return {
    ...state,
    unlockedRolls: {
      ...state.unlockedRolls,
      [playerId]: (state.unlockedRolls[playerId] ?? 0) + 1,
    },
    creditedQuestionIdsByPlayer: {
      ...state.creditedQuestionIdsByPlayer,
      [playerId]: [...seen, questionId],
    },
  };
}

/** Step 1 of Roll & Drop: authoritative dice roll sets drop count & multiplier. */
export function executeHybridRoll(
  state: RollAndDropState,
  input: {
    playerId: string;
    seed: string;
    seqStart: number;
    occurredAtMs: number;
    broadcastDelayMs?: number;
  }
): {
  nextState: RollAndDropState;
  mapping: RollOutcomeMapping;
  events: ArenaEventEnvelope[];
} {
  if (state.status !== "live") {
    throw new Error("Roll & Drop match is already completed");
  }
  if (state.phase !== "awaiting_roll") {
    throw new Error("Must complete remaining coin drops before rolling again");
  }
  const availableRolls = state.unlockedRolls[input.playerId] ?? 0;
  if (availableRolls < 1) {
    throw new Error("Player has no unlocked Roll & Drop turns");
  }

  const nextRollCount = state.rollCount + 1;
  const die = deriveDeterministicRoll(
    input.seed,
    `roll_and_drop:${state.matchId}:${input.playerId}`,
    nextRollCount
  );
  const mapping = mapRollToDropOpportunities(die);

  const nextState: RollAndDropState = {
    ...state,
    phase: "awaiting_drops",
    activePlayerId: input.playerId,
    pendingDropsRemaining: mapping.dropCount,
    activeMultiplier: mapping.multiplier,
    rollCount: nextRollCount,
    unlockedRolls: {
      ...state.unlockedRolls,
      [input.playerId]: availableRolls - 1,
    },
  };

  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "roll_and_drop",
    type: "dice.rolled",
    seq: input.seqStart,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:hybrid-roll:${nextRollCount}`,
    payload: {
      playerId: input.playerId,
      die: mapping.die,
      dropCount: mapping.dropCount,
      multiplier: mapping.multiplier,
      rollNumber: nextRollCount,
    },
    visualHints: {
      animationPreset: mapping.multiplier > 1 ? "golden-dice" : "dice-roll",
      soundCue: mapping.multiplier > 1 ? "golden_roll" : "dice",
    },
  });

  return { nextState, mapping, events: [evt] };
}

/** Step 2 of Roll & Drop: execute each unlocked coin-pusher lane drop. */
export function executeHybridDrop(
  state: RollAndDropState,
  input: {
    playerId: string;
    laneIndex: number;
    seqStart: number;
    occurredAtMs: number;
    broadcastDelayMs?: number;
  }
): {
  nextState: RollAndDropState;
  dropResult: ExecuteTokenDropResult;
  events: ArenaEventEnvelope[];
} {
  if (state.status !== "live") {
    throw new Error("Roll & Drop match is already completed");
  }
  if (state.phase !== "awaiting_drops" || state.pendingDropsRemaining < 1) {
    throw new Error("No pending coin drops — roll dice first");
  }
  if (input.playerId !== state.activePlayerId) {
    throw new Error("Only the active roller may execute pending drops");
  }

  const dropResult = executeTokenDrop(state.deck, {
    playerId: input.playerId,
    laneIndex: input.laneIndex,
    seqStart: input.seqStart,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs,
    bonusMultiplier: state.activeMultiplier,
    consumePlayerToken: false,
  });

  const remaining = state.pendingDropsRemaining - 1;
  const events = [...dropResult.events];

  let nextActivePlayerId = state.activePlayerId;
  if (remaining === 0) {
    const idx = state.playerIds.indexOf(state.activePlayerId);
    nextActivePlayerId = state.playerIds[(idx + 1) % state.playerIds.length];
    events.push(
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "roll_and_drop",
        type: "round.completed",
        seq: input.seqStart + events.length,
        occurredAtMs: input.occurredAtMs + 40,
        broadcastDelayMs: input.broadcastDelayMs,
        idempotencyKey: `${state.matchId}:turn-done:${state.rollCount}`,
        payload: {
          completedPlayerId: input.playerId,
          nextPlayerId: nextActivePlayerId,
          rollNumber: state.rollCount,
        },
      })
    );
  }

  const nextState: RollAndDropState = {
    ...state,
    phase: remaining === 0 ? "awaiting_roll" : "awaiting_drops",
    activePlayerId: nextActivePlayerId,
    pendingDropsRemaining: remaining,
    activeMultiplier: remaining === 0 ? 1 : state.activeMultiplier,
    deck: dropResult.nextState,
  };

  return { nextState, dropResult, events };
}

/** Finalize a Roll & Drop match, selecting the strict score leader (or null on tie). */
export function completeRollAndDropMatch(
  state: RollAndDropState,
  input: { seqStart: number; occurredAtMs: number; broadcastDelayMs?: number }
): { nextState: RollAndDropState; winnerId: string | null; events: ArenaEventEnvelope[] } {
  if (state.status === "completed") {
    return { nextState: state, winnerId: state.winnerId ?? null, events: [] };
  }
  const ranked = Object.entries(state.deck.scores).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const second = ranked[1];
  const winnerId =
    top && (!second || top[1] > second[1]) && top[1] > 0 ? top[0] : null;
  const nextState: RollAndDropState = {
    ...state,
    status: "completed",
    pendingDropsRemaining: 0,
    winnerId,
    deck: {
      ...state.deck,
      status: "completed",
      winnerId,
    },
  };
  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "roll_and_drop",
    type: winnerId ? "winner.confirmed" : "round.completed",
    seq: input.seqStart,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:roll-and-drop-complete`,
    payload: { winnerId, scores: state.deck.scores, completed: true },
    visualHints: winnerId ? { confettiBurst: true, soundCue: "victory" } : undefined,
  });
  return { nextState, winnerId, events: [evt] };
}
