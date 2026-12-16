/**
 * Penalty Clash — TRC Quiz-Driven Nine-Zone Penalty Shootout Engine & Renderer Bridge.
 *
 * Integration spike adapting 9-zone goal geometry, virtual canvas coordinates, and
 * keeper/ball animation cue structures from:
 *   CarlosSardo/padishooter89 (MIT License)
 *   Commit: a059b048843311b758cff2e732ec64b9f4b53e20 (js/game.js)
 *   Owner-authorised reuse scope per TRC engineering mission directive (Section 6.D).
 *
 * Key TRC rules enforced (replacing PaDi Shooter 89's random miss / adjacent save rules):
 * 1. Quiz performance assigns shooter and goalkeeper roles:
 *    - Both correct -> fastest elapsedMs shoots.
 *    - One correct -> correct shoots.
 *    - Both wrong -> NO penalty taken; next question is presented.
 * 2. Hidden simultaneous selection over a 3x3 goal grid (zones 0..8, center = 4).
 * 3. Strictly on-target inside goalposts (NO wide or over-bar misses).
 * 4. Same zone (including center shot 4 vs center hold 4) => SAVE.
 * 5. Different zone (including center shot 4 vs keeper move away !== 4) => GOAL.
 */

import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import { deriveDeterministicInt } from "./rng";

export const GOAL_GRID = {
  cols: 3,
  rows: 3,
  centerZone: 4,
} as const;

export type PenaltyZone = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

/**
 * Virtual 800x600 stage constants matching `CarlosSardo/padishooter89` `js/game.js:263-294`
 * so the 2D Canvas/WebGL renderer can directly reuse PaDi Shooter 89's perspective pitch & goal.
 */
export const PADI_SHOOTER_89_STAGE = {
  VW: 800,
  VH: 600,
  GOAL: { x: 250, y: 170, w: 300, h: 82 },
  SPOT: { x: 400, y: 478 },
  KEEPER_HOME: { x: 400, y: 238 }, // GOAL.y + GOAL.h - 14
  ZONE_COLS: 3,
  ZONE_ROWS: 3,
} as const;

export function isValidPenaltyZone(zone: number): zone is PenaltyZone {
  return Number.isInteger(zone) && zone >= 0 && zone <= 8;
}

export function padiZoneRect(zone: PenaltyZone): {
  x: number;
  y: number;
  w: number;
  h: number;
  col: number;
  row: number;
} {
  const { GOAL, ZONE_COLS, ZONE_ROWS } = PADI_SHOOTER_89_STAGE;
  const col = zone % ZONE_COLS;
  const row = Math.floor(zone / ZONE_COLS);
  const w = GOAL.w / ZONE_COLS;
  const h = GOAL.h / ZONE_ROWS;
  return {
    x: GOAL.x + col * w,
    y: GOAL.y + row * h,
    w,
    h,
    col,
    row,
  };
}

export function padiZoneCenter(zone: PenaltyZone): { x: number; y: number } {
  const r = padiZoneRect(zone);
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
}

export interface QuizPerformanceInput {
  userId: string;
  isCorrect: boolean;
  elapsedMs: number;
}

export type RoleAssignmentResult =
  | {
      status: "no_penalty";
      nextAction: "present_next_question";
      reason: "both_wrong";
    }
  | {
      status: "roles_assigned";
      shooterId: string;
      keeperId: string;
      reason:
        | "single_correct_shoots"
        | "both_correct_fastest_shoots"
        | "both_correct_exact_tie_break";
    };

/**
 * LEGACY (Quiz-coupled). Determine Penalty Clash shooter/keeper roles from a quiz round.
 * Penalty Clash is now an independent product (`src/lib/penalty-clash`, `/penalty-clash`): roles come from the
 * shootout seating, never from a quiz. Nothing in the live product path calls this; it is retained only so legacy
 * tests and previously stored matches keep loading.diff --git a/src/lib/layout/world-config.ts b/src/lib/layout/world-config.ts
 */
