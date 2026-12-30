import * as THREE from "three";

export type CombatMoveType =
  | "idle"
  | "idle_tired"
  | "jab"
  | "cross"
  | "hook_left"
  | "hook_right"
  | "uppercut_left"
  | "uppercut_right"
  | "overhand"
  | "body_hook_left"
  | "body_hook_right"
  | "combo"
  | "guard_high"
  | "block_impact"
  | "block_high"
  | "block_low"
  | "slip_left"
  | "slip_right"
  | "bob_weave"
  | "lean_back"
  | "shoulder_roll"
  | "rope_a_dope"
  | "footwork_forward"
  | "footwork_back"
  | "footwork_strafe_left"
  | "footwork_strafe_right"
  | "pivot_left"
  | "pivot_right"
  | "retreat"
  | "hit_head"
  | "hit_left"
  | "hit_right"
  | "hit_body"
  | "hit_heavy"
  | "stagger"
  | "knockdown"
  | "grounded"
  | "get_up"
  | "recovery_shakeoff"
  | "entrance_walk"
  | "entrance_salute"
  | "victory"
  | "victory_dance"
  | "defeat";

export const MIXAMO_PACK_ID = "trc-boxing-mixamo";
export const MIXAMO_BOXING_CLIP_COUNT = 97;
export const MIXAMO_CELEBRATION_CLIP_COUNT = 7;
export const MIXAMO_EXPECTED_CLIP_COUNT = MIXAMO_BOXING_CLIP_COUNT + MIXAMO_CELEBRATION_CLIP_COUNT;
const mixamoClip = (id: string) => `${MIXAMO_PACK_ID}/${id}`;

export interface ClipDescriptor {
  move: CombatMoveType;
  /** Exact clip name inside the existing Ara/M2M animation GLB. */
  clipName: string;
  /** Preferred clip from the imported Mixamo FBX collection, once bundled into the male Ara GLB. */
  mixamoClipName?: string;
  /** Contact fraction calibrated for the preferred Mixamo take, before playback-speed scaling. */
  mixamoImpactFraction?: number;
  pack: "core" | "showcase";
  loop: boolean;
  /** Playback rate multiplier tuned for boxing cadence */
  timeScale: number;
  /** Hit impact peak time fraction (0..1) for synchronized opponent reactions */
  impactFraction?: number;
  fadeSeconds: number;
  /** Mirror clip sagittally (Left<->Right) when reusing an opposite-hand FK-verified clip */
  mirror?: boolean;
}

