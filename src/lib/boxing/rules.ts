import { BOXING_MIXAMO_SKILLS } from "./mixamo-skill-catalog";
import type {
  AttributeGroupKey,
  BoxerBodyType,
  CareerStage,
  CompetitionFormat,
  FighterRecord,
  FighterSubAttributes,
  FightingStyle,
  LockedFighterSnapshot,
  SubAttributeKey,
} from "./types";

export const MAX_SAVED_FIGHTERS = 3;
export const MAX_ATTRIBUTE_VALUE = 100;
export const MIN_ATTRIBUTE_VALUE = 25;

export const ATTRIBUTE_GROUPS: Record<
  AttributeGroupKey,
  { label: string; description: string; keys: readonly SubAttributeKey[] }
> = {
  arms: {
    label: "Arms",
    description: "Snap velocity, knockout leverage, and punch combination chaining.",
    keys: ["power", "handSpeed", "combinationFlow"],
  },
  legsFeet: {
    label: "Legs & Feet",
    description: "Pivot agility, ring cutting speed, and punch-planting balance.",
    keys: ["footwork", "balance", "ringCraft"],
  },
  torsoCore: {
    label: "Torso & Core",
    description: "Body-shot absorption, rotational torque, and slip mobility.",
    keys: ["bodyDurability", "rotationTorque", "evasionSlip"],
  },
  chinHead: {
    label: "Chin & Head",
    description: "Knockdown resistance, counter-window vision, and composure under pressure.",
    keys: ["chinResistance", "reflexVision", "composure"],
  },
  cardio: {
    label: "Cardio",
    description: "Peak stamina tank, between-round recovery, and championship-round output.",
    keys: ["staminaCapacity", "recoveryRate", "lateRoundOutput"],
  },
};

export const SUB_ATTRIBUTE_LABELS: Record<SubAttributeKey, string> = {
  power: "Punch Power",
  handSpeed: "Hand Speed",
  combinationFlow: "Combo Flow",
  footwork: "Footwork Speed",
  balance: "Base Balance",
  ringCraft: "Ring Cutting",
  bodyDurability: "Core Toughness",
  rotationTorque: "Hip Torque",
  evasionSlip: "Slip & Weave",
  chinResistance: "Chin Resistance",
  reflexVision: "Counter Vision",
  composure: "Ring Composure",
  staminaCapacity: "Gas Tank",
  recoveryRate: "Heart Recovery",
  lateRoundOutput: "Championship Pace",
};

export const FIGHTING_STYLE_INFO: Record<
  FightingStyle,
  {
    label: string;
    summary: string;
    starterTechniqueIds: [string, string, string];
    baseline: FighterSubAttributes;
  }
