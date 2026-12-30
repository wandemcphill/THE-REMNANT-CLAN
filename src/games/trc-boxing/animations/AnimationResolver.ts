import { TECHNIQUE_CATALOG } from "@/lib/boxing/rules";
import type { BoxerStance, FightingStyle } from "@/lib/boxing/types";
import {
  CLIP_CATALOGUE,
  type ClipDescriptor,
  type CombatMoveType,
} from "./AnimationCatalogue";

export type CombatStateName =
  | "idle"
  | "low_stamina_idle"
  | "moving_forward"
  | "moving_back"
  | "strafing_left"
  | "strafing_right"
  | "pivoting_left"
  | "pivoting_right"
  | "retreating"
  | "guarding"
  | "guarding_low"
  | "block_impact"
  | "blocking_high"
  | "blocking_low"
  | "blocking_high_left"
  | "blocking_high_right"
  | "blocking_low_left"
  | "blocking_low_right"
  | "attack_combo_body_long"
  | "attack_combo_body_medium"
  | "attack_combo_body_short"
  | "attack_combo_head_long"
  | "attack_combo_head_medium"
  | "attack_combo_head_short"
  | "attack_body_jab_long"
  | "slipping_left"
  | "slipping_right"
  | "bobbing"
  | "leaning_back"
  | "shoulder_rolling"
  | "rope_a_doping"
  | "attack_jab"
  | "attack_cross"
  | "attack_hook_left"
  | "attack_hook_right"
  | "attack_uppercut_left"
  | "attack_uppercut_right"
  | "attack_uppercut_right_head"
  | "attack_overhand"
  | "attack_body_left"
  | "attack_body_right"
  | "attack_combo"
  | "hit_head"
  | "hit_left"
  | "hit_right"
  | "hit_body"
  | "hit_heavy"
  | "staggered"
  | "knocked_down"
  | "grounded_down"
  | "recovering_getup"
  | "ring_walk"
  | "salute"
  | "victory"
  | "victory_dance"
  | "defeat";

export interface FighterAnimationProfile {
  fightingStyle: FightingStyle;
  stance: BoxerStance;
  equippedTechniques: readonly string[];
  ringWalkAnimId?: string;
  victoryAnimId?: string;
}

export interface ResolvedAnimationCue {
  descriptor: ClipDescriptor;
  mirrorForSouthpaw: boolean;
  handSpeedScalar: number;
}

export interface ExchangeAnimationPair {
  attackerCue: ResolvedAnimationCue;
  receiverCue: ResolvedAnimationCue;
  impactDelayMs: number;
}

const STYLE_IDLE_CLIP: Record<FightingStyle, string> = {
  // Upright range fighter; keeps the eyes level and the stance tall.
  out_boxer: "idle_pro",
  // Power stance uses the Blender-authored pro pose with a compact chin guard.
  slugger: "idle_core_pro",
  // A lower head/shoulder line differentiates the swarmer's peek-a-boo posture.
  swarmer: "idle_swarmer",
  // Bouncy, mobile idle to support the counter-puncher's lateral reactions.
  counter_puncher: "idle_m2m",
  boxer_puncher: "idle_core_pro",
};

const STYLE_GUARD_CLIP: Record<FightingStyle, string> = {
  out_boxer: "guard_pro",
  slugger: "guard_core",
  swarmer: "guard_m2m",
  counter_puncher: "guard_ara",
  boxer_puncher: "guard_core",
};

const STYLE_JAB_CLIP: Record<FightingStyle, string> = {
  out_boxer: "jab_fast",
  slugger: "jab_snap",
  swarmer: "jab_fast",
  counter_puncher: "jab_fast",
  boxer_puncher: "jab_snap",
};

const STYLE_CROSS_CLIP: Record<FightingStyle, string> = {
  out_boxer: "cross_straight",
  slugger: "cross_power",
  swarmer: "cross_straight",
  counter_puncher: "cross_straight",
  boxer_puncher: "cross_power",
};

