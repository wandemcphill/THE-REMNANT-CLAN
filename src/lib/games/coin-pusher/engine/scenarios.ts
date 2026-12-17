import type {
  BoardState,
  CoinState,
  MachineGeometryConfig,
  PusherConfig,
  PusherState,
  TRCPlayerProfile,
} from '../types';
import { BoardStateManager } from './BoardStateManager';
import {
  createDemoPlayers,
  DEFAULT_MACHINE_CONFIG,
  DEFAULT_PUSHER_CONFIG,
  DEMO_COIN_TYPES,
} from './config';
import { PusherController } from './PusherController';

export type ScenarioId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export interface ScenarioStepPlan {
  playerIndex: number;
  dropPosition: number;
  coinType: keyof typeof DEMO_COIN_TYPES;
  seed: number;
  description: string;
}

export interface DemoScenarioDefinition {
  id: ScenarioId;
  code: string;
  title: string;
  summary: string;
  expectedOutcome: string;
  players: TRCPlayerProfile[];
  dropsPerTurn: number;
  initialPusherPhase: number;
  buildInitialBoard: (machine: MachineGeometryConfig) => BoardState;
  steps: ScenarioStepPlan[];
}

function makeCoin(
  id: string,
  type: keyof typeof DEMO_COIN_TYPES,
  x: number,
  z: number,
  machine: MachineGeometryConfig,
  options?: { layer?: number; depositedByPlayerId?: string; rotY?: number },
): CoinState {
  const def = DEMO_COIN_TYPES[type];
  const layer = options?.layer ?? 0;
  const y = machine.shelfSurfaceY + def.dimensions.thickness * (0.5 + layer * 1.02);
  const overhang = z - machine.shelfFrontLipZ;
  const rotX = overhang > -def.dimensions.radius * 0.35 ? 0.14 : 0;
  return BoardStateManager.createCoinFromDefinition(id, def, x, y, z, {
    rotationY: options?.rotY ?? ((x * 2.7 + z * 1.9) % (Math.PI * 2)),
    rotationX: rotX,
    depositedByPlayerId: options?.depositedByPlayerId,
    stackLayer: layer,
  });
}

function makeAmbientCluster(
  machine: MachineGeometryConfig,
  prefix: string,
  excludeCenter = false,
): CoinState[] {
  const coins: CoinState[] = [];
  const specs: Array<{ x: number; z: number; t: keyof typeof DEMO_COIN_TYPES }> = [
    { x: -1.68, z: 0.36, t: 'bronze' },
    { x: -1.24, z: 0.34, t: 'silver' },
    { x: -1.62, z: 0.78, t: 'bronze' },
    { x: -1.20, z: 0.80, t: 'gold' },
    { x: -1.55, z: 1.12, t: 'bronze' },
    { x: 1.24, z: 0.36, t: 'silver' },
    { x: 1.68, z: 0.38, t: 'bronze' },
    { x: 1.22, z: 0.78, t: 'gold' },
    { x: 1.65, z: 0.80, t: 'bronze' },
    { x: 1.56, z: 1.12, t: 'silver' },
  ];
  if (!excludeCenter) {
    specs.push(
      { x: -0.78, z: 0.44, t: 'bronze' },
      { x: 0.78, z: 0.44, t: 'silver' },
    );
  }
  specs.forEach((s, i) => {
    coins.push(makeCoin(`${prefix}-amb-${i + 1}`, s.t, s.x, s.z, machine));
  });
  return coins;
}

/**
 * Mandatory deterministic test & demonstration scenarios (A through G).
 * Each scenario uses real physics (no fake scripted teleports!) with carefully
 * positioned initial coin beds and fixed deterministic seeds.
 */
