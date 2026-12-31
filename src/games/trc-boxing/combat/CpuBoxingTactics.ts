import type { FightingStyle } from "@/lib/boxing/types";
import type { UpperBodyZone } from "./TargetingAssist";

export type CpuPunchAction =
  | "jab"
  | "cross"
  | "hook_left"
  | "hook_right"
  | "uppercut_left"
  | "uppercut_right"
  | "body_hook_left"
  | "body_hook_right";

export type CpuDefenseAction = "slip_left" | "slip_right" | "bob_weave" | "lean_back";

const ATTACK_PATTERNS: Record<FightingStyle, readonly CpuPunchAction[]> = {
  // Each six-punch combination deliberately alternates lead/rear opportunities.
  // Stance conversion happens later, so these patterns stay balanced for orthodox
  // and southpaw opponents alike.
  out_boxer: ["jab", "cross", "hook_left", "cross", "jab", "hook_right"],
  slugger: ["cross", "hook_left", "uppercut_right", "jab", "hook_right", "body_hook_left"],
  swarmer: ["body_hook_left", "hook_right", "body_hook_right", "hook_left", "jab", "cross"],
  counter_puncher: ["jab", "cross", "hook_right", "uppercut_left", "hook_left", "body_hook_right"],
  boxer_puncher: ["jab", "cross", "hook_left", "hook_right", "uppercut_right", "body_hook_left"],
};

const TARGET_ZONES: readonly UpperBodyZone[] = [
  "face_left",
  "face_right",
  "ribs_left",
  "solar_plexus",
  "ribs_right",
];

/**
 * Selects an exposed target deterministically. A held high guard covers both face
 * zones; a body guard covers only the exact zones represented by the guard state.
 */
export function chooseCpuTargetZone(
  playerGuardZones: readonly UpperBodyZone[],
  playerHeadGuardHeld: boolean,
  sequence: number,
): UpperBodyZone {
  const exposed = TARGET_ZONES.filter((zone) => {
    if (playerHeadGuardHeld && zone.startsWith("face")) return false;
    return !playerGuardZones.includes(zone);
  });
  const candidates = exposed.length > 0 ? exposed : TARGET_ZONES;
  return candidates[Math.abs(sequence) % candidates.length];
}

function asBodyPunch(action: CpuPunchAction, sequence: number): CpuPunchAction {
  if (action === "body_hook_left" || action === "body_hook_right") return action;
  if (action === "cross" || action === "hook_right" || action === "uppercut_right") {
    return "body_hook_right";
  }
  if (action === "jab" || action === "hook_left" || action === "uppercut_left") {
    return "body_hook_left";
  }
  return sequence % 2 === 0 ? "body_hook_left" : "body_hook_right";
}

function asHeadPunch(action: CpuPunchAction, sequence: number): CpuPunchAction {
  if (action === "body_hook_left") return sequence % 2 === 0 ? "hook_left" : "jab";
  if (action === "body_hook_right") return sequence % 2 === 0 ? "hook_right" : "cross";
  return action;
}

/**
 * Preferred fighting distance by style, calibrated to the reach of the actual
 * imported glove animations rather than fighter-root spacing alone. Pressure
 * styles close into hook/body range; out-boxers retain a little more room for
 * their longer straight punches.
 */
const CPU_PREFERRED_DISTANCE: Readonly<Record<FightingStyle, number>> = {
  out_boxer: 1.18,
  slugger: 0.84,
  swarmer: 0.84,
  counter_puncher: 1.02,
  boxer_puncher: 0.96,
};

export function getCpuPreferredDistance(style: FightingStyle): number {
  return CPU_PREFERRED_DISTANCE[style];
}

export type CpuFootworkIntent = "escape_rope" | "pressure" | "advance" | "retreat" | "circle";

export interface FootworkPressureContext {
  /** Seconds since this fighter absorbed a heavy/counter hit; omit when there was none. */
  selfHeavyHitAgeSec?: number;
  /** Seconds since this fighter landed a heavy/counter hit on their opponent. */
  opponentHeavyHitAgeSec?: number;
  /** Opponent health, used to sustain intelligent pressure on a badly hurt rival. */
  opponentHp?: number;
}