> = {
  out_boxer: {
    label: "Out-Boxer",
    summary: "Long-range sniping, fast jabs, crisp lateral movement and perimeter control.",
    starterTechniqueIds: ["tech_snap_jab", "tech_perimeter_pivot", "tech_long_cross"],
    baseline: {
      power: 52,
      handSpeed: 64,
      combinationFlow: 60,
      footwork: 66,
      balance: 60,
      ringCraft: 65,
      bodyDurability: 50,
      rotationTorque: 52,
      evasionSlip: 62,
      chinResistance: 52,
      reflexVision: 62,
      composure: 60,
      staminaCapacity: 61,
      recoveryRate: 60,
      lateRoundOutput: 62,
    },
  },
  slugger: {
    label: "Slugger",
    summary: "Bone-rattling power shots, heavy hooks/overhands and iron chin resistance.",
    starterTechniqueIds: ["tech_heavy_cross", "tech_overhand_bomb", "tech_high_guard"],
    baseline: {
      power: 70,
      handSpeed: 48,
      combinationFlow: 50,
      footwork: 48,
      balance: 63,
      ringCraft: 52,
      bodyDurability: 64,
      rotationTorque: 68,
      evasionSlip: 46,
      chinResistance: 66,
      reflexVision: 50,
      composure: 58,
      staminaCapacity: 54,
      recoveryRate: 53,
      lateRoundOutput: 52,
    },
  },
  swarmer: {
    label: "Swarmer",
    summary: "Relentless inside pressure, ripping body hooks, and bottomless cardio.",
    starterTechniqueIds: ["tech_body_rip", "tech_tight_hook", "tech_peek_a_boo_bob"],
    baseline: {
      power: 57,
      handSpeed: 61,
      combinationFlow: 64,
      footwork: 59,
      balance: 58,
      ringCraft: 58,
      bodyDurability: 60,
      rotationTorque: 58,
      evasionSlip: 59,
      chinResistance: 57,
      reflexVision: 55,
      composure: 54,
      staminaCapacity: 67,
      recoveryRate: 65,
      lateRoundOutput: 66,
    },
  },
  counter_puncher: {
    label: "Counter-Puncher",
    summary: "Sharp slips, shoulder rolls, laser timing windows, and surgical counter punches.",
    starterTechniqueIds: ["tech_slip_counter", "tech_tight_uppercut", "tech_parry_guard"],
    baseline: {
      power: 56,
      handSpeed: 63,
      combinationFlow: 59,
      footwork: 60,
      balance: 62,
      ringCraft: 62,
      bodyDurability: 54,
      rotationTorque: 56,
      evasionSlip: 67,
      chinResistance: 56,
      reflexVision: 69,
      composure: 66,
      staminaCapacity: 58,
      recoveryRate: 59,
      lateRoundOutput: 60,
    },
  },
  boxer_puncher: {
    label: "Boxer-Puncher",
    summary: "Well-rounded technical boxing backed by legitimate knockout power in both hands.",
    starterTechniqueIds: ["tech_snap_jab", "tech_heavy_cross", "tech_tight_hook"],
    baseline: {
      power: 61,
      handSpeed: 60,
      combinationFlow: 61,
      footwork: 58,
      balance: 60,
      ringCraft: 60,
      bodyDurability: 58,
      rotationTorque: 60,
      evasionSlip: 58,
      chinResistance: 59,
      reflexVision: 59,
      composure: 59,
      staminaCapacity: 59,
      recoveryRate: 58,
      lateRoundOutput: 59,
    },
  },
};

export const BODY_TYPE_MODIFIERS: Record<
  BoxerBodyType,
  {
    label: string;
    division: string;
    heightRangeCm: [number, number];
    attributeDelta: Partial<Record<SubAttributeKey, number>>;
  }
> = {
  lean_flyweight: {
    label: "Lean Speedster",
    division: "Featherweight",
    heightRangeCm: [158, 178],
    attributeDelta: { handSpeed: 4, footwork: 4, staminaCapacity: 3, power: -4, chinResistance: -2 },
  },
  welter_athletic: {
    label: "Athletic Welterweight",
    division: "Welterweight",
    heightRangeCm: [164, 188],
    attributeDelta: { handSpeed: 2, evasionSlip: 2, combinationFlow: 2 },
  },
  middleweight_balanced: {
    label: "Championship Middleweight",
    division: "Middleweight",
    heightRangeCm: [168, 194],
    attributeDelta: { rotationTorque: 2, balance: 2, power: 2 },
  },
  heavyweight_power: {
    label: "Heavyweight Powerhouse",
    division: "Heavyweight",
    heightRangeCm: [176, 204],
    attributeDelta: { power: 5, bodyDurability: 4, chinResistance: 3, handSpeed: -3, footwork: -3 },
  },
};

export interface TechniqueDefinition {
  id: string;
  name: string;
  category: "punch" | "defense" | "footwork" | "combo";
  description: string;
  preferredStyles: readonly FightingStyle[];
  clipKey: string;
  staminaCost: number;
  damageMultiplier: number;
  speedMultiplier: number;
  shopItemId?: string;
  /** Exact retargeted clip ID from the supplied Mixamo archive. */
  mixamoClipName?: string;
}

