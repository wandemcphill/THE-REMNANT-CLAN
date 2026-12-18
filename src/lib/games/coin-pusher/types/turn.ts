import type { CoinState, CollectedCoinRecord } from './coin';
import type { BoardState, MachineGeometryConfig, PusherConfig, PusherState } from './board';
import type { TRCPlayerProfile } from './player';
import type { AnimationPhase, CoinSimulationEvent, TrajectoryConfig } from './simulation';

export type DropControlMode = 'moving_indicator' | 'fixed_slots';

export type DropPhase =
  | 'idle'
  | 'ready'
  | 'requesting'
  | 'upper_board'
  | 'shelf_settling'
  | 'collecting'
  | 'resolved';

export type CameraPresetId =
  | 'auto'
  | 'studio'
  | 'front'
  | 'upper_drop'
  | 'pegboard'
  | 'playfield'
  | 'accumulation'
  | 'pusher'
  | 'pit'
  | 'collection'
  | 'score';

export interface DropRequestPayload {
  gameId: string;
  turnId: string;
  playerId: string;
  /** Normalized horizontal drop coordinate (-1 to +1) */
  dropPosition: number;
  /** Optional discrete slot index when using fixed_slots mode */
  slotIndex?: number;
  dropControlMode: DropControlMode;
  requestedAt: number;
}

export interface DropZoneVisualData {
  // Game and player information
  gameId: string;
  turnId: string;
  activePlayer: TRCPlayerProfile;
  players: TRCPlayerProfile[];
  currentScore: number;
  previousScore: number;
  dropsRemaining: number;
  dropsPerTurn: number;

  // Drop information
  dropId: string | null;
  dropPosition: number;
  dropControlMode: DropControlMode;
  fixedSlotCount?: number;
  coinToDrop: CoinState;
  dropPhase: DropPhase;

  // Physical board
  boardState: BoardState;
  initialBoardState: BoardState;
  pusherState: PusherState;
  /** Wall-clock time at which `pusherState.phase` is exact. */
  pusherAtMs?: number;
  pusherConfig: PusherConfig;
  machineConfig: MachineGeometryConfig;

  // Result information (authoritative)
  collectedCoinIds: string[];
  collectedCoins: CollectedCoinRecord[];
  pointsEarned: number;
  turnTotal: number;
  finalBoardState: BoardState;
  resultRevealAuthorised: boolean;

  // Animation information
  simulationId: string | null;
  simulationSeed: number;
  trajectoryConfig: TrajectoryConfig;
  coinEvents: CoinSimulationEvent[];
  animationPhase: AnimationPhase;
  /** Optional precomputed deterministic frames for exact replay */
  simulationFrames?: import('./simulation').SimulationFrame[];
  /** Incrementing token to force a clean replay of the current simulationId */
  replayNonce?: number;
}
