import { DEFAULT_MACHINE_CONFIG, DEFAULT_TRAJECTORY_CONFIG } from "./engine/config";
import type { CoinPusherMatchState, CoinPusherReplay } from "./match";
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

function displayedPlayer(state: CoinPusherMatchState, index: number, replay: CoinPusherReplay | null): Player {
  const player = seatPlayer(state, index);
  if (!replay || player.playerId !== replay.playerId) return player;
  return {
    ...player,
    score: Math.max(0, player.score - replay.pointsEarned),
    totalCoinsCollected: Math.max(0, player.totalCoinsCollected - replay.collectedCoins.length),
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
  options?: { holdOutcome?: boolean },
): DropZoneVisualData {
  const pending = state.phase === "resolving" ? state.replay : null;
  const playbackMatches = Boolean(playback && pending && playback.simulationId === pending.simulationId);
  // Once the fall has been shown, ignore leftover frames so the shelf does not rewind.
  const revealing = playbackMatches && options?.holdOutcome !== false;
  const replay = revealing || (options?.holdOutcome && pending) ? pending : null;
  const players = state.seats.map((_, index) => displayedPlayer(state, index, replay));
  const active = players[state.activePlayerIndex] ?? seatPlayer(state, state.activePlayerIndex);
  const pointsEarned = replay?.pointsEarned ?? 0;
  return {
    gameId: state.matchId,
    turnId: state.turnId,
    activePlayer: active,
    players,
    currentScore: active.score,
    previousScore: active.score,
    dropsRemaining: replay
      ? Math.min(state.rules.dropsPerTurn, state.dropsRemaining + 1)
      : state.dropsRemaining,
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
    pusherAtMs: state.pusherAtMs,
    pusherConfig: pusherConfigFor(state.rules),
    machineConfig: DEFAULT_MACHINE_CONFIG,
    collectedCoinIds: replay?.collectedCoinIds ?? [],
    collectedCoins: replay?.collectedCoins ?? [],
    pointsEarned,
    turnTotal: replay ? Math.max(0, state.turnPoints - pointsEarned) : state.turnPoints,
    finalBoardState: state.board,
    resultRevealAuthorised: Boolean(replay),
    simulationId: revealing ? pending?.simulationId ?? null : null,
    simulationSeed: revealing ? pending?.simulationSeed ?? 0 : 0,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinEvents: playback && revealing ? playback.coinEvents : [],
    animationPhase: revealing ? "release" : "idle",
    ...(playback && revealing ? { simulationFrames: playback.frames } : {}),
  };
}

export function buildCoinPusherTurnState(
  state: CoinPusherMatchState,
  options?: { holdOutcome?: boolean },
): TurnState {
  const active = state.seats[state.activePlayerIndex];
  const replay = options?.holdOutcome && state.phase === "resolving" ? state.replay : null;
  const earned = replay?.pointsEarned ?? 0;
  const shownScore = Math.max(0, (state.scores[active?.playerId ?? ""] ?? 0) - earned);
  const hidden = new Set(replay?.collectedCoinIds ?? []);
  return {
    turnId: state.turnId,
    turnNumber: state.turnNumber,
    maxTurns: state.rules.rounds * Math.max(1, state.seats.length),
    activePlayerId: active?.playerId ?? "",
    dropsPerTurn: state.rules.dropsPerTurn,
    dropsRemaining: replay
      ? Math.min(state.rules.dropsPerTurn, state.dropsRemaining + 1)
      : state.dropsRemaining,
    turnTotal: Math.max(0, state.turnPoints - earned),
    previousScore: shownScore,
    currentScore: shownScore,
    dropPhase: dropPhase(state, true),
    collectedThisTurn: replay
      ? state.collectedThisTurn.filter((coin) => !hidden.has(coin.coinId))
      : state.collectedThisTurn,
    isMatchComplete: state.status === "completed",
    winnerPlayerId: state.winnerId,
  };
}

/** Point line for a committed drop. Other games and other event types stay unlabeled. */
export function dropZoneEventDetail(evt: {
  gameType?: string;
  type?: string;
  payload?: Record<string, unknown> | null;
}): string | null {
  if (evt.gameType !== "drop_zone" || evt.type !== "drop.token_landed") return null;
  const payload = evt.payload ?? {};
  const coins = Array.isArray(payload.collectedCoins) ? payload.collectedCoins : [];
  const values = coins.flatMap((coin) => {
    if (!coin || typeof coin !== "object") return [];
    const pointValue = (coin as { pointValue?: unknown }).pointValue;
    return typeof pointValue === "number" ? [pointValue] : [];
  });
  if (values.length === 0) return "No coins fell";
  const earned = payload.pointsEarned;
  const total = typeof earned === "number" ? earned : values.reduce((sum, value) => sum + value, 0);
  return `${values.join(" + ")} = ${total}`;
}