export const TECHNIQUE_CATALOG: Record<string, TechniqueDefinition> = {
  // Starters (no shop required)
  tech_snap_jab: {
    id: "tech_snap_jab",
    name: "Pistol Snap Jab",
    category: "punch",
    description: "Sharp extending lead jab that disrupts rhythm and measures distance.",
    preferredStyles: ["out_boxer", "boxer_puncher"],
    clipKey: "jab_snap",
    staminaCost: 6,
    damageMultiplier: 1.04,
    speedMultiplier: 1.15,
  },
  tech_long_cross: {
    id: "tech_long_cross",
    name: "Laser Straight Cross",
    category: "punch",
    description: "Extended rear straight targeting the centerline.",
    preferredStyles: ["out_boxer", "boxer_puncher"],
    clipKey: "cross_straight",
    staminaCost: 11,
    damageMultiplier: 1.1,
    speedMultiplier: 1.08,
  },
  tech_heavy_cross: {
    id: "tech_heavy_cross",
    name: "Piston Power Cross",
    category: "punch",
    description: "Rotates hip and rear heel through the target for heavy shock damage.",
    preferredStyles: ["slugger", "boxer_puncher"],
    clipKey: "cross_power",
    staminaCost: 14,
    damageMultiplier: 1.22,
    speedMultiplier: 0.96,
  },
  tech_overhand_bomb: {
    id: "tech_overhand_bomb",
    name: "Thunder Overhand",
    category: "punch",
    description: "Looping overhand smashing over low jabs and tight guards.",
    preferredStyles: ["slugger"],
    clipKey: "overhand",
    staminaCost: 17,
    damageMultiplier: 1.28,
    speedMultiplier: 0.9,
  },
  tech_tight_hook: {
    id: "tech_tight_hook",
    name: "Tight Chin Hook",
    category: "punch",
    description: "Short-arc temple hook built for mid-range exchanges.",
    preferredStyles: ["swarmer", "boxer_puncher", "slugger"],
    clipKey: "hook_left",
    staminaCost: 13,
    damageMultiplier: 1.15,
    speedMultiplier: 1.04,
  },
  tech_tight_uppercut: {
    id: "tech_tight_uppercut",
    name: "Shovel Uppercut",
    category: "punch",
    description: "Rising inside uppercut lifting right through an opponent's guard.",
    preferredStyles: ["counter_puncher", "slugger"],
    clipKey: "uppercut_right",
    staminaCost: 14,
    damageMultiplier: 1.18,
    speedMultiplier: 1.0,
  },
  tech_body_rip: {
    id: "tech_body_rip",
    name: "Rib-Cage Body Hook",
    category: "punch",
    description: "Punishes torso and drains enemy stamina capacity across rounds.",
    preferredStyles: ["swarmer"],
    clipKey: "body_hook_left",
    staminaCost: 12,
    damageMultiplier: 1.12,
    speedMultiplier: 1.06,
  },
  tech_high_guard: {
    id: "tech_high_guard",
    name: "Tight Ear-Muff Guard",
    category: "defense",
    description: "Reinforced high shell reducing incoming head damage.",
    preferredStyles: ["slugger", "swarmer"],
    clipKey: "guard_high",
    staminaCost: 4,
    damageMultiplier: 1.0,
    speedMultiplier: 1.0,
  },
  tech_parry_guard: {
    id: "tech_parry_guard",
    name: "Crisp Catch & Parry",
    category: "defense",
    description: "Catches straights on the palm and opens fast counter windows.",
    preferredStyles: ["counter_puncher", "out_boxer"],
    clipKey: "guard_high",
    staminaCost: 4,
    damageMultiplier: 1.0,
    speedMultiplier: 1.12,
  },
  tech_perimeter_pivot: {
    id: "tech_perimeter_pivot",
    name: "Angle Perimeter Pivot",
    category: "footwork",
    description: "Lateral pivot cutting away from corner traps.",
    preferredStyles: ["out_boxer"],
    clipKey: "turn_left",
    staminaCost: 5,
    damageMultiplier: 1.0,
    speedMultiplier: 1.15,
  },
  tech_peek_a_boo_bob: {
    id: "tech_peek_a_boo_bob",
    name: "Peek-a-Boo Bob & Weave",
    category: "defense",
    description: "Drops under wide hooks while stepping smoothly inside.",
    preferredStyles: ["swarmer"],
    clipKey: "bob_weave",
    staminaCost: 6,
    damageMultiplier: 1.0,
    speedMultiplier: 1.1,
  },
  tech_slip_counter: {
    id: "tech_slip_counter",
    name: "Slip & Snap Counter",
    category: "defense",
    description: "Slips lead jabs to open a boosted +25% counter-window strike.",
    preferredStyles: ["counter_puncher"],
    clipKey: "slip_left",
    staminaCost: 6,
    damageMultiplier: 1.25,
    speedMultiplier: 1.12,
  },

  // Shop-unlockable Specialized Techniques
  tech_check_hook: {
    id: "tech_check_hook",
    name: "Check Left Hook",
    category: "punch",
    description: "Pivot-counter hook engineered to catch swarming opponents walking in.",
    preferredStyles: ["out_boxer", "counter_puncher"],
    clipKey: "hook_left",
    staminaCost: 13,
    damageMultiplier: 1.24,
    speedMultiplier: 1.12,
    shopItemId: "tech_check_hook",
  },
  tech_gazelle_punch: {
    id: "tech_gazelle_punch",
    name: "Gazelle Leaping Hook",
    category: "combo",
    description: "Spring-loaded lead step closing distance with explosive upward arc.",
    preferredStyles: ["slugger", "boxer_puncher"],
    clipKey: "punch_combo",
    staminaCost: 18,
    damageMultiplier: 1.32,
    speedMultiplier: 1.08,
    shopItemId: "tech_gazelle_punch",
  },
  tech_philly_shoulder_roll: {
    id: "tech_philly_shoulder_roll",
    name: "Philly Shoulder Roll",
    category: "defense",
    description: "Deflects incoming straights off the lead shoulder into an immediate cross.",
    preferredStyles: ["counter_puncher", "out_boxer"],
    clipKey: "shoulder_roll",
    staminaCost: 5,
    damageMultiplier: 1.22,
    speedMultiplier: 1.15,
    shopItemId: "tech_philly_shoulder_roll",
  },
  tech_rope_a_dope: {
    id: "tech_rope_a_dope",
    name: "Rope-a-Dope Cover",
    category: "defense",
    description: "Laid-back tight guard conserving cardio while frustrating aggressive fighters.",
    preferredStyles: ["slugger", "counter_puncher"],
    clipKey: "rope_a_dope",
    staminaCost: 2,
    damageMultiplier: 1.0,
    speedMultiplier: 1.0,
    shopItemId: "tech_rope_a_dope",
  },
  tech_dempsey_weave: {
    id: "tech_dempsey_weave",
    name: "Pendulum Bob & Weave",
    category: "footwork",
    description: "Rhythmic U-shaped head slip setting up twin body-head hooks.",
    preferredStyles: ["swarmer", "boxer_puncher"],
    clipKey: "bob_weave",
    staminaCost: 7,
    damageMultiplier: 1.16,
    speedMultiplier: 1.14,
    shopItemId: "tech_dempsey_weave",
  },
  tech_liver_rip_combo: {
    id: "tech_liver_rip_combo",
    name: "Solar-Liver Rip Combo",
    category: "combo",
    description: "Two-step body hook into tight uppercut draining opponent guard.",
    preferredStyles: ["swarmer", "boxer_puncher"],
    clipKey: "body_hook_left",
    staminaCost: 17,
    damageMultiplier: 1.27,
    speedMultiplier: 1.08,
    shopItemId: "tech_liver_rip_combo",
  },
};

