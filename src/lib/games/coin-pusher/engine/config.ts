import type {
  CoinTypeDefinition,
  DeflectorDefinition,
  MachineGeometryConfig,
  PegDefinition,
  PusherConfig,
  TrajectoryConfig,
  TRCPlayerProfile,
} from '../types';

/** Deterministic seeded PRNG (Mulberry32) */
export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function nextRandom(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Configurable development/demonstration coin catalog.
 * Production TRC backends inject their own CoinTypeDefinition list and per-coin pointValue.
 */
export const DEMO_COIN_TYPES: Record<string, CoinTypeDefinition> = {
  bronze: {
    coinType: 'bronze',
    label: 'Bronze Token',
    pointValue: 1,
    visualTier: 'bronze',
    dimensions: { radius: 0.20, thickness: 0.052, weight: 1.0 },
    material: {
      primaryColor: '#B87333',
      accentColor: '#DF9B5B',
      rimColor: '#8B4D1C',
      metalness: 0.88,
      roughness: 0.28,
    },
    denominationText: '1',
  },
  silver: {
    coinType: 'silver',
    label: 'Silver Token',
    pointValue: 5,
    visualTier: 'silver',
    dimensions: { radius: 0.212, thickness: 0.056, weight: 1.15 },
    material: {
      primaryColor: '#CBD5E1',
      accentColor: '#F1F5F9',
      rimColor: '#94A3B8',
      metalness: 0.94,
      roughness: 0.18,
    },
    denominationText: '5',
  },
  gold: {
    coinType: 'gold',
    label: 'Royal Gold Token',
    pointValue: 10,
    visualTier: 'gold',
    dimensions: { radius: 0.224, thickness: 0.06, weight: 1.3 },
    material: {
      primaryColor: '#D4AF37',
      accentColor: '#F7DC6F',
      rimColor: '#9A7818',
      metalness: 0.96,
      roughness: 0.16,
      emissiveColor: '#4A3800',
      emissiveIntensity: 0.15,
    },
    denominationText: '10',
  },
  emerald: {
    coinType: 'emerald',
    label: 'TRC Emerald Relic',
    pointValue: 25,
    visualTier: 'emerald',
    dimensions: { radius: 0.236, thickness: 0.064, weight: 1.48 },
    material: {
      primaryColor: '#10B981',
      accentColor: '#F5D061',
      rimColor: '#D4AF37',
      metalness: 0.9,
      roughness: 0.18,
      emissiveColor: '#065F46',
      emissiveIntensity: 0.35,
    },
    denominationText: '25',
  },
};

function buildUpperPegs(): PegDefinition[] {
  const pegs: PegDefinition[] = [];
  const z = -1.08;
  // Center-to-center spacing (0.72m) gives 0.624m clear gaps (> max coin 0.472m),
  // and outermost pegs at ±1.44m leave 0.63m clearance to the ±2.12m side walls.
  const rows = [
    { y: 4.80, count: 5, span: 2.88 },
    { y: 4.26, count: 4, span: 2.16 },
    { y: 3.72, count: 5, span: 2.88 },
    { y: 3.18, count: 4, span: 2.16 },
    { y: 2.64, count: 5, span: 2.88 },
  ];

  rows.forEach((row, rIdx) => {
    for (let i = 0; i < row.count; i++) {
      const t = row.count === 1 ? 0.5 : i / (row.count - 1);
      const x = -row.span / 2 + t * row.span;
      pegs.push({
        id: `peg-r${rIdx}-c${i}`,
        x: Number(x.toFixed(4)),
        y: row.y,
        z,
        radius: 0.048,
        length: 0.26,
      });
    }
  });
  return pegs;
}

function buildSideDeflectors(): DeflectorDefinition[] {
  const z = -1.08;
  const deflectors: DeflectorDefinition[] = [];
  // Placed cleanly on the 4-peg odd rows where wall clearance is 1.04m
  const ys = [4.26, 3.18];
  ys.forEach((y, idx) => {
    deflectors.push({
      id: `deflector-left-${idx}`,
      x: -1.96,
      y,
      z,
      width: 0.24,
      height: 0.08,
      depth: 0.26,
      angleZ: -0.58,
    });
    deflectors.push({
      id: `deflector-right-${idx}`,
      x: 1.96,
      y,
      z,
      width: 0.24,
      height: 0.08,
      depth: 0.26,
      angleZ: 0.58,
    });
  });
  return deflectors;
}

export const DEFAULT_MACHINE_CONFIG: MachineGeometryConfig = {
  shelfHalfWidth: 2.12,
  shelfBackZ: -1.62,
  shelfFrontLipZ: 1.38,
  shelfSurfaceY: 1.72,
  pitFloorY: 0.92,
  pitFrontZ: 2.34,
  upperBoardZ: -1.08,
  upperBoardBottomY: 2.18,
  upperBoardTopY: 5.42,
  dropOriginY: 5.22,
  dropRailHalfWidth: 1.72,
  fixedDropSlots: 5, // Configurable; intentionally not hardcoded to 7
  pegs: buildUpperPegs(),
  deflectors: buildSideDeflectors(),
};

export const DEFAULT_PUSHER_CONFIG: PusherConfig = {
  minZ: -0.92,
  maxZ: 0.24,
  cycleDurationSeconds: 3.8,
  plateWidth: 4.18,
  plateHeight: 0.28,
  plateDepth: 1.52,
  pushForce: 1.0,
};

export const DEFAULT_TRAJECTORY_CONFIG: TrajectoryConfig = {
  durationSeconds: 4.6,
  fixedStepSeconds: 1 / 120,
  gravity: 11.4,
  pegRestitution: 0.34, // Realistic heavy metal clink, never cartoon rubber bouncing
  coinFriction: 0.86,
  settleCycles: 1.15,
};

export const DEMO_ROSTER_POOL: Array<Omit<TRCPlayerProfile, 'orderIndex' | 'score' | 'totalCoinsCollected' | 'turnsCompleted'>> = [
  {
    playerId: 'trc-player-1',
    displayName: 'Kael Vance',
    initials: 'KV',
    accentColor: '#D4AF37',
  },
  {
    playerId: 'trc-player-2',
    displayName: 'Nadia Okafor',
    initials: 'NO',
    accentColor: '#38BDF8',
  },
  {
    playerId: 'trc-player-3',
    displayName: 'Tariq Mensah',
    initials: 'TM',
    accentColor: '#10B981',
  },
  {
    playerId: 'trc-player-4',
    displayName: 'Elena Rostova',
    initials: 'ER',
    accentColor: '#F59E0B',
  },
  {
    playerId: 'trc-player-5',
    displayName: 'Devon Sterling',
    initials: 'DS',
    accentColor: '#60A5FA',
  },
  {
    playerId: 'trc-player-6',
    displayName: 'Sora Takahashi',
    initials: 'ST',
    accentColor: '#34D399',
  },
];

export function createDemoPlayers(count = 3): TRCPlayerProfile[] {
  const safeCount = Math.max(1, Math.min(count, DEMO_ROSTER_POOL.length));
  return DEMO_ROSTER_POOL.slice(0, safeCount).map((p, idx) => ({
    ...p,
    orderIndex: idx,
    score: 0,
    totalCoinsCollected: 0,
    turnsCompleted: 0,
  }));
}