export function assignPenaltyRolesFromQuiz(input: {
  playerA: QuizPerformanceInput;
  playerB: QuizPerformanceInput;
  seed?: string;
  round?: number;
}): RoleAssignmentResult {
  const { playerA, playerB } = input;
  if (!playerA.isCorrect && !playerB.isCorrect) {
    return {
      status: "no_penalty",
      nextAction: "present_next_question",
      reason: "both_wrong",
    };
  }
  if (playerA.isCorrect && !playerB.isCorrect) {
    return {
      status: "roles_assigned",
      shooterId: playerA.userId,
      keeperId: playerB.userId,
      reason: "single_correct_shoots",
    };
  }
  if (!playerA.isCorrect && playerB.isCorrect) {
    return {
      status: "roles_assigned",
      shooterId: playerB.userId,
      keeperId: playerA.userId,
      reason: "single_correct_shoots",
    };
  }

  // Both correct -> fastest correct contestant shoots.
  if (playerA.elapsedMs < playerB.elapsedMs) {
    return {
      status: "roles_assigned",
      shooterId: playerA.userId,
      keeperId: playerB.userId,
      reason: "both_correct_fastest_shoots",
    };
  }
  if (playerB.elapsedMs < playerA.elapsedMs) {
    return {
      status: "roles_assigned",
      shooterId: playerB.userId,
      keeperId: playerA.userId,
      reason: "both_correct_fastest_shoots",
    };
  }

  const pickA =
    deriveDeterministicInt(
      input.seed ?? "trc-penalty-tiebreak",
      "tiebreak",
      input.round ?? 0,
      2
    ) === 0;
  return {
    status: "roles_assigned",
    shooterId: pickA ? playerA.userId : playerB.userId,
    keeperId: pickA ? playerB.userId : playerA.userId,
    reason: "both_correct_exact_tie_break",
  };
}

export type PenaltyShotOutcome = "goal" | "save";

/**
 * Pure authoritative TRC Penalty Clash shot resolution.
 * - All shots are within the goalposts (no wide or over-bar misses).
 * - Equal zone (including center 4 vs center 4) -> save.
 * - Different zone (including center 4 vs keeper moving away !== 4) -> goal.
 */
export function resolvePenaltyShot(input: {
  shooterZone: PenaltyZone;
  keeperZone: PenaltyZone;
}): {
  outcome: PenaltyShotOutcome;
  shooterZone: PenaltyZone;
  keeperZone: PenaltyZone;
  isCenterShot: boolean;
  keeperHeldCenter: boolean;
} {
  if (!isValidPenaltyZone(input.shooterZone)) {
    throw new Error(`Invalid shooterZone: ${input.shooterZone}`);
  }
  if (!isValidPenaltyZone(input.keeperZone)) {
    throw new Error(`Invalid keeperZone: ${input.keeperZone}`);
  }

  const isCenterShot = input.shooterZone === GOAL_GRID.centerZone;
  const keeperHeldCenter = input.keeperZone === GOAL_GRID.centerZone;
  const outcome: PenaltyShotOutcome =
    input.shooterZone === input.keeperZone ? "save" : "goal";

  return {
    outcome,
    shooterZone: input.shooterZone,
    keeperZone: input.keeperZone,
    isCenterShot,
    keeperHeldCenter,
  };
}

export interface PenaltyRoundState {
  matchId: string;
  tournamentId?: string;
  round: number;
  shooterId: string;
  keeperId: string;
  shooterZone: PenaltyZone | null;
  keeperZone: PenaltyZone | null;
  revealed: boolean;
  outcome: PenaltyShotOutcome | null;
}

export function createPenaltyRound(input: {
  matchId: string;
  tournamentId?: string;
  round: number;
  shooterId: string;
  keeperId: string;
}): PenaltyRoundState {
  return {
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    round: input.round,
    shooterId: input.shooterId,
    keeperId: input.keeperId,
    shooterZone: null,
    keeperZone: null,
    revealed: false,
    outcome: null,
  };
}

export function lockPenaltyChoice(
  state: PenaltyRoundState,
  actorUserId: string,
  zone: PenaltyZone
): PenaltyRoundState {
  if (!isValidPenaltyZone(zone)) {
    throw new Error("Zone must be an integer between 0 and 8");
  }
  if (state.revealed) {
    throw new Error("Penalty round already resolved");
  }
  if (actorUserId === state.shooterId) {
    if (state.shooterZone !== null) return state; // Idempotent lock
    return { ...state, shooterZone: zone };
  }
  if (actorUserId === state.keeperId) {
    if (state.keeperZone !== null) return state; // Idempotent lock
    return { ...state, keeperZone: zone };
  }
  throw new Error("Actor is not a participant in this penalty round");
}

