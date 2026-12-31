import type { TechniqueDefinition } from "@/lib/boxing/rules";

export type UpperBodyZone =
  | "face_left"
  | "face_right"
  | "ribs_left"
  | "ribs_right"
  | "solar_plexus";

export type TargetedBasicPunchAction =
  | "jab"
  | "cross"
  | "body_hook_left"
  | "body_hook_right";

/** A manual punch whose selected hand/animation should remain intact when aimed low. */
export type TargetedPunchAction =
  | "jab"
  | "cross"
  | "hook_left"
  | "hook_right"
  | "uppercut_left"
  | "uppercut_right";

/**
 * Retarget straight punches and hooks onto the matching body animation.
 * The left uppercut source is chin-authored, so BODY mode uses a lead-hand
 * body rip instead. The imported right uppercut take is body-authored already.
 */
export function resolveBodyTargetPunchState<TState extends string>(
  action: TargetedPunchAction,
  currentState: TState,
): TState | "attack_body_left" | "attack_body_right" {
  if (action === "jab" || action === "hook_left" || action === "uppercut_left") {
    return "attack_body_left";
  }
  if (action === "cross" || action === "hook_right") return "attack_body_right";
  return currentState;
}

/** Use the chin-authored native right uppercut whenever FACE is selected. */
export function resolveFaceTargetPunchState<TState extends string>(
  action: TargetedPunchAction,
  currentState: TState,
): TState | "attack_uppercut_right_head" {
  return action === "uppercut_right" ? "attack_uppercut_right_head" : currentState;
}

export function chooseAlternatingBasicPunch(
  targetZone: UpperBodyZone,
  useLeadHand: boolean,
): TargetedBasicPunchAction {
  if (isBodyTargetZone(targetZone)) {
    return useLeadHand ? "body_hook_left" : "body_hook_right";
  }
  return useLeadHand ? "jab" : "cross";
}

export interface TargetSkillInput {
  equippedTechniqueIds: readonly string[];
  techniques: Readonly<Record<string, TechniqueDefinition>>;
  targetZone: UpperBodyZone;
  power: number;
  combinationFlow: number;
  stamina: number;
}

/** The five selectable zones are all above the waist. */
export function isBodyTargetZone(zone: UpperBodyZone): boolean {
  return zone === "ribs_left" || zone === "ribs_right" || zone === "solar_plexus";
}

/**
 * Choose the best skill slot for an aimed hit, respecting ownership/equipment,
 * target height, stamina and fighter attributes. Returns null when no eligible
 * equipped move exists so the caller can use a free basic attack.
 */
export function findBestTargetTechniqueIndex(input: TargetSkillInput): number | null {
  const bodyTarget = isBodyTargetZone(input.targetZone);
  const candidates = input.equippedTechniqueIds
    .map((id, index) => ({ id, index, skill: input.techniques[id] }))
    .filter(({ skill }) => {
      if (!skill || (skill.category !== "punch" && skill.category !== "combo")) return false;
      const clip = (skill.mixamoClipName ?? "").toLowerCase();
      const isBodySkill =
        /body|rib|liver|stomach/.test(clip) ||
        /body|rib|liver|stomach/.test(skill.id) ||
        skill.clipKey.includes("body");
      return bodyTarget ? isBodySkill : !isBodySkill;
    })
    .filter(({ skill }) => skill && input.stamina >= skill.staminaCost * 0.72)
    .map(({ index, skill }) => {
      const powerFit = 0.7 + (input.power / 100) * 0.55;
      const combinationFit =
        skill!.category === "combo"
          ? 0.72 + (input.combinationFlow / 100) * 0.56
          : 1;
      const staminaFit = Math.max(0.35, input.stamina / 100);
      return {
        index,
        score:
          skill!.damageMultiplier *
          powerFit *
          combinationFit *
          staminaFit *
          skill!.speedMultiplier,
      };
    })
    .sort((a, b) => b.score - a.score);

  return candidates[0]?.index ?? null;
}

/** Map a purchased directional high/low block to the exact zone named by its skill. */
export function resolveDirectionalGuardZone(
  clipKey: string,
  requestedZone: UpperBodyZone,
): UpperBodyZone {
  if (clipKey.includes("high")) {
    if (clipKey.endsWith("_left")) return "face_left";
    if (clipKey.endsWith("_right")) return "face_right";
    return requestedZone.startsWith("face") ? requestedZone : "face_left";
  }
  if (clipKey.endsWith("_left")) return "ribs_left";
  if (clipKey.endsWith("_right")) return "ribs_right";
  return requestedZone.startsWith("ribs") || requestedZone === "solar_plexus"
    ? requestedZone
    : "ribs_left";
}

export interface GuardCoverageInput {
  targetZone: UpperBodyZone;
  heldGuardZones: readonly UpperBodyZone[];
  /** Spacebar's legacy high guard protects both face zones only. */
  faceGuardHeld?: boolean;
  /** The bot only covers its predicted target during this timed window. */
  cpuGuardActive?: boolean;
  /** A purchased parry/one-shot guard covers only its selected zone and expires. */
  skillGuardZone?: UpperBodyZone | null;
  skillGuardActive?: boolean;
}

/** Shared guard rule used for both corners: uncovered zones remain vulnerable. */
export function isUpperBodyZoneGuarded(input: GuardCoverageInput): boolean {
  const heldZoneCovers = input.heldGuardZones.includes(input.targetZone) &&
    (input.cpuGuardActive !== false);
  const spacebarCoversFace =
    input.faceGuardHeld === true && input.targetZone.startsWith("face");
  const timedSkillParry =
    input.skillGuardActive === true && input.skillGuardZone === input.targetZone;
  return heldZoneCovers || spacebarCoversFace || timedSkillParry;
}
