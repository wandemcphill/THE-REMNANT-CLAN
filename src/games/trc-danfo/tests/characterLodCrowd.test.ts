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
import { shouldPedestrianWaitAtCrossing } from '../game/traffic/trafficAndPedestrians';
import { evaluatePedestrianHazard } from '../game/vehicles/collisionSystem';
import { isClearOfMappedRoads } from '../game/world/lagosUrbanEnvironmentBuilder';
import { QUALITY_STREAMING_PRESETS } from '../game/world/oshodiTileStreamer';
import type { GraphicsQuality } from '../types';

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

  it('Phase 4: keeps pedestrians visible across all preset switches, keeps non-crossers off drivable lanes, and enforces zebra-crossing yielding & emergency braking', () => {
    const presets: GraphicsQuality[] = ['ultra_low', 'low', 'medium', 'high'];
    for (const dist of [5, 18, 45, 110, 195]) {
      let prev: 'near_skinned' | 'medium_rig' | 'far_proxy' | 'culled' = 'medium_rig';
      for (const quality of presets) {
        const tier = resolveCharacterLodTier({
          distanceM: dist,
          prevTier: prev,
          quality,
          hasSkinnedRig: true,
          skinnedSlotsRemaining: CHARACTER_LOD_CONFIGS[quality].maxActiveSkinnedActors,
        });
        // No pedestrian within 200m disappears simply because the graphics preset changes!
        expect(tier).not.toBe('culled');
        prev = tier;
      }
    }

    const data = JSON.parse(fs.readFileSync(LANES_PATH, 'utf8')) as RealLaneNetworkData;
    const crowd = generateLagosStreetCrowd(data, { maxRadiusM: 420, maxActors: 140 });
    const atGrade = data.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass && s.elevationY < 1.0);

    // Non-crossing actors stay strictly outside drivable lanes along their entire patrol span
    const nonCrossers = crowd.filter((c) => c.role !== 'zebra_crosser');
    expect(nonCrossers.length).toBeGreaterThanOrEqual(40);
    for (const c of nonCrossers) {
      for (const f of [0, 0.5, 1]) {
        const px = c.ax + (c.bx - c.ax) * f;
        const pz = c.az + (c.bz - c.az) * f;
        expect(isClearOfMappedRoads(px, pz, 0.6, atGrade)).toBe(true);
      }
    }

    // Zebra crossers span real mapped crossings, yield to close oncoming traffic, and trigger vehicle emergency braking
    const crossers = crowd.filter((c) => c.role === 'zebra_crosser');
    expect(crossers.length).toBeGreaterThanOrEqual(4);
    const sample = crossers[0];
    const spanM = Math.hypot(sample.bx - sample.ax, sample.bz - sample.az);
    expect(spanM).toBeGreaterThan(3.0);

    // Mid-crossing position puts actor in carriageway -> vehicle ahead MUST trigger emergency stop
    const midX = (sample.ax + sample.bx) * 0.5;
    const midZ = (sample.az + sample.bz) * 0.5;
    const approachHeading = 0; // driving +Z toward (midX, midZ)
    const hazard = evaluatePedestrianHazard({
      x: midX,
      z: midZ - 6.5,
      heading: approachHeading,
      speedMps: 8.5,
      vehicleWidthM: 2.1,
      vehicleLengthM: 4.8,
      pedestrians: [{ id: sample.id, x: midX, z: midZ, vx: 0.8, vz: 0, kind: 'roadside_npc' }],
    });
    expect(hazard.mustStop).toBe(true);

    // Kerb crosser yields when oncoming vehicle is within 12.5m and proceeds when clear
    expect(
      shouldPedestrianWaitAtCrossing(sample.ax, sample.az, [
        { x: sample.ax, z: sample.az - 8, heading: 0, speedMps: 9 },
      ], 12.5),
    ).toBe(true);
    expect(
      shouldPedestrianWaitAtCrossing(sample.ax, sample.az, [
        { x: sample.ax, z: sample.az - 40, heading: 0, speedMps: 9 },
      ], 12.5),
    ).toBe(false);
  });
});