/**
 * Premium move/defence/footwork actions are unlocked on an individual fighter.
 * These entries are generated from the exact categorized 97-file archive;
 * reactions, knockdowns, recoveries, idles and walk cycles remain system clips.
 */
const MIXAMO_SKILL_ACTIONS: Record<string, {
  category: TechniqueDefinition["category"];
  clipKey: string;
  staminaCost: number;
  damageMultiplier: number;
  speedMultiplier: number;
}> = {
  "4_punch_combo": { category: "combo", clipKey: "attack_combo", staminaCost: 22, damageMultiplier: 1.48, speedMultiplier: 0.92 },
  "8_combo_punch": { category: "combo", clipKey: "attack_combo", staminaCost: 30, damageMultiplier: 1.7, speedMultiplier: 0.78 },
  "body_jab_cross_long": { category: "combo", clipKey: "attack_combo", staminaCost: 25, damageMultiplier: 1.42, speedMultiplier: 0.88 },
  "body_jab_cross_medium": { category: "combo", clipKey: "attack_combo", staminaCost: 20, damageMultiplier: 1.28, speedMultiplier: 0.95 },
  "body_jab_cross_short": { category: "combo", clipKey: "attack_combo", staminaCost: 17, damageMultiplier: 1.16, speedMultiplier: 1.04 },
  "high_left_block": { category: "defense", clipKey: "blocking_high_left", staminaCost: 6, damageMultiplier: 1, speedMultiplier: 1.05 },
  "high_left_pivot": { category: "footwork", clipKey: "pivot_left", staminaCost: 7, damageMultiplier: 1, speedMultiplier: 1.12 },
  "high_right_block": { category: "defense", clipKey: "blocking_high_right", staminaCost: 6, damageMultiplier: 1, speedMultiplier: 1.05 },
  "high_right_pivot": { category: "footwork", clipKey: "pivot_right", staminaCost: 7, damageMultiplier: 1, speedMultiplier: 1.12 },
  "hook_to_body": { category: "punch", clipKey: "attack_body_left", staminaCost: 14, damageMultiplier: 1.23, speedMultiplier: 0.98 },
  "jab_cross_long": { category: "combo", clipKey: "attack_combo", staminaCost: 24, damageMultiplier: 1.42, speedMultiplier: 0.9 },
  "long_body_lead_jab": { category: "punch", clipKey: "attack_body_left", staminaCost: 10, damageMultiplier: 1.12, speedMultiplier: 1.1 },
  "long_hook_punch_to_body": { category: "punch", clipKey: "attack_body_right", staminaCost: 17, damageMultiplier: 1.36, speedMultiplier: 0.88 },
  "long_hook_punch_to_the_head": { category: "punch", clipKey: "attack_hook_right", staminaCost: 18, damageMultiplier: 1.4, speedMultiplier: 0.86 },
  "long_left_side_step": { category: "footwork", clipKey: "strafing_left", staminaCost: 5, damageMultiplier: 1, speedMultiplier: 1.15 },
  "long_right_side_step": { category: "footwork", clipKey: "strafing_right", staminaCost: 5, damageMultiplier: 1, speedMultiplier: 1.15 },
  "low_left_block": { category: "defense", clipKey: "blocking_low_left", staminaCost: 6, damageMultiplier: 1, speedMultiplier: 1.05 },
  "low_left_pivot": { category: "footwork", clipKey: "pivot_left", staminaCost: 7, damageMultiplier: 1, speedMultiplier: 1.12 },
  "low_right_block": { category: "defense", clipKey: "blocking_low_right", staminaCost: 6, damageMultiplier: 1, speedMultiplier: 1.05 },
  "low_right_pivot": { category: "footwork", clipKey: "pivot_right", staminaCost: 7, damageMultiplier: 1, speedMultiplier: 1.12 },
  "medium_jab_cross_to_the_head": { category: "combo", clipKey: "attack_combo", staminaCost: 20, damageMultiplier: 1.28, speedMultiplier: 0.96 },
  "medium_left_side_step": { category: "footwork", clipKey: "strafing_left", staminaCost: 4, damageMultiplier: 1, speedMultiplier: 1.08 },
  "medium_right_side_step": { category: "footwork", clipKey: "strafing_right", staminaCost: 4, damageMultiplier: 1, speedMultiplier: 1.08 },
  "mid_body_jab": { category: "punch", clipKey: "attack_body_left", staminaCost: 8, damageMultiplier: 1.08, speedMultiplier: 1.12 },
  "mid_hook_punch_to_the_body": { category: "punch", clipKey: "attack_body_left", staminaCost: 13, damageMultiplier: 1.2, speedMultiplier: 1 },
  "mid_hook_punch_to_the_head": { category: "punch", clipKey: "attack_hook_left", staminaCost: 14, damageMultiplier: 1.23, speedMultiplier: 0.98 },
  "short_hook_punch_to_body": { category: "punch", clipKey: "attack_body_left", staminaCost: 11, damageMultiplier: 1.15, speedMultiplier: 1.04 },
  "short_jab_cross": { category: "combo", clipKey: "attack_combo", staminaCost: 16, damageMultiplier: 1.16, speedMultiplier: 1.08 },
  "uppercut_to_the_body": { category: "punch", clipKey: "attack_uppercut_right", staminaCost: 16, damageMultiplier: 1.3, speedMultiplier: 0.95 },
  "zombie_punching": { category: "combo", clipKey: "attack_combo", staminaCost: 18, damageMultiplier: 1.22, speedMultiplier: 0.88 },
};