export function resolveFighterClip(
  profile: FighterAnimationProfile,
  state: CombatStateName,
  handSpeedAttr = 65,
): ResolvedAnimationCue {
  const mirrorForSouthpaw = profile.stance === "southpaw";
  const handSpeedScalar = 0.88 + (handSpeedAttr / 100) * 0.28;
  const equippedSet = new Set(profile.equippedTechniques);

  const pick = (key: string): ResolvedAnimationCue => {
    const descriptor = CLIP_CATALOGUE[key] ?? CLIP_CATALOGUE.idle_pro;
    // XOR lets us cleanly reuse FK-verified opposite-hand clips for symmetric Left & Right strikes
    const shouldMirror = Boolean(descriptor.mirror) !== mirrorForSouthpaw;
    return {
      descriptor,
      mirrorForSouthpaw: shouldMirror,
      handSpeedScalar,
    };
  };

  switch (state) {
    case "idle":
      return pick(STYLE_IDLE_CLIP[profile.fightingStyle]);
    case "low_stamina_idle":
      return pick("idle_tired");
    case "moving_forward":
      return pick("walk_fwd");
    case "moving_back":
      return pick("walk_back");
    case "strafing_left":
      return pick("strafe_left");
    case "strafing_right":
      return pick("strafe_right");
    case "pivoting_left":
      return pick("pivot_left");
    case "pivoting_right":
      return pick("pivot_right");
    case "retreating":
      return pick("retreat_dodge");
    case "guarding":
      if (equippedSet.has("tech_rope_a_dope")) return pick("rope_a_dope");
      return pick(STYLE_GUARD_CLIP[profile.fightingStyle]);
    case "guarding_low":
      return pick("guard_low");
    case "block_impact":
      return pick("block_impact");
    case "blocking_high":
      return pick("block_high_center");
    case "blocking_low":
      return pick("block_low_center");
    case "blocking_high_left":
      return pick("block_high_left");
    case "blocking_high_right":
      return pick("block_high_right");
    case "blocking_low_left":
      return pick("block_low_left");
    case "blocking_low_right":
      return pick("block_low_right");
    case "attack_combo_body_long":
      return pick("combo_body_long");
    case "attack_combo_body_medium":
      return pick("combo_body_medium");
    case "attack_combo_body_short":
      return pick("combo_body_short");
    case "attack_combo_head_long":
      return pick("combo_head_long");
    case "attack_combo_head_medium":
      return pick("combo_head_medium");
    case "attack_combo_head_short":
      return pick("combo_head_short");
    case "attack_body_jab_long":
      return pick("body_jab_long");
    case "rope_a_doping":
      return pick("rope_a_dope");
    case "shoulder_rolling":
      return pick(
        equippedSet.has("tech_philly_shoulder_roll") || profile.fightingStyle === "counter_puncher"
          ? "shoulder_roll"
          : "slip_left",
      );
    case "bobbing":
      return pick(
        equippedSet.has("tech_peek_a_boo_bob") ||
          equippedSet.has("tech_dempsey_weave") ||
          profile.fightingStyle === "swarmer"
          ? "bob_weave"
          : "bob_weave",
      );
    case "leaning_back":
      return pick("lean_back");
    case "slipping_left":
      return pick("slip_left");
    case "slipping_right":
      return pick("slip_right");
    case "attack_jab":
      return pick(equippedSet.has("tech_snap_jab") ? "jab_pro" : STYLE_JAB_CLIP[profile.fightingStyle]);
    case "attack_cross":
      return pick(equippedSet.has("tech_heavy_cross") ? "cross_power" : STYLE_CROSS_CLIP[profile.fightingStyle]);
    case "attack_hook_left":
      return pick(profile.fightingStyle === "slugger" ? "hook_left" : "hook_left_pro");
    case "attack_hook_right":
      return pick("hook_right");
    case "attack_uppercut_left":
      return pick("uppercut_left");
    case "attack_uppercut_right":
      return pick("uppercut_right");
    case "attack_uppercut_right_head":
      return pick("uppercut_right_head");
    case "attack_overhand":
      return pick(
        equippedSet.has("tech_overhand_bomb") || profile.fightingStyle === "slugger"
          ? "overhand"
          : "cross_power",
      );
    case "attack_body_left":
      return pick("body_hook_left");
    case "attack_body_right":
      return pick("body_hook_right");
    case "attack_combo": {
      const signature = profile.equippedTechniques
        .map((id) => TECHNIQUE_CATALOG[id])
        .find((t) => t && t.category === "combo");
      if (signature && CLIP_CATALOGUE[signature.clipKey]) return pick(signature.clipKey);
      return pick("punch_combo");
    }
    case "hit_head":
      return pick("hit_head");
    case "hit_left":
      return pick("hit_left");
    case "hit_right":
      return pick("hit_right");
    case "hit_body":
      return pick("hit_body");
    case "hit_heavy":
      return pick("hit_knockback");
    case "staggered":
      return pick("stagger");
    case "knocked_down":
      return pick("knockdown");
    case "grounded_down":
      return pick("grounded");
    case "recovering_getup":
      return pick("get_up");
    case "ring_walk":
      if (profile.ringWalkAnimId && CLIP_CATALOGUE[profile.ringWalkAnimId]) {
        return pick(profile.ringWalkAnimId);
      }
      return pick("walk_standard");
    case "salute":
      return pick("entrance_salute");
    case "victory":
      if (profile.victoryAnimId && CLIP_CATALOGUE[profile.victoryAnimId]) {
        return pick(profile.victoryAnimId);
      }
      return pick("victory_fist_pump");
    case "victory_dance":
      return pick("celebration_groove");
    case "defeat":
      return pick("defeat_slump");
  }
}

export type StrikeOutcomeCategory = "blocked" | "evaded" | "light_hit" | "clean_hit" | "heavy_hit" | "knockdown";

/**
 * Synchronized Attacker -> Receiver choreography pairing so incoming hooks swing jaw left/right
 * correctly, body hooks snap torso inwards, guards brace, and knockdowns sync impact timing.
 */