export const DEMO_SCENARIOS: Record<ScenarioId, DemoScenarioDefinition> = {
  A: {
    id: 'A',
    code: 'Scenario A',
    title: 'Successful Collection',
    summary:
      'Active player drops into a packed center lane; pusher sweeps a bronze, silver, and gold chain into the pit.',
    expectedOutcome: 'Multiple existing coins enter pit; player receives exact sum of their values.',
    players: createDemoPlayers(2),
    dropsPerTurn: 3,
    initialPusherPhase: 0.06,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        ...makeAmbientCluster(m, 'scA'),
        // Tight central push column directly aligned with pusher stroke
        makeCoin('scA-back-1', 'bronze', -0.05, 0.08, m),
        makeCoin('scA-mid-1', 'bronze', -0.06, 0.48, m),
        makeCoin('scA-mid-2', 'silver', 0.32, 0.50, m),
        makeCoin('scA-front-1', 'bronze', -0.08, 0.88, m),
        makeCoin('scA-front-2', 'silver', 0.30, 0.90, m),
        makeCoin('scA-lip-bronze', 'bronze', -0.10, 1.24, m),
        makeCoin('scA-lip-silver', 'silver', 0.28, 1.25, m),
        makeCoin('scA-lip-gold', 'gold', -0.52, 1.22, m),
        makeCoin('scA-mid-left', 'bronze', -0.50, 0.82, m),
        makeCoin('scA-back-left', 'bronze', -0.48, 0.40, m),
        makeCoin('scA-back-left0', 'bronze', -0.46, 0.04, m),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: -0.05,
        coinType: 'bronze',
        seed: 10101,
        description: 'Player 1 drops into center-left column',
      },
    ],
  },

  B: {
    id: 'B',
    code: 'Scenario B',
    title: 'Zero Collection',
    summary:
      'Coins sit deep inside the lower shelf with clear buffer before the front lip. Drop settles without pushing any coin over.',
    expectedOutcome: '0 points awarded; no invented reward; all coins stay on shelf.',
    players: createDemoPlayers(2),
    dropsPerTurn: 3,
    initialPusherPhase: 0.08,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        makeCoin('scB-1', 'bronze', -1.25, 0.36, m),
        makeCoin('scB-2', 'silver', -0.78, 0.42, m),
        makeCoin('scB-3', 'gold', -0.24, 0.48, m),
        makeCoin('scB-4', 'bronze', 0.28, 0.44, m),
        makeCoin('scB-5', 'silver', 0.82, 0.40, m),
        makeCoin('scB-6', 'bronze', 1.30, 0.38, m),
        makeCoin('scB-7', 'bronze', -0.52, 0.80, m),
        makeCoin('scB-8', 'emerald', 0.04, 0.78, m),
        makeCoin('scB-9', 'gold', 0.56, 0.79, m),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: 0.0,
        coinType: 'bronze',
        seed: 20202,
        description: 'Player 1 drops onto deep shelf -> 0 points',
      },
    ],
  },

  C: {
    id: 'C',
    code: 'Scenario C',
    title: 'Helping the Next Player',
    summary:
      'Player A drops and collects 0 points, advancing coins precariously to the front lip. Player B inherits the shared board and tips them into the pit for full points!',
    expectedOutcome:
      'Player A scores 0 while setting up the lip; Player B triggers collection and claims those coins.',
    players: createDemoPlayers(2),
    dropsPerTurn: 1,
    initialPusherPhase: 0.05,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        // Safe flank coins far from front lip
        makeCoin('scC-flank-l1', 'bronze', -1.62, 0.45, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-flank-l2', 'silver', -1.22, 0.72, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-flank-r1', 'bronze', 1.62, 0.45, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-flank-r2', 'silver', 1.22, 0.72, m, { depositedByPlayerId: 'trc-player-1' }),
        // Central bank of Player A-placed coins positioned so Turn 1 nudges them right up
        // to the front lip (z ~ 1.24, 0 points), and Turn 2 tips them over into the pit!
        makeCoin('scC-setup-l1', 'silver', -0.36, 0.50, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-setup-l2', 'emerald', -0.36, 0.96, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-setup-c1', 'silver', 0.06, 0.50, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-setup-c2', 'gold', 0.06, 0.96, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-setup-r1', 'silver', 0.48, 0.50, m, { depositedByPlayerId: 'trc-player-1' }),
        makeCoin('scC-setup-r2', 'gold', 0.48, 0.96, m, { depositedByPlayerId: 'trc-player-1' }),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: 0.02,
        coinType: 'bronze',
        seed: 30302,
        description: 'Player A drops & nudges coins close to front edge (0 pts)',
      },
      {
        playerIndex: 1,
        dropPosition: 0.02,
        coinType: 'silver',
        seed: 30302,
        description: 'Player B drops behind the teetering coins and claims them!',
      },
    ],
  },

  D: {
    id: 'D',
    code: 'Scenario D',
    title: 'Mixed-Value Collection (41 pts)',
    summary:
      'A single turn pushes exactly four distinct denominations (1, 5, 10, and 25 points) into the collection pit.',
    expectedOutcome: 'Exact score breakdown +1, +5, +10, +25 = 41 points.',
    players: createDemoPlayers(2),
    dropsPerTurn: 3,
    initialPusherPhase: 0.04,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        // Four parallel pusher-driven push columns targeting 1, 5, 10, and 25 right at the edge!
        // Col 1: Bronze (1)
        makeCoin('scD-col1-a', 'bronze', -1.05, 0.06, m),
        makeCoin('scD-col1-b', 'bronze', -1.05, 0.47, m),
        makeCoin('scD-col1-c', 'bronze', -1.05, 0.88, m),
        makeCoin('scD-target-1', 'bronze', -1.05, 1.27, m),
        // Col 2: Silver (5)
        makeCoin('scD-col2-a', 'bronze', -0.35, 0.06, m),
        makeCoin('scD-col2-b', 'bronze', -0.35, 0.47, m),
        makeCoin('scD-col2-c', 'bronze', -0.35, 0.88, m),
        makeCoin('scD-target-5', 'silver', -0.35, 1.27, m),
        // Col 3: Gold (10)
        makeCoin('scD-col3-a', 'bronze', 0.35, 0.06, m),
        makeCoin('scD-col3-b', 'bronze', 0.35, 0.47, m),
        makeCoin('scD-col3-c', 'bronze', 0.35, 0.88, m),
        makeCoin('scD-target-10', 'gold', 0.35, 1.27, m),
        // Col 4: Emerald (25)
        makeCoin('scD-col4-a', 'bronze', 1.05, 0.06, m),
        makeCoin('scD-col4-b', 'bronze', 1.05, 0.47, m),
        makeCoin('scD-col4-c', 'bronze', 1.05, 0.88, m),
        makeCoin('scD-target-25', 'emerald', 1.05, 1.27, m),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: 0.0,
        coinType: 'bronze',
        seed: 40404,
        description: 'Drop triggers synchronous 1 + 5 + 10 + 25 = 41 pt collection',
      },
    ],
  },

  E: {
    id: 'E',
    code: 'Scenario E',
    title: 'Dropped Coin Remains',
    summary:
      'Player drops a gold coin onto the shelf. It travels down the pegboard, lands on the playfield, and stays permanently in the shared board state.',
    expectedOutcome: 'Newly dropped coinId remains on the shelf for subsequent turns.',
    players: createDemoPlayers(2),
    dropsPerTurn: 3,
    initialPusherPhase: 0.12,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        ...makeAmbientCluster(m, 'scE'),
        makeCoin('scE-center-1', 'silver', -0.28, 0.66, m),
        makeCoin('scE-center-2', 'bronze', 0.28, 0.66, m),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: 0.05,
        coinType: 'gold',
        seed: 50505,
        description: 'Gold coin lands on lower shelf and persists in boardState',
      },
    ],
  },

  F: {
    id: 'F',
    code: 'Scenario F',
    title: 'Multi-Coin Cascade',
    summary:
      'Dense front accumulation triggers a staggered wave of 5+ coins tumbling into the collection pit in rapid succession.',
    expectedOutcome: 'Every fallen coin is counted exactly once by unique coinId; accurate cascade total.',
    players: createDemoPlayers(3),
    dropsPerTurn: 3,
    initialPusherPhase: 0.03,
    buildInitialBoard: (m) => ({
      boardVersion: 1,
      collectedCoinIds: [],
      lastUpdatedAt: 0,
      pitDisplayCoins: [],
      coins: [
        // Wide dense front wave
        makeCoin('scF-b1', 'bronze', -1.25, 0.06, m),
        makeCoin('scF-b2', 'bronze', -0.62, 0.05, m),
        makeCoin('scF-b3', 'bronze', 0.0, 0.05, m),
        makeCoin('scF-b4', 'bronze', 0.62, 0.05, m),
        makeCoin('scF-b5', 'bronze', 1.25, 0.06, m),

        makeCoin('scF-m1', 'bronze', -1.25, 0.47, m),
        makeCoin('scF-m2', 'silver', -0.62, 0.46, m),
        makeCoin('scF-m3', 'bronze', 0.0, 0.46, m),
        makeCoin('scF-m4', 'silver', 0.62, 0.46, m),
        makeCoin('scF-m5', 'bronze', 1.25, 0.47, m),

        makeCoin('scF-n1', 'bronze', -1.25, 0.88, m),
        makeCoin('scF-n2', 'silver', -0.62, 0.87, m),
        makeCoin('scF-n3', 'gold', 0.0, 0.87, m),
        makeCoin('scF-n4', 'silver', 0.62, 0.87, m),
        makeCoin('scF-n5', 'bronze', 1.25, 0.88, m),

        makeCoin('scF-lip-1', 'bronze', -1.25, 1.27, m),
        makeCoin('scF-lip-2', 'silver', -0.62, 1.27, m),
        makeCoin('scF-lip-3', 'gold', 0.0, 1.28, m),
        makeCoin('scF-lip-4', 'silver', 0.62, 1.27, m),
        makeCoin('scF-lip-5', 'bronze', 1.25, 1.27, m),
        makeCoin('scF-lip-6', 'emerald', 0.30, 1.29, m),
      ],
    }),
    steps: [
      {
        playerIndex: 0,
        dropPosition: 0.0,
        coinType: 'gold',
        seed: 60606,
        description: 'Cascade wave tips 5+ coins in rapid succession',
      },
    ],
  },

  G: {
    id: 'G',
    code: 'Scenario G',
    title: 'Persistent Multi-Player Board',
    summary:
      'Three TRC players take consecutive turns on one shared machine. Every uncollected coin and newly dropped token persists across turn handoffs.',
    expectedOutcome: 'Board layout evolves continuously across 3 players without regeneration.',
    players: createDemoPlayers(3),
    dropsPerTurn: 1,
    initialPusherPhase: 0.1,
    buildInitialBoard: (m) => BoardStateManager.createInitialBoard(m, 70707, DEMO_COIN_TYPES),
    steps: [
      {
        playerIndex: 0,
        dropPosition: -0.55,
        coinType: 'bronze',
        seed: 70701,
        description: 'Player 1 turn on shared board',
      },
      {
        playerIndex: 1,
        dropPosition: 0.15,
        coinType: 'silver',
        seed: 70702,
        description: 'Player 2 inherits Player 1 board state',
      },
      {
        playerIndex: 2,
        dropPosition: 0.62,
        coinType: 'gold',
        seed: 70703,
        description: 'Player 3 inherits Player 1 + Player 2 coins',
      },
    ],
  },
};

export function createInitialPusherState(
  phase = 0.08,
  pusherConfig: PusherConfig = DEFAULT_PUSHER_CONFIG,
  isRunning = true,
): PusherState {
  const ctrl = new PusherController(pusherConfig);
  return ctrl.evaluateAtPhase(phase, isRunning);
}

export function getDefaultMachineConfig(): MachineGeometryConfig {
  return DEFAULT_MACHINE_CONFIG;
}
