import { DEFAULT_MACHINE_CONFIG, DEFAULT_TRAJECTORY_CONFIG } from "./engine/config";
import type { CoinPusherMatchState } from "./match";
import { pusherConfigFor } from "./match";
import type {
  CoinSimulationEvent,
  DropPhase,
  DropZoneVisualData,
  Player,
  SimulationFrame,
  TurnState,
} from "./types";

export interface CoinPusherPlayback {
  simulationId: string;
  frames: SimulationFrame[];
  coinEvents: CoinSimulationEvent[];
}

function seatPlayer(state: CoinPusherMatchState, index: number): Player {
  const seat = state.seats[index];
  if (!seat) {
    return {
      playerId: "empty",
      displayName: "Open seat",
      initials: "—",
      accentColor: "#64748B",
      orderIndex: index,
      score: 0,
      totalCoinsCollected: 0,
      turnsCompleted: 0,
    };
  }
  return {
    playerId: seat.playerId,
    displayName: seat.displayName,
    avatarUrl: seat.avatarUrl,
    initials: seat.initials,
    accentColor: seat.accentColor,
    orderIndex: index,
    score: state.scores[seat.playerId] ?? 0,
    totalCoinsCollected: state.coinsCollectedByPlayer[seat.playerId] ?? 0,
    turnsCompleted: state.turnsCompletedByPlayer[seat.playerId] ?? 0,
    isComputer: seat.isComputer,
    difficulty: seat.difficulty,
    tagline: seat.tagline,
  };
}

function dropPhase(state: CoinPusherMatchState, playing: boolean): DropPhase {
  if (!playing) return "idle";
  if (state.phase === "resolving") return "collecting";
  if (state.phase === "completed") return "resolved";
  if (state.phase === "awaiting_drop" || state.phase === "computer_aiming") return "ready";
  return "idle";
}

/** Build the cabinet contract from authoritative state. Frames come from a local replay of the server seed. */
export function buildDropZoneVisualData(
  state: CoinPusherMatchState,
  playback: CoinPusherPlayback | null,
): DropZoneVisualData {
  const active = seatPlayer(state, state.activePlayerIndex);
  const revealing = Boolean(playback && state.replay && playback.simulationId === state.replay.simulationId);
  const replay = revealing ? state.replay : null;
  const pointsEarned = replay?.pointsEarned ?? 0;
  const currentScore = active.score;
  return {
    gameId: state.matchId,
    turnId: state.turnId,
    activePlayer: active,
    players: state.seats.map((_, index) => seatPlayer(state, index)),
    currentScore,
    previousScore: revealing ? currentScore - pointsEarned : currentScore,
    dropsRemaining: state.dropsRemaining,
    dropsPerTurn: state.rules.dropsPerTurn,
    dropId: replay?.dropId ?? null,
    dropPosition: replay?.dropPosition ?? state.computerIntent?.dropPosition ?? 0,
    dropControlMode: state.rules.dropControlMode,
    fixedSlotCount: state.rules.fixedDropSlots,
    coinToDrop: replay?.coinToDrop ?? state.coinToDrop,
    dropPhase: dropPhase(state, true),
    boardState: replay?.initialBoard ?? state.board,
    initialBoardState: replay?.initialBoard ?? state.board,
    pusherState: replay?.initialPusher ?? state.pusher,
    pusherConfig: pusherConfigFor(state.rules),
    machineConfig: DEFAULT_MACHINE_CONFIG,
    collectedCoinIds: replay?.collectedCoinIds ?? [],
    collectedCoins: replay?.collectedCoins ?? [],
    pointsEarned,
    turnTotal: state.turnPoints,
    finalBoardState: state.board,
    resultRevealAuthorised: Boolean(replay),
    simulationId: replay?.simulationId ?? null,
    simulationSeed: replay?.simulationSeed ?? 0,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinEvents: playback && revealing ? playback.coinEvents : [],
    animationPhase: revealing ? "release" : "idle",
    ...(playback && revealing ? { simulationFrames: playback.frames } : {}),
  };
}

export function buildCoinPusherTurnState(state: CoinPusherMatchState): TurnState {
  const active = state.seats[state.activePlayerIndex];
  return {
    turnId: state.turnId,
    turnNumber: state.turnNumber,
    maxTurns: state.rules.rounds * Math.max(1, state.seats.length),
    activePlayerId: active?.playerId ?? "",
    dropsPerTurn: state.rules.dropsPerTurn,
    dropsRemaining: state.dropsRemaining,
    turnTotal: state.turnPoints,
    previousScore: (state.scores[active?.playerId ?? ""] ?? 0) - (state.replay?.pointsEarned ?? 0),
    currentScore: state.scores[active?.playerId ?? ""] ?? 0,
    dropPhase: dropPhase(state, true),
    collectedThisTurn: state.collectedThisTurn,
    isMatchComplete: state.status === "completed",
    winnerPlayerId: state.winnerId,
  };
}
