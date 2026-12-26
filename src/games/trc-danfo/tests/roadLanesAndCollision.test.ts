import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampVehicleToRoadBoundary,
  getRightHandLaneOffset,
  projectOntoLaneNetwork,
  type RealLaneNetworkData,
} from '../game/roads/laneNetwork';
import {
  evaluatePedestrianHazard,
  resolveSweptVehicleCollision,
} from '../game/vehicles/collisionSystem';

const LANES_PATH = path.resolve(process.cwd(), 'public/assets/world/oshodi_v9/oshodi_v9_lanes.json');
const lanesData = JSON.parse(fs.readFileSync(LANES_PATH, 'utf8')) as RealLaneNetworkData;

describe('TRC Danfo — Road Lanes, Vehicle Navigation & Collision System (10 Scenarios)', () => {
  it('loads real V9 Oshodi road-and-lane network from EPSG:32631 geodata', () => {
    expect(lanesData.crs).toBe('EPSG:32631');
    expect(lanesData.segmentCount).toBeGreaterThanOrEqual(100);
    expect(lanesData.segments.length).toBe(lanesData.segmentCount);
    expect(lanesData.localOriginUtm).toEqual([538848.912, 724818.808]);
  });

  it('Scenario 1: Danfo driving along a straight road stays inside its right-hand lane', () => {
    const seg = lanesData.segments.find((s) => s.name === 'Agege Motor Road' && s.laneCount >= 4);
    expect(seg).toBeDefined();
    const offset = getRightHandLaneOffset(seg!, 1, 0);
    expect(offset).toBeGreaterThan(0); // Nigeria right-hand driving
    expect(Math.abs(offset)).toBeLessThan(seg!.widthM * 0.5);
    const [ax, az] = seg!.points[0];
    const [bx, bz] = seg!.points[1];
    const len = Math.hypot(bx - ax, bz - az);
    const rx = -(bz - az) / len;
    const rz = (bx - ax) / len;
    const clamped = clampVehicleToRoadBoundary(
      (ax + bx) * 0.5 + rx * offset,
      (az + bz) * 0.5 + rz * offset,
      1.95 * 0.5,
      lanesData.segments,
    );
    expect(clamped.onRoad).toBe(true);
    expect(clamped.clamped).toBe(false);
  });

  it('Scenario 2: Keke navigating a junction projects cleanly onto the nearest mapped road', () => {
    const proj = projectOntoLaneNetwork(3.1, 90, lanesData.segments, 1.38 * 0.5);
    expect(proj).not.toBeNull();
    expect(proj!.distanceM).toBeLessThan(2.5);
    expect(proj!.insideRoad).toBe(true);
  });

  it('Scenario 3: Vehicle approaching a pedestrian crossing slows down', () => {
    const hazard = evaluatePedestrianHazard({
      x: 0,
      z: 0,
      heading: 0, // facing +Z
      speedMps: 12,
      vehicleWidthM: 1.95,
      vehicleLengthM: 4.85,
      pedestrians: [{ id: 'ped_cross_1', x: 0.4, z: 14 }],
    });
    expect(hazard.mustSlow).toBe(true);
    expect(hazard.mustStop).toBe(false);
    expect(hazard.pedestrianId).toBe('ped_cross_1');
  });

  it('Scenario 4: Pedestrian stepping directly into the road triggers emergency stop', () => {
    const hazard = evaluatePedestrianHazard({
      x: 0,
      z: 0,
      heading: 0,
      speedMps: 9,
      vehicleWidthM: 1.95,
      vehicleLengthM: 4.85,
      pedestrians: [{ id: 'ped_step_1', x: 0.2, z: 6.0 }],
    });
    expect(hazard.mustStop).toBe(true);
    expect(hazard.mustSlow).toBe(true);
    expect(hazard.nearestDistanceM).toBeLessThanOrEqual(6.5);
  });

  it('Scenario 5: High-speed Danfo approaching a building wall cannot tunnel through (swept check)', () => {
    const res = resolveSweptVehicleCollision({
      fromX: 0,
      fromZ: 0,
      toX: 0,
      toZ: 15, // jumped across a thin wall in a single frame
      heading: 0,
      speedMps: 25,
      halfWidth: 0.975,
      halfLength: 2.425,
      staticBoxes: [{ minX: -5, maxX: 5, minZ: 6, maxZ: 7 }],
      dynamicObs: [],
    });
    expect(res.collided).toBe(true);
    expect(res.hitKind).toBe('static_box');
    expect(res.z).toBeLessThan(6.0);
  });

  it('Scenario 6: Vehicle passing parked cars clears when laterally separated and collides if too close', () => {
    const clearPass = resolveSweptVehicleCollision({
      fromX: 0,
      fromZ: 0,
      toX: 0,
      toZ: 10,
      heading: 0,
      speedMps: 8,
      halfWidth: 0.975,
      halfLength: 2.425,
      staticBoxes: [],
      dynamicObs: [{ id: 'parked_1', x: 3.5, z: 5, radius: 1.4, kind: 'vehicle' }],
    });
    expect(clearPass.collided).toBe(false);

    const sideSwipe = resolveSweptVehicleCollision({
      fromX: 0,
      fromZ: 0,
      toX: 0,
      toZ: 10,
      heading: 0,
      speedMps: 8,
      halfWidth: 0.975,
      halfLength: 2.425,
      staticBoxes: [],
      dynamicObs: [{ id: 'parked_1', x: 1.6, z: 5, radius: 1.4, kind: 'vehicle' }],
    });
    expect(sideSwipe.collided).toBe(true);
    expect(sideSwipe.hitKind).toBe('vehicle');
  });

  it('Scenario 7: Two vehicles meeting at a junction detect dynamic collision and separate', () => {
    const res = resolveSweptVehicleCollision({
      fromX: 0,
      fromZ: -4,
      toX: 0,
      toZ: 2,
      heading: 0,
      speedMps: 10,
      halfWidth: 0.975,
      halfLength: 2.425,
      staticBoxes: [],
      dynamicObs: [{ id: 'ai_keke_1', x: 0.3, z: 1.0, radius: 1.2, kind: 'vehicle' }],
    });
    expect(res.collided).toBe(true);
    expect(res.hitId).toBe('ai_keke_1');
  });

  it('Scenario 8: Vehicle approaching a blocked road barrier stops before crossing', () => {
    const res = resolveSweptVehicleCollision({
      fromX: 0,
      fromZ: 0,
      toX: 0,
      toZ: 8,
      heading: 0,
      speedMps: 12,
      halfWidth: 0.975,
      halfLength: 2.425,
      staticBoxes: [],
      dynamicObs: [{ id: 'barrier_1', x: 0, z: 5, radius: 1.1, kind: 'barrier' }],
    });
    expect(res.collided).toBe(true);
    expect(res.hitKind).toBe('barrier');
    expect(res.z).toBeLessThan(5);
  });

  it('Scenario 9: Vehicle attempting to drive onto a pavement is clamped inside road boundary', () => {
    const offRoad = clampVehicleToRoadBoundary(45.0, 90.0, 0.975, lanesData.segments);
    expect(offRoad.onRoad).toBe(false);
    expect(offRoad.clamped).toBe(true);
    expect(offRoad.speedFactor).toBeLessThan(1);
    const rechecked = projectOntoLaneNetwork(offRoad.x, offRoad.z, lanesData.segments, 0.975);
    expect(rechecked).not.toBeNull();
    expect(rechecked!.insideRoad).toBe(true);
  });

  it('Scenario 10: Oshodi Terminals 1–3 approaches all connect to valid mapped V9 roads', () => {
    const terminals: [string, number, number][] = [
      ['Terminal 1', 20, 120],
      ['Terminal 2', -20, 80],
      ['Terminal 3', 120, 40],
    ];
    for (const [, tx, tz] of terminals) {
      const proj = projectOntoLaneNetwork(tx, tz, lanesData.segments, 0.975);
      expect(proj).not.toBeNull();
      expect(proj!.distanceM).toBeLessThan(12);
    }
  });
});
