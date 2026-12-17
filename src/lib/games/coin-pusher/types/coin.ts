export type CoinVisualTier = 'bronze' | 'silver' | 'gold' | 'emerald' | 'royal';

export type CoinPhysicsState =
  | 'queued'
  | 'upper_drop'
  | 'shelf_resting'
  | 'shelf_moving'
  | 'tipping'
  | 'pit_falling'
  | 'collected';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CoinDimensions {
  radius: number;
  thickness: number;
  weight: number;
}

export interface CoinMaterialConfig {
  primaryColor: string;
  accentColor: string;
  rimColor: string;
  metalness: number;
  roughness: number;
  emissiveColor?: string;
  emissiveIntensity?: number;
}

export interface CoinTypeDefinition {
  coinType: string;
  label: string;
  pointValue: number;
  visualTier: CoinVisualTier;
  dimensions: CoinDimensions;
  material: CoinMaterialConfig;
  denominationText: string;
}

export interface CoinState {
  coinId: string;
  coinType: string;
  pointValue: number;
  visualTier: CoinVisualTier;
  dimensions: CoinDimensions;
  material?: CoinMaterialConfig;
  denominationText?: string;
  position: Vec3;
  rotation: Vec3;
  velocity: Vec3;
  angularVelocity?: Vec3;
  physicsState: CoinPhysicsState;
  depositedByPlayerId?: string;
  stackLayer?: number;
}

export interface CollectedCoinRecord {
  coinId: string;
  coinType: string;
  pointValue: number;
  visualTier: CoinVisualTier;
  depositedByPlayerId?: string;
  collectedAtTime: number;
  pitPosition: Vec3;
}