export const CLIP_CATALOGUE: Record<string, ClipDescriptor> = {
  idle_pro: { move: "idle", clipName: "ara_fight_idle", mixamoClipName: mixamoClip("fighting_idle"), pack: "core", loop: true, timeScale: 1.05, fadeSeconds: 0.1 },
  idle_ara: { move: "idle", clipName: "ara_fight_idle", mixamoClipName: mixamoClip("fighting_idle"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  idle_m2m: { move: "idle", clipName: "m2m_fighting_idle", mixamoClipName: mixamoClip("bouncing_boxing_idle"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  // The low swarmer silhouette tucks the head and keeps the guard compact.
  idle_swarmer: { move: "idle", clipName: "m2m_tired_hunched", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  // Blender-authored orthodox pro stance places both gloves in front of the chin.
  idle_core_pro: { move: "idle", clipName: "bx_pro_idle", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  idle_tired: { move: "idle_tired", clipName: "m2m_tired_hunched", pack: "core", loop: true, timeScale: 0.9, fadeSeconds: 0.14 },
  idle_hurt: { move: "idle_tired", clipName: "m2m_idle_hurt", pack: "core", loop: true, timeScale: 0.95, fadeSeconds: 0.14 },

  jab_pro: { move: "jab", clipName: "m2m_punch_jab", mixamoClipName: mixamoClip("medium_head_jab"), mixamoImpactFraction: 0.46, pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.33, fadeSeconds: 0.035 },
  jab_fast: { move: "jab", clipName: "m2m_fighting_left_jab", mixamoClipName: mixamoClip("long_head_jab"), mixamoImpactFraction: 0.47, pack: "core", loop: false, timeScale: 1.45, impactFraction: 0.46, fadeSeconds: 0.04 },
  jab_snap: { move: "jab", clipName: "m2m_punch_jab", mixamoClipName: mixamoClip("medium_head_jab"), mixamoImpactFraction: 0.46, pack: "core", loop: false, timeScale: 1.5, impactFraction: 0.45, fadeSeconds: 0.04 },
  cross_pro: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.33, fadeSeconds: 0.04 },
  cross_straight: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.45, impactFraction: 0.33, fadeSeconds: 0.04 },
  cross_power: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.25, impactFraction: 0.33, fadeSeconds: 0.04 },

  hook_left: { move: "hook_left", clipName: "m2m_melee_hook_rec", mixamoClipName: mixamoClip("mid_hook_punch_to_the_head"), mixamoImpactFraction: 0.52, pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.44, fadeSeconds: 0.04 },
  hook_left_pro: { move: "hook_left", clipName: "m2m_melee_hook_rec", mixamoClipName: mixamoClip("mid_hook_punch_to_the_head"), mixamoImpactFraction: 0.52, pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.44, fadeSeconds: 0.04 },
  hook_right: { move: "hook_right", clipName: "m2m_melee_hook", mixamoClipName: mixamoClip("long_hook_punch_to_the_head"), mixamoImpactFraction: 0.54, pack: "core", loop: false, timeScale: 1.32, impactFraction: 0.48, fadeSeconds: 0.04 },
  overhand: { move: "overhand", clipName: "ara_punch", pack: "core", loop: false, timeScale: 1.9, impactFraction: 0.5, fadeSeconds: 0.045 },

  uppercut_left: { move: "uppercut_left", clipName: "bx_uppercut_left", pack: "core", loop: false, timeScale: 1.85, impactFraction: 0.5, fadeSeconds: 0.04 },
  uppercut_right: { move: "uppercut_right", clipName: "bx_uppercut_right", mixamoClipName: mixamoClip("uppercut_to_the_body"), mixamoImpactFraction: 0.55, pack: "core", loop: false, timeScale: 1.38, impactFraction: 0.48, fadeSeconds: 0.04 },
  // Same rear-hand uppercut state, but use the native chin-authored take for FACE targeting.
  uppercut_right_head: { move: "uppercut_right", clipName: "bx_uppercut_right", pack: "core", loop: false, timeScale: 1.85, impactFraction: 0.5, fadeSeconds: 0.04 },

  body_hook_left: { move: "body_hook_left", clipName: "bx_body_hook_left", mixamoClipName: mixamoClip("hook_to_body"), mixamoImpactFraction: 0.52, pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.45, fadeSeconds: 0.04 },
  body_hook_right: { move: "body_hook_right", clipName: "ara_punch_low", mixamoClipName: mixamoClip("long_hook_punch_to_body"), mixamoImpactFraction: 0.54, pack: "core", loop: false, timeScale: 1.38, impactFraction: 0.45, fadeSeconds: 0.04 },
  punch_combo: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("4_punch_combo"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.52, fadeSeconds: 0.045 },

  guard_pro: { move: "guard_high", clipName: "ara_block", mixamoClipName: mixamoClip("bouncing_fight_idle_with_guard_up"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  // Tight, chin-level orthodox guard from the existing Blender-authored pose.
  guard_core: { move: "guard_high", clipName: "bx_guard_high", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  // Repeating low-centre block holds the gloves in front of the ribs while Body Guard is held.
  guard_low: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_center_block"), pack: "core", loop: true, timeScale: 0.76, fadeSeconds: 0.06 },
  guard_ara: { move: "guard_high", clipName: "ara_block", mixamoClipName: mixamoClip("bouncing_fight_idle_with_guard_up"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  guard_m2m: { move: "guard_high", clipName: "m2m_defend", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  block_impact: { move: "block_impact", clipName: "bx_block_impact", pack: "core", loop: false, timeScale: 1.5, fadeSeconds: 0.025 },
  block_high_center: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_center_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  block_low_center: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_center_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  block_high_left: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_left_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  block_high_right: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_right_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  block_low_left: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_left_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  block_low_right: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_right_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.035 },
  combo_body_long: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_long"), mixamoImpactFraction: 0.64, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  combo_body_medium: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_medium"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  combo_body_short: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_short"), mixamoImpactFraction: 0.60, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  combo_head_long: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("jab_cross_long"), mixamoImpactFraction: 0.64, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  combo_head_medium: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("medium_jab_cross_to_the_head"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  combo_head_short: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("short_jab_cross"), mixamoImpactFraction: 0.60, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.05 },
  body_jab_long: { move: "body_hook_left", clipName: "bx_body_hook_left", mixamoClipName: mixamoClip("long_body_lead_jab"), mixamoImpactFraction: 0.48, pack: "core", loop: false, timeScale: 1.15, fadeSeconds: 0.05 },
  slip_left: { move: "slip_left", clipName: "bx_slip_left", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.03 },
  slip_right: { move: "slip_right", clipName: "bx_slip_right", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.03 },
  bob_weave: { move: "bob_weave", clipName: "bx_duck_weave", pack: "core", loop: false, timeScale: 1.45, fadeSeconds: 0.04 },
  lean_back: { move: "lean_back", clipName: "bx_lean_back", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.035 },
  shoulder_roll: { move: "shoulder_roll", clipName: "bx_shoulder_roll", pack: "core", loop: false, timeScale: 1.42, fadeSeconds: 0.04 },
  rope_a_dope: { move: "rope_a_dope", clipName: "bx_rope_a_dope", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.09 },

  walk_fwd: { move: "footwork_forward", clipName: "bx_step_fwd", mixamoClipName: mixamoClip("walking_advancing_forward"), pack: "core", loop: true, timeScale: 1.25, fadeSeconds: 0.08 },
  walk_back: { move: "footwork_back", clipName: "bx_step_back", mixamoClipName: mixamoClip("walking_backwards"), pack: "core", loop: true, timeScale: 1.25, fadeSeconds: 0.08 },
  strafe_left: { move: "footwork_strafe_left", clipName: "bx_strafe_left", mixamoClipName: mixamoClip("left_side_step_walk"), pack: "core", loop: true, timeScale: 1.28, fadeSeconds: 0.075 },
  strafe_right: { move: "footwork_strafe_right", clipName: "bx_strafe_right", mixamoClipName: mixamoClip("long_right_side_step"), pack: "core", loop: true, timeScale: 1.28, fadeSeconds: 0.075 },
  pivot_left: { move: "pivot_left", clipName: "bx_pivot_left", mixamoClipName: mixamoClip("high_left_pivot"), pack: "core", loop: false, timeScale: 1.45, fadeSeconds: 0.045 },
  pivot_right: { move: "pivot_right", clipName: "bx_pivot_right", mixamoClipName: mixamoClip("high_right_pivot"), pack: "core", loop: false, timeScale: 1.45, fadeSeconds: 0.045 },
  retreat_dodge: { move: "retreat", clipName: "bx_lean_back", mixamoClipName: mixamoClip("boxing_dadge_retreat"), pack: "core", loop: false, timeScale: 1.4, fadeSeconds: 0.035 },

  hit_head: { move: "hit_head", clipName: "bx_hit_light_head", mixamoClipName: mixamoClip("medium_hit_to_head_from_straight_punch"), pack: "core", loop: false, timeScale: 1.32, fadeSeconds: 0.025 },
  hit_left: { move: "hit_left", clipName: "ara_hit_left", mixamoClipName: mixamoClip("light_hit_to_head_from_left_punch"), pack: "core", loop: false, timeScale: 1.32, fadeSeconds: 0.025 },
  hit_right: { move: "hit_right", clipName: "ara_hit_right", mixamoClipName: mixamoClip("light_hit_to_head_from_right_punch"), pack: "core", loop: false, timeScale: 1.32, fadeSeconds: 0.025 },
  hit_body: { move: "hit_body", clipName: "bx_hit_body_fold", mixamoClipName: mixamoClip("hit_to_body_by_straight_punch"), pack: "core", loop: false, timeScale: 1.28, fadeSeconds: 0.025 },
  hit_knockback: { move: "hit_heavy", clipName: "m2m_hit_knockback", mixamoClipName: mixamoClip("getting_rocked_by_a_big_uppercut"), pack: "core", loop: false, timeScale: 1.18, fadeSeconds: 0.025 },
  stagger: { move: "stagger", clipName: "bx_stagger_balance", mixamoClipName: mixamoClip("stumble_backwards"), pack: "core", loop: true, timeScale: 1.05, fadeSeconds: 0.08 },
  stumble_recover: { move: "stagger", clipName: "ara_stumble_recover", mixamoClipName: mixamoClip("crouch_to_stand"), pack: "core", loop: false, timeScale: 1.2, fadeSeconds: 0.06 },

  knockdown: { move: "knockdown", clipName: "bx_knockdown_drop", mixamoClipName: mixamoClip("knocked_out_falling_on_back"), pack: "core", loop: false, timeScale: 1.12, fadeSeconds: 0.04 },
  knockout_back: { move: "knockdown", clipName: "ara_death_backward", mixamoClipName: mixamoClip("knocked_out_falling_on_back"), pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.04 },
  grounded: { move: "grounded", clipName: "bx_grounded_down", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.15 },
  get_up: { move: "get_up", clipName: "bx_get_up_fight", mixamoClipName: mixamoClip("getting_up_from_back"), pack: "core", loop: false, timeScale: 1.08, fadeSeconds: 0.14 },
  recovery_shakeoff: { move: "recovery_shakeoff", clipName: "m2m_idle_shakeoff", mixamoClipName: mixamoClip("crouch_to_stand"), pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.14 },

  walk_standard: { move: "entrance_walk", clipName: "ara_walk", mixamoClipName: mixamoClip("entring_ring"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  walk_cautious_pro: { move: "entrance_walk", clipName: "m2m_walk_cautious", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  walk_formal_champion: { move: "entrance_walk", clipName: "m2m_walk_formal", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  entrance_salute: { move: "entrance_salute", clipName: "m2m_salute", mixamoClipName: mixamoClip("quick_formal_bow"), pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.16 },
  entrance_bow: { move: "entrance_salute", clipName: "ara_bow", mixamoClipName: mixamoClip("quick_informal_bow"), pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.16 },

  cheer_standard: { move: "victory", clipName: "bx_victory_arms_raise", mixamoClipName: mixamoClip("victory_1"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.18 },
  victory_fist_pump: { move: "victory", clipName: "bx_victory_arms_raise", mixamoClipName: mixamoClip("victory_1"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.18 },
  defeat_slump: { move: "defeat", clipName: "bx_defeat_slump", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_groove: { move: "victory_dance", clipName: "ara_dance_groove", mixamoClipName: mixamoClip("taunt"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_bounce: { move: "victory_dance", clipName: "ara_dance_bounce", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_body_roll: { move: "victory_dance", clipName: "m2m_dance_body_roll", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_siu: { move: "victory", clipName: "ara_siu_celebration", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_backflip: { move: "victory_dance", clipName: "ara_dance_bounce", mixamoClipName: mixamoClip("celebration_backflip"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_bboy_hip_hop_move: { move: "victory_dance", clipName: "ara_dance_groove", mixamoClipName: mixamoClip("celebration_bboy_hip_hop_move"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_house_dancing: { move: "victory_dance", clipName: "ara_dance_groove", mixamoClipName: mixamoClip("celebration_house_dancing"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_moonwalk: { move: "victory_dance", clipName: "ara_dance_bounce", mixamoClipName: mixamoClip("celebration_moonwalk"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_robot_hip_hop_dance: { move: "victory_dance", clipName: "ara_dance_bounce", mixamoClipName: mixamoClip("celebration_robot_hip_hop_dance"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_silly_dancing: { move: "victory_dance", clipName: "ara_dance_groove", mixamoClipName: mixamoClip("celebration_silly_dancing"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_tai_chi_dance: { move: "victory_dance", clipName: "ara_dance_groove", mixamoClipName: mixamoClip("celebration_tai_chi_dance"), pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
};

/**
 * Exact sagittal-plane mirror for Southpaw conversion on Ara3D symmetric bind skeletons:
 * Left* <-> Right*, quaternion (x, y, z, w) -> (x, -y, -z, w), Hips translation x -> -x.
 */
export function mirrorClipForSouthpaw(source: THREE.AnimationClip): THREE.AnimationClip {
  const mirroredTracks = source.tracks.map((track) => {
    const cloned = track.clone();
    const dotIdx = cloned.name.indexOf(".");
    const nodeName = dotIdx >= 0 ? cloned.name.slice(0, dotIdx) : cloned.name;
    const prop = dotIdx >= 0 ? cloned.name.slice(dotIdx) : "";

    let swappedName = nodeName;
    if (nodeName.startsWith("Left")) swappedName = "Right" + nodeName.slice(4);
    else if (nodeName.startsWith("Right")) swappedName = "Left" + nodeName.slice(5);
    cloned.name = `${swappedName}${prop}`;

    if (prop === ".quaternion") {
      const vals = cloned.values as Float32Array;
      for (let i = 0; i < vals.length; i += 4) {
        vals[i + 1] = -vals[i + 1];
        vals[i + 2] = -vals[i + 2];
      }
    } else if (prop === ".position" && swappedName === "Hips") {
      const vals = cloned.values as Float32Array;
      for (let i = 0; i < vals.length; i += 3) {
        vals[i] = -vals[i];
      }
    }
    return cloned;
  });

  return new THREE.AnimationClip(`${source.name}__southpaw`, source.duration, mirroredTracks);
}


export type PhysicalPunchHand = "left" | "right";

/** Canonical orthodox hand expected for each single-hand combat animation. */
export function expectedPhysicalHandForMove(move: CombatMoveType): PhysicalPunchHand | "both" | null {
  switch (move) {
    case "jab":
    case "hook_left":
    case "uppercut_left":
    case "body_hook_left":
      return "left";
    case "cross":
    case "hook_right":
    case "uppercut_right":
    case "overhand":
    case "body_hook_right":
      return "right";
    case "combo":
      return "both";
    default:
      return null;
  }
}

/** True when an animation contains at least one articulated track for the hand. */
export function clipHasPhysicalHand(
  clip: THREE.AnimationClip,
  hand: PhysicalPunchHand,
): boolean {
  const prefix = hand === "left" ? "Left" : "Right";
  return clip.tracks.some((track) => {
    const nodeName = track.name.split(".")[0]?.replace(/^.*:/, "") ?? "";
    return nodeName === `${prefix}Arm` ||
      nodeName === `${prefix}ForeArm` ||
      nodeName === `${prefix}Hand`;
  });
}

/**
 * Decide whether the selected clip must be mirrored. This corrects a source
 * clip whose keyframes animate the opposite arm, then applies southpaw stance
 * conversion. XOR is intentional: a source-side correction and southpaw
 * conversion cancel when both are needed.
 */
/**
 * Deterministic animation activity score for a physical arm. Quaternion tracks
 * use rotational change from their first key; position tracks use translation.
 * The score is used only to detect a clearly mislabelled one-arm punch take.
 */
export function physicalHandMotionScore(
  clip: THREE.AnimationClip,
  hand: PhysicalPunchHand,
): number {
  const prefix = hand === "left" ? "Left" : "Right";
  let score = 0;
  for (const track of clip.tracks) {
    const nodeName = track.name.split(".")[0]?.replace(/^.*:/, "") ?? "";
    if (
      nodeName !== `${prefix}Arm` &&
      nodeName !== `${prefix}ForeArm` &&
      nodeName !== `${prefix}Hand`
    ) continue;

    const valueSize = track.getValueSize();
    const values = track.values as ArrayLike<number>;
    if (valueSize < 2 || values.length < valueSize * 2) continue;
    let peakChange = 0;

    for (let offset = valueSize; offset < values.length; offset += valueSize) {
      if (track.name.endsWith(".quaternion") && valueSize === 4) {
        const dot =
          values[0] * values[offset] +
          values[1] * values[offset + 1] +
          values[2] * values[offset + 2] +
          values[3] * values[offset + 3];
        peakChange = Math.max(peakChange, 1 - Math.min(1, Math.abs(dot)));
      } else if (track.name.endsWith(".position") && valueSize === 3) {
        const dx = values[offset] - values[0];
        const dy = values[offset + 1] - values[1];
        const dz = values[offset + 2] - values[2];
        peakChange = Math.max(peakChange, Math.hypot(dx, dy, dz));
      }
    }
    score += peakChange;
  }
  return score;
}

export function shouldMirrorClipForPunchHand(
  clip: THREE.AnimationClip,
  expectedHand: PhysicalPunchHand | "both" | null,
  mirrorForSouthpaw: boolean,
): boolean {
  let sourceHandCorrection = false;
  if (expectedHand === "left" || expectedHand === "right") {
    const opposite = expectedHand === "left" ? "right" : "left";
    const expectedScore = physicalHandMotionScore(clip, expectedHand);
    const oppositeScore = physicalHandMotionScore(clip, opposite);
    const expectedIsClearlyInactive =
      !clipHasPhysicalHand(clip, expectedHand) ||
      (oppositeScore > 0.12 && expectedScore < oppositeScore * 0.38);
    sourceHandCorrection =
      expectedIsClearlyInactive && clipHasPhysicalHand(clip, opposite);
  }
  return Boolean(mirrorForSouthpaw) !== sourceHandCorrection;
}

/** Every Mixamo clip currently referenced by a combat or presentation state. */
export function mixamoMappedClipNames(): string[] {
  return [...new Set(
    Object.values(CLIP_CATALOGUE)
      .map((entry) => entry.mixamoClipName)
      .filter((name): name is string => Boolean(name)),
  )];
}
