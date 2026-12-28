import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RealLaneNetworkData } from '../game/roads/laneNetwork';
import {
  buildLagosUrbanEnvironment,
  isClearOfMappedRoads,
  nudgeOffMappedRoads,
} from '../game/world/lagosUrbanEnvironmentBuilder';

const LANES_PATH = path.resolve(
  process.cwd(),
  'public/assets/world/oshodi_v9/oshodi_v9_lanes.json',
);

describe('Phase 1 — Immersive Lagos Urban Environment Builder', () => {
  const data = JSON.parse(fs.readFileSync(LANES_PATH, 'utf8')) as RealLaneNetworkData;

  it('builds streetlights, power poles & cables, traffic lights, signs, kiosks, stalls, walls, checkpoints & trees off tarmac with low draw calls', () => {
    const runtime = buildLagosUrbanEnvironment(data);
    try {
      expect(runtime.audit.streetlightCount).toBeGreaterThan(20);
      expect(runtime.audit.powerPoleCount).toBeGreaterThan(20);
      expect(runtime.audit.powerCableSpanCount).toBeGreaterThan(10);
      expect(runtime.audit.trafficLightCount).toBeGreaterThan(10);
      expect(runtime.audit.gantrySignCount).toBeGreaterThanOrEqual(4);
      expect(runtime.audit.kioskCount).toBeGreaterThan(5);
      expect(runtime.audit.marketStallCount).toBeGreaterThan(5);
      expect(runtime.audit.compoundWallCount).toBeGreaterThan(5);
      expect(runtime.audit.treeCount).toBeGreaterThan(15);
      expect(runtime.audit.roadClearanceViolations).toBe(0);
      expect(runtime.audit.obstacleBoxCount).toBeGreaterThan(20);
      expect(runtime.audit.spatialCellSizeM).toBe(200);
      expect(runtime.audit.spatialCellCount).toBeGreaterThanOrEqual(9);

      // Verify spatial frustum + far-LOD culling cuts visible urban triangles while preserving nearby detail
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 340);
      cam.position.set(0, 8, -10);
      cam.lookAt(0, 1, 90);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      runtime.updateVisibility({ playerX: 0, playerZ: 0, camera: cam, quality: 'ultra_low' });
      expect(runtime.audit.visibleCellCount).toBeGreaterThanOrEqual(2);
      expect(runtime.audit.visibleCellCount).toBeLessThan(runtime.audit.spatialCellCount);
      expect(runtime.audit.visibleTriangles).toBeLessThan(runtime.audit.totalTriangles * 0.55);

      // Verify lighting toggle executes cleanly across day & night
      runtime.updateLighting({ elapsedSec: 2, streetlightsIntensity: 0, isRaining: false });
      runtime.updateLighting({ elapsedSec: 18, streetlightsIntensity: 1, isRaining: true });
    } finally {
      runtime.dispose();
    }
  });

  it('nudgeOffMappedRoads pushes on-road prop coordinates cleanly outside carriageway edges', () => {
    const sampleSeg = data.segments.find((s) => s.points.length >= 2 && s.elevationY === 0)!;
    const [ax, az] = sampleSeg.points[0];
    expect(isClearOfMappedRoads(ax, az, 1.5, data.segments)).toBe(false);
    const nudged = nudgeOffMappedRoads(ax, az, 2.5, data.segments);
    expect(nudged.nudged).toBe(true);
    expect(isClearOfMappedRoads(nudged.x, nudged.z, 2.0, data.segments)).toBe(true);
  });
});