export function resolveSynchronizedExchange(params: {
  attackerProfile: FighterAnimationProfile;
  receiverProfile: FighterAnimationProfile;
  attackState: CombatStateName;
  outcome: StrikeOutcomeCategory;
  attackerHandSpeed?: number;
  /** Duration of the resolved clip that will actually play on the attacker rig. */
  attackerClipDurationSec?: number;
  /** True when the preferred Mixamo clip was found and will be used. */
  attackerClipIsMixamo?: boolean;
  attackerPreferredClipName?: string;
  /** True when the hit is aimed below the chest line, regardless of combo/uppercut clip name. */
  attackerTargetIsBody?: boolean;
}): ExchangeAnimationPair {
  const attackerCue = resolveFighterClip(
    params.attackerProfile,
    params.attackState,
    params.attackerHandSpeed ?? 70,
  );
  if (params.attackerPreferredClipName) {
    attackerCue.descriptor = {
      ...attackerCue.descriptor,
      mixamoClipName: params.attackerPreferredClipName,
    };
  }

  let receiverState: CombatStateName = "hit_head";
  if (params.outcome === "blocked") {
    receiverState = params.receiverProfile.equippedTechniques.includes("tech_rope_a_dope")
      ? "guarding"
      : "block_impact";
  } else if (params.outcome === "evaded") {
    receiverState =
      params.attackState === "attack_hook_left" || params.attackState === "attack_hook_right"
        ? "bobbing"
        : params.attackState === "attack_jab"
          ? "slipping_right"
          : "slipping_left";
  } else if (params.outcome === "knockdown") {
    receiverState = "knocked_down";
  } else if (params.outcome === "heavy_hit" && !params.attackerTargetIsBody) {
    receiverState = "hit_heavy";
  } else if (
    params.attackerTargetIsBody ||
    params.attackState === "attack_body_left" ||
    params.attackState === "attack_body_right" ||
    params.attackState === "attack_combo_body_long" ||
    params.attackState === "attack_combo_body_medium" ||
    params.attackState === "attack_combo_body_short" ||
    params.attackState === "attack_body_jab_long"
  ) {
    receiverState = "hit_body";
  } else if (params.attackState === "attack_hook_left") {
    receiverState = params.attackerProfile.stance === "southpaw" ? "hit_left" : "hit_right";
  } else if (params.attackState === "attack_hook_right" || params.attackState === "attack_overhand") {
    receiverState = params.attackerProfile.stance === "southpaw" ? "hit_right" : "hit_left";
  } else {
    receiverState = "hit_head";
  }

  const receiverCue = resolveFighterClip(params.receiverProfile, receiverState, 70);
  const impactFraction =
    (params.attackerClipIsMixamo ? attackerCue.descriptor.mixamoImpactFraction : undefined) ??
    attackerCue.descriptor.impactFraction ??
    0.45;
  const approxClipSec =
    params.attackerClipDurationSec ??
    (attackerCue.descriptor.clipName === "m2m_punch_jab"
      ? 1.042
      : attackerCue.descriptor.clipName === "m2m_punch_cross" ||
          attackerCue.descriptor.clipName === "bx_uppercut_right"
        ? 1.208
        : attackerCue.descriptor.clipName === "bx_uppercut_left"
          ? 0.875
          : attackerCue.descriptor.clipName === "ara_punch_low"
            ? 1.025
            : attackerCue.descriptor.clipName === "ara_punch"
              ? 0.9
              : attackerCue.descriptor.clipName === "ara_punch_combo"
                ? 1.6
                : 0.78);
  const clipDurationSec = Math.max(0.12, Math.min(6, approxClipSec));
  const playbackRate = Math.max(
    0.1,
    attackerCue.descriptor.timeScale * attackerCue.handSpeedScalar,
  );
  // Contact is scheduled against the selected animation's actual duration and
  // the exact playback rate applied by BoxingMatchEngine.playCue().
  const impactDelayMs = Math.round((impactFraction * clipDurationSec * 1000) / playbackRate);

  return {
    attackerCue,
    receiverCue,
    impactDelayMs,
  };
}

export const ALL_SUPPORTED_MOVES: readonly CombatMoveType[] = [
  "idle",
  "idle_tired",
  "jab",
  "cross",
  "hook_left",
  "hook_right",
  "uppercut_left",
  "uppercut_right",
  "overhand",
  "body_hook_left",
  "body_hook_right",
  "combo",
  "guard_high",
  "block_impact",
  "block_high",
  "block_low",
  "slip_left",
  "slip_right",
  "bob_weave",
  "lean_back",
  "shoulder_roll",
  "rope_a_dope",
  "footwork_forward",
  "footwork_back",
  "footwork_strafe_left",
  "footwork_strafe_right",
  "pivot_left",
  "pivot_right",
  "retreat",
  "hit_head",
  "hit_left",
  "hit_right",
  "hit_body",
  "hit_heavy",
  "stagger",
  "knockdown",
  "grounded",
  "get_up",
  "recovery_shakeoff",
  "entrance_walk",
  "entrance_salute",
  "victory",
  "victory_dance",
  "defeat",
];
