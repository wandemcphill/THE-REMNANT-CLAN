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
  | "block_high"
  | "block_low"
  | "slip_left"
  | "slip_right"
  | "bob_weave"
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
  | "get_up"
  | "recovery_shakeoff"
  | "entrance_walk"
  | "entrance_salute"
  | "victory"
  | "victory_dance";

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
}

export const CLIP_CATALOGUE: Record<string, ClipDescriptor> = {
  idle_ara: { move: "idle", clipName: "ara_fight_idle", mixamoClipName: mixamoClip("fighting_idle"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  idle_m2m: { move: "idle", clipName: "m2m_fighting_idle", mixamoClipName: mixamoClip("bouncing_boxing_idle"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  idle_tired: { move: "idle_tired", clipName: "m2m_tired_hunched", pack: "core", loop: true, timeScale: 0.9, fadeSeconds: 0.25 },
  idle_hurt: { move: "idle_tired", clipName: "m2m_idle_hurt", pack: "core", loop: true, timeScale: 0.95, fadeSeconds: 0.25 },

  jab_fast: { move: "jab", clipName: "m2m_fighting_left_jab", mixamoClipName: mixamoClip("long_head_jab"), mixamoImpactFraction: 0.47, pack: "core", loop: false, timeScale: 1.45, impactFraction: 0.46, fadeSeconds: 0.08 },
  jab_snap: { move: "jab", clipName: "m2m_punch_jab", mixamoClipName: mixamoClip("medium_head_jab"), mixamoImpactFraction: 0.46, pack: "core", loop: false, timeScale: 1.5, impactFraction: 0.45, fadeSeconds: 0.08 },
  cross_straight: { move: "cross", clipName: "m2m_fighting_right_jab", pack: "core", loop: false, timeScale: 1.38, impactFraction: 0.4, fadeSeconds: 0.09 },
  cross_power: { move: "cross", clipName: "ara_punch", pack: "core", loop: false, timeScale: 1.3, impactFraction: 0.42, fadeSeconds: 0.1 },

  hook_left: { move: "hook_left", clipName: "m2m_melee_hook_rec", mixamoClipName: mixamoClip("mid_hook_punch_to_the_head"), mixamoImpactFraction: 0.52, pack: "core", loop: false, timeScale: 1.25, impactFraction: 0.44, fadeSeconds: 0.1 },
  hook_right: { move: "hook_right", clipName: "m2m_melee_hook", mixamoClipName: mixamoClip("long_hook_punch_to_the_head"), mixamoImpactFraction: 0.54, pack: "core", loop: false, timeScale: 1.22, impactFraction: 0.48, fadeSeconds: 0.1 },
  overhand: { move: "overhand", clipName: "m2m_overhandthrow", pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.6, fadeSeconds: 0.12 },

  uppercut_left: { move: "uppercut_left", clipName: "bx_uppercut_left", pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.48, fadeSeconds: 0.1 },
  uppercut_right: { move: "uppercut_right", clipName: "bx_uppercut_right", mixamoClipName: mixamoClip("uppercut_to_the_body"), mixamoImpactFraction: 0.55, pack: "core", loop: false, timeScale: 1.32, impactFraction: 0.48, fadeSeconds: 0.1 },

  body_hook_left: { move: "body_hook_left", clipName: "bx_body_hook_left", mixamoClipName: mixamoClip("hook_to_body"), mixamoImpactFraction: 0.52, pack: "core", loop: false, timeScale: 1.28, impactFraction: 0.45, fadeSeconds: 0.1 },
  body_hook_right: { move: "body_hook_right", clipName: "ara_punch_low", mixamoClipName: mixamoClip("long_hook_punch_to_body"), mixamoImpactFraction: 0.54, pack: "core", loop: false, timeScale: 1.35, impactFraction: 0.45, fadeSeconds: 0.1 },
  punch_combo: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("4_punch_combo"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.3, impactFraction: 0.52, fadeSeconds: 0.1 },

  guard_ara: { move: "guard_high", clipName: "ara_block", mixamoClipName: mixamoClip("bouncing_fight_idle_with_guard_up"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  guard_m2m: { move: "guard_high", clipName: "m2m_defend", mixamoClipName: mixamoClip("bouncing_fight_idle_with_guard_up"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  block_high_center: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_center_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  block_low_center: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_center_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  block_high_left: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_left_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  block_high_right: { move: "block_high", clipName: "ara_block", mixamoClipName: mixamoClip("high_right_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  block_low_left: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_left_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  block_low_right: { move: "block_low", clipName: "ara_block", mixamoClipName: mixamoClip("low_right_block"), pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.04 },
  combo_body_long: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_long"), mixamoImpactFraction: 0.64, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  combo_body_medium: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_medium"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  combo_body_short: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("body_jab_cross_short"), mixamoImpactFraction: 0.60, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  combo_head_long: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("jab_cross_long"), mixamoImpactFraction: 0.64, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  combo_head_medium: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("medium_jab_cross_to_the_head"), mixamoImpactFraction: 0.62, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  combo_head_short: { move: "combo", clipName: "ara_punch_combo", mixamoClipName: mixamoClip("short_jab_cross"), mixamoImpactFraction: 0.60, pack: "core", loop: false, timeScale: 1.0, fadeSeconds: 0.08 },
  body_jab_long: { move: "body_hook_left", clipName: "bx_body_hook_left", mixamoClipName: mixamoClip("long_body_lead_jab"), mixamoImpactFraction: 0.48, pack: "core", loop: false, timeScale: 1.15, fadeSeconds: 0.08 },
  slip_left: { move: "slip_left", clipName: "m2m_dodge_left", pack: "core", loop: false, timeScale: 1.4, fadeSeconds: 0.08 },
  slip_right: { move: "slip_right", clipName: "m2m_dodge_right", pack: "core", loop: false, timeScale: 1.4, fadeSeconds: 0.08 },
  bob_weave: { move: "bob_weave", clipName: "bx_bob_weave", pack: "core", loop: false, timeScale: 1.25, fadeSeconds: 0.1 },
  shoulder_roll: { move: "shoulder_roll", clipName: "bx_shoulder_roll", pack: "core", loop: false, timeScale: 1.25, fadeSeconds: 0.09 },
  rope_a_dope: { move: "rope_a_dope", clipName: "bx_rope_a_dope", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.15 },

  walk_fwd: { move: "footwork_forward", clipName: "m2m_walk", mixamoClipName: mixamoClip("walking_advancing_forward"), pack: "core", loop: true, timeScale: 1.15, fadeSeconds: 0.14 },
  walk_back: { move: "footwork_back", clipName: "m2m_walk_backwards", mixamoClipName: mixamoClip("walking_backwards"), pack: "core", loop: true, timeScale: 1.15, fadeSeconds: 0.14 },
  strafe_left: { move: "footwork_strafe_left", clipName: "m2m_strafe_left", mixamoClipName: mixamoClip("left_side_step_walk"), pack: "core", loop: true, timeScale: 1.2, fadeSeconds: 0.12 },
  strafe_right: { move: "footwork_strafe_right", clipName: "m2m_strafe_right", mixamoClipName: mixamoClip("long_right_side_step"), pack: "core", loop: true, timeScale: 1.2, fadeSeconds: 0.12 },
  pivot_left: { move: "pivot_left", clipName: "ara_turn_left_45", mixamoClipName: mixamoClip("high_left_pivot"), pack: "core", loop: false, timeScale: 1.4, fadeSeconds: 0.1 },
  pivot_right: { move: "pivot_right", clipName: "ara_turn_right_45", mixamoClipName: mixamoClip("high_right_pivot"), pack: "core", loop: false, timeScale: 1.4, fadeSeconds: 0.1 },
  retreat_dodge: { move: "retreat", clipName: "m2m_dodge_back", mixamoClipName: mixamoClip("boxing_dadge_retreat"), pack: "core", loop: false, timeScale: 1.35, fadeSeconds: 0.09 },

  hit_head: { move: "hit_head", clipName: "m2m_hit_head", mixamoClipName: mixamoClip("medium_hit_to_head_from_straight_punch"), pack: "core", loop: false, timeScale: 1.2, fadeSeconds: 0.06 },
  hit_left: { move: "hit_left", clipName: "ara_hit_left", mixamoClipName: mixamoClip("light_hit_to_head_from_left_punch"), pack: "core", loop: false, timeScale: 1.25, fadeSeconds: 0.06 },
  hit_right: { move: "hit_right", clipName: "ara_hit_right", mixamoClipName: mixamoClip("light_hit_to_head_from_right_punch"), pack: "core", loop: false, timeScale: 1.25, fadeSeconds: 0.06 },
  hit_body: { move: "hit_body", clipName: "m2m_hit_chest", mixamoClipName: mixamoClip("hit_to_body_by_straight_punch"), pack: "core", loop: false, timeScale: 1.2, fadeSeconds: 0.06 },
  hit_knockback: { move: "hit_heavy", clipName: "m2m_hit_knockback", mixamoClipName: mixamoClip("getting_rocked_by_a_big_uppercut"), pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.06 },
  stagger: { move: "stagger", clipName: "m2m_dizzy", mixamoClipName: mixamoClip("stumble_backwards"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.15 },
  stumble_recover: { move: "stagger", clipName: "ara_stumble_recover", mixamoClipName: mixamoClip("crouch_to_stand"), pack: "core", loop: false, timeScale: 1.15, fadeSeconds: 0.1 },

  knockdown: { move: "knockdown", clipName: "ara_knockdown", mixamoClipName: mixamoClip("knocked_out_falling_on_back"), pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.08 },
  knockout_back: { move: "knockdown", clipName: "ara_death_backward", mixamoClipName: mixamoClip("knocked_out_falling_on_back"), pack: "core", loop: false, timeScale: 1.05, fadeSeconds: 0.08 },
  get_up: { move: "get_up", clipName: "ara_get_up_face_up", mixamoClipName: mixamoClip("getting_up_from_back"), pack: "core", loop: false, timeScale: 1.05, fadeSeconds: 0.15 },
  recovery_shakeoff: { move: "recovery_shakeoff", clipName: "m2m_idle_shakeoff", mixamoClipName: mixamoClip("crouch_to_stand"), pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.15 },

  walk_standard: { move: "entrance_walk", clipName: "ara_walk", mixamoClipName: mixamoClip("entring_ring"), pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  walk_cautious_pro: { move: "entrance_walk", clipName: "m2m_walk_cautious", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  walk_formal_champion: { move: "entrance_walk", clipName: "m2m_walk_formal", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  entrance_salute: { move: "entrance_salute", clipName: "m2m_salute", mixamoClipName: mixamoClip("quick_formal_bow"), pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.18 },
  entrance_bow: { move: "entrance_salute", clipName: "ara_bow", mixamoClipName: mixamoClip("quick_informal_bow"), pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.18 },

  cheer_standard: { move: "victory", clipName: "m2m_victory", mixamoClipName: mixamoClip("victory_1"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  victory_fist_pump: { move: "victory", clipName: "m2m_victory_fist_pump", mixamoClipName: mixamoClip("victory_1"), pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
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

/** Every Mixamo clip currently referenced by a combat or presentation state. */
export function mixamoMappedClipNames(): string[] {
  return [...new Set(
    Object.values(CLIP_CATALOGUE)
      .map((entry) => entry.mixamoClipName)
      .filter((name): name is string => Boolean(name)),
  )];
}
