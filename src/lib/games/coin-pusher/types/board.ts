import type { CoinState, Vec3 } from './coin';

export interface PusherConfig {
  minZ: number;
  maxZ: number;
  cycleDurationSeconds: number;
  plateWidth: number;
  plateHeight: number;
  plateDepth: number;
  pushForce: number;
}

export interface PusherState {
  phase: number; // 0..1 continuous cycle phase
  zPosition: number; // world Z of front pushing face
  velocityZ: number;
  direction: 'forward' | 'retracting' | 'paused';
  isRunning: boolean;
}

export interface PegDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  length: number;
}

export interface DeflectorDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  angleZ: number;
}

export interface MachineGeometryConfig {
  /** Horizontal half-width of playable coin shelf */
  shelfHalfWidth: number;
  /** Back wall Z (negative) of lower coin shelf */
  shelfBackZ: number;
  /** Front collection lip Z (positive). Coins whose CoM exceeds this tip & fall */
  shelfFrontLipZ: number;
  /** Y elevation of the main lower coin platform top surface */
  shelfSurfaceY: number;
  /** Y elevation of the recessed collection pit floor */
  pitFloorY: number;
  /** Front Z boundary of the collection pit */
  pitFrontZ: number;
  /** Upper vertical board Z center */
  upperBoardZ: number;
  /** Upper vertical board bottom & top Y */
  upperBoardBottomY: number;
  upperBoardTopY: number;
  /** Release Y of the motorized drop carriage */
  dropOriginY: number;
  /** Half-width of horizontal drop rail */
  dropRailHalfWidth: number;
  /** Number of configurable fixed drop slots (never hardcoded to 7) */
  fixedDropSlots: number;
  pegs: PegDefinition[];
  deflectors: DeflectorDefinition[];
}

export interface BoardState {
  boardVersion: number;
  coins: CoinState[];
  collectedCoinIds: string[];
  lastUpdatedAt: number;
  pitDisplayCoins: Array<{
    coinId: string;
    coinType: string;
    pointValue: number;
    visualTier: CoinState['visualTier'];
    position: Vec3;
    rotation: Vec3;
  }>;
}
