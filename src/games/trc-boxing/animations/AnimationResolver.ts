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
  | "block_impact"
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
  out_boxer: "idle_pro",
  slugger: "idle_pro",
  swarmer: "idle_pro",
  counter_puncher: "idle_pro",
  boxer_puncher: "idle_pro",
};

const STYLE_JAB_CLIP: Record<FightingStyle, string> = {
  out_boxer: "jab_pro",
  slugger: "jab_snap",
  swarmer: "jab_pro",
  counter_puncher: "jab_pro",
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
      return pick("guard_pro");
    case "block_impact":
      return pick("block_impact");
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
}): ExchangeAnimationPair {
  const attackerCue = resolveFighterClip(
    params.attackerProfile,
    params.attackState,
    params.attackerHandSpeed ?? 70,
  );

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
  } else if (params.outcome === "heavy_hit") {
    receiverState = "hit_heavy";
  } else if (params.attackState === "attack_body_left" || params.attackState === "attack_body_right") {
    receiverState = "hit_body";
  } else if (params.attackState === "attack_hook_left") {
    receiverState = params.attackerProfile.stance === "southpaw" ? "hit_left" : "hit_right";
  } else if (params.attackState === "attack_hook_right" || params.attackState === "attack_overhand") {
    receiverState = params.attackerProfile.stance === "southpaw" ? "hit_right" : "hit_left";
  } else {
    receiverState = "hit_head";
  }

  const receiverCue = resolveFighterClip(params.receiverProfile, receiverState, 70);
  const impactFraction = attackerCue.descriptor.impactFraction ?? 0.44;
  // Estimate matches actual GLB clip durations for FK-verified Ara3D/M2M boxing clips
  const approxClipSec =
    attackerCue.descriptor.clipName === "m2m_punch_jab"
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
                : 0.667;
  const impactDelayMs = Math.round(
    (approxClipSec * impactFraction * 1000) /
      (attackerCue.descriptor.timeScale * attackerCue.handSpeedScalar),
  );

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