for (const skill of BOXING_MIXAMO_SKILLS) {
  if (skill.tier !== "good" && skill.tier !== "exquisite") continue;
  const action = MIXAMO_SKILL_ACTIONS[skill.animationId];
  if (!action) throw new Error("Missing combat action mapping for premium Mixamo skill " + skill.animationId);
  const id = "tech_" + skill.animationId;
  TECHNIQUE_CATALOG[id] = {
    id,
    name: skill.name,
    category: action.category,
    description: skill.name + " — " + skill.impact.replaceAll("_", " ") + " Mixamo technique.",
    preferredStyles: ["out_boxer", "slugger", "swarmer", "counter_puncher", "boxer_puncher"],
    clipKey: action.clipKey,
    staminaCost: action.staminaCost,
    damageMultiplier: action.damageMultiplier,
    speedMultiplier: action.speedMultiplier,
    shopItemId: id,
    mixamoClipName: "trc-boxing-mixamo/" + skill.animationId,
  };
}

/**
 * Universal boxing basics are granted to every new fighter, independent of
 * their style. Style-specific starters are added on top of this foundation.
 */
export const UNIVERSAL_STARTER_TECHNIQUE_IDS = [
  "tech_snap_jab",
  "tech_long_cross",
  "tech_tight_hook",
  "tech_body_rip",
  "tech_high_guard",
  "tech_parry_guard",
  "tech_peek_a_boo_bob",
  "tech_tight_uppercut",
  "tech_slip_counter",
] as const;

