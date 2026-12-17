/**
 * TRC ARENA — PENALTY CLASH
 * Mixamo clips that are actually played on the footballers, plus retargeting.
 *
 * Every file below was parsed with Three.js FBXLoader (FBX 7700, 65 bones). Clips that
 * look like the right name but are the wrong motion are intentionally absent:
 *  - Standing W_Briefcase Idle — the figure is holding a briefcase
 *  - Brutal To Happy Walking — a mood-change walk, not a celebration
 *  - Pick Up Item — the hips travel 5.1 m, so an in-place playback skates past the trophy
 *  - Idle Transition — a 2.9 s non-looping blend (19° seam). It is only the skinned mesh.
 *  - left/right strafe walking — 1.6 m/s. A penalty dive is about 4.3 m/s, which is the fast strafe.
 */

import * as THREE from 'three';
import { PENALTY_ASSET_PATHS } from '../assets/assetManifest';
import type { RunUpStyle } from '../types';

export type MixamoClipKey =
  | 'idle'
  | 'walking'
  | 'running'
  | 'offensive_idle'
  | 'jump'
  | 'left_strafe'
  | 'right_strafe'
  | 'weight_shift'
  | 'look_around'
  | 'happy_hand_gesture'
  | 'being_cocky'
  | 'shaking_head'
  | 'relieved_sigh';

export interface MixamoClipEntry {
  key: MixamoClipKey;
  url: string;
  tier: 'essential' | 'secondary';
  /** Lock hips XZ to the first frame so the group can move the player. Keep hips Y (bob, crouch, jump). */
  inPlaceRoot: boolean;
  loop: boolean;
}

export const MIXAMO_BASE_CHARACTER_URL = PENALTY_ASSET_PATHS.mixamo.baseCharacter;

export const MIXAMO_CLIP_MANIFEST: readonly MixamoClipEntry[] = [
  { key: 'idle', url: PENALTY_ASSET_PATHS.mixamo.idle, tier: 'essential', inPlaceRoot: true, loop: true },
  { key: 'offensive_idle', url: PENALTY_ASSET_PATHS.mixamo.offensiveIdle, tier: 'essential', inPlaceRoot: true, loop: true },
  { key: 'walking', url: PENALTY_ASSET_PATHS.mixamo.walking, tier: 'essential', inPlaceRoot: true, loop: true },
  { key: 'running', url: PENALTY_ASSET_PATHS.mixamo.running, tier: 'essential', inPlaceRoot: true, loop: true },
  { key: 'jump', url: PENALTY_ASSET_PATHS.mixamo.jump, tier: 'secondary', inPlaceRoot: true, loop: false },
  { key: 'left_strafe', url: PENALTY_ASSET_PATHS.mixamo.leftStrafe, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'right_strafe', url: PENALTY_ASSET_PATHS.mixamo.rightStrafe, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'weight_shift', url: PENALTY_ASSET_PATHS.mixamo.weightShift, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'look_around', url: PENALTY_ASSET_PATHS.mixamo.lookAround, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'happy_hand_gesture', url: PENALTY_ASSET_PATHS.mixamo.happyHandGesture, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'being_cocky', url: PENALTY_ASSET_PATHS.mixamo.beingCocky, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'shaking_head', url: PENALTY_ASSET_PATHS.mixamo.shakingHeadNo, tier: 'secondary', inPlaceRoot: true, loop: true },
  { key: 'relieved_sigh', url: PENALTY_ASSET_PATHS.mixamo.relievedSigh, tier: 'secondary', inPlaceRoot: true, loop: true },
] as const;

/**
 * Root travel of the clip at timeScale 1, in metres, after the rig is scaled to 1.8 m.
 * Measured from the hips position track (centimetres in the FBX) divided by 100.
 * running 293.8 cm / 0.70 s, walking 165.4 cm / 1.03 s, strafe 289 cm / 0.67 s.
 */
export const MIXAMO_CLIP_ROOT_SPEED_MPS: Partial<Record<MixamoClipKey, number>> = {
  walking: 1.606,
  running: 4.197,
  left_strafe: 4.313,
  right_strafe: 4.313,
};

const LOCOMOTION_PHASE: ReadonlySet<MixamoClipKey> = new Set(['walking', 'running']);

export function clipsShareLocomotionPhase(from: MixamoClipKey | null, to: MixamoClipKey): boolean {
  return from !== null && LOCOMOTION_PHASE.has(from) && LOCOMOTION_PHASE.has(to);
}

