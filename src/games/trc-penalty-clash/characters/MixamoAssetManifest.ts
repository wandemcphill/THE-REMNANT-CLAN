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
 *
 * Soccer clips in `/assets/trc-penalty-clash/motions` are Mixamo animation-only FBX (7700, mixamorig, no mesh).
 * The with-skin duplicates and the FBX 6100 Y Bot were not used. Stand To Roll travels 4.3 m forward, so it is not a dive.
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
  | 'relieved_sigh'
  | 'penalty_kick'
  | 'keeper_idle'
  | 'keeper_dive_right'
  | 'keeper_dive_left'
  | 'keeper_block'
  | 'keeper_leap'
  | 'jog_forward';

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
  // The kick carries its own run. Hips XZ stays in place; the group walks the penalty path.
  { key: 'penalty_kick', url: PENALTY_ASSET_PATHS.mixamo.penaltyKick, tier: 'essential', inPlaceRoot: true, loop: false },
  { key: 'keeper_idle', url: PENALTY_ASSET_PATHS.mixamo.keeperIdle, tier: 'essential', inPlaceRoot: true, loop: true },
  // Dive, block, and leap keep hips travel. That travel is the dive. The group stays on the line.
  { key: 'keeper_dive_right', url: PENALTY_ASSET_PATHS.mixamo.keeperDiveRight, tier: 'essential', inPlaceRoot: false, loop: false },
  { key: 'keeper_dive_left', url: PENALTY_ASSET_PATHS.mixamo.keeperDiveLeft, tier: 'essential', inPlaceRoot: false, loop: false },
  { key: 'keeper_block', url: PENALTY_ASSET_PATHS.mixamo.keeperBlock, tier: 'essential', inPlaceRoot: false, loop: false },
  { key: 'keeper_leap', url: PENALTY_ASSET_PATHS.mixamo.keeperLeap, tier: 'essential', inPlaceRoot: false, loop: false },
  { key: 'jog_forward', url: PENALTY_ASSET_PATHS.mixamo.jogForward, tier: 'secondary', inPlaceRoot: true, loop: true },
] as const;

/**
 * Clip time of the foot on the ball, the outstretched save, or the highest reach, and the full file length.
 * The dive cues are the reach, not the later moment the hips hit the ground.
 */
export const SOCCER_CLIP_CUE = {
  penalty_kick: { contactSec: 1.17, durationSec: 1.5 },
  keeper_dive_right: { contactSec: 1.28, durationSec: 3.4 },
  keeper_dive_left: { contactSec: 1.2, durationSec: 3.23 },
  keeper_block: { contactSec: 0.75, durationSec: 2.63 },
  keeper_leap: { contactSec: 0.83, durationSec: 2.9 },
} as const;

export function keeperSaveClip(
  direction: 'left' | 'center' | 'right',
  height: 'high' | 'mid' | 'low',
): 'keeper_dive_right' | 'keeper_dive_left' | 'keeper_block' | 'keeper_leap' {
  if (direction === 'right') return 'keeper_dive_right';
  if (direction === 'left') return 'keeper_dive_left';
  return height === 'high' ? 'keeper_leap' : 'keeper_block';
}

/** When the recorded strike actually happens if playback waits or speeds up to meet `gameContactSec`. */
export function recordedStrikeArrival(clipContactSec: number, gameContactSec: number): number {
  const play = clipPlaybackForContact(clipContactSec, gameContactSec);
  return play.startSec + clipContactSec / play.timeScale;
}

/** A dive starts during the run-up when there is time, so it is not played at double speed. */
export function clipPlaybackForContact(contactSec: number, targetSec: number): { timeScale: number; startSec: number } {
  if (targetSec >= contactSec) {
    return { timeScale: 1, startSec: targetSec - contactSec };
  }
  const timeScale = Math.min(1.65, contactSec / Math.max(0.35, targetSec));
  return { timeScale, startSec: 0 };
}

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
  jog_forward: 2.494,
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

function quaternionDot(values: ArrayLike<number>, a: number, b: number): number {
  return (
    values[a] * values[b] +
    values[a + 1] * values[b + 1] +
    values[a + 2] * values[b + 2] +
    values[a + 3] * values[b + 3]
  );
}

function quaternionAngle(values: ArrayLike<number>, a: number, b: number): number {
  return 2 * Math.acos(Math.min(1, Math.abs(quaternionDot(values, a, b))));
}

function stabilizeQuaternionTrack(track: THREE.KeyframeTrack): THREE.KeyframeTrack {
  const cloned = track.clone();
  const values = cloned.values;
  for (let i = 4; i < values.length; i += 4) {
    if (quaternionDot(values, i - 4, i) < 0) {
      values[i] *= -1;
      values[i + 1] *= -1;
      values[i + 2] *= -1;
      values[i + 3] *= -1;
    }
  }
  return cloned;
}

/**
 * A one-frame spike leaves and comes back. Real motion, such as a foot plant, keeps going.
 * Spikes are replaced with the blend of their neighbours. Sustained turns are left alone.
 */
function easeQuaternionSpikes(track: THREE.KeyframeTrack, spikeRadians = (32 * Math.PI) / 180): THREE.KeyframeTrack {
  const values = track.values;
  const count = values.length / 4;
  if (count < 3) return track;
  const prev = new THREE.Quaternion();
  const next = new THREE.Quaternion();
  const mid = new THREE.Quaternion();
  for (let i = 1; i < count - 1; i += 1) {
    const at = i * 4;
    const inbound = quaternionAngle(values, at - 4, at);
    const outbound = quaternionAngle(values, at, at + 4);
    const span = quaternionAngle(values, at - 4, at + 4);
    if (inbound > spikeRadians && outbound > spikeRadians && span < inbound * 0.55) {
      prev.fromArray(values, at - 4);
      next.fromArray(values, at + 4);
      mid.copy(prev).slerp(next, 0.5);
      mid.toArray(values, at);
    }
  }
  return track;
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
      const cloned = easeQuaternionSpikes(stabilizeQuaternionTrack(track));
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
