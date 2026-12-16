/**
 * TRC ARENA — PENALTY CLASH
 * Mixamo Asset Manifest & Bone Retargeting Utilities (TRC-DANFO Exclusive)
 */

import * as THREE from 'three';
import { PENALTY_ASSET_PATHS } from '../assets/assetManifest';

export type MixamoClipKey =
  | 'idle'
  | 'walking'
  | 'running'
  | 'jump'
  | 'left_strafe'
  | 'right_strafe'
  | 'waving'
  | 'beckoning'
  | 'look_around'
  | 'standing_idle'
  | 'talking'
  | 'happy_walk'
  | 'offensive_idle'
  | 'pick_up_item'
  | 'happy_hand_gesture';

export interface MixamoClipEntry {
  key: MixamoClipKey;
  url: string;
  tier: 'essential' | 'secondary';
  stripRootPosition: boolean;
  loop: boolean;
}

export const MIXAMO_BASE_CHARACTER_URL = PENALTY_ASSET_PATHS.mixamo.baseCharacter;

export const MIXAMO_CLIP_MANIFEST: readonly MixamoClipEntry[] = [
  { key: 'idle', url: PENALTY_ASSET_PATHS.mixamo.idle, tier: 'essential', stripRootPosition: true, loop: true },
  { key: 'running', url: PENALTY_ASSET_PATHS.mixamo.running, tier: 'essential', stripRootPosition: true, loop: true },
  { key: 'walking', url: PENALTY_ASSET_PATHS.mixamo.walking, tier: 'essential', stripRootPosition: true, loop: true },
  { key: 'happy_hand_gesture', url: PENALTY_ASSET_PATHS.mixamo.happyHandGesture, tier: 'essential', stripRootPosition: true, loop: true },
  { key: 'look_around', url: PENALTY_ASSET_PATHS.mixamo.lookAround, tier: 'secondary', stripRootPosition: true, loop: true },
  { key: 'jump', url: PENALTY_ASSET_PATHS.mixamo.jump, tier: 'secondary', stripRootPosition: true, loop: false },
  { key: 'left_strafe', url: PENALTY_ASSET_PATHS.mixamo.leftStrafe, tier: 'secondary', stripRootPosition: true, loop: true },
  { key: 'right_strafe', url: PENALTY_ASSET_PATHS.mixamo.rightStrafe, tier: 'secondary', stripRootPosition: true, loop: true },
  { key: 'talking', url: PENALTY_ASSET_PATHS.mixamo.talking, tier: 'secondary', stripRootPosition: true, loop: true },
  { key: 'happy_walk', url: PENALTY_ASSET_PATHS.mixamo.happyWalk, tier: 'secondary', stripRootPosition: true, loop: true },
  { key: 'pick_up_item', url: PENALTY_ASSET_PATHS.mixamo.pickUpItem, tier: 'secondary', stripRootPosition: true, loop: false },
] as const;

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

export function retargetClipToSkeleton(
  sourceClip: THREE.AnimationClip,
  targetPrefix: string,
  _stripRootPosition = true,
  clipName?: string,
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const track of sourceClip.tracks) {
    const retargetedName = retargetMixamoTrackName(track.name, targetPrefix);
    // CRITICAL: Keep strictly `.quaternion` rotation tracks when retargeting across Mixamo clips.
    // Foreign `.position` or `.scale` tracks from different Mixamo characters tear limbs apart!
    if (!retargetedName.endsWith('.quaternion')) {
      continue;
    }
    const cloned = track.clone();
    cloned.name = retargetedName;
    tracks.push(cloned);
  }
  return new THREE.AnimationClip(clipName ?? sourceClip.name, sourceClip.duration, tracks);
}

export function indexMixamoBones(root: THREE.Object3D): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) {
      const canonical = getCanonicalBoneName(obj.name);
      // CRITICAL: Idle Transition (1).fbx has duplicate child leaf bones with identical names.
      // Only index the FIRST (real parent hierarchy) bone so AnimationMixer & procedural offsets
      // act on the exact same connected skeletal chain!
      if (!map.has(canonical)) {
        map.set(canonical, obj as THREE.Bone);
      }
    }
  });
  return map;
}
