import type { BoxerStance } from "@/lib/boxing/types";

export type StrikeArmRole = "lead" | "rear" | "both" | "none";

export interface BoxerFatigueState {
  leftArmFatigue: number; // 0..100 (100 = exhausted)
  rightArmFatigue: number; // 0..100
  legFatigue: number; // 0..100
  headDamage: number; // 0..100
  bodyDamage: number; // 0..100
}

export interface ArmPerformancePenalties {
  speedMultiplier: number;
  powerMultiplier: number;
  accuracyPenalty: number;
  guardRecoveryMult: number;
}

export function createInitialFatigueState(): BoxerFatigueState {
  return {
    leftArmFatigue: 0,
    rightArmFatigue: 0,
    legFatigue: 0,
    headDamage: 0,
    bodyDamage: 0,
  };
}

/**
 * Resolves physical arm ('left' | 'right') from stance & lead/rear strike role.
 * Orthodox: lead = left, rear = right. Southpaw: lead = right, rear = left.
 */
export function resolvePhysicalArm(
  stance: BoxerStance,
  strikeArm: StrikeArmRole,
): "left" | "right" | "both" | "none" {
  if (strikeArm === "both" || strikeArm === "none") return strikeArm;
  if (stance === "orthodox") {
    return strikeArm === "lead" ? "left" : "right";
  }
  return strikeArm === "lead" ? "right" : "left";
}

/**
 * Maps resolved animation states to the lead/rear role used by fatigue and
 * glove collision. Left/right state names mean lead/rear in orthodox stance;
 * resolvePhysicalArm() converts that role to the actual physical side.
 */
export function resolveStrikeArmRole(attackState: string): StrikeArmRole {
  if (
    attackState === "attack_jab" ||
    attackState === "attack_hook_left" ||
    attackState === "attack_uppercut_left" ||
    attackState === "attack_body_left" ||
    attackState === "attack_body_jab_long"
  ) return "lead";

  if (
    attackState === "attack_cross" ||
    attackState === "attack_hook_right" ||
    attackState === "attack_uppercut_right" ||
    attackState === "attack_uppercut_right_head" ||
    attackState === "attack_body_right" ||
    attackState === "attack_overhand"
  ) return "rear";

  return "both";
}

export function getArmFatigueForStrike(
  fatigue: BoxerFatigueState,
  stance: BoxerStance,
  strikeArm: StrikeArmRole,
): number {
  const phys = resolvePhysicalArm(stance, strikeArm);
  if (phys === "left") return fatigue.leftArmFatigue;
  if (phys === "right") return fatigue.rightArmFatigue;
  if (phys === "both") return (fatigue.leftArmFatigue + fatigue.rightArmFatigue) * 0.5;
  return 0;
}

/**
 * Non-linear arm fatigue + overall cardio degradation adapted from TRC Boxing engine design.
 * Keeps arm endurance distinct from overall cardio tank.
 */
export function computeArmPerformance(params: {
  fatigue: BoxerFatigueState;
  stance: BoxerStance;
  strikeArm: StrikeArmRole;
  staminaRatio: number; // 0..1
}): ArmPerformancePenalties {
  const armFatigue =
    getArmFatigueForStrike(params.fatigue, params.stance, params.strikeArm) / 100;
  const lowCardioPenalty =
    params.staminaRatio < 0.35 ? (0.35 - Math.max(0, params.staminaRatio)) / 0.35 : 0;

  const armBurn = Math.pow(Math.max(0, Math.min(1, armFatigue)), 1.35);

  return {
    speedMultiplier: Math.max(0.55, 1 - armBurn * 0.34 - lowCardioPenalty * 0.22),
    powerMultiplier: Math.max(0.45, 1 - armBurn * 0.42 - lowCardioPenalty * 0.26),
    accuracyPenalty: Math.min(0.4, armBurn * 0.24 + lowCardioPenalty * 0.16),
    guardRecoveryMult: Math.max(0.45, 1 - armBurn * 0.38 - lowCardioPenalty * 0.24),
  };
}

/**
 * Applies localized arm/leg fatigue compounding when throwing punches repeatedly.
 * Body damage increases exertion cost on every punch.
 */
export function applyPunchFatigue(params: {
  fatigue: BoxerFatigueState;
  stance: BoxerStance;
  strikeArm: StrikeArmRole;
  baseArmCost: number;
  baseLegCost?: number;
  armEnduranceAttr: number; // 1..100 (combinationFlow/rotationTorque proxy)
  legEnduranceAttr: number; // 1..100 (footwork/staminaCapacity proxy)
  isExplosive?: boolean;
}): { bodyTaxMultiplier: number } {
  const { fatigue } = params;
  const armRateMult = Math.max(0.55, 1.18 - (params.armEnduranceAttr / 100) * 0.58);
  const legRateMult = Math.max(0.55, 1.15 - (params.legEnduranceAttr / 100) * 0.52);
  const cost = params.baseArmCost * armRateMult * (params.isExplosive ? 1.15 : 1.0);
  const phys = resolvePhysicalArm(params.stance, params.strikeArm);

  if (phys === "left") {
    const compound = 1 + (fatigue.leftArmFatigue / 100) * 0.35;
    fatigue.leftArmFatigue = Math.min(100, fatigue.leftArmFatigue + cost * compound);
  } else if (phys === "right") {
    const compound = 1 + (fatigue.rightArmFatigue / 100) * 0.35;
    fatigue.rightArmFatigue = Math.min(100, fatigue.rightArmFatigue + cost * compound);
  } else if (phys === "both") {
    fatigue.leftArmFatigue = Math.min(100, fatigue.leftArmFatigue + cost * 0.65);
    fatigue.rightArmFatigue = Math.min(100, fatigue.rightArmFatigue + cost * 0.65);
  }

  if (params.baseLegCost && params.baseLegCost > 0) {
    fatigue.legFatigue = Math.min(100, fatigue.legFatigue + params.baseLegCost * legRateMult);
  }

  return {
    bodyTaxMultiplier: 1 + (fatigue.bodyDamage / 100) * 0.35,
  };
}

/** Smooth recovery between punches & amplified corner recovery between rounds. */
export function recoverFatigueTick(params: {
  fatigue: BoxerFatigueState;
  dtSec: number;
  recoveryAttr: number; // 1..100
  isIdle: boolean;
  isCornerBreak?: boolean;
}): void {
  const { fatigue } = params;
  const recScalar = 0.72 + (params.recoveryAttr / 100) * 0.6;
  const armRate = (params.isCornerBreak ? 18 : params.isIdle ? 4.8 : 1.6) * recScalar;
  const legRate = (params.isCornerBreak ? 16 : params.isIdle ? 3.5 : 0.8) * recScalar;

  fatigue.leftArmFatigue = Math.max(0, fatigue.leftArmFatigue - armRate * params.dtSec);
  fatigue.rightArmFatigue = Math.max(0, fatigue.rightArmFatigue - armRate * params.dtSec);
  fatigue.legFatigue = Math.max(0, fatigue.legFatigue - legRate * params.dtSec);

  if (params.isCornerBreak) {
    fatigue.headDamage = Math.max(0, fatigue.headDamage - 4.5 * recScalar * params.dtSec);
    fatigue.bodyDamage = Math.max(0, fatigue.bodyDamage - 3.0 * recScalar * params.dtSec);
  }
}
