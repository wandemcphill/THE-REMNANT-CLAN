import type { CoinState, CollectedCoinRecord, Vec3 } from './coin';
import type { BoardState, PusherState } from './board';

export type AnimationPhase =
  | 'idle'
  | 'release'
  | 'upper_descent'
  | 'shelf_impact'
  | 'pusher_sweep'
  | 'pit_cascade'
  | 'score_reveal'
  | 'complete';

export type CoinEventType =
  | 'coin_released'
  | 'peg_hit'
  | 'deflector_hit'
  | 'shelf_land'
  | 'coin_clash'
  | 'pusher_push'
  | 'lip_tip'
  | 'pit_collect';

export interface CoinSimulationEvent {
  id: string;
  time: number;
  type: CoinEventType;
  coinId: string;
  pointValue?: number;
  visualTier?: CoinState['visualTier'];
  position: Vec3;
  intensity: number; // 0..1 for audio volume/pitch & particle scaling
  simultaneousCount?: number;
}

export interface TrajectoryConfig {
  durationSeconds: number;
  fixedStepSeconds: number;
  gravity: number;
  pegRestitution: number;
  coinFriction: number;
  settleCycles: number;
}

export interface CoinFrameSnapshot {
  coinId: string;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  state: CoinState['physicsState'];
}

export interface SimulationFrame {
  time: number;
  pusherZ: number;
  pusherPhase: number;
  pusherDirection: PusherState['direction'];
  coins: CoinFrameSnapshot[];
}

export interface AuthoritativeSimulationResult {
  simulationId: string;
  simulationSeed: number;
  dropId: string;
  dropPosition: number;
  droppedCoinId: string;
  initialBoardState: BoardState;
  finalBoardState: BoardState;
  finalPusherState: PusherState;
  collectedCoinIds: string[];
  collectedCoins: CollectedCoinRecord[];
  pointsEarned: number;
  coinEvents: CoinSimulationEvent[];
  frames: SimulationFrame[];
  durationSeconds: number;
}
