import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";

export interface DropZoneConfig {
  lanes: number;
  rows: number;
  /** Row token capacity before deterministic forward push. */
  cellCapacity: number;
  /** Bonus multiplier per lane pocket when coins drop off the front ledge. */
  laneMultipliers: number[];
  /** Length of deterministic pusher cycle (phases 0..cycleLength-1). */
  pusherCycleLength: number;
  /** Maximum initial tokens seeded per shelf cell. */
  initialRowSeeds?: number[][];
}

export const DEFAULT_DROP_ZONE_CONFIG: DropZoneConfig = {
  lanes: 5,
  rows: 6,
  cellCapacity: 2,
  laneMultipliers: [1, 2, 5, 2, 1],
  pusherCycleLength: 4,
};

export interface DropZoneState {
  matchId: string;
  tournamentId?: string;
  gameType: "drop_zone" | "roll_and_drop";
  status: "live" | "completed";
  config: DropZoneConfig;
  /** Shelf occupancy matrix: `shelf[row][lane]`, row 0 = back drop zone, row rows-1 = front ledge. */
  shelf: number[][];
  pusherPhase: number;
  dropCount: number;
  tokensByPlayer: Record<string, number>;
  creditedQuestionIdsByPlayer: Record<string, string[]>;
  scores: Record<string, number>;
  winnerId?: string | null;
}

export function createDropZoneState(input: {
  matchId: string;
  tournamentId?: string;
  playerIds: string[];
  gameType?: "drop_zone" | "roll_and_drop";
  config?: DropZoneConfig;
}): DropZoneState {
  if (input.playerIds.length < 1) {
    throw new Error("At least 1 player required");
  }
  const config = input.config ?? DEFAULT_DROP_ZONE_CONFIG;
  if (config.lanes < 3 || config.rows < 3 || config.cellCapacity < 1) {
    throw new Error("Invalid Drop Zone deck dimensions");
  }
  if (config.laneMultipliers.length !== config.lanes) {
    throw new Error("laneMultipliers length must equal lanes");
  }

  // Deterministic initial coin shelf layout so opening drops can trigger real cascades
  const shelf: number[][] = Array.from({ length: config.rows }, (_, r) =>
    Array.from({ length: config.lanes }, (__, l) => {
      if (config.initialRowSeeds?.[r]?.[l] !== undefined) {
        return config.initialRowSeeds[r][l];
      }
      if (r === 0) return 1;
      if (r >= config.rows - 2) return config.cellCapacity;
      return l === Math.floor(config.lanes / 2) ? config.cellCapacity : 1;
    })
  );

  const tokensByPlayer: Record<string, number> = {};
  const creditedQuestionIdsByPlayer: Record<string, string[]> = {};
  const scores: Record<string, number> = {};
  for (const pid of input.playerIds) {
    tokensByPlayer[pid] = 0;
    creditedQuestionIdsByPlayer[pid] = [];
    scores[pid] = 0;
  }

  return {
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    gameType: input.gameType ?? "drop_zone",
    status: "live",
    config,
    shelf,
    pusherPhase: 0,
    dropCount: 0,
    tokensByPlayer,
    creditedQuestionIdsByPlayer,
    scores,
  };
}

/** Correct quiz answers earn Drop Zone tokens idempotently per (playerId, questionId). */
export function awardDropZoneTokens(
  state: DropZoneState,
  playerId: string,
  questionId: string,
  tokens = 1
): DropZoneState {
  if (state.status !== "live") return state;
  if (!(playerId in state.tokensByPlayer)) {
    throw new Error(`Unknown player: ${playerId}`);
  }
  if (!Number.isInteger(tokens) || tokens < 1) {
    throw new Error("tokens must be a positive integer");
  }
  const seen = state.creditedQuestionIdsByPlayer[playerId] ?? [];
  if (seen.includes(questionId)) return state;

  return {
    ...state,
    tokensByPlayer: {
      ...state.tokensByPlayer,
      [playerId]: (state.tokensByPlayer[playerId] ?? 0) + tokens,
    },
    creditedQuestionIdsByPlayer: {
      ...state.creditedQuestionIdsByPlayer,
      [playerId]: [...seen, questionId],
    },
  };
}