/**
 * Shared assisted-footwork planner for both corners. It reacts to recent heavy
 * contact before falling back to range control: hurt fighters angle out, while
 * the fighter who rocked them closes distance instead of admiring the punch.
 */
export function chooseCpuFootworkIntent(
  position: { x: number; z: number },
  distance: number,
  preferredDistance: number,
  edgeMargin = 1.92,
  pressure: FootworkPressureContext = {},
): CpuFootworkIntent {
  if (Math.abs(position.x) > edgeMargin || Math.abs(position.z) > edgeMargin) {
    return "escape_rope";
  }

  const selfHitAge = pressure.selfHeavyHitAgeSec ?? Number.POSITIVE_INFINITY;
  const opponentHitAge = pressure.opponentHeavyHitAgeSec ?? Number.POSITIVE_INFINITY;
  const selfWasRecentlyRocked = selfHitAge >= 0 && selfHitAge <= 1.45;
  const opponentWasRecentlyRocked = opponentHitAge >= 0 && opponentHitAge <= 1.45;

  // When both corners have landed heavy contact, react to the more recent event.
  if (selfWasRecentlyRocked && (!opponentWasRecentlyRocked || selfHitAge <= opponentHitAge)) {
    return "retreat";
  }
  if (opponentWasRecentlyRocked) return "pressure";

  // Do not let a badly hurt opponent reset the exchange with a slow circle.
  if (pressure.opponentHp !== undefined && pressure.opponentHp <= 24 &&
      distance > preferredDistance + 0.02) {
    return "pressure";
  }

  if (distance > preferredDistance + 0.1) return "advance";
  if (distance < preferredDistance - 0.16) return "retreat";
  return "circle";
}

/** A repeatable style-specific combination pattern that uses both lead and rear hands. */
export function chooseCpuAttack(
  style: FightingStyle,
  sequence: number,
  targetZone: UpperBodyZone,
  stamina: number,
): CpuPunchAction {
  const pattern = ATTACK_PATTERNS[style];
  const safeSequence = Math.abs(sequence);
  let action = pattern[safeSequence % pattern.length];

  // A tired CPU preserves energy with straight punches instead of repeatedly
  // attempting expensive hooks and uppercuts.
  if (stamina < 28 && action !== "jab" && action !== "cross") {
    action = safeSequence % 2 === 0 ? "jab" : "cross";
  }

  return targetZone.startsWith("ribs") || targetZone === "solar_plexus"
    ? asBodyPunch(action, safeSequence)
    : asHeadPunch(action, safeSequence);
}

/**
 * Defensive decisions are based on the actual incoming animation and boxer
 * attributes, not a random chance. Strong counter-punchers evade more often;
 * tired or less mobile fighters protect the threatened zone.
 */
export function chooseCpuDefense(
  style: FightingStyle,
  incomingAttackState: string,
  stamina: number,
  evasionSlip: number,
  sequence: number,
  guard: number = 100,
): CpuDefenseAction | "guard" {
  const evadeThreshold =
    style === "counter_puncher" ? 48 :
    style === "out_boxer" ? 58 :
    style === "swarmer" ? 64 :
    style === "boxer_puncher" ? 68 : 76;

  const evadeCadence =
    style === "counter_puncher" ? 3 :
    style === "out_boxer" ? 3 :
    style === "swarmer" ? 4 : 5;
  const guardIsDepleted = guard < 16;
  const shouldEvade =
    (stamina >= 23 &&
      evasionSlip >= evadeThreshold &&
      Math.abs(sequence) % evadeCadence !== evadeCadence - 1) ||
    (guardIsDepleted && stamina >= 10);

  if (!shouldEvade) return "guard";

  if (incomingAttackState.includes("hook") || incomingAttackState.includes("overhand")) {
    return Math.abs(sequence) % 2 === 0 ? "bob_weave" : "lean_back";
  }
  if (incomingAttackState.includes("body")) {
    return Math.abs(sequence) % 2 === 0 ? "slip_left" : "slip_right";
  }
  return Math.abs(sequence) % 2 === 0 ? "slip_right" : "slip_left";
}
