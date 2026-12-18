import type { BoardState, PusherState } from './board';
import type { CoinState, CollectedCoinRecord, Vec3 } from './coin';
import type { TRCPlayerProfile } from './player';
import type { CameraPresetId, DropControlMode, DropPhase } from './turn';

export type GameMode = 'multiplayer' | 'solo' | 'spectator' | 'daily_tournament';

export type ComputerDifficulty = 'easy' | 'normal' | 'hard';

/**
 * Canonical Player contract (extends TRCPlayerProfile for seamless backward compatibility).
 */
export interface Player extends TRCPlayerProfile {
  isComputer?: boolean;
  difficulty?: ComputerDifficulty;
  tagline?: string;
}

/**
 * Computer Opponent descriptor for Solo vs Computer matches.
 */
export interface ComputerOpponent extends Player {
  isComputer: true;
  difficulty: ComputerDifficulty;
  thinkingDurationMs: number;
  lastDecisionReason?: string;
}

/**
 * Read-only Spectator session descriptor exposed to host/backend permission guards.
 */
export interface Spectator {
  spectatorId: string;
  displayName: string;
  joinedAt: number;
  joinedMidGame: boolean;
  /** Always true in spectator mode; backend & UI enforce read-only permissions */
  isReadOnly: true;
  canDropCoins: false;
  canControlPusher: false;
  canSubmitScore: false;
}

/**
 * Turn-level authoritative state snapshot.
 */
export interface TurnState {
  turnId: string;
  turnNumber: number;
  maxTurns: number;
  activePlayerId: string;
  dropsPerTurn: number;
  dropsRemaining: number;
  turnTotal: number;
  previousScore: number;
  currentScore: number;
  dropPhase: DropPhase;
  collectedThisTurn: CollectedCoinRecord[];
  isMatchComplete: boolean;
  winnerPlayerId: string | null;
}

/**
 * Reusable live broadcast & realtime event types for TRC realtime services.
 */
export type GameEventType =
  | 'playerTurnStarted'
  | 'dropRequested'
  | 'coinReleased'
  | 'coinPegCollision'
  | 'coinLanded'
  | 'pusherMovingForward'
  | 'pusherRetracting'
  | 'coinApproachingEdge'
  | 'coinCollected'
  | 'scoreUpdated'
  | 'playerTurnCompleted'
  | 'nextPlayerTurn'
  | 'gameCompleted';

export interface GameEvent {
  /** Globally unique event identifier for deduplication */
  eventId: string;
  /** Authoritative simulation ID tying events to a single drop sequence */
  simulationId: string | null;
  type: GameEventType;
  timestamp: number;
  gameId: string;
  turnId: string;
  playerId?: string;
  coinId?: string;
  pointValue?: number;
  totalScore?: number;
  turnTotal?: number;
  dropPosition?: number;
  position?: Vec3;
  intensity?: number;
  simultaneousCount?: number;
  message?: string;
}

export type BroadcastCameraShot =
  | CameraPresetId
  | 'active_podium'
  | 'buzzer_closeup'
  | 'edge_approach'
  | 'winner_reveal';

export interface BroadcastCameraState {
  /** Whether the Automatic Broadcast Camera Director is actively choosing shots */
  directorMode: 'auto' | 'manual';
  /** Currently active camera shot */
  activeShot: BroadcastCameraShot;
  /** Human-readable TV director shot caption */
  shotLabel: string;
  /** Last GameEvent type that triggered an automatic cut */
  lastTriggerEvent: GameEventType | 'initial' | 'manual_override';
  /** Timestamp of last camera transition to avoid frantic rapid cuts */
  lastCutAt: number;
  /** Optional active player index so active_podium / buzzer_closeup frames the right podium */
  focusPlayerIndex: number;
}

/**
 * Daily Seeded Tournament & Leaderboard contracts.
 */
export interface TournamentEntry {
  entryId: string;
  playerName: string;
  initials: string;
  score: number;
  coinsCollected: number;
  dropsUsed: number;
  dateKey: string;
  submittedAt: number;
  isCurrentUser?: boolean;
  isDemoSeed?: boolean;
}

export interface DailyTournamentState {
  dateKey: string;
  tournamentCode: string;
  title: string;
  boardSeed: number;
  dropsTotal: number;
  dropsUsed: number;
  currentScore: number;
  coinsCollected: number;
  bestScore: number;
  isComplete: boolean;
  leaderboard: TournamentEntry[];
}

/**
 * Data contract consumed by <DropZoneSpectatorMode data={spectatorData} />
 */
export interface DropZoneSpectatorData {
  gameId: string;
  matchTitle: string;
  matchStatus: 'live' | 'between_turns' | 'completed';
  spectator: Spectator;
  players: Player[];
  activePlayer: Player;
  turnState: TurnState;
  boardState: BoardState;
  initialBoardState: BoardState;
  finalBoardState: BoardState;
  pusherState: PusherState;
  pusherAtMs?: number;
  coinToDrop: CoinState;
  dropPosition: number;
  dropControlMode: DropControlMode;
  fixedSlotCount?: number;
  pusherConfig?: import("./board").PusherConfig;
  machineConfig?: import("./board").MachineGeometryConfig;
  trajectoryConfig?: import("./simulation").TrajectoryConfig;
  simulationId: string | null;
  simulationSeed: number;
  collectedCoinIds: string[];
  collectedCoins: CollectedCoinRecord[];
  pointsEarned: number;
  resultRevealAuthorised: boolean;
  coinEvents: import('./simulation').CoinSimulationEvent[];
  simulationFrames?: import('./simulation').SimulationFrame[];
  liveEvents: GameEvent[];
  viewerCount?: number;
  winner?: Player | null;
}

export type ExtendedFixtureId =
  | 'EXT_A'
  | 'EXT_B'
  | 'EXT_C'
  | 'EXT_D'
  | 'EXT_E'
  | 'EXT_F'
  | 'EXT_G'
  | 'EXT_H'
  | 'EXT_I';
