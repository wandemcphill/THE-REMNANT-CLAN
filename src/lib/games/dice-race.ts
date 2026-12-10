import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import { deriveDeterministicRoll } from "./rng";

export const DICE_RACE_WINNING_SQUARE = 100 as const;

export interface DiceRaceBoardConfig {
  winningSquare: number;
  snakes: Record<number, number>;
  ladders: Record<number, number>;
}

/**
 * Standard 100-square Dice Race board (inspired by Snakes & Ladders).
 * Validated acyclic: no square has both a snake and ladder, and destinations never chain into cycles.
 */
export const DEFAULT_DICE_RACE_BOARD: DiceRaceBoardConfig = {
  winningSquare: DICE_RACE_WINNING_SQUARE,
  snakes: {
    99: 7,
    95: 75,
    92: 88,
    89: 68,
    74: 53,
    64: 60,
    62: 19,
    49: 11,
    46: 25,
    16: 6,
  },
  ladders: {
    2: 38,
    7: 14,
    8: 31,
    15: 26,
    21: 42,
    28: 84,
    36: 44,
    51: 67,
    71: 91,
    78: 98,
    87: 94,
  },
};

export interface DiceRaceState {
  matchId: string;
  tournamentId?: string;
  status: "live" | "completed";
  playerIds: string[];
  positions: Record<string, number>;
  unlockedRolls: Record<string, number>;
  unlockedQuestionIdsByPlayer: Record<string, string[]>;
  turnCount: number;
  winnerId: string | null;
}

export function validateDiceRaceBoard(board: DiceRaceBoardConfig): void {
  if (!Number.isInteger(board.winningSquare) || board.winningSquare < 10) {
    throw new Error("winningSquare must be an integer >= 10");
  }
  for (const [fromStr, to] of Object.entries(board.snakes)) {
    const from = Number(fromStr);
    if (from <= 1 || from >= board.winningSquare || to >= from || to < 1) {
      throw new Error(`Invalid snake ${from} -> ${to}`);
    }
    if (board.ladders[from] !== undefined) {
      throw new Error(`Square ${from} cannot have both a snake and a ladder`);
    }
  }
  for (const [fromStr, to] of Object.entries(board.ladders)) {
    const from = Number(fromStr);
    if (from <= 1 || from >= board.winningSquare || to <= from || to > board.winningSquare) {
      throw new Error(`Invalid ladder ${from} -> ${to}`);
    }
  }
}

export function createDiceRaceState(input: {
  matchId: string;
  tournamentId?: string;
  playerIds: string[];
  board?: DiceRaceBoardConfig;
}): DiceRaceState {
  if (input.playerIds.length < 1) {
    throw new Error("At least 1 player required");
  }
  const board = input.board ?? DEFAULT_DICE_RACE_BOARD;
  validateDiceRaceBoard(board);

  const positions: Record<string, number> = {};
  const unlockedRolls: Record<string, number> = {};
  const unlockedQuestionIdsByPlayer: Record<string, string[]> = {};
  for (const pid of input.playerIds) {
    positions[pid] = 0;
    unlockedRolls[pid] = 0;
    unlockedQuestionIdsByPlayer[pid] = [];
  }

  return {
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    status: "live",
    playerIds: [...input.playerIds],
    positions,
    unlockedRolls,
    unlockedQuestionIdsByPlayer,
    turnCount: 0,
    winnerId: null,
  };
}

/** Correct quiz answers unlock 1 dice roll idempotently per (playerId, questionId). */
export function unlockDiceRollFromQuiz(
  state: DiceRaceState,
  playerId: string,
  questionId: string
): DiceRaceState {
  if (state.status !== "live") return state;
  if (!(playerId in state.positions)) {
    throw new Error(`Unknown player: ${playerId}`);
  }
  const seen = state.unlockedQuestionIdsByPlayer[playerId] ?? [];
  if (seen.includes(questionId)) {
    return state;
  }
  return {
    ...state,
    unlockedRolls: {
      ...state.unlockedRolls,
      [playerId]: (state.unlockedRolls[playerId] ?? 0) + 1,
    },
    unlockedQuestionIdsByPlayer: {
      ...state.unlockedQuestionIdsByPlayer,
      [playerId]: [...seen, questionId],
    },
  };
}