export function getFighterStarterTechniqueIds(style: FightingStyle): string[] {
  return [...new Set([
    ...UNIVERSAL_STARTER_TECHNIQUE_IDS,
    ...FIGHTING_STYLE_INFO[style].starterTechniqueIds,
  ])];
}

export function clampAttribute(val: number): number {
  return Math.max(MIN_ATTRIBUTE_VALUE, Math.min(MAX_ATTRIBUTE_VALUE, Math.round(val)));
}

export function buildStartingAttributes(
  style: FightingStyle,
  bodyType: BoxerBodyType,
): FighterSubAttributes {
  const base = { ...FIGHTING_STYLE_INFO[style].baseline };
  const delta = BODY_TYPE_MODIFIERS[bodyType].attributeDelta;
  for (const [k, d] of Object.entries(delta) as [SubAttributeKey, number][]) {
    base[k] = clampAttribute(base[k] + d);
  }
  return base;
}

/**
 * Diminishing returns curve for spending Training Points per +1 sub-attribute upgrade.
 * Ensures realistic specialized builds and prevents trivial 100-all-stats fighters.
 */
export function trainingPointCostForNextLevel(currentValue: number): number {
  if (currentValue >= MAX_ATTRIBUTE_VALUE) return Infinity;
  if (currentValue < 60) return 1;
  if (currentValue < 75) return 2;
  if (currentValue < 85) return 3;
  if (currentValue < 93) return 5;
  if (currentValue < 98) return 8;
  return 12;
}

