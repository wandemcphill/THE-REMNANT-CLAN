import type {
  AuthoritativeSimulationResult,
  BoardState,
  CoinState,
  ComputerDifficulty,
  ComputerOpponent,
  DropControlMode,
  MachineGeometryConfig,
  Player,
  PusherConfig,
  PusherState,
  TrajectoryConfig,
} from './types';
import { DeterministicSimulationController } from './engine/DeterministicSimulationController';
import {
  DEFAULT_MACHINE_CONFIG,
  DEFAULT_PUSHER_CONFIG,
  DEFAULT_TRAJECTORY_CONFIG,
} from './engine/config';

export interface ComputerDecisionInput {
  boardState: BoardState;
  pusherState: PusherState;
  pusherConfig?: PusherConfig;
  machineConfig?: MachineGeometryConfig;
  trajectoryConfig?: TrajectoryConfig;
  coinToDrop: CoinState;
  difficulty: ComputerDifficulty;
  dropControlMode: DropControlMode;
  fixedSlotCount?: number;
  /** All players in match so AI can evaluate score gap */
  players: Player[];
  computerPlayerId: string;
  /** Deterministic decision seed so tests & replays are reproducible */
  decisionSeed: number;
  /** Recent pusher movement history (normalized Z samples) */
  previousPusherZs?: number[];
}