export interface DropCascadeStep {
  step: number;
  pushedColumns: number[];
  coinsPushedOffByLane: number[];
}

export interface ExecuteTokenDropResult {
  nextState: DropZoneState;
  laneIndex: number;
  coinsPushedOff: number;
  pointsAwarded: number;
  multiplierApplied: number;
  cascadeSteps: DropCascadeStep[];
  events: ArenaEventEnvelope[];
}

/**
 * Execute a completely deterministic 2D coin-pusher drop into `laneIndex`.
 * Zero rigid-body floating-point drift: server, players, and spectators observe
 * the exact same shelf state, cascade steps, and pushed-off payout.
 */
export function executeTokenDrop(
  state: DropZoneState,
  input: {
    playerId: string;
    laneIndex: number;
    seqStart: number;
    occurredAtMs: number;
    broadcastDelayMs?: number;
    /** Optional bonus multiplier (used by Roll & Drop golden coin rolls). */
    bonusMultiplier?: number;
    /** Skip consuming `tokensByPlayer` when driven directly by Roll & Drop dice rolls. */
    consumePlayerToken?: boolean;
  }
): ExecuteTokenDropResult {
  if (state.status !== "live") {
    throw new Error("Drop Zone match is already completed");
  }
  if (!(input.playerId in state.scores)) {
    throw new Error(`Unknown player: ${input.playerId}`);
  }
  const { lanes, rows, cellCapacity, laneMultipliers, pusherCycleLength } =
    state.config;
  if (!Number.isInteger(input.laneIndex) || input.laneIndex < 0 || input.laneIndex >= lanes) {
    throw new Error(`laneIndex must be between 0 and ${lanes - 1}`);
  }

  const consumeToken = input.consumePlayerToken ?? true;
  const available = state.tokensByPlayer[input.playerId] ?? 0;
  if (consumeToken && available < 1) {
    throw new Error("Player has no Drop Zone tokens; answer a quiz question first");
  }

  const shelf = state.shelf.map((row) => [...row]);
  const nextPusherPhase = (state.pusherPhase + 1) % pusherCycleLength;
  const nextDropCount = state.dropCount + 1;
  const cascadeSteps: DropCascadeStep[] = [];
  const pushedOffTotals = new Array<number>(lanes).fill(0);

  // Drop 1 token onto back row of chosen lane
  shelf[0][input.laneIndex] += 1;

  // Pusher bar sweep: even phases advance back-row surplus; every turn pushes overflow forward
  const isPowerSweep = nextPusherPhase === 0;
  let stepIndex = 0;

  // Fixed bounded cascade loop (max rows + 2 passes) guaranteeing termination
  for (let pass = 0; pass < rows + 2; pass += 1) {
    let changed = false;
    const stepOff = new Array<number>(lanes).fill(0);
    const pushedCols: number[] = [];

    for (let r = rows - 1; r >= 0; r -= 1) {
      for (let l = 0; l < lanes; l += 1) {
        const triggerSweep = isPowerSweep && r === 0 && l === input.laneIndex && pass === 0 && shelf[r][l] > 0;
        const overflow = shelf[r][l] > cellCapacity;
        if (!overflow && !triggerSweep) continue;

        const moveCount = triggerSweep ? 1 : shelf[r][l] - cellCapacity;
        shelf[r][l] -= moveCount;
        changed = true;
        if (!pushedCols.includes(l)) pushedCols.push(l);

        if (r === rows - 1) {
          // Coins pushed off the front ledge!
          stepOff[l] += moveCount;
          pushedOffTotals[l] += moveCount;
        } else {
          shelf[r + 1][l] += moveCount;
          // Slight deterministic lateral spill on multi-coin bursts to adjacent lane
          if (moveCount >= 2) {
            const sideLane = (l + pass) % 2 === 0 ? l - 1 : l + 1;
            if (sideLane >= 0 && sideLane < lanes && shelf[r + 1][l] > cellCapacity) {
              shelf[r + 1][l] -= 1;
              shelf[r + 1][sideLane] += 1;
            }
          }
        }
      }
    }

    if (!changed) break;
    stepIndex += 1;
    cascadeSteps.push({
      step: stepIndex,
      pushedColumns: pushedCols,
      coinsPushedOffByLane: stepOff,
    });
  }

  let totalCoinsOff = 0;
  let weightedPoints = 0;
  for (let l = 0; l < lanes; l += 1) {
    totalCoinsOff += pushedOffTotals[l];
    weightedPoints += pushedOffTotals[l] * laneMultipliers[l];
  }

  const multiplierApplied = Math.max(1, input.bonusMultiplier ?? 1);
  const pointsAwarded = weightedPoints * multiplierApplied;

  const nextState: DropZoneState = {
    ...state,
    shelf,
    pusherPhase: nextPusherPhase,
    dropCount: nextDropCount,
    tokensByPlayer: {
      ...state.tokensByPlayer,
      [input.playerId]: consumeToken ? available - 1 : available,
    },
    scores: {
      ...state.scores,
      [input.playerId]: (state.scores[input.playerId] ?? 0) + pointsAwarded,
    },
  };

  const landedEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: state.gameType,
    type: "drop.token_landed",
    seq: input.seqStart,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:drop:${nextDropCount}`,
    payload: {
      playerId: input.playerId,
      laneIndex: input.laneIndex,
      dropNumber: nextDropCount,
      coinsPushedOff: totalCoinsOff,
      pushedOffByLane: pushedOffTotals,
      pointsAwarded,
      multiplierApplied,
      pusherPhase: nextPusherPhase,
    },
    visualHints: {
      animationPreset: totalCoinsOff > 0 ? "coin-cascade" : "coin-settle",
      soundCue: totalCoinsOff > 0 ? "coins_drop" : "clink",
      confettiBurst: pointsAwarded >= 5,
    },
  });

  const scoreEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: state.gameType,
    type: "score.updated",
    seq: input.seqStart + 1,
    occurredAtMs: input.occurredAtMs + 25,
    broadcastDelayMs: input.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:score:${nextDropCount}`,
    payload: {
      playerId: input.playerId,
      delta: pointsAwarded,
      totalScore: nextState.scores[input.playerId],
    },
  });

  return {
    nextState,
    laneIndex: input.laneIndex,
    coinsPushedOff: totalCoinsOff,
    pointsAwarded,
    multiplierApplied,
    cascadeSteps,
    events: [landedEvt, scoreEvt],
  };
}

/** Finalize a Drop Zone match, setting the highest non-tied scorer as winnerId. */
export function completeDropZoneMatch(
  state: DropZoneState,
  input: { seqStart: number; occurredAtMs: number; broadcastDelayMs?: number }
): { nextState: DropZoneState; winnerId: string | null; events: ArenaEventEnvelope[] } {
  if (state.status === "completed") {
    return { nextState: state, winnerId: state.winnerId ?? null, events: [] };
  }
  const ranked = Object.entries(state.scores).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const second = ranked[1];
  const winnerId =
    top && (!second || top[1] > second[1]) && top[1] > 0 ? top[0] : null;
  const nextState: DropZoneState = {
    ...state,
    status: "completed",
    winnerId,
  };
  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: state.gameType,
    type: winnerId ? "winner.confirmed" : "round.completed",
    seq: input.seqStart,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:drop-zone-complete`,
    payload: { winnerId, scores: state.scores, completed: true },
    visualHints: winnerId ? { confettiBurst: true, soundCue: "victory" } : undefined,
  });
  return { nextState, winnerId, events: [evt] };
}
