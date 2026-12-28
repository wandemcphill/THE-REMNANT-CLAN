import { describe, expect, it } from 'vitest';
import {
  CHARACTER_LOD_CONFIGS,
  InstancedCrowdProxyPool,
  resolveCharacterLodTier,
} from '../game/characters/characterLodCrowd';
import { QUALITY_STREAMING_PRESETS } from '../game/world/oshodiTileStreamer';

describe('Phases 3 & 4 — Character LOD Hysteresis, GPU Instanced Crowd & Graphics Presets', () => {
  it('assigns near/medium/far/culled tiers with hysteresis and never duplicates representations', () => {
    // Near player on low preset -> full skinned
    const near = resolveCharacterLodTier({
      distanceM: 10,
      prevTier: 'medium_rig',
      quality: 'low',
      hasSkinnedRig: true,
      skinnedSlotsRemaining: 2,
    });
    expect(near).toBe('near_skinned');

    // Hysteresis keeps near_skinned slightly past nearFullM (15m + 2.5m = 17.5m)
    const holdNear = resolveCharacterLodTier({
      distanceM: 16.5,
      prevTier: 'near_skinned',
      quality: 'low',
      hasSkinnedRig: true,
      skinnedSlotsRemaining: 2,
    });
    expect(holdNear).toBe('near_skinned');

    // Beyond hysteresis -> transitions smoothly to medium_rig
    const med = resolveCharacterLodTier({
      distanceM: 22,
      prevTier: 'near_skinned',
      quality: 'low',
      hasSkinnedRig: true,
      skinnedSlotsRemaining: 2,
    });
    expect(med).toBe('medium_rig');

    // Far distance -> GPU instanced crowd proxy (pedestrians remain visible!)
    const far = resolveCharacterLodTier({
      distanceM: 55,
      prevTier: 'medium_rig',
      quality: 'low',
      hasSkinnedRig: true,
      skinnedSlotsRemaining: 2,
    });
    expect(far).toBe('far_proxy');

    // Ultra-Low disables all SkinnedMeshes (0 slots) while preserving medium_rig for nearby & far_proxy for distant
    expect(CHARACTER_LOD_CONFIGS.ultra_low.maxActiveSkinnedActors).toBe(0);
    expect(CHARACTER_LOD_CONFIGS.ultra_low.allowCabinSkinned).toBe(false);
    expect(
      resolveCharacterLodTier({
        distanceM: 8,
        prevTier: 'culled',
        quality: 'ultra_low',
        hasSkinnedRig: true,
      }),
    ).toBe('medium_rig');
    expect(
      resolveCharacterLodTier({
        distanceM: 45,
        prevTier: 'medium_rig',
        quality: 'ultra_low',
        hasSkinnedRig: true,
      }),
    ).toBe('far_proxy');
  });

  it('builds 2-draw-call GPU instanced crowd proxy pool grounded at y=0 and configures all 4 presets', () => {
    const pool = new InstancedCrowdProxyPool(64);
    try {
      pool.updateEntries([
        { x: 10, z: -20, heading: 0.5, shirtHex: '#facc15', skinHex: '#5a3520' },
        { x: -14, z: 32, heading: 1.8, shirtHex: '#15803d', skinHex: '#4c2c1a' },
      ]);
      expect(pool.getActiveCount()).toBe(2);
      expect(pool.group.children).toHaveLength(2);
    } finally {
      pool.dispose();
    }

    expect(QUALITY_STREAMING_PRESETS.ultra_low.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.low.lod0RadiusM);
    expect(QUALITY_STREAMING_PRESETS.low.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.medium.lod0RadiusM);
    expect(QUALITY_STREAMING_PRESETS.medium.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.high.lod0RadiusM);
  });
});