export interface ComputerDecisionResult {
  /** Normalized drop coordinate in [-1, 1] */
  selectedDropPosition: number;
  /** Optional discrete slot index when dropControlMode === 'fixed_slots' */
  slotIndex?: number;
  /** Human-readable telemetry summary of what the AI analyzed */
  reasoning: string;
  /** Internal heuristic score for the chosen lane */
  confidence: number;
  /** Analyzed board summary */
  metrics: {
    edgeValuableCoins: number;
    targetLaneX: number;
    congestionScore: number;
    scoreDelta: number;
    pusherAdvancing: boolean;
  };
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Factory for branded TRC Arena Computer Opponent profiles.
 * Development/local default roster — production hosts can supply custom ComputerOpponent objects.
 */
export function createComputerOpponent(difficulty: ComputerDifficulty): ComputerOpponent {
  if (difficulty === 'easy') {
    return {
      playerId: 'trc-cpu-easy',
      displayName: 'ARIA-7',
      initials: 'A7',
      accentColor: '#38BDF8',
      orderIndex: 1,
      score: 0,
      totalCoinsCollected: 0,
      turnsCompleted: 0,
      isComputer: true,
      difficulty: 'easy',
      thinkingDurationMs: 1150,
      tagline: 'Casual arcade challenger',
    };
  }
  if (difficulty === 'hard') {
    return {
      playerId: 'trc-cpu-hard',
      displayName: 'VANGUARD-X',
      initials: 'VX',
      accentColor: '#F59E0B',
      orderIndex: 1,
      score: 0,
      totalCoinsCollected: 0,
      turnsCompleted: 0,
      isComputer: true,
      difficulty: 'hard',
      thinkingDurationMs: 1550,
      tagline: 'Precision cascade tactician',
    };
  }
  return {
    playerId: 'trc-cpu-normal',
    displayName: 'NEXUS-9',
    initials: 'N9',
    accentColor: '#10B981',
    orderIndex: 1,
    score: 0,
    totalCoinsCollected: 0,
    turnsCompleted: 0,
    isComputer: true,
    difficulty: 'normal',
    thinkingDurationMs: 1350,
    tagline: 'Balanced studio strategist',
  };
}

/**
 * Pure, separable Computer Opponent decision engine.
 * NEVER mutates board state, NEVER alters coin values, and NEVER awards points.
 * Outputs only a legal normalized drop coordinate (-1..+1) to submit through the
 * exact same drop mechanism and authoritative simulation used by human players.
 */
export function evaluateBoardForComputer(input: ComputerDecisionInput): ComputerDecisionResult {
  const machine = input.machineConfig ?? DEFAULT_MACHINE_CONFIG;
  const pusherCfg = input.pusherConfig ?? DEFAULT_PUSHER_CONFIG;
  const trajCfg = input.trajectoryConfig ?? DEFAULT_TRAJECTORY_CONFIG;
  const rand = createMulberry32(input.decisionSeed);

  const coins = input.boardState.coins;
  const shelfWidth = machine.shelfHalfWidth;
  const frontLipZ = machine.shelfFrontLipZ;
  const railHalf = machine.dropRailHalfWidth;

  // Score differential analysis (trailing => more aggressive edge targeting)
  const cpu = input.players.find((p) => p.playerId === input.computerPlayerId);
  const opponentMax = input.players
    .filter((p) => p.playerId !== input.computerPlayerId)
    .reduce((max, p) => Math.max(max, p.score), 0);
  const scoreDelta = (cpu?.score ?? 0) - opponentMax;
  const aggressionBoost = scoreDelta < 0 ? 1.25 : 1.0;

  // Analyze pusher trend from current state + previous samples
  const prevZs = input.previousPusherZs ?? [];
  const pusherAdvancing =
    input.pusherState.direction === 'forward' ||
    (prevZs.length >= 2 && prevZs[prevZs.length - 1] > prevZs[prevZs.length - 2]);

  // Build candidate drop positions (respecting fixed slots if configured)
  const candidates: Array<{ norm: number; slotIndex?: number }> = [];
  if (input.dropControlMode === 'fixed_slots') {
    const count = Math.max(2, input.fixedSlotCount ?? machine.fixedDropSlots);
    for (let i = 0; i < count; i++) {
      const norm = count <= 1 ? 0 : -1 + (2 * i) / (count - 1);
      candidates.push({ norm, slotIndex: i });
    }
  } else {
    const sampleCount = input.difficulty === 'hard' ? 11 : 9;
    for (let i = 0; i < sampleCount; i++) {
      const norm = -0.88 + (1.76 * i) / (sampleCount - 1);
      candidates.push({ norm });
    }
  }

  let edgeValuableCoins = 0;
  for (const c of coins) {
    if (c.position.z > frontLipZ - 0.55 && c.pointValue >= 5) {
      edgeValuableCoins++;
    }
  }

  // Evaluate each candidate column using physical board heuristics
  const scored = candidates.map((cand) => {
    const laneX = cand.norm * railHalf;
    let edgeOpportunity = 0;
    let highValuePotential = 0;
    let congestion = 0;
    let chainBridge = 0;

    for (const coin of coins) {
      const dx = Math.abs(coin.position.x - laneX);
      if (dx > 0.72) continue;

      const lateralWeight = Math.max(0, 1 - dx / 0.72);
      const distToEdge = Math.max(0.02, frontLipZ - coin.position.z);
      const edgeProximity = Math.max(0, 1 - distToEdge / 1.45);

      // Coins right near the lip with high denomination are prime targets
      if (distToEdge < 0.48) {
        edgeOpportunity += lateralWeight * (coin.pointValue * 1.4 + 3.0) * (1.2 - distToEdge);
      }

      highValuePotential += lateralWeight * coin.pointValue * (0.35 + edgeProximity * 0.9);

      // Mid-shelf coins bridge force from the back pusher to the front lip
      if (coin.position.z > -0.45 && coin.position.z < frontLipZ - 0.32) {
        chainBridge += lateralWeight * 1.6;
      }

      // Overly crowded back-row stacks can jam unless pushed forward
      if (coin.position.z < -0.15) {
        congestion += lateralWeight * 1.25;
      }
    }

    // Pusher phase bonus: advancing stroke rewards central/loaded chain columns
    const pusherBonus = pusherAdvancing ? chainBridge * 0.85 : chainBridge * 0.45;
    // Slight preference away from extreme wall gutters unless high value sits there
    const wallPenalty = Math.abs(cand.norm) > 0.82 ? 1.8 : 0;

    let totalScore =
      edgeOpportunity * 1.55 * aggressionBoost +
      highValuePotential * 0.65 +
      pusherBonus -
      congestion * 0.35 -
      wallPenalty;

    return {
      ...cand,
      laneX,
      heuristicScore: totalScore,
      congestion,
      edgeOpportunity,
      projectedPoints: 0,
    };
  });

  // HARD difficulty: refine top 4 heuristic lanes with bounded deterministic physics lookahead
  // (using the real simulator — never modifying rules or guaranteeing non-zero if board is sparse)
  if (input.difficulty === 'hard' && coins.length > 0) {
    const topLanes = [...scored]
      .sort((a, b) => b.heuristicScore - a.heuristicScore)
      .slice(0, 4);

    for (const lane of topLanes) {
      const lookahead: AuthoritativeSimulationResult = DeterministicSimulationController.simulateDrop({
        simulationId: `ai-eval-${lane.norm.toFixed(2)}`,
        dropId: `ai-probe`,
        simulationSeed: (input.decisionSeed ^ Math.round((lane.norm + 2) * 1000)) >>> 0,
        dropPosition: lane.norm,
        playerId: input.computerPlayerId,
        coinToDrop: input.coinToDrop,
        boardState: input.boardState,
        pusherState: { ...input.pusherState, isRunning: true },
        pusherConfig: pusherCfg,
        machineConfig: machine,
        trajectoryConfig: trajCfg,
      });
      lane.projectedPoints = lookahead.pointsEarned;
      // Blend real cascade yield with edge setup value
      lane.heuristicScore += lookahead.pointsEarned * 4.5 + lookahead.collectedCoins.length * 3.0;
    }
  }

  scored.sort((a, b) => b.heuristicScore - a.heuristicScore);

  let chosen = scored[0] ?? {
    norm: 0,
    slotIndex: undefined,
    laneX: 0,
    heuristicScore: 0,
    congestion: 0,
    edgeOpportunity: 0,
    projectedPoints: 0,
  };

  // Difficulty calibration:
  // - Hard: selects optimal lane with tiny natural timing variance (±0.015 in moving mode)
  // - Normal: picks best or 2nd-best heuristic lane with modest human-like timing jitter (±0.09)
  // - Easy: intentionally less accurate — picks among lower-ranked/random lanes with wider jitter (±0.28)
  let finalNorm = chosen.norm;
  let finalSlotIndex = chosen.slotIndex;
  let reasoning = '';

  if (input.difficulty === 'easy') {
    const poolEnd = Math.min(scored.length, 6);
    const pickIdx = Math.min(scored.length - 1, Math.floor(rand() * poolEnd));
    chosen = scored[pickIdx] ?? chosen;
    if (input.dropControlMode === 'fixed_slots') {
      finalNorm = chosen.norm;
      finalSlotIndex = chosen.slotIndex;
    } else {
      const jitter = (rand() - 0.5) * 0.56;
      finalNorm = Math.max(-0.92, Math.min(0.92, chosen.norm + jitter));
    }
    reasoning = `Rookie aim near x=${(finalNorm * shelfWidth).toFixed(2)}m (loose timing)`;
  } else if (input.difficulty === 'normal') {
    if (scored.length >= 2 && rand() < 0.3) {
      chosen = scored[1];
    }
    if (input.dropControlMode === 'fixed_slots') {
      finalNorm = chosen.norm;
      finalSlotIndex = chosen.slotIndex;
    } else {
      const jitter = (rand() - 0.5) * 0.16;
      finalNorm = Math.max(-0.92, Math.min(0.92, chosen.norm + jitter));
    }
    reasoning =
      chosen.edgeOpportunity > 4
        ? `Targeting edge coin cluster at x=${chosen.laneX.toFixed(2)}m`
        : `Building shelf pressure along lane x=${chosen.laneX.toFixed(2)}m`;
  } else {
    if (input.dropControlMode === 'fixed_slots') {
      finalNorm = chosen.norm;
      finalSlotIndex = chosen.slotIndex;
    } else {
      const microJitter = (rand() - 0.5) * 0.03;
      finalNorm = Math.max(-0.92, Math.min(0.92, chosen.norm + microJitter));
    }
    reasoning =
      chosen.projectedPoints > 0
        ? `High-value cascade corridor identified at x=${chosen.laneX.toFixed(2)}m`
        : `Setting up front-lip chain push at x=${chosen.laneX.toFixed(2)}m`;
  }

  return {
    selectedDropPosition: Number(finalNorm.toFixed(4)),
    slotIndex: finalSlotIndex,
    reasoning,
    confidence: Math.max(0.15, Math.min(0.99, 0.45 + Math.tanh(chosen.heuristicScore / 35) * 0.5)),
    metrics: {
      edgeValuableCoins,
      targetLaneX: Number((finalNorm * railHalf).toFixed(3)),
      congestionScore: Number(chosen.congestion.toFixed(2)),
      scoreDelta,
      pusherAdvancing,
    },
  };
}

/**
 * Separable DropZoneComputerOpponent controller wrapper for easy Cursor backend replacement.
 */
export class DropZoneComputerOpponent {
  public readonly profile: ComputerOpponent;
  private readonly pusherHistory: number[] = [];

  constructor(profileOrDifficulty: ComputerOpponent | ComputerDifficulty = 'normal') {
    this.profile =
      typeof profileOrDifficulty === 'string'
        ? createComputerOpponent(profileOrDifficulty)
        : { ...profileOrDifficulty, isComputer: true };
  }

  public recordPusherPosition(zPos: number): void {
    this.pusherHistory.push(zPos);
    if (this.pusherHistory.length > 16) {
      this.pusherHistory.shift();
    }
  }

  public decideDrop(
    params: Omit<ComputerDecisionInput, 'difficulty' | 'computerPlayerId' | 'previousPusherZs'>,
  ): ComputerDecisionResult {
    const decision = evaluateBoardForComputer({
      ...params,
      difficulty: this.profile.difficulty,
      computerPlayerId: this.profile.playerId,
      previousPusherZs: this.pusherHistory,
    });
    this.profile.lastDecisionReason = decision.reasoning;
    return decision;
  }
}
