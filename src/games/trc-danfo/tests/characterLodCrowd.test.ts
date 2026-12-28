import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ArticulatedMediumRigPool,
  CHARACTER_LOD_CONFIGS,
  generateLagosStreetCrowd,
  InstancedCrowdProxyPool,
  resolveCharacterLodTier,
} from '../game/characters/characterLodCrowd';
import type { RealLaneNetworkData } from '../game/roads/laneNetwork';
import { isClearOfMappedRoads } from '../game/world/lagosUrbanEnvironmentBuilder';
import { QUALITY_STREAMING_PRESETS } from '../game/world/oshodiTileStreamer';

const LANES_PATH = path.resolve(
  process.cwd(),
  'public/assets/world/oshodi_v9/oshodi_v9_lanes.json',
);

describe('Phases 1–3 — Character LOD, Street Crowd, Articulated Pool & GPU Instancing', () => {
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

    // Hysteresis keeps near_skinned slightly past nearFullM (16m + 2.5m = 18.5m)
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
      distanceM: 140,
      prevTier: 'medium_rig',
      quality: 'low',
      hasSkinnedRig: true,
      skinnedSlotsRemaining: 2,
    });
    expect(far).toBe('far_proxy');

    // Ultra-Low disables all SkinnedMeshes (0 slots) while preserving medium_rig & extended far_proxy range
    expect(CHARACTER_LOD_CONFIGS.ultra_low.maxActiveSkinnedActors).toBe(0);
    expect(CHARACTER_LOD_CONFIGS.ultra_low.allowCabinSkinned).toBe(false);
    expect(CHARACTER_LOD_CONFIGS.ultra_low.farProxyM).toBeGreaterThanOrEqual(200);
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
        distanceM: 185,
        prevTier: 'medium_rig',
        quality: 'ultra_low',
        hasSkinnedRig: true,
      }),
    ).toBe('far_proxy');
  });

  it('builds 2-draw-call Lambert/PBR GPU instanced crowd pool, medium rig pool & off-road Oshodi street crowd', () => {
    const pool = new InstancedCrowdProxyPool(64);
    const medPool = new ArticulatedMediumRigPool(6);
    try {
      pool.setUseLambert(true);
      pool.updateEntries([
        { x: 10, z: -20, heading: 0.5, shirtHex: '#facc15', skinHex: '#5a3520' },
        { x: -14, z: 32, heading: 1.8, shirtHex: '#15803d', skinHex: '#4c2c1a' },
      ]);
      expect(pool.getActiveCount()).toBe(2);
      expect(pool.group.children).toHaveLength(2);
      pool.setUseLambert(false);

      const data = JSON.parse(fs.readFileSync(LANES_PATH, 'utf8')) as RealLaneNetworkData;
      const crowd = generateLagosStreetCrowd(data, { maxRadiusM: 420, maxActors: 140 });
      expect(crowd.length).toBeGreaterThanOrEqual(40);
      const roles = new Set(crowd.map((c) => c.role));
      expect(roles.has('market_trader')).toBe(true);
      expect(roles.has('sidewalk_walker')).toBe(true);
      expect(roles.has('bus_stop_commuter')).toBe(true);
      expect(roles.has('zebra_crosser')).toBe(true);

      const atGrade = data.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass && s.elevationY < 1.0);
      const violations = crowd.filter((c) => !isClearOfMappedRoads(c.x, c.z, 0.8, atGrade));
      expect(violations).toHaveLength(0);

      medPool.sync(crowd.slice(0, 6), true);
      expect(medPool.getActiveCount()).toBe(6);
    } finally {
      pool.dispose();
      medPool.dispose();
    }

    expect(QUALITY_STREAMING_PRESETS.ultra_low.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.low.lod0RadiusM);
    expect(QUALITY_STREAMING_PRESETS.low.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.medium.lod0RadiusM);
    expect(QUALITY_STREAMING_PRESETS.medium.lod0RadiusM).toBeLessThan(QUALITY_STREAMING_PRESETS.high.lod0RadiusM);
  });
});
