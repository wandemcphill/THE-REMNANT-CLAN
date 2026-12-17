import type {
  BoardState,
  BroadcastCameraShot,
  CoinState,
  ComputerDifficulty,
  ExtendedFixtureId,
  GameMode,
  MachineGeometryConfig,
  Player,
  Spectator,
} from '../types';
import { createComputerOpponent } from '../computer';
import { BoardStateManager } from './BoardStateManager';
import { createDemoPlayers, DEFAULT_MACHINE_CONFIG, DEMO_COIN_TYPES } from './config';

export interface ExtendedFixtureDefinition {
  id: ExtendedFixtureId;
  letter: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';
  title: string;
  summary: string;
  mode: GameMode;
  difficulty: ComputerDifficulty;
  dropsPerTurn: number;
  maxTurns: number;
  turnNumber: number;
  activePlayerIndex: number;
  initialPusherPhase: number;
  forcedCameraShot?: BroadcastCameraShot;
  autoTriggerDrop?: {
    dropPosition: number;
    coinType: keyof typeof DEMO_COIN_TYPES;
    seed: number;
  };
  buildPlayers: () => Player[];
  buildBoard: (config?: MachineGeometryConfig) => BoardState;
  spectator?: Spectator;
}

function makeCoin(
  id: string,
  tierKey: keyof typeof DEMO_COIN_TYPES,
  x: number,
  z: number,
  depositedByPlayerId: string,
  config: MachineGeometryConfig = DEFAULT_MACHINE_CONFIG,
): CoinState {
  const def = DEMO_COIN_TYPES[tierKey];
  const y = config.shelfSurfaceY + def.dimensions.thickness * 0.5;
  const overhang = z - config.shelfFrontLipZ;
  const rotationX = overhang > -def.dimensions.radius * 0.35 ? 0.14 : 0;
  return BoardStateManager.createCoinFromDefinition(id, def, x, y, z, {
    rotationX,
    depositedByPlayerId,
  });
}

/** Builds a dense, realistic cascade column credited to a specific depositing player */
function buildCrossDepositCascadeBoard(
  depositorId: string,
  config: MachineGeometryConfig = DEFAULT_MACHINE_CONFIG,
): BoardState {
  const lip = config.shelfFrontLipZ;
  const coins: CoinState[] = [
    // Pushing chain right behind the center edge bank so a drop pushes them cleanly into the pit
    makeCoin('cd-back-1', 'bronze', -0.02, 0.25, depositorId, config),
    makeCoin('cd-back-2', 'silver', 0.04, 0.62, depositorId, config),
    makeCoin('cd-mid-1', 'bronze', -0.03, 1.0, depositorId, config),
    makeCoin('cd-mid-2', 'silver', 0.02, 1.38, depositorId, config),
    // High-value coins perched at the collection edge (deposited by the opposing player)
    makeCoin('cd-edge-gold', 'gold', 0.0, lip - 0.14, depositorId, config),
    makeCoin('cd-edge-silver', 'silver', -0.34, lip - 0.07, depositorId, config),
    makeCoin('cd-edge-emerald', 'emerald', 0.34, lip - 0.06, depositorId, config),
    makeCoin('cd-edge-bronze', 'bronze', 0.03, lip - 0.02, depositorId, config),
    // Flanking shelf coins for visual fullness
    makeCoin('cd-flank-l1', 'bronze', -1.05, 0.85, 'house', config),
    makeCoin('cd-flank-l2', 'silver', -1.32, 1.4, 'house', config),
    makeCoin('cd-flank-r1', 'bronze', 1.05, 0.88, 'house', config),
    makeCoin('cd-flank-r2', 'gold', 1.28, 1.44, 'house', config),
  ];

  return {
    boardVersion: 1,
    coins,
    collectedCoinIds: [],
    lastUpdatedAt: Date.now(),
    pitDisplayCoins: [],
  };
}