/** Match the clip's stride to how fast the group actually moved this frame. */
export function locomotionTimeScale(groundSpeedMps: number, clip: MixamoClipKey): number {
  const clipSpeed = MIXAMO_CLIP_ROOT_SPEED_MPS[clip];
  if (!clipSpeed || !(groundSpeedMps > 0)) return 1;
  const scale = groundSpeedMps / clipSpeed;
  return Math.min(1.35, Math.max(0.6, scale));
}

/**
 * Walk under 2.05 m/s and for the slow run-up. Run otherwise.
 * A stutter or stop-and-go freeze uses the athletic ready clip, not a half-speed run.
 */
export function chooseApproachClip(style: RunUpStyle, paused: boolean, groundSpeedMps: number): MixamoClipKey {
  if (paused) return 'offensive_idle';
  if (style === 'slow_deliberate' || groundSpeedMps < 2.05) return 'walking';
  return 'running';
}

/**
 * The keeper faces +Z. Mixamo's left strafe travels +X, which is the keeper's left
 * and the side this game calls a dive to the right.
 */
export function strafeClipForWorldX(worldX: number): 'left_strafe' | 'right_strafe' {
  return worldX >= 0 ? 'left_strafe' : 'right_strafe';
}

export function stepGroundSpeed(previous: THREE.Vector3, current: THREE.Vector3, dt: number): number {
  const speed = dt > 0.0001 ? previous.distanceTo(current) / dt : 0;
  previous.copy(current);
  return speed;
}

export function getCanonicalBoneName(rawBoneName: string): string {
  return rawBoneName.replace(/^mixamorig\d*[:_]?/i, '');
}

export function detectSkeletonPrefix(root: THREE.Object3D): string {
  let detected = 'mixamorig';
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) {
      const m = obj.name.match(/^(mixamorig\d*[:_]?)(Hips|Spine|Head)$/i);
      if (m) detected = m[1];
    }
  });
  return detected;
}

export function retargetMixamoTrackName(trackName: string, targetPrefix: string): string {
  const dotIdx = trackName.indexOf('.');
  if (dotIdx === -1) return trackName;
  const bonePart = trackName.slice(0, dotIdx);
  const propPart = trackName.slice(dotIdx);
  const match = bonePart.match(/^(mixamorig\d*[:_]?)(.+)$/i);
  if (!match) return trackName;
  return `${targetPrefix}${match[2]}${propPart}`;
}

function stabilizeQuaternionTrack(track: THREE.KeyframeTrack): THREE.KeyframeTrack {
  const cloned = track.clone();
  const values = cloned.values;
  for (let i = 4; i < values.length; i += 4) {
    const dot =
      values[i - 4] * values[i] +
      values[i - 3] * values[i + 1] +
      values[i - 2] * values[i + 2] +
      values[i - 1] * values[i + 3];
    if (dot < 0) {
      values[i] *= -1;
      values[i + 1] *= -1;
      values[i + 2] *= -1;
      values[i + 3] *= -1;
    }
  }
  return cloned;
}

/** Keep the vertical bob. Drop the horizontal travel so the skeleton stays under the group. */
function inplaceHipsPosition(track: THREE.KeyframeTrack): THREE.KeyframeTrack {
  const cloned = track.clone();
  const values = cloned.values;
  if (values.length < 3) return cloned;
  const originX = values[0];
  const originZ = values[2];
  for (let i = 0; i < values.length; i += 3) {
    values[i] = originX;
    values[i + 2] = originZ;
  }
  return cloned;
}

export function retargetClipToSkeleton(
  sourceClip: THREE.AnimationClip,
  targetPrefix: string,
  inPlaceRoot = true,
  clipName?: string,
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of sourceClip.tracks) {
    const retargetedName = retargetMixamoTrackName(track.name, targetPrefix);
    if (retargetedName.endsWith('.quaternion')) {
      const cloned = stabilizeQuaternionTrack(track);
      cloned.name = retargetedName;
      tracks.push(cloned);
      continue;
    }
    if (/Hips\.position$/i.test(retargetedName)) {
      const cloned = inPlaceRoot ? inplaceHipsPosition(track) : track.clone();
      cloned.name = retargetedName;
      tracks.push(cloned);
    }
  }
  return new THREE.AnimationClip(clipName ?? sourceClip.name, sourceClip.duration, tracks);
}

export function indexMixamoBones(root: THREE.Object3D): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) {
      const canonical = getCanonicalBoneName(obj.name);
      // Idle Transition (1).fbx stores an identity end-bone as a child with the same name.
      // The first bone is the one the mixer binds, and the end-bone inherits it.
      if (!map.has(canonical)) {
        map.set(canonical, obj as THREE.Bone);
      }
    }
  });
  return map;
}
