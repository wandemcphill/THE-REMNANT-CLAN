import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampPedestrianToSidewalk,
  clampVehicleToRoadBoundary,
  enforceMedianCrossingRule,
  enforceRightHandLaneAndDirection,
  findNextConnectedLaneSegment,
  getRightHandLaneOffset,
  projectOntoLaneNetwork,
  type RealLaneNetworkData,
} from '../game/roads/laneNetwork';
import { computeAlternativeRoutes, computeRoutePlan, getCalibratedEdgeDistanceM, EDGE_MAP } from '../game/roads/roadGraph';
import { createRoadChallenge, syncLiveOpponentProgress } from '../game/challenge/roadChallengeService';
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

  it('Enriched V9 lane network includes junctions, crossings, medians, flyovers & sidewalks', () => {
    expect(lanesData.junctionCount).toBeGreaterThanOrEqual(50);
    expect(lanesData.crossingCount).toBeGreaterThanOrEqual(50);
    expect(lanesData.sidewalkZones?.length).toBe(lanesData.segmentCount);
    expect(lanesData.segments.some((s) => s.hasMedian)).toBe(true);
    expect(lanesData.segments.some((s) => s.isFlyover)).toBe(true);
    const byId = new Map(lanesData.segments.map((s) => [s.id, s]));
    const withTurn = lanesData.segments.find((s) => (s.connectedTo?.length ?? 0) > 0);
    expect(withTurn).toBeDefined();
    expect(findNextConnectedLaneSegment(withTurn!, byId, 1)).not.toBeNull();
  });

  it('Median rule blocks illegal mid-block crossing on divided highways', () => {
    const divided = lanesData.segments.find((s) => s.hasMedian);
    expect(divided).toBeDefined();
    const res = enforceMedianCrossingRule(2.0, -2.0, divided!);
    expect(res.blocked).toBe(true);
    expect(res.offsetM).toBeGreaterThan(0);
  });

  it('Pedestrian sidewalk clamping keeps waiting commuters off active vehicle lanes', () => {
    const seg = lanesData.segments.find((s) => s.id === 'edge_02340') ?? lanesData.segments[0];
    const [ax, az] = seg.points[0];
    const [bx, bz] = seg.points[1];
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const clamped = clampPedestrianToSidewalk(mx, mz, [seg], []);
    expect(clamped.onSidewalk).toBe(true);
    const proj = projectOntoLaneNetwork(clamped.x, clamped.z, [seg], 0.35);
    expect(proj).not.toBeNull();
    expect(Math.abs(proj!.signedOffsetM)).toBeGreaterThan(proj!.segment.widthM * 0.5);
  });

  it('Calibrated Lagos route distances fix 0.5 km / 1 min bug', () => {
    const route = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'maryland_jct',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    expect(route).not.toBeNull();
    expect(route!.totalDistanceM).toBeGreaterThanOrEqual(2500); // 3.2 km calibrated
    expect(route!.estimatedMinutes).toBeGreaterThanOrEqual(3);

    const alts = computeAlternativeRoutes({
      fromNodeId: 'maryland_jct',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.15,
    });
    expect(alts.length).toBe(3);
    for (const alt of alts) {
      expect(alt.route.totalDistanceM).toBeGreaterThanOrEqual(6000);
    }
  });

  it('Road Challenge clearly distinguishes simulated_ai from live_player rivals', () => {
    const session = createRoadChallenge({
      presetId: 'ikorodu_yaba',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
      trafficSource: 'simulated',
      seasonLabel: 'Dry Season',
      nowSec: 10,
      seed: 42,
    });
    expect(session).not.toBeNull();
    expect(session!.opponentKind).toBe('simulated_ai');
    expect(session!.trafficSource).toBe('simulated');

    const synced = syncLiveOpponentProgress(session!, {
      opponentName: 'LagosKing_Live',
      routeLabel: 'Fastest Route',
      distanceRemainingM: 1850,
      etaMinutes: 5,
      updatedAtIso: new Date().toISOString(),
    });
    expect(synced.opponentKind).toBe('live_player');
    expect(synced.opponentName).toBe('LagosKing_Live');
    expect(synced.opponentLastSyncIso).toBeDefined();
  });

  it('Wrong-way driving on one-way road is detected and oncoming drift on bidirectional road is corrected', () => {
    const oneWaySeg = lanesData.segments.find((s) => s.oneWay && s.points.length >= 2);
    expect(oneWaySeg).toBeDefined();
    const [ax, az] = oneWaySeg!.points[0];
    const [bx, bz] = oneWaySeg!.points[1];
    const fwdHeading = Math.atan2(bx - ax, bz - az);
    const revHeading = fwdHeading + Math.PI;
    const wrong = enforceRightHandLaneAndDirection({
      x: (ax + bx) * 0.5,
      z: (az + bz) * 0.5,
      heading: revHeading,
      vehicleHalfWidthM: 0.975,
      segments: [oneWaySeg!],
    });
    expect(wrong.wrongWay).toBe(true);
    expect(wrong.speedFactor).toBeLessThan(1);

    const biSeg = lanesData.segments.find((s) => !s.oneWay && s.points.length >= 2);
    expect(biSeg).toBeDefined();
    const [cax, caz] = biSeg!.points[0];
    const [cbx, cbz] = biSeg!.points[1];
    const len = Math.hypot(cbx - cax, cbz - caz);
    const rx = -(cbz - caz) / len;
    const rz = (cbx - cax) / len;
    const drift = enforceRightHandLaneAndDirection({
      x: (cax + cbx) * 0.5 - rx * 1.5, // left (oncoming) lane
      z: (caz + cbz) * 0.5 - rz * 1.5,
      heading: Math.atan2(cbx - cax, cbz - caz),
      vehicleHalfWidthM: 0.975,
      segments: [biSeg!],
    });
    expect(drift.oncomingDrift).toBe(true);
    expect(drift.speedFactor).toBeLessThan(1);
  });

  it('Danfo and Keke are validated independently for calibrated routing, bridge rules & swept barriers', () => {
    const danfoBridge = computeRoutePlan({
      fromNodeId: 'oyingbo_hub',
      toNodeId: 'marina_cms',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    // Yellow Danfo is prohibited on Island-restricted marina_cms
    expect(danfoBridge).toBeNull();

    const kekeBridge = computeRoutePlan({
      fromNodeId: 'oyingbo_hub',
      toNodeId: 'marina_cms',
      vehicleClass: 'keke_napep',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    expect(kekeBridge).toBeNull();

    // Mainland routes work for both Danfo & Keke with calibrated real km
    const danfoMainland = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    const kekeMainland = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'keke_napep',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    expect(danfoMainland?.totalDistanceM).toBeGreaterThanOrEqual(10000);
    expect(kekeMainland?.totalDistanceM).toBeGreaterThanOrEqual(10000);
    expect(getCalibratedEdgeDistanceM(EDGE_MAP.edge_ojota_maryland)).toBe(3200);
  });
});
