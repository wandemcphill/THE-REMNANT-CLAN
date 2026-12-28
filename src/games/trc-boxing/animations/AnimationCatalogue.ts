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

export interface ClipDescriptor {
  move: CombatMoveType;
  /** Exact clip name inside boxing_core_clips.glb or boxing_showcase_clips.glb */
  clipName: string;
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
  // FK-Verified Symmetric Pro Boxing Stance & Guard (both gloves high at chin level!)
  idle_pro: { move: "idle", clipName: "ara_fight_idle", pack: "core", loop: true, timeScale: 1.08, fadeSeconds: 0.09 },
  idle_ara: { move: "idle", clipName: "ara_fight_idle", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  idle_m2m: { move: "idle", clipName: "m2m_fighting_idle", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.1 },
  idle_tired: { move: "idle_tired", clipName: "m2m_tired_hunched", pack: "core", loop: true, timeScale: 0.9, fadeSeconds: 0.14 },
  idle_hurt: { move: "idle_tired", clipName: "m2m_idle_hurt", pack: "core", loop: true, timeScale: 0.95, fadeSeconds: 0.14 },

  // FK-Verified Straight Punches (chin-height, dead-center reach, crisp snap)
  jab_pro: { move: "jab", clipName: "m2m_punch_jab", pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.33, fadeSeconds: 0.035 },
  jab_fast: { move: "jab", clipName: "m2m_punch_jab", pack: "core", loop: false, timeScale: 2.55, impactFraction: 0.33, fadeSeconds: 0.035 },
  jab_snap: { move: "jab", clipName: "m2m_punch_jab", pack: "core", loop: false, timeScale: 2.48, impactFraction: 0.33, fadeSeconds: 0.035 },
  cross_pro: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.33, fadeSeconds: 0.04 },
  cross_straight: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.45, impactFraction: 0.33, fadeSeconds: 0.04 },
  cross_power: { move: "cross", clipName: "m2m_punch_cross", pack: "core", loop: false, timeScale: 2.25, impactFraction: 0.33, fadeSeconds: 0.04 },

  // FK-Verified Symmetric Sweeping Hooks (head height +0.48m, full right & left power!)
  hook_left: { move: "hook_left", clipName: "bx_uppercut_right", pack: "core", loop: false, timeScale: 2.3, impactFraction: 0.35, fadeSeconds: 0.04, mirror: true },
  hook_left_pro: { move: "hook_left", clipName: "bx_uppercut_right", pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.35, fadeSeconds: 0.04, mirror: true },
  hook_right: { move: "hook_right", clipName: "bx_uppercut_right", pack: "core", loop: false, timeScale: 2.35, impactFraction: 0.35, fadeSeconds: 0.04 },
  overhand: { move: "overhand", clipName: "ara_punch", pack: "core", loop: false, timeScale: 1.9, impactFraction: 0.5, fadeSeconds: 0.045 },

  // FK-Verified Symmetric Rising Uppercuts (drives upward to chin height +0.60m, 0.78m forward!)
  uppercut_left: { move: "uppercut_left", clipName: "bx_uppercut_left", pack: "core", loop: false, timeScale: 1.85, impactFraction: 0.5, fadeSeconds: 0.04 },
  uppercut_right: { move: "uppercut_right", clipName: "bx_uppercut_left", pack: "core", loop: false, timeScale: 1.85, impactFraction: 0.5, fadeSeconds: 0.04, mirror: true },

  // FK-Verified Symmetric Body Hooks (rips low across ribs at 0.78m forward!)
  body_hook_left: { move: "body_hook_left", clipName: "ara_punch_low", pack: "core", loop: false, timeScale: 2.15, impactFraction: 0.33, fadeSeconds: 0.04, mirror: true },
  body_hook_right: { move: "body_hook_right", clipName: "ara_punch_low", pack: "core", loop: false, timeScale: 2.15, impactFraction: 0.33, fadeSeconds: 0.04 },
  punch_combo: { move: "combo", clipName: "ara_punch_combo", pack: "core", loop: false, timeScale: 2.15, impactFraction: 0.33, fadeSeconds: 0.045 },

  guard_pro: { move: "guard_high", clipName: "ara_block", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  guard_ara: { move: "guard_high", clipName: "ara_block", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  guard_m2m: { move: "guard_high", clipName: "ara_block", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.045 },
  block_impact: { move: "block_impact", clipName: "bx_block_impact", pack: "core", loop: false, timeScale: 1.5, fadeSeconds: 0.025 },
  slip_left: { move: "slip_left", clipName: "bx_slip_left", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.03 },
  slip_right: { move: "slip_right", clipName: "bx_slip_right", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.03 },
  bob_weave: { move: "bob_weave", clipName: "bx_duck_weave", pack: "core", loop: false, timeScale: 1.45, fadeSeconds: 0.04 },
  lean_back: { move: "lean_back", clipName: "bx_lean_back", pack: "core", loop: false, timeScale: 1.55, fadeSeconds: 0.035 },
  shoulder_roll: { move: "shoulder_roll", clipName: "bx_shoulder_roll", pack: "core", loop: false, timeScale: 1.42, fadeSeconds: 0.04 },
  rope_a_dope: { move: "rope_a_dope", clipName: "bx_rope_a_dope", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.09 },

  walk_fwd: { move: "footwork_forward", clipName: "bx_step_fwd", pack: "core", loop: true, timeScale: 1.38, fadeSeconds: 0.075 },
  walk_back: { move: "footwork_back", clipName: "bx_step_back", pack: "core", loop: true, timeScale: 1.38, fadeSeconds: 0.075 },
  strafe_left: { move: "footwork_strafe_left", clipName: "bx_strafe_left", pack: "core", loop: true, timeScale: 1.38, fadeSeconds: 0.07 },
  strafe_right: { move: "footwork_strafe_right", clipName: "bx_strafe_right", pack: "core", loop: true, timeScale: 1.38, fadeSeconds: 0.07 },
  pivot_left: { move: "pivot_left", clipName: "bx_pivot_left", pack: "core", loop: false, timeScale: 1.5, fadeSeconds: 0.045 },
  pivot_right: { move: "pivot_right", clipName: "bx_pivot_right", pack: "core", loop: false, timeScale: 1.5, fadeSeconds: 0.045 },
  retreat_dodge: { move: "retreat", clipName: "bx_lean_back", pack: "core", loop: false, timeScale: 1.5, fadeSeconds: 0.035 },

  hit_head: { move: "hit_head", clipName: "bx_hit_light_head", pack: "core", loop: false, timeScale: 1.38, fadeSeconds: 0.025 },
  hit_left: { move: "hit_left", clipName: "ara_hit_left", pack: "core", loop: false, timeScale: 1.38, fadeSeconds: 0.025 },
  hit_right: { move: "hit_right", clipName: "ara_hit_right", pack: "core", loop: false, timeScale: 1.38, fadeSeconds: 0.025 },
  hit_body: { move: "hit_body", clipName: "bx_hit_body_fold", pack: "core", loop: false, timeScale: 1.32, fadeSeconds: 0.025 },
  hit_knockback: { move: "hit_heavy", clipName: "bx_hit_heavy_head", pack: "core", loop: false, timeScale: 1.25, fadeSeconds: 0.025 },
  stagger: { move: "stagger", clipName: "bx_stagger_balance", pack: "core", loop: true, timeScale: 1.1, fadeSeconds: 0.08 },
  stumble_recover: { move: "stagger", clipName: "ara_stumble_recover", pack: "core", loop: false, timeScale: 1.22, fadeSeconds: 0.06 },

  knockdown: { move: "knockdown", clipName: "bx_knockdown_drop", pack: "core", loop: false, timeScale: 1.12, fadeSeconds: 0.04 },
  knockout_back: { move: "knockdown", clipName: "ara_death_backward", pack: "core", loop: false, timeScale: 1.12, fadeSeconds: 0.04 },
  grounded: { move: "grounded", clipName: "bx_grounded_down", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.15 },
  get_up: { move: "get_up", clipName: "bx_get_up_fight", pack: "core", loop: false, timeScale: 1.08, fadeSeconds: 0.14 },
  recovery_shakeoff: { move: "recovery_shakeoff", clipName: "m2m_idle_shakeoff", pack: "core", loop: false, timeScale: 1.1, fadeSeconds: 0.14 },

  walk_standard: { move: "entrance_walk", clipName: "ara_walk", pack: "core", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  walk_cautious_pro: { move: "entrance_walk", clipName: "m2m_walk_cautious", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  walk_formal_champion: { move: "entrance_walk", clipName: "m2m_walk_formal", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.18 },
  entrance_salute: { move: "entrance_salute", clipName: "m2m_salute", pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.16 },
  entrance_bow: { move: "entrance_salute", clipName: "ara_bow", pack: "showcase", loop: false, timeScale: 1.1, fadeSeconds: 0.16 },

  cheer_standard: { move: "victory", clipName: "bx_victory_arms_raise", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.18 },
  victory_fist_pump: { move: "victory", clipName: "bx_victory_arms_raise", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.18 },
  defeat_slump: { move: "defeat", clipName: "bx_defeat_slump", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_groove: { move: "victory_dance", clipName: "ara_dance_groove", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_bounce: { move: "victory_dance", clipName: "ara_dance_bounce", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_body_roll: { move: "victory_dance", clipName: "m2m_dance_body_roll", pack: "showcase", loop: true, timeScale: 1.0, fadeSeconds: 0.2 },
  celebration_siu: { move: "victory", clipName: "ara_siu_celebration", pack: "showcase", loop: false, timeScale: 1.0, fadeSeconds: 0.2 },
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
