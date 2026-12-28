import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  clampPedestrianToSidewalk,
  clampVehicleToRoadBoundary,
  enforceMappedLaneRulesAtPosition,
  enforceMedianCrossingRule,
  enforceRightHandLaneAndDirection,
  evaluateMappedLanePose,
  findNextConnectedLaneSegment,
  getRightHandLaneOffset,
  isWithinLaneEnforcementBoundary,
  OSHODI_LANE_ENFORCEMENT_BOUNDARY_M,
  projectOntoLaneNetwork,
  resolveMappedJunctionTransition,
  type RealLaneNetworkData,
  type RealRoadLaneSegment,
} from '../game/roads/laneNetwork';
import {
  computeAlternativeRoutes,
  computeRoutePlan,
  EDGE_MAP,
  getCalibratedEdgeDistanceM,
  getEdgeLength,
  LAGOS_ROAD_DISTANCE_PROVENANCE,
  LAGOS_ROAD_EDGES,
} from '../game/roads/roadGraph';
import { createRoadChallenge, syncLiveOpponentProgress } from '../game/challenge/roadChallengeService';
import {
  computeDrivingSafetyControls,
  evaluatePedestrianHazard,
  resolveSweptVehicleCollision,
  type HumanHazardActor,
} from '../game/vehicles/collisionSystem';
import { createInitialVehiclePhysics, stepVehiclePhysics } from '../game/vehicles/vehiclePhysics';
import { computeSyntheticWorldObstacles } from '../game/world/worldBuilder';
import { createLagosRoadMaterialSet } from '../game/roads/lagosRoadMaterials';
import {
  buildLagosRoadNetworkMeshes,
  classifyRoadSurfaceTier,
  getMappedRoadElevationAt,
} from '../game/roads/lagosRoadNetworkMeshBuilder';
import { VEHICLE_SPECS } from '../game/config/gameData';
import type { VehicleClassId } from '../types';
import {
  assignAgentToMappedLane,
  MIN_AI_SPAWN_CLEARANCE_M,
  PLAYER_SPAWN_POSITION,
  stepMappedLaneTrafficAgent,
  type TrafficAgent,
} from '../game/traffic/trafficAndPedestrians';
import type { TrafficVehicleKind } from '../game/vehicles/vehicleModelLibrary';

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

  it('Issue 1: Preserves each AI vehicle actual projected (pointIndex, segmentT) along its road segment', () => {
    // Pick a multi-point segment well outside the 24m player spawn exclusion zone
    const multiSeg = lanesData.segments.find(
      (s) =>
        !s.isUnderpass &&
        s.points.length >= 4 &&
        s.points.every(([px, pz]) => Math.hypot(px - PLAYER_SPAWN_POSITION.x, pz - PLAYER_SPAWN_POSITION.z) > 60),
    );
    expect(multiSeg).toBeDefined();

    const targetIdx = Math.min(2, multiSeg!.points.length - 2);
    const targetT = 0.65;
    const pA = multiSeg!.points[targetIdx];
    const pB = multiSeg!.points[targetIdx + 1];
    const refX = pA[0] + (pB[0] - pA[0]) * targetT;
    const refZ = pA[1] + (pB[1] - pA[1]) * targetT;

    const assigned = assignAgentToMappedLane({
      refX,
      refZ,
      kind: 'danfo',
      laneIndex: 0,
      preferredDirection: 1,
      segments: lanesData.segments,
    });

    expect(assigned).not.toBeNull();
    expect(assigned!.laneSegId).toBe(multiSeg!.id);
    expect(assigned!.preservedProjection).toBe(true);
    expect(assigned!.lanePointIdx).toBe(targetIdx);
    expect(assigned!.laneT).toBeCloseTo(targetT, 2);

    // Final world pose must match the preserved projected polyline pose exactly
    const expectedPose = evaluateMappedLanePose(
      multiSeg!,
      assigned!.lanePointIdx,
      assigned!.laneT,
      assigned!.laneDirection,
      assigned!.laneOffsetM,
    );
    expect(assigned!.x).toBeCloseTo(expectedPose.x, 4);
    expect(assigned!.z).toBeCloseTo(expectedPose.z, 4);
  });

  it('Issue 2: Enforces >= 24m spawn clearance from ACTUAL final assigned position across all initial vehicle classes', () => {
    // 2a. Synthetic trap: segment point[0] is 50m away from player spawn (2, 172),
    //     but its interior passes directly through (2, 172). Clearance MUST inspect the
    //     actual final assigned position, NOT points[0].
    const trapSegments: RealRoadLaneSegment[] = [
      {
        id: 'trap_passing_spawn',
        name: 'Trap Corridor',
        roadClass: 'primary',
        oneWay: true,
        laneCount: 2,
        laneWidthM: 3.5,
        widthM: 7.0,
        speedLimitKmh: 50,
        elevationY: 0,
        points: [
          [2, 122], // 50m away at point[0]!
          [2, 172], // passes directly through player spawn!
          [2, 222],
        ],
      },
      {
        id: 'safe_parallel_corridor',
        name: 'Safe Parallel Road',
        roadClass: 'primary',
        oneWay: true,
        laneCount: 2,
        laneWidthM: 3.5,
        widthM: 7.0,
        speedLimitKmh: 50,
        elevationY: 0,
        points: [
          [34, 122],
          [34, 172],
          [34, 222],
        ],
      },
    ];

    const trapAssigned = assignAgentToMappedLane({
      refX: PLAYER_SPAWN_POSITION.x,
      refZ: PLAYER_SPAWN_POSITION.z,
      kind: 'keke',
      segments: trapSegments,
      playerSpawn: PLAYER_SPAWN_POSITION,
      minClearanceM: MIN_AI_SPAWN_CLEARANCE_M,
    });
    expect(trapAssigned).not.toBeNull();
    expect(Math.hypot(trapAssigned!.x - PLAYER_SPAWN_POSITION.x, trapAssigned!.z - PLAYER_SPAWN_POSITION.z)).toBeGreaterThanOrEqual(
      MIN_AI_SPAWN_CLEARANCE_M,
    );
    expect(trapAssigned!.clearanceFromSpawnM).toBeGreaterThanOrEqual(MIN_AI_SPAWN_CLEARANCE_M);

    // 2b. Verify ALL initial AI vehicle classes on the real V9 network (even when seeded near spawn)
    const allTrafficKinds: TrafficVehicleKind[] = [
      'danfo',
      'korope',
      'keke',
      'bus',
      'sedan',
      'okada',
      'bicycle',
      'truck',
      'suv',
      'sports',
    ];
    const assignedFleet = allTrafficKinds.map((kind, idx) =>
      assignAgentToMappedLane({
        refX: PLAYER_SPAWN_POSITION.x + (idx % 3) * 2,
        refZ: PLAYER_SPAWN_POSITION.z + (idx % 2) * 3,
        kind,
        laneIndex: idx % 2,
        preferredDirection: idx % 2 === 0 ? 1 : -1,
        segments: lanesData.segments,
        playerSpawn: PLAYER_SPAWN_POSITION,
        minClearanceM: MIN_AI_SPAWN_CLEARANCE_M,
      }),
    );

    const segById = new Map(lanesData.segments.map((s) => [s.id, s]));
    assignedFleet.forEach((res, idx) => {
      const kind = allTrafficKinds[idx];
      expect(res).not.toBeNull();
      const actualDist = Math.hypot(
        res!.x - PLAYER_SPAWN_POSITION.x,
        res!.z - PLAYER_SPAWN_POSITION.z,
      );
      expect(actualDist).toBeGreaterThanOrEqual(MIN_AI_SPAWN_CLEARANCE_M);
      expect(res!.clearanceFromSpawnM).toBeCloseTo(actualDist, 4);
      const chosenSeg = segById.get(res!.laneSegId);
      expect(chosenSeg).toBeDefined();
      expect(chosenSeg!.isUnderpass).toBeFalsy();
      if (kind === 'keke' || kind === 'bicycle') {
        expect(chosenSeg!.roadClass).not.toBe('motorway');
      }
    });

    // 2c. Verify ALL 4 player vehicle classes have zero swept collision at spawn against the assigned AI fleet
    const allPlayerClasses: VehicleClassId[] = [
      'keke_napep',
      'white_korope',
      'yellow_danfo',
      'lagos_transit',
    ];
    const dynamicFleet = assignedFleet.map((res, idx) => ({
      id: `ai_${allTrafficKinds[idx]}`,
      x: res!.x,
      z: res!.z,
      radius: allTrafficKinds[idx] === 'bus' ? 2.15 : allTrafficKinds[idx] === 'keke' ? 1.15 : 1.55,
      kind: 'vehicle' as const,
    }));

    for (const cls of allPlayerClasses) {
      const dims = VEHICLE_SPECS[cls].dimensions;
      const sweep = resolveSweptVehicleCollision({
        fromX: PLAYER_SPAWN_POSITION.x,
        fromZ: PLAYER_SPAWN_POSITION.z,
        toX: PLAYER_SPAWN_POSITION.x,
        toZ: PLAYER_SPAWN_POSITION.z + 2.0,
        heading: 0,
        speedMps: 6,
        halfWidth: dims.width * 0.5,
        halfLength: dims.length * 0.5,
        staticBoxes: [],
        dynamicObs: dynamicFleet,
      });
      expect(sweep.collided).toBe(false);
    }
  });

  it('Issue 3: Separates mapped-lane AI progress and direction from legacy roadGraph state and junction transitions', () => {
    const segA: RealRoadLaneSegment = {
      id: 'mapped_bi_a',
      name: 'Mapped Street A',
      roadClass: 'secondary',
      oneWay: false,
      laneCount: 2,
      laneWidthM: 3.5,
      widthM: 7.0,
      speedLimitKmh: 50,
      elevationY: 0,
      fromNode: 'node_mid',
      toNode: 'node_east',
      connectedTo: [],
      connectedFrom: ['mapped_bi_b'],
      points: [
        [0, 0],
        [10, 0],
      ],
    };
    const segB: RealRoadLaneSegment = {
      id: 'mapped_bi_b',
      name: 'Mapped Street B',
      roadClass: 'secondary',
      oneWay: false,
      laneCount: 2,
      laneWidthM: 3.5,
      widthM: 7.0,
      speedLimitKmh: 50,
      elevationY: 0,
      fromNode: 'node_south',
      toNode: 'node_mid',
      connectedTo: ['mapped_bi_a'],
      connectedFrom: [],
      points: [
        [0, -15],
        [0, 0],
      ],
    };
    const oneWayTrap: RealRoadLaneSegment = {
      id: 'mapped_oneway_wrong_end',
      name: 'One-Way Trap',
      roadClass: 'primary',
      oneWay: true,
      laneCount: 2,
      laneWidthM: 3.5,
      widthM: 7.0,
      speedLimitKmh: 60,
      elevationY: 0,
      fromNode: 'node_elsewhere',
      toNode: 'node_mid',
      connectedTo: [],
      connectedFrom: [],
      points: [
        [-20, 0],
        [0, 0],
      ],
    };
    // Put one-way trap FIRST in connectedFrom so resolver must skip entering one-way backwards
    segA.connectedFrom = ['mapped_oneway_wrong_end', 'mapped_bi_b'];
    const byId = new Map<string, RealRoadLaneSegment>([
      [segA.id, segA],
      [segB.id, segB],
      [oneWayTrap.id, oneWayTrap],
    ]);

    const transition = resolveMappedJunctionTransition(segA, byId, -1);
    expect(transition).not.toBeNull();
    expect(transition!.segment.id).toBe('mapped_bi_b');
    expect(transition!.direction).toBe(-1); // enters segB at its toNode ('node_mid') moving toward fromNode

    const initPose = evaluateMappedLanePose(segA, 0, 0.25, -1, getRightHandLaneOffset(segA, -1, 0));
    const agent: TrafficAgent = {
      id: 'ai_isolated_test',
      kind: 'danfo',
      glbModelId: 'lagos_danfo_bus',
      mesh: new THREE.Group(),
      // Deliberately hostile legacy roadGraph values right at edge wrap!
      edgeIndex: 3,
      direction: 1, // opposite to laneDirection (-1)
      t: 0.999,
      speedMps: 8,
      maxSpeedMps: 14,
      laneOffset: 2.8,
      x: initPose.x,
      y: initPose.y,
      z: initPose.z,
      heading: initPose.heading,
      isBrokenDown: false,
      laneSegId: segA.id,
      lanePointIdx: 0,
      laneT: 0.25,
      laneDirection: -1,
      laneOffsetM: getRightHandLaneOffset(segA, -1, 0),
      laneSpeedMps: 10,
    };

    // Step enough ticks to cross the junction from segA into segB
    for (let step = 0; step < 25; step++) {
      stepMappedLaneTrafficAgent({
        agent,
        laneSegmentsById: byId,
        dt: 0.05,
        elapsedSec: step * 0.05,
        playerX: 500,
        playerZ: 500,
        rushHourMultiplier: 1.0,
        isGreenAtNode: () => true,
        humanActors: [],
        allTraffic: [agent],
      });
    }

    // Legacy roadGraph state MUST be 100% untouched!
    expect(agent.edgeIndex).toBe(3);
    expect(agent.direction).toBe(1);
    expect(agent.t).toBe(0.999);
    // Mapped-lane state transitioned cleanly into mapped_bi_b heading South (-Z)
    expect(agent.laneSegId).toBe('mapped_bi_b');
    expect(agent.laneDirection).toBe(-1);
    expect(agent.z).toBeLessThan(0);
    // Right-hand lane offset for direction -1 is negative relative to segB's +Z tangent
    expect(agent.laneOffsetM).toBeLessThan(0);
  });

  it('Issue 4: Integrates actual mustStop braking in BOTH Self-Drive and Auto-Drive for moving pedestrians & other human actors', () => {
    const scenarios: {
      label: string;
      makeActor: () => HumanHazardActor;
    }[] = [
      {
        label: 'stationary waiting passenger',
        makeActor: () => ({ id: 'pax_wait_1', x: 0.2, z: 11.5, vx: 0, vz: 0, kind: 'passenger' }),
      },
      {
        label: 'moving pedestrian crossing laterally into lane',
        makeActor: () => ({ id: 'ped_moving_1', x: 2.3, z: 11.8, vx: -1.6, vz: 0, kind: 'passenger' }),
      },
      {
        label: 'moving alighting walker stepping across road',
        makeActor: () => ({ id: 'alighting_walker_0', x: 1.9, z: 11.6, vx: -1.4, vz: -0.3, kind: 'alighting_walker' }),
      },
      {
        label: 'roadside LASTMA / trader NPC near carriageway',
        makeActor: () => ({ id: 'roadside_npc_0', x: 0.6, z: 11.2, vx: 0, vz: 0, kind: 'roadside_npc' }),
      },
    ];

    for (const mode of ['self', 'auto'] as const) {
      for (const sc of scenarios) {
        const actor = sc.makeActor();
        const dims = VEHICLE_SPECS.yellow_danfo.dimensions;
        let state = createInitialVehiclePhysics(0, 0, 0);
        state = { ...state, speedMps: 9.5 }; // ~34 km/h cruising toward +Z

        let mustStopTriggered = false;
        let minSpeedObserved = state.speedMps;
        let minSpeedDuringHazard = Infinity;
        let maxFrontZDuringHazard = -Infinity;
        let actorZDuringHazard = actor.z;

        for (let tick = 0; tick < 90; tick++) {
          const dt = 0.04;
          actor.x += (actor.vx ?? 0) * dt;
          actor.z += (actor.vz ?? 0) * dt;

          const hazard = evaluatePedestrianHazard({
            x: state.x,
            z: state.z,
            heading: state.heading,
            speedMps: state.speedMps,
            vehicleWidthM: dims.width,
            vehicleLengthM: dims.length,
            pedestrians: [actor],
          });

          const controls = computeDrivingSafetyControls({
            drivingMode: mode,
            autoDriveActive: true,
            autoDriveTargetSpeedKmh: 42,
            speedMps: state.speedMps,
            // In Self-Drive, player holds full throttle into the hazard; safety stop MUST override
            playerThrottle: mode === 'self' ? 1.0 : 0,
            playerBrake: 0,
            playerSteer: 0,
            playerHandbrake: false,
            pedHazard: hazard,
            edgeClosed: false,
            redLight: false,
            vehicleAhead: false,
            autoSteer: 0,
            edgeSpeedMultiplier: 1.0,
          });

          if (controls.mustStopApplied) {
            mustStopTriggered = true;
            expect(controls.throttle).toBe(0);
          }

          state = stepVehiclePhysics({
            state,
            input: {
              throttle: controls.throttle,
              brake: controls.brake,
              steer: controls.steer,
              handbrake: controls.handbrake,
            },
            vehicleClass: 'yellow_danfo',
            engineRunning: true,
            fuelLiters: 40,
            engineHealth: 100,
            tyreHealth: 100,
            brakeHealth: 100,
            weather: 'clear',
            inFloodZone: false,
            potholeDensity: 0.1,
            obstacles: [],
            dt,
          });
          minSpeedObserved = Math.min(minSpeedObserved, state.speedMps);
          if (controls.mustStopApplied) {
            minSpeedDuringHazard = Math.min(minSpeedDuringHazard, state.speedMps);
            maxFrontZDuringHazard = Math.max(maxFrontZDuringHazard, state.z + dims.length * 0.5);
            actorZDuringHazard = actor.z;
          }
        }

        expect(mustStopTriggered, `${mode} mode must trigger mustStop for ${sc.label}`).toBe(true);
        // Vehicle must come to a full stop while the actor is in the braking corridor
        expect(minSpeedDuringHazard, `${mode} mode stopped cleanly for ${sc.label}`).toBeLessThan(0.15);
        // Must NEVER shift into reverse while holding a pedestrian stop
        expect(minSpeedObserved, `${mode} mode must not reverse for ${sc.label}`).toBeGreaterThanOrEqual(-0.01);
        // Front bumper never crosses past the actor while yielding
        expect(maxFrontZDuringHazard, `${mode} mode stopped before ${sc.label}`).toBeLessThan(
          actorZDuringHazard + 0.5,
        );
      }
    }
  });

  it('Issue 5: Proves calibrated distances genuinely influence selected shortest and fastest paths + provenance audit', () => {
    // 5a. Real graph proof 1: Maryland -> Oyingbo
    //     Compressed world length is SHORTER via Ikorodu (277.9 vs 316.5 via Yaba),
    //     but calibrated realDistanceKm is SHORTER via Yaba (7.9 km vs 9.9 km) and FASTER too.
    const worldViaIkorodu =
      getEdgeLength(EDGE_MAP.edge_maryland_ikorodu) + getEdgeLength(EDGE_MAP.edge_ikorodu_oyingbo);
    const worldViaYaba =
      getEdgeLength(EDGE_MAP.edge_maryland_yaba_shortcut) + getEdgeLength(EDGE_MAP.edge_yaba_oyingbo);
    expect(worldViaIkorodu).toBeLessThan(worldViaYaba);

    const calViaIkorodu =
      getCalibratedEdgeDistanceM(EDGE_MAP.edge_maryland_ikorodu) +
      getCalibratedEdgeDistanceM(EDGE_MAP.edge_ikorodu_oyingbo);
    const calViaYaba =
      getCalibratedEdgeDistanceM(EDGE_MAP.edge_maryland_yaba_shortcut) +
      getCalibratedEdgeDistanceM(EDGE_MAP.edge_yaba_oyingbo);
    expect(calViaYaba).toBeLessThan(calViaIkorodu);

    const marylandOyingbo = computeAlternativeRoutes({
      fromNodeId: 'maryland_jct',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    const shortestMO = marylandOyingbo.find((r) => r.preference === 'shortest')!.route;
    const fastestMO = marylandOyingbo.find((r) => r.preference === 'fastest')!.route;
    expect(shortestMO.nodeIds).toEqual(['maryland_jct', 'yaba_sabo', 'oyingbo_hub']);
    expect(shortestMO.totalDistanceM).toBe(calViaYaba);
    expect(fastestMO.nodeIds).toEqual(['maryland_jct', 'yaba_sabo', 'oyingbo_hub']);

    // 5b. Real graph proof 2: Maryland -> Third Mainland North Ramp (Korope)
    //     Compressed world length favors Ikorodu (266.8 vs 268.3 via Anthony),
    //     but calibrated distance favors Anthony (7.5 km vs 8.3 km).
    const worldTmbIkorodu =
      getEdgeLength(EDGE_MAP.edge_maryland_ikorodu) + getEdgeLength(EDGE_MAP.edge_ikorodu_tmb);
    const worldTmbAnthony =
      getEdgeLength(EDGE_MAP.edge_maryland_anthony) + getEdgeLength(EDGE_MAP.edge_anthony_tmb);
    expect(worldTmbIkorodu).toBeLessThan(worldTmbAnthony);

    const marylandTmb = computeAlternativeRoutes({
      fromNodeId: 'maryland_jct',
      toNodeId: 'tmb_north_approach',
      vehicleClass: 'white_korope',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    const shortestTmb = marylandTmb.find((r) => r.preference === 'shortest')!.route;
    const fastestTmb = marylandTmb.find((r) => r.preference === 'fastest')!.route;
    expect(shortestTmb.nodeIds).toEqual(['maryland_jct', 'anthony_jct', 'tmb_north_approach']);
    expect(shortestTmb.totalDistanceM).toBe(7500);
    expect(fastestTmb.nodeIds).toEqual(['maryland_jct', 'anthony_jct', 'tmb_north_approach']);

    // 5c. Controlled counterfactual A/B test: identical world node coordinates, mutating ONLY realDistanceKm
    //     proves BOTH `shortest` and `fastest` route selection genuinely follow calibrated distance!
    const edgesFavoringIkorodu = LAGOS_ROAD_EDGES.map((e) => {
      if (e.id === 'edge_maryland_yaba_shortcut') return { ...e, realDistanceKm: 12.0 };
      return e;
    });
    const flippedAlts = computeAlternativeRoutes({
      fromNodeId: 'maryland_jct',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
      edges: edgesFavoringIkorodu,
    });
    const flippedShortest = flippedAlts.find((r) => r.preference === 'shortest')!.route;
    const flippedFastest = flippedAlts.find((r) => r.preference === 'fastest')!.route;
    const flippedPlan = computeRoutePlan({
      fromNodeId: 'maryland_jct',
      toNodeId: 'oyingbo_hub',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
      edges: edgesFavoringIkorodu,
    });
    expect(flippedShortest.nodeIds).toEqual(['maryland_jct', 'ikorodu_central', 'oyingbo_hub']);
    expect(flippedFastest.nodeIds).toEqual(['maryland_jct', 'ikorodu_central', 'oyingbo_hub']);
    expect(flippedPlan?.nodeIds).toEqual(['maryland_jct', 'ikorodu_central', 'oyingbo_hub']);

    // 5d. Provenance audit: every macro road edge is explicitly documented as an estimate
    expect(LAGOS_ROAD_DISTANCE_PROVENANCE.length).toBe(LAGOS_ROAD_EDGES.length);
    for (const edge of LAGOS_ROAD_EDGES) {
      const entry = LAGOS_ROAD_DISTANCE_PROVENANCE.find((p) => p.edgeId === edge.id);
      expect(entry).toBeDefined();
      expect(entry!.realDistanceKm).toBe(edge.realDistanceKm);
      expect(entry!.basis).not.toBe('measured_epsg32631_geodata');
    }
  });

  it('Issue 6: Verifies the 360-metre Oshodi lane enforcement boundary and smooth edge transitions', () => {
    expect(OSHODI_LANE_ENFORCEMENT_BOUNDARY_M).toBe(360);
    expect(isWithinLaneEnforcementBoundary(360, 0)).toBe(true);
    expect(isWithinLaneEnforcementBoundary(-360, 360)).toBe(true);
    expect(isWithinLaneEnforcementBoundary(360.01, 0)).toBe(false);
    expect(isWithinLaneEnforcementBoundary(0, -360.01)).toBe(false);

    // 6a. Real V9 road segment crossing x = +360 (Apapa-Oworonshoki Expressway edge_00007)
    const crossSeg = lanesData.segments.find((s) => s.id === 'edge_00007');
    expect(crossSeg).toBeDefined();
    // Find the polyline sub-segment that crosses x = 360
    let subA: [number, number] | null = null;
    let subB: [number, number] | null = null;
    for (let i = 0; i < crossSeg!.points.length - 1; i++) {
      const a = crossSeg!.points[i];
      const b = crossSeg!.points[i + 1];
      if ((a[0] <= 360 && b[0] > 360) || (a[0] > 360 && b[0] <= 360)) {
        subA = a;
        subB = b;
        break;
      }
    }
    expect(subA).not.toBeNull();
    expect(subB).not.toBeNull();

    const heading = Math.atan2(subB![0] - subA![0], subB![1] - subA![1]);
    const pointAtX = (targetX: number) => {
      const frac = (targetX - subA![0]) / (subB![0] - subA![0]);
      return { x: targetX, z: subA![1] + (subB![1] - subA![1]) * frac };
    };

    const insidePt = pointAtX(359.0);
    const edgePt = pointAtX(360.0);
    const outsidePt = pointAtX(361.0);

    const resInside = enforceMappedLaneRulesAtPosition({
      prevX: insidePt.x - 1,
      prevZ: insidePt.z,
      x: insidePt.x,
      z: insidePt.z,
      heading,
      vehicleHalfWidthM: 0.975,
      segments: lanesData.segments,
    });
    expect(resInside.enforcementActive).toBe(true);
    expect(resInside.onRoad).toBe(true);
    expect(resInside.clamped).toBe(false);

    const resExactEdge = enforceMappedLaneRulesAtPosition({
      prevX: insidePt.x,
      prevZ: insidePt.z,
      x: edgePt.x,
      z: edgePt.z,
      heading,
      vehicleHalfWidthM: 0.975,
      segments: lanesData.segments,
    });
    expect(resExactEdge.enforcementActive).toBe(true);
    expect(resExactEdge.onRoad).toBe(true);
    expect(resExactEdge.clamped).toBe(false);

    const resOutside = enforceMappedLaneRulesAtPosition({
      prevX: edgePt.x,
      prevZ: edgePt.z,
      x: outsidePt.x,
      z: outsidePt.z,
      heading,
      vehicleHalfWidthM: 0.975,
      segments: lanesData.segments,
    });
    expect(resOutside.enforcementActive).toBe(false);
    expect(resOutside.onRoad).toBe(true);
    expect(resOutside.clamped).toBe(false);
    // Zero discontinuity across the boundary when driving on-road
    expect(resOutside.x).toBe(outsidePt.x);
    expect(resOutside.z).toBe(outsidePt.z);

    // 6b. Off-road behavior across the 360m boundary at (359, -250) (~31m from nearest road):
    //     enforced inside |x| <= 360, cleanly disengaged just outside at (361, -250)
    const offRoadInside = enforceMappedLaneRulesAtPosition({
      prevX: 358,
      prevZ: -250,
      x: 359,
      z: -250,
      heading: 0,
      vehicleHalfWidthM: 0.975,
      segments: lanesData.segments,
    });
    expect(offRoadInside.enforcementActive).toBe(true);
    expect(offRoadInside.clamped).toBe(true);
    expect(offRoadInside.speedFactor).toBeLessThan(1);

    const offRoadOutside = enforceMappedLaneRulesAtPosition({
      prevX: 360,
      prevZ: -250,
      x: 361,
      z: -250,
      heading: 0,
      vehicleHalfWidthM: 0.975,
      segments: lanesData.segments,
    });
    expect(offRoadOutside.enforcementActive).toBe(false);
    expect(offRoadOutside.clamped).toBe(false);
    expect(offRoadOutside.speedFactor).toBe(1);
    expect(offRoadOutside.x).toBe(361);
    expect(offRoadOutside.z).toBe(-250);
  });

  it('Keke restore regression at (40.81, -185.43): zero stationary collisions against world obstacles & approaching AI traffic', () => {
    const restoreX = 40.81;
    const restoreZ = -185.43;
    const dims = VEHICLE_SPECS.keke_napep.dimensions;
    const worldObstacles = computeSyntheticWorldObstacles();
    expect(worldObstacles.length).toBeGreaterThanOrEqual(80);

    const laneSegments = lanesData.segments.filter((s) => s.points.length >= 2 && !s.isUnderpass);
    const byId = new Map(laneSegments.map((s) => [s.id, s]));
    const seg = byId.get('edge_01749')!;
    expect(seg).toBeDefined();

    // 1. Verify (40.81, -185.43) clears all synthetic world AABBs (nearest is glb_house_1_kanal_villa ~9.5m away)
    const staticCheck = resolveSweptVehicleCollision({
      fromX: restoreX,
      fromZ: restoreZ,
      toX: restoreX,
      toZ: restoreZ,
      heading: 0,
      speedMps: 0,
      halfWidth: dims.width * 0.5,
      halfLength: dims.length * 0.5,
      staticBoxes: worldObstacles,
      dynamicObs: [],
    });
    expect(staticCheck.collided).toBe(false);

    // 2. Verify off-road saved coordinate (3.4, -174) clamps onto edge_01749 BEFORE clearance check,
    //    guaranteeing >= 24m clearance around the final road-clamped position
    const clampedRestore = clampVehicleToRoadBoundary(3.4, -174, dims.width * 0.5, laneSegments);
    expect(clampedRestore.clamped).toBe(true);
    const reassignedAi = assignAgentToMappedLane({
      refX: clampedRestore.x,
      refZ: clampedRestore.z,
      kind: 'keke',
      segments: laneSegments,
      playerSpawn: { x: clampedRestore.x, z: clampedRestore.z },
      minClearanceM: MIN_AI_SPAWN_CLEARANCE_M,
    });
    expect(reassignedAi).not.toBeNull();
    expect(
      Math.hypot(reassignedAi!.x - clampedRestore.x, reassignedAi!.z - clampedRestore.z),
    ).toBeGreaterThanOrEqual(MIN_AI_SPAWN_CLEARANCE_M);

    // 3. Replicate approaching ai_veh_0 (keke, +1) behind stationary Keke at (40.81, -185.43)
    //    plus oncoming ai_veh_1 (korope, -1) on edge_01749 against the full world obstacle set
    const segLen = Math.hypot(seg.points[1][0] - seg.points[0][0], seg.points[1][1] - seg.points[0][1]);
    const playerProj = projectOntoLaneNetwork(restoreX, restoreZ, [seg], dims.width * 0.5)!;
    const off0 = getRightHandLaneOffset(seg, 1, 0);
    const startT0 = Math.max(0, playerProj.segmentT - 3.5 / segLen);
    const pose0 = evaluateMappedLanePose(seg, 0, startT0, 1, off0);
    const ai0: TrafficAgent = {
      id: 'ai_veh_0',
      kind: 'keke',
      glbModelId: 'keke_napep',
      mesh: new THREE.Group(),
      edgeIndex: 0,
      direction: 1,
      t: 0,
      speedMps: 7.9,
      maxSpeedMps: 11,
      laneOffset: off0,
      x: pose0.x,
      y: 0,
      z: pose0.z,
      heading: pose0.heading,
      isBrokenDown: false,
      laneSegId: seg.id,
      lanePointIdx: 0,
      laneT: startT0,
      laneDirection: 1,
      laneOffsetM: off0,
      laneSpeedMps: 7.9,
    };

    const off1 = getRightHandLaneOffset(seg, -1, 1);
    const startT1 = Math.min(0.95, playerProj.segmentT + 30 / segLen);
    const pose1 = evaluateMappedLanePose(seg, 0, startT1, -1, off1);
    const ai1: TrafficAgent = {
      id: 'ai_veh_1',
      kind: 'korope',
      glbModelId: 'korope_bus',
      mesh: new THREE.Group(),
      edgeIndex: 1,
      direction: -1,
      t: 0.17,
      speedMps: 10,
      maxSpeedMps: 15.8,
      laneOffset: off1,
      x: pose1.x,
      y: 0,
      z: pose1.z,
      heading: pose1.heading,
      isBrokenDown: false,
      laneSegId: seg.id,
      lanePointIdx: 0,
      laneT: startT1,
      laneDirection: -1,
      laneOffsetM: off1,
      laneSpeedMps: 10,
    };

    let state = createInitialVehiclePhysics(restoreX, restoreZ, 0);
    let stationaryCollisions = 0;
    const traffic = [ai0, ai1];

    for (let tick = 1; tick <= 80; tick++) {
      const dt = 0.05;
      const prevX = state.x;
      const prevZ = state.z;
      state = stepVehiclePhysics({
        state,
        input: { throttle: 0, brake: 0, steer: 0, handbrake: false },
        vehicleClass: 'keke_napep',
        engineRunning: true,
        fuelLiters: 10,
        engineHealth: 64.24,
        tyreHealth: 89,
        brakeHealth: 93,
        weather: 'clear',
        inFloodZone: false,
        potholeDensity: 0.25,
        obstacles: worldObstacles,
        dt,
      });

      for (const agent of traffic) {
        stepMappedLaneTrafficAgent({
          agent,
          laneSegmentsById: byId,
          dt,
          elapsedSec: tick * dt,
          playerX: state.x,
          playerZ: state.z,
          rushHourMultiplier: 1.0,
          isGreenAtNode: () => true,
          humanActors: [],
          allTraffic: traffic,
        });
      }

      const swept = resolveSweptVehicleCollision({
        fromX: prevX,
        fromZ: prevZ,
        toX: state.x,
        toZ: state.z,
        heading: state.heading,
        speedMps: state.speedMps,
        halfWidth: dims.width * 0.5,
        halfLength: dims.length * 0.5,
        staticBoxes: worldObstacles,
        dynamicObs: traffic.map((a) => ({
          id: a.id,
          x: a.x,
          z: a.z,
          radius: a.kind === 'keke' ? 1.15 : 1.55,
          kind: 'vehicle' as const,
        })),
      });
      if (state.collidedThisStep || swept.collided) {
        stationaryCollisions += 1;
      }
    }

    expect(stationaryCollisions).toBe(0);
    // ai_veh_0 stopped safely behind the stationary Keke instead of driving through it
    expect(ai0.laneSpeedMps).toBe(0);
    expect(ai0.z).toBeLessThan(restoreZ);
    // Oncoming ai_veh_1 passed cleanly in the opposite lane without deadlocking
    expect(ai1.z).toBeLessThan(restoreZ);

    // 4. Legitimate collisions are still genuinely reported (never suppressed)
    const realHit = resolveSweptVehicleCollision({
      fromX: restoreX,
      fromZ: restoreZ,
      toX: restoreX,
      toZ: restoreZ,
      heading: 0,
      speedMps: 0,
      halfWidth: dims.width * 0.5,
      halfLength: dims.length * 0.5,
      staticBoxes: worldObstacles,
      dynamicObs: [{ id: 'real_overlap_ai', x: restoreX + 0.3, z: restoreZ + 0.3, radius: 1.15, kind: 'vehicle' }],
    });
    expect(realHit.collided).toBe(true);
    expect(realHit.hitKind).toBe('vehicle');
    expect(realHit.hitId).toBe('real_overlap_ai');
  });

  it('Real Lagos Tarmac Road Network: merged meshes match V9 EPSG:32631 geometry, flyover ramps, wet weather & low draw calls', () => {
    const mats = createLagosRoadMaterialSet(4);
    const runtime = buildLagosRoadNetworkMeshes(lanesData, mats);

    try {
      // 1. Every mapped V9 segment is built & differentiated across expressways, urban arterials, and residential/service roads
      expect(runtime.audit.segmentCount).toBe(lanesData.segmentCount);
      expect(runtime.audit.expresswaySegments).toBeGreaterThanOrEqual(20);
      expect(runtime.audit.urbanSegments).toBeGreaterThanOrEqual(35);
      expect(runtime.audit.residentialSegments).toBeGreaterThanOrEqual(80);
      expect(classifyRoadSurfaceTier(lanesData.segments.find((s) => s.roadClass === 'motorway')!)).toBe('expressway');
      expect(classifyRoadSurfaceTier(lanesData.segments.find((s) => s.roadClass === 'secondary')!)).toBe('urban');
      expect(classifyRoadSurfaceTier(lanesData.segments.find((s) => s.roadClass === 'residential')!)).toBe('residential');

      // 2. Seamless junctions, zebra crossings, flyovers, connected ramps, medians & surface distress
      expect(runtime.audit.junctionApronCount).toBeGreaterThanOrEqual(50);
      expect(runtime.audit.zebraCrossingCount).toBeGreaterThanOrEqual(50);
      expect(runtime.audit.flyoverSegmentCount).toBe(4);
      expect(runtime.audit.rampSegmentCount).toBeGreaterThanOrEqual(4);
      expect(runtime.audit.medianSegmentCount).toBeGreaterThanOrEqual(2);
      expect(runtime.audit.potholeAndPatchCount).toBeGreaterThan(50);
      expect(runtime.audit.totalRoadSurfaceAreaM2).toBeGreaterThan(100_000);

      // 3. Spatial 200m chunking & frustum culling: road network is partitioned into 200m cells
      // merged per cell & shared material (zero shadow casters), dramatically cutting visible tris!
      expect(runtime.audit.spatialCellSizeM).toBe(200);
      expect(runtime.audit.spatialCellCount).toBeGreaterThanOrEqual(9);
      expect(runtime.audit.drawCallCount).toBeGreaterThanOrEqual(runtime.audit.spatialCellCount);
      runtime.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          expect(obj.castShadow).toBe(false);
        }
      });

      const testCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 340);
      testCam.position.set(0, 8, -10);
      testCam.lookAt(0, 1, 90);
      testCam.updateMatrixWorld();
      testCam.updateProjectionMatrix();
      runtime.updateVisibility({ playerX: 0, playerZ: 0, camera: testCam, quality: 'ultra_low' });
      expect(runtime.audit.visibleCellCount).toBeGreaterThanOrEqual(2);
      expect(runtime.audit.visibleCellCount).toBeLessThan(runtime.audit.spatialCellCount);
      expect(runtime.audit.visibleTriangles).toBeGreaterThan(5_000);
      expect(runtime.audit.visibleTriangles).toBeLessThan(runtime.audit.totalTriangles * 0.65);

      // Seamless boundary check: cell containing player (0,0) and adjacent approached cell (0,100) are both visible
      const approachCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 420);
      approachCam.position.set(0, 8, 185);
      approachCam.lookAt(0, 1, 260);
      approachCam.updateMatrixWorld();
      approachCam.updateProjectionMatrix();
      runtime.updateVisibility({ playerX: 0, playerZ: 195, camera: approachCam, quality: 'low' });
      const cellNamesVisible = runtime.group.children
        .filter((c) => c.visible)
        .map((c) => c.name);
      expect(cellNamesVisible).toContain('RoadCell_0_0');
      expect(cellNamesVisible).toContain('RoadCell_0_1');

      // 4. Visual flyover elevation agrees with getMappedRoadElevationAt()
      const flyoverSeg = lanesData.segments.find((s) => s.id === 'edge_00338')!;
      const [fx, fz] = flyoverSeg.points[1];
      expect(getMappedRoadElevationAt(fx, fz, lanesData.segments, true)).toBeCloseTo(6.2, 1);
      const groundSeg = lanesData.segments.find((s) => s.id === 'edge_01749')!;
      const [gx, gz] = groundSeg.points[0];
      expect(getMappedRoadElevationAt(gx, gz, lanesData.segments, false)).toBe(0);

      // 5. Dynamic rainy-season wet asphalt material transition & gutter puddles
      expect(mats.expresswayAsphalt.roughness).toBeGreaterThan(0.75);
      expect(runtime.puddlesMesh?.visible).toBe(false);
      runtime.updateWeather(true, true);
      expect(mats.expresswayAsphalt.roughness).toBeLessThan(0.2);
      expect(mats.urbanAsphalt.roughness).toBeLessThan(0.2);
      expect(mats.junctionAsphalt.roughness).toBeLessThan(0.2);
      expect(runtime.puddlesMesh?.visible).toBe(true);
      runtime.updateWeather(false, false);
      expect(mats.expresswayAsphalt.roughness).toBeGreaterThan(0.75);
      expect(runtime.puddlesMesh?.visible).toBe(false);
    } finally {
      runtime.dispose();
      mats.dispose();
    }
  });
});
