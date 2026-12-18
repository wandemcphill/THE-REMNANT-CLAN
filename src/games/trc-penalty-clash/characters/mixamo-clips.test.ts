import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  MIXAMO_CLIP_MANIFEST,
  chooseApproachClip,
  clipPlaybackForContact,
  clipsShareLocomotionPhase,
  recordedStrikeArrival,
  keeperSaveClip,
  locomotionTimeScale,
  retargetClipToSkeleton,
  strafeClipForWorldX,
} from './MixamoAssetManifest';

describe('penalty clash mixamo wiring', () => {
  it('plays the athletic clips and leaves the wrong Mixamo files unwired', () => {
    const urls = MIXAMO_CLIP_MANIFEST.map((entry) => entry.url).join('\n');
    expect(urls).not.toMatch(/Briefcase|Brutal|Pick Up/);
    expect(urls).toContain('/packs/locomotion/left strafe.fbx');
    expect(urls).not.toContain('left strafe walking');
    expect(MIXAMO_CLIP_MANIFEST.find((entry) => entry.key === 'offensive_idle')?.tier).toBe('essential');
    expect(MIXAMO_CLIP_MANIFEST.find((entry) => entry.key === 'jump')?.loop).toBe(false);
    expect(MIXAMO_CLIP_MANIFEST.find((entry) => entry.key === 'running')?.loop).toBe(true);
    // public/assets/mixamo is gitignored, so CI does not have the FBX pack.
    if (existsSync(join('public', 'assets/mixamo/packs/locomotion/idle.fbx'))) {
      for (const entry of MIXAMO_CLIP_MANIFEST) {
        const onDisk = join('public', entry.url.replace(/^\//, ''));
        expect(existsSync(onDisk), entry.url).toBe(true);
      }
    }
  });

  it('keeps the hip bounce and drops the travel when retargeting', () => {
    const source = new THREE.AnimationClip('run', 0.7, [
      new THREE.VectorKeyframeTrack('mixamorig9Hips.position', [0, 0.7], [1, 88, 0, 40, 95, 290]),
      new THREE.QuaternionKeyframeTrack('mixamorig9Hips.quaternion', [0, 0.7], [0, 0, 0, 1, 0, 0, 0, -1]),
      new THREE.VectorKeyframeTrack('mixamorig9LeftArm.position', [0, 0.7], [0, 0, 0, 3, 0, 0]),
    ]);
    const clip = retargetClipToSkeleton(source, 'mixamorig', true, 'running');
    const hips = clip.tracks.find((track) => track.name === 'mixamorigHips.position');
    expect(hips).toBeTruthy();
    expect(Array.from(hips!.values)).toEqual([1, 88, 0, 1, 95, 0]);
    const quat = clip.tracks.find((track) => track.name === 'mixamorigHips.quaternion');
    expect(quat?.values[7]).toBe(1);
    expect(clip.tracks.some((track) => track.name.includes('LeftArm.position'))).toBe(false);
  });

  it('removes a one-frame joint spike and keeps a turn that continues', () => {
    const yaw = (deg: number) => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
      return [q.x, q.y, q.z, q.w];
    };
    const spiked = retargetClipToSkeleton(
      new THREE.AnimationClip('spike', 1, [
        new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 0.5, 1], [...yaw(0), ...yaw(90), ...yaw(0)]),
      ]),
      'mixamorig',
      true,
      'idle',
    );
    const mid = new THREE.Quaternion().fromArray(spiked.tracks[0].values, 4);
    expect(mid.angleTo(new THREE.Quaternion())).toBeLessThan(0.15);

    const turned = retargetClipToSkeleton(
      new THREE.AnimationClip('turn', 1, [
        new THREE.QuaternionKeyframeTrack('mixamorigHips.quaternion', [0, 0.5, 1], [...yaw(0), ...yaw(40), ...yaw(80)]),
      ]),
      'mixamorig',
      true,
      'idle',
    );
    const kept = new THREE.Quaternion().fromArray(turned.tracks[0].values, 4);
    expect(kept.angleTo(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (40 * Math.PI) / 180))).toBeLessThan(0.05);
  });

  it('matches the stride to the group and picks the clip for the run-up', () => {
    expect(locomotionTimeScale(4.197, 'running')).toBeCloseTo(1, 2);
    expect(locomotionTimeScale(8, 'running')).toBe(1.35);
    expect(locomotionTimeScale(0.2, 'walking')).toBe(0.6);
    expect(chooseApproachClip('classic', true, 4)).toBe('offensive_idle');
    expect(chooseApproachClip('slow_deliberate', false, 3)).toBe('walking');
    expect(chooseApproachClip('classic', false, 1.2)).toBe('walking');
    expect(chooseApproachClip('classic', false, 3.4)).toBe('running');
    expect(strafeClipForWorldX(1)).toBe('left_strafe');
    expect(strafeClipForWorldX(-1)).toBe('right_strafe');
    expect(keeperSaveClip('right', 'low')).toBe('keeper_dive_right');
    expect(keeperSaveClip('left', 'high')).toBe('keeper_dive_left');
    expect(keeperSaveClip('center', 'high')).toBe('keeper_leap');
    expect(keeperSaveClip('center', 'low')).toBe('keeper_block');
    const timed = clipPlaybackForContact(1.45, 1.8);
    expect(timed.timeScale).toBe(1);
    expect(timed.startSec).toBeCloseTo(0.35, 2);
    expect(clipPlaybackForContact(1.45, 0.7).timeScale).toBeCloseTo(1.65, 2);
    for (const approach of [0.72, 1.05, 1.42]) {
      for (const kick of [0.3, 0.38]) {
        const contact = approach + kick * 0.55;
        expect(recordedStrikeArrival(1.17, contact)).toBeCloseTo(contact, 2);
      }
    }
    expect(clipsShareLocomotionPhase('walking', 'running')).toBe(true);
    expect(clipsShareLocomotionPhase('idle', 'running')).toBe(false);
  });
});