/** Builds a sparse upper-shelf board where dropping a coin yields 0 collected points */
function buildZeroScoreBoard(config: MachineGeometryConfig = DEFAULT_MACHINE_CONFIG): BoardState {
  const coins: CoinState[] = [
    makeCoin('zero-1', 'bronze', -1.15, -0.35, 'house', config),
    makeCoin('zero-2', 'silver', 1.15, -0.3, 'house', config),
    makeCoin('zero-3', 'bronze', -0.75, 0.1, 'house', config),
    makeCoin('zero-4', 'bronze', 0.78, 0.12, 'house', config),
  ];
  return {
    boardVersion: 1,
    coins,
    collectedCoinIds: [],
    lastUpdatedAt: Date.now(),
    pitDisplayCoins: [],
  };
}

/** Builds a rich mid-game board (38 coins shifted forward) for Spectator mid-game join */
function buildMidGameSpectatorBoard(
  config: MachineGeometryConfig = DEFAULT_MACHINE_CONFIG,
): BoardState {
  const base = BoardStateManager.createInitialBoard(config, 773412, DEMO_COIN_TYPES);
  const shifted = base.coins.slice(0, 38).map((c, idx) => ({
    ...c,
    position: {
      ...c.position,
      z: Math.min(config.shelfFrontLipZ - 0.14, c.position.z + 0.24),
    },
    depositedByPlayerId: idx % 3 === 0 ? 'trc-p1' : idx % 3 === 1 ? 'trc-p2' : 'house',
  }));
  return {
    ...base,
    boardVersion: 14,
    coins: shifted,
    lastUpdatedAt: Date.now(),
  };
}

export function createDefaultSpectator(
  spectatorId = 'trc-spec-broadcast-1',
  joinedMidGame = true,
): Spectator {
  return {
    spectatorId,
    displayName: 'TV Studio Viewer',
    joinedAt: Date.now(),
    joinedMidGame,
    isReadOnly: true,
    canDropCoins: false,
    canControlPusher: false,
    canSubmitScore: false,
  };
}

export function createSoloPlayers(difficulty: ComputerDifficulty): Player[] {
  const human: Player = {
    ...createDemoPlayers(1)[0],
    playerId: 'trc-human-1',
    displayName: 'Kael Vance',
    isComputer: false,
    orderIndex: 0,
    score: 0,
    totalCoinsCollected: 0,
    turnsCompleted: 0,
  };
  const cpu = createComputerOpponent(difficulty);
  return [human, cpu];
}