export function calculateUpgradeCost(currentValue: number, pointsToAdd: number): number {
  if (pointsToAdd <= 0 || currentValue + pointsToAdd > MAX_ATTRIBUTE_VALUE) return Infinity;
  let total = 0;
  for (let v = currentValue; v < currentValue + pointsToAdd; v++) {
    total += trainingPointCostForNextLevel(v);
  }
  return total;
}

export function computeAttributeGroups(
  attrs: FighterSubAttributes,
): Record<AttributeGroupKey, number> {
  return {
    arms: Math.round((attrs.power + attrs.handSpeed + attrs.combinationFlow) / 3),
    legsFeet: Math.round((attrs.footwork + attrs.balance + attrs.ringCraft) / 3),
    torsoCore: Math.round((attrs.bodyDurability + attrs.rotationTorque + attrs.evasionSlip) / 3),
    chinHead: Math.round((attrs.chinResistance + attrs.reflexVision + attrs.composure) / 3),
    cardio: Math.round((attrs.staminaCapacity + attrs.recoveryRate + attrs.lateRoundOutput) / 3),
  };
}

export function computeOverallRating(attrs: FighterSubAttributes): number {
  const keys = Object.keys(attrs) as SubAttributeKey[];
  const sum = keys.reduce((s, k) => s + (attrs[k] ?? 50), 0);
  return Math.round(sum / keys.length);
}

export function computeLevelFromXp(xp: number): number {
  // Progressive leveling curve: Lv 1 at 0 XP, ~Lv 10 at ~3200 XP
  return Math.max(1, Math.min(99, Math.floor(Math.sqrt(Math.max(0, xp) / 35)) + 1));
}

export function computeCareerStage(level: number, wins: number, championships: number): CareerStage {
  if (championships >= 1 || (level >= 18 && wins >= 25)) return "TRC World Champion";
  if (level >= 12 || wins >= 14) return "National Champion";
  if (level >= 6 || wins >= 5) return "Contender";
  return "Amateur";
}

export function canUnlockThirdSlotViaProgression(fighter: Pick<FighterRecord, "level" | "wins" | "maxTechniqueSlots">): boolean {
  return fighter.maxTechniqueSlots < 3 && (fighter.level >= 10 || fighter.wins >= 8);
}

export const EQUALISED_ATTRIBUTES: FighterSubAttributes = {
  power: 75,
  handSpeed: 75,
  combinationFlow: 75,
  footwork: 75,
  balance: 75,
  ringCraft: 75,
  bodyDurability: 75,
  rotationTorque: 75,
  evasionSlip: 75,
  chinResistance: 75,
  reflexVision: 75,
  composure: 75,
  staminaCapacity: 75,
  recoveryRate: 75,
  lateRoundOutput: 75,
};

/**
 * Produces an immutable tournament snapshot; in equalised_championship all combat attributes
 * are standardised to 75 so skill, distance timing, and animation discipline decide the bout.
 */
export function buildLockedTournamentSnapshot(
  fighter: FighterRecord,
  format: CompetitionFormat,
): LockedFighterSnapshot {
  const equalised = format === "equalised_championship";
  return {
    fighterId: fighter.id,
    name: fighter.name,
    gender: fighter.gender,
    heightCm: fighter.heightCm,
    bodyType: fighter.bodyType,
    fightingStyle: fighter.fightingStyle,
    stance: fighter.stance,
    format,
    equalised,
    attributes: equalised ? { ...EQUALISED_ATTRIBUTES } : { ...fighter.attributes },
    equippedTechniques: [...fighter.equippedTechniques].slice(0, fighter.maxTechniqueSlots),
    lockedAt: new Date().toISOString(),
  };
}
