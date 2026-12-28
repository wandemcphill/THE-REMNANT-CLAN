import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M,
  isWithinLaneEnforcementBoundary,
  OSHODI_LANE_ENFORCEMENT_BOUNDARY_M,
  type RealLaneNetworkData,
} from '../game/roads/laneNetwork';
import { createLagosRoadMaterialSet } from '../game/roads/lagosRoadMaterials';
import { buildLagosRoadNetworkMeshes } from '../game/roads/lagosRoadNetworkMeshBuilder';
import { buildLagosUrbanEnvironment } from '../game/world/lagosUrbanEnvironmentBuilder';

const V9_PATH = path.resolve(process.cwd(), 'public/assets/world/oshodi_v9/oshodi_v9_lanes.json');
const EXPANDED_PATH = path.resolve(
  process.cwd(),
  'public/assets/world/oshodi_v10_expanded/oshodi_ikeja_lanes_v2.json',
);

describe('Phase 2 — Expanded Real OSM Oshodi–Ikeja Road Geography', () => {
  const v9 = JSON.parse(fs.readFileSync(V9_PATH, 'utf8')) as RealLaneNetworkData;
  const expanded = JSON.parse(fs.readFileSync(EXPANDED_PATH, 'utf8')) as RealLaneNetworkData;

  it('preserves all 152 protected V9 segments and adds real OSM EPSG:32631 roadway (>50 km)', () => {
    const expIds = new Set(expanded.segments.map((s) => s.id));
    for (const seg of v9.segments) {
      expect(expIds.has(seg.id)).toBe(true);
    }
    expect(expanded.segmentCount).toBeGreaterThan(v9.segmentCount * 2);
    expect(expanded.provenance?.distanceMethod).toBe('MEASURED_EPSG_32631_POLYLINE_LENGTH');
    expect(expanded.provenance?.totalMeasuredRoadKm ?? 0).toBeGreaterThan(50);
    expect(expanded.busStopCount ?? 0).toBeGreaterThan(5);
    expect(expanded.junctionCount ?? 0).toBeGreaterThan(v9.junctionCount ?? 0);
  });

  it('builds merged road tarmac meshes and urban environment over the expanded 482-segment corridor within draw-call budget', () => {
    const mats = createLagosRoadMaterialSet(1);
    const roadRuntime = buildLagosRoadNetworkMeshes(expanded, mats);
    const urbanRuntime = buildLagosUrbanEnvironment(expanded, { maxRadiusM: 1050 });
    try {
      expect(roadRuntime.audit.segmentCount).toBe(expanded.segmentCount);
      expect(roadRuntime.audit.spatialCellSizeM).toBe(200);
      expect(roadRuntime.audit.spatialCellCount).toBeGreaterThanOrEqual(16);
      expect(roadRuntime.audit.totalRoadSurfaceAreaM2).toBeGreaterThan(200_000);
      const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 360);
      cam.position.set(0, 8, -10);
      cam.lookAt(0, 1, 100);
      cam.updateMatrixWorld();
      cam.updateProjectionMatrix();
      roadRuntime.updateVisibility({ playerX: 0, playerZ: 0, camera: cam, quality: 'ultra_low' });
      expect(roadRuntime.audit.visibleCellCount).toBeLessThan(roadRuntime.audit.spatialCellCount);
      expect(roadRuntime.audit.visibleTriangles).toBeLessThan(roadRuntime.audit.totalTriangles * 0.45);
      expect(urbanRuntime.audit.roadClearanceViolations).toBe(0);
      expect(urbanRuntime.audit.spatialCellCount).toBeGreaterThanOrEqual(9);
      urbanRuntime.updateVisibility({ playerX: 0, playerZ: 0, camera: cam, quality: 'ultra_low' });
      expect(urbanRuntime.audit.visibleCellCount).toBeLessThan(urbanRuntime.audit.spatialCellCount);
      expect(urbanRuntime.audit.visibleTriangles).toBeLessThan(urbanRuntime.audit.totalTriangles * 0.55);
    } finally {
      roadRuntime.dispose();
      urbanRuntime.dispose();
      mats.dispose();
    }
  }, 20_000);

  it('supports both default 360m V9 boundary and expanded 980m Oshodi–Ikeja boundary transitions', () => {
    expect(isWithinLaneEnforcementBoundary(359, 0)).toBe(true);
    expect(isWithinLaneEnforcementBoundary(361, 0)).toBe(false);
    expect(isWithinLaneEnforcementBoundary(361, 0, EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M)).toBe(true);
    expect(isWithinLaneEnforcementBoundary(980, -980, EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M)).toBe(true);
    expect(isWithinLaneEnforcementBoundary(985, 0, EXPANDED_LANE_ENFORCEMENT_BOUNDARY_M)).toBe(false);
    expect(OSHODI_LANE_ENFORCEMENT_BOUNDARY_M).toBe(360);
  });
});