export function executeDiceRoll(
  state: DiceRaceState,
  input: {
    playerId: string;
    seed: string;
    seqStart: number;
    occurredAtMs: number;
    broadcastDelayMs?: number;
    board?: DiceRaceBoardConfig;
  }
): {
  nextState: DiceRaceState;
  die: 1 | 2 | 3 | 4 | 5 | 6;
  from: number;
  rawPosition: number;
  finalPosition: number;
  hazard: { type: "snake" | "ladder"; from: number; to: number } | null;
  won: boolean;
  events: ArenaEventEnvelope[];
} {
  if (state.status !== "live") {
    throw new Error("Dice Race match is already completed");
  }
  const rolls = state.unlockedRolls[input.playerId] ?? 0;
  if (rolls < 1) {
    throw new Error("Player has no unlocked dice rolls; answer a quiz question first");
  }

  const board = input.board ?? DEFAULT_DICE_RACE_BOARD;
  const rollNumber = state.turnCount + 1;
  const die = deriveDeterministicRoll(
    input.seed,
    `dice_race:${state.matchId}:${input.playerId}`,
    rollNumber
  );

  const from = state.positions[input.playerId] ?? 0;
  const rawPosition = from + die;
  let finalPosition = from;
  let hazard: { type: "snake" | "ladder"; from: number; to: number } | null = null;

  if (rawPosition <= board.winningSquare) {
    if (board.snakes[rawPosition] !== undefined) {
      finalPosition = board.snakes[rawPosition];
      hazard = { type: "snake", from: rawPosition, to: finalPosition };
    } else if (board.ladders[rawPosition] !== undefined) {
      finalPosition = board.ladders[rawPosition];
      hazard = { type: "ladder", from: rawPosition, to: finalPosition };
    } else {
      finalPosition = rawPosition;
    }
  }

  const won = finalPosition === board.winningSquare;
  const nextState: DiceRaceState = {
    ...state,
    status: won ? "completed" : "live",
    turnCount: rollNumber,
    winnerId: won ? input.playerId : null,
    positions: {
      ...state.positions,
      [input.playerId]: finalPosition,
    },
    unlockedRolls: {
      ...state.unlockedRolls,
      [input.playerId]: rolls - 1,
    },
  };

  const events: ArenaEventEnvelope[] = [
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "dice_race",
      type: "dice.rolled",
      seq: input.seqStart,
      occurredAtMs: input.occurredAtMs,
      broadcastDelayMs: input.broadcastDelayMs,
      idempotencyKey: `${state.matchId}:roll:${rollNumber}`,
      payload: { playerId: input.playerId, die, rollNumber },
    }),
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "dice_race",
      type: "token.moved",
      seq: input.seqStart + 1,
      occurredAtMs: input.occurredAtMs + 20,
      broadcastDelayMs: input.broadcastDelayMs,
      idempotencyKey: `${state.matchId}:move:${rollNumber}`,
      payload: {
        playerId: input.playerId,
        from,
        rawPosition,
        finalPosition,
        hazard,
        overshootStay: rawPosition > board.winningSquare,
      },
      visualHints: {
        animationPreset: hazard ? `dice-${hazard.type}` : "dice-hop",
        soundCue: hazard ? hazard.type : "step",
      },
    }),
  ];

  if (won) {
    events.push(
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "dice_race",
        type: "winner.confirmed",
        seq: input.seqStart + 2,
        occurredAtMs: input.occurredAtMs + 40,
        broadcastDelayMs: input.broadcastDelayMs,
        idempotencyKey: `${state.matchId}:winner`,
        payload: { winnerId: input.playerId, finalPosition },
        visualHints: { confettiBurst: true, soundCue: "victory" },
      })
    );
  }

  return {
    nextState,
    die,
    from,
    rawPosition,
    finalPosition,
    hazard,
    won,
    events,
  };
}