export const EXTENDED_FIXTURES: Record<ExtendedFixtureId, ExtendedFixtureDefinition> = {
  EXT_A: {
    id: 'EXT_A',
    letter: 'A',
    title: 'Human vs Computer',
    summary: 'Solo Normal match with alternating turns on the shared 3D coin-pusher board.',
    mode: 'solo',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 1,
    activePlayerIndex: 0,
    initialPusherPhase: 0.1,
    buildPlayers: () => createSoloPlayers('normal'),
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) =>
      BoardStateManager.createInitialBoard(cfg, 881001, DEMO_COIN_TYPES),
  },
  EXT_B: {
    id: 'EXT_B',
    letter: 'B',
    title: 'CPU Collects Human Coins',
    summary:
      'Computer opponent drops on a board banked with human-deposited edge coins and collects them.',
    mode: 'solo',
    difficulty: 'hard',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 1,
    initialPusherPhase: 0.22,
    buildPlayers: () => {
      const players = createSoloPlayers('hard');
      players[0].score = 12;
      players[0].turnsCompleted = 1;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) =>
      buildCrossDepositCascadeBoard('trc-human-1', cfg),
  },
  EXT_C: {
    id: 'EXT_C',
    letter: 'C',
    title: 'Human Collects CPU Coins',
    summary: 'Human player drops onto edge coins previously deposited by the Computer Opponent.',
    mode: 'solo',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 3,
    activePlayerIndex: 0,
    initialPusherPhase: 0.22,
    autoTriggerDrop: {
      dropPosition: 0.0,
      coinType: 'gold',
      seed: 90125,
    },
    buildPlayers: () => {
      const players = createSoloPlayers('normal');
      players[1].score = 16;
      players[1].turnsCompleted = 1;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) =>
      buildCrossDepositCascadeBoard('trc-cpu-normal', cfg),
  },
  EXT_D: {
    id: 'EXT_D',
    letter: 'D',
    title: 'Computer Scoring Zero',
    summary:
      'Computer drops on a sparse upper shelf, scores 0 pts, and its coin remains on the playfield.',
    mode: 'solo',
    difficulty: 'normal',
    dropsPerTurn: 1,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 1,
    initialPusherPhase: 0.05,
    buildPlayers: () => createSoloPlayers('normal'),
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildZeroScoreBoard(cfg),
  },
  EXT_E: {
    id: 'EXT_E',
    letter: 'E',
    title: 'Spectator Mid-Game Join',
    summary:
      'Read-only spectator tunes into an ongoing match (Turn 2/4, 38 coins active, live scores).',
    mode: 'spectator',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 1,
    initialPusherPhase: 0.35,
    spectator: createDefaultSpectator('trc-spec-midgame', true),
    buildPlayers: () => {
      const players = createDemoPlayers(2);
      players[0].score = 26;
      players[0].totalCoinsCollected = 5;
      players[0].turnsCompleted = 1;
      players[1].score = 15;
      players[1].totalCoinsCollected = 4;
      players[1].turnsCompleted = 1;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildMidGameSpectatorBoard(cfg),
  },
  EXT_F: {
    id: 'EXT_F',
    letter: 'F',
    title: 'Spectator Multi-Coin Pit Cascade',
    summary:
      'Spectator watches a live multi-coin cascade tumble over the edge into the collection pit.',
    mode: 'spectator',
    difficulty: 'hard',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 3,
    activePlayerIndex: 0,
    initialPusherPhase: 0.24,
    autoTriggerDrop: {
      dropPosition: 0.0,
      coinType: 'emerald',
      seed: 66021,
    },
    spectator: createDefaultSpectator('trc-spec-cascade', true),
    buildPlayers: () => {
      const players = createDemoPlayers(2);
      players[0].score = 30;
      players[1].score = 28;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildCrossDepositCascadeBoard('trc-p2', cfg),
  },
  EXT_G: {
    id: 'EXT_G',
    letter: 'G',
    title: 'Auto Broadcast Camera Director',
    summary:
      'Automatic TV Camera Director cuts dynamically across podium, drop board, shelf, pusher, and pit.',
    mode: 'spectator',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 0,
    initialPusherPhase: 0.18,
    autoTriggerDrop: {
      dropPosition: 0.12,
      coinType: 'gold',
      seed: 77112,
    },
    spectator: createDefaultSpectator('trc-spec-autodir', true),
    buildPlayers: () => {
      const players = createDemoPlayers(2);
      players[0].score = 18;
      players[1].score = 14;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildMidGameSpectatorBoard(cfg),
  },
  EXT_H: {
    id: 'EXT_H',
    letter: 'H',
    title: 'Manual Camera Selection',
    summary:
      'Spectator overrides the camera to Edge Approach and can restore Automatic Director at any time.',
    mode: 'spectator',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 0,
    initialPusherPhase: 0.25,
    forcedCameraShot: 'edge_approach',
    spectator: createDefaultSpectator('trc-spec-manualcam', true),
    buildPlayers: () => createDemoPlayers(2),
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildMidGameSpectatorBoard(cfg),
  },
  EXT_I: {
    id: 'EXT_I',
    letter: 'I',
    title: 'Spectator Read-Only Lock',
    summary: 'Verifies spectator has zero drop, buzzer, targeting, pusher, or score controls.',
    mode: 'spectator',
    difficulty: 'normal',
    dropsPerTurn: 2,
    maxTurns: 4,
    turnNumber: 2,
    activePlayerIndex: 1,
    initialPusherPhase: 0.3,
    spectator: createDefaultSpectator('trc-spec-readonly', true),
    buildPlayers: () => {
      const players = createDemoPlayers(2);
      players[0].score = 20;
      players[1].score = 22;
      return players;
    },
    buildBoard: (cfg = DEFAULT_MACHINE_CONFIG) => buildMidGameSpectatorBoard(cfg),
  },
};

export const EXTENDED_FIXTURE_ORDER: ExtendedFixtureId[] = [
  'EXT_A',
  'EXT_B',
  'EXT_C',
  'EXT_D',
  'EXT_E',
  'EXT_F',
  'EXT_G',
  'EXT_H',
  'EXT_I',
];
