import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  MIXAMO_CLIP_MANIFEST,
  chooseApproachClip,
  clipsShareLocomotionPhase,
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
    expect(clipsShareLocomotionPhase('walking', 'running')).toBe(true);
    expect(clipsShareLocomotionPhase('idle', 'running')).toBe(false);
  });
});