export function resolvePenaltyRound(
  state: PenaltyRoundState,
  opts: {
    seqStart: number;
    occurredAtMs: number;
    broadcastDelayMs?: number;
    lowDataMode?: boolean;
  }
): {
  nextState: PenaltyRoundState;
  events: ArenaEventEnvelope[];
  rendererCue: PadiRendererCue;
} {
  if (state.revealed) {
    throw new Error("Penalty round already revealed");
  }
  // Timeout defaults: keeper holds center (4) if no dive chosen; shooter shoots center (4)
  const shooterZone = state.shooterZone ?? GOAL_GRID.centerZone;
  const keeperZone = state.keeperZone ?? GOAL_GRID.centerZone;
  const resolution = resolvePenaltyShot({ shooterZone, keeperZone });

  const nextState: PenaltyRoundState = {
    ...state,
    shooterZone,
    keeperZone,
    revealed: true,
    outcome: resolution.outcome,
  };

  const rendererCue = toPadiShooterRendererCue(
    resolution,
    Boolean(opts.lowDataMode)
  );

  const lockEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "penalty_clash",
    type: "penalty.choices_locked",
    seq: opts.seqStart,
    occurredAtMs: opts.occurredAtMs,
    broadcastDelayMs: opts.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:r${state.round}:locked`,
    payload: {
      round: state.round,
      shooterId: state.shooterId,
      keeperId: state.keeperId,
      shooterZone,
      keeperZone,
      revealed: true,
    },
  });

  const outcomeEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "penalty_clash",
    type: resolution.outcome === "goal" ? "goal.scored" : "shot.saved",
    seq: opts.seqStart + 1,
    occurredAtMs: opts.occurredAtMs + 50,
    broadcastDelayMs: opts.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:r${state.round}:outcome`,
    payload: {
      round: state.round,
      shooterId: state.shooterId,
      keeperId: state.keeperId,
      shooterZone,
      keeperZone,
      outcome: resolution.outcome,
      revealed: true,
    },
    ...(opts.lowDataMode
      ? {}
      : {
          visualHints: {
            animationPreset:
              resolution.outcome === "goal" ? "padi-goal" : "padi-save",
            soundCue: resolution.outcome === "goal" ? "goal" : "save",
            confettiBurst: rendererCue.confettiBurst,
            cameraShake: rendererCue.cameraShake,
          },
        }),
  });

  return {
    nextState,
    events: [lockEvt, outcomeEvt],
    rendererCue,
  };
}

export interface PadiRendererCue {
  stage: typeof PADI_SHOOTER_89_STAGE;
  shooterZone: PenaltyZone;
  keeperZone: PenaltyZone;
  outcome: PenaltyShotOutcome;
  ballFrom: { x: number; y: number };
  ballTo: { x: number; y: number };
  keeperTo: { x: number; y: number; dive: number; lean: number };
  confettiBurst: boolean;
  netBurstParticles: number;
  cameraShake: boolean;
  soundCue: "goal" | "save" | null;
}

/**
 * Convert authoritative shot resolution into PaDi Shooter 89 canvas animation cues
 * (matching `computeBallTarget` and keeper interpolation in `padishooter89/js/game.js:615-680`),
 * stripping particles/shake/audio in `lowDataMode`.
 */
export function toPadiShooterRendererCue(
  resolution: {
    outcome: PenaltyShotOutcome;
    shooterZone: PenaltyZone;
    keeperZone: PenaltyZone;
  },
  lowDataMode = false
): PadiRendererCue {
  const { GOAL, SPOT, KEEPER_HOME } = PADI_SHOOTER_89_STAGE;
  const sc = padiZoneCenter(resolution.shooterZone);
  const kc = padiZoneCenter(resolution.keeperZone);

  const ballTo =
    resolution.outcome === "save"
      ? { x: (sc.x + kc.x) / 2, y: (sc.y + kc.y) / 2 }
      : sc;

  const dive = (kc.x - KEEPER_HOME.x) / (GOAL.w / 2);
  const keeperTo = {
    x: kc.x,
    y: KEEPER_HOME.y + (kc.y - GOAL.y - GOAL.h) * 0.3,
    dive,
    lean: dive * 0.5,
  };

  return {
    stage: PADI_SHOOTER_89_STAGE,
    shooterZone: resolution.shooterZone,
    keeperZone: resolution.keeperZone,
    outcome: resolution.outcome,
    ballFrom: { ...SPOT },
    ballTo,
    keeperTo,
    confettiBurst: !lowDataMode && resolution.outcome === "goal",
    netBurstParticles: lowDataMode ? 0 : resolution.outcome === "goal" ? 22 : 0,
    cameraShake: !lowDataMode && resolution.outcome === "goal",
    soundCue: lowDataMode ? null : resolution.outcome,
  };
}
