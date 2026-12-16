import { test } from 'vitest';
import assert from './vitestAssert';
import {
  CITY_CROWD_PROFILES,
  computePedestrianGroundY,
  computeTargetPedestrianCount,
  CROSSWALK_NORTH_Z,
  findNearestWaypointNode,
  findShortestWaypointPath,
  isCrosswalkSafeForPedestrian,
  PEDESTRIAN_WAYPOINT_GRAPH,
  seedInitialCrowd,
  SIDEWALK_DESPAWN_LIMIT_Z,
  stepPedestrianCrowd,
} from './pedestrianCrowd';
import { makeBuildingAABB } from './collision';

test('crowd target density scales dynamically by city, time of day, and rain', () => {
  const lagosDay = computeTargetPedestrianCount('lagos', 14.0, 'clear');
  const lagosNight = computeTargetPedestrianCount('lagos', 1.5, 'clear');
  const londonRain = computeTargetPedestrianCount('london', 12.0, 'rain');
  const londonClear = computeTargetPedestrianCount('london', 12.0, 'clear');

  assert.ok(lagosDay >= 10, 'Lagos daytime sidewalks should be lively');
  assert.ok(lagosDay > lagosNight, 'daytime pedestrian density must exceed midnight density');
  assert.ok(londonClear > londonRain, 'rain should modestly thin lingering pedestrians');
  assert.ok(computeTargetPedestrianCount('atlanta', 16.5, 'clear') >= 10);
});

test('initial crowd seeds pedestrians cleanly onto West and East sidewalks clear of colliders and player', () => {
  const colliders = [
    makeBuildingAABB('lamp_1', -7.35, 10, 0.45, 0.45),
    makeBuildingAABB('tree_1', -11.4, 16, 1.35, 1.35),
    makeBuildingAABB('tree_2', 11.4, -2, 1.35, 1.35),
  ];

  for (const cityId of ['lagos', 'london', 'atlanta'] as const) {
    const crowd = seedInitialCrowd(cityId, 16.2, 'clear', colliders, -7.5, 16);
    assert.equal(crowd.agents.length, computeTargetPedestrianCount(cityId, 16.2, 'clear'));

    const westCount = crowd.agents.filter((a) => a.side === 'west').length;
    const eastCount = crowd.agents.filter((a) => a.side === 'east').length;
    assert.ok(westCount >= 4 && eastCount >= 4, `${cityId} should populate both sidewalks`);

    for (const a of crowd.agents) {
      assert.ok(Math.abs(a.x) >= 7.5 && Math.abs(a.x) <= 10.6, `agent ${a.id} x=${a.x} must sit on sidewalk`);
      assert.equal(a.y, 0.14, 'sidewalk agents must rest flush at sidewalk elevation 0.14');
      assert.ok(Math.hypot(a.x - -7.5, a.z - 16) >= 3.0, 'initial seed must not overlap player spawn');
    }
  }
});

test('pedestrian ground elevation smoothly transitions between raised sidewalk and crosswalk roadway', () => {
  assert.equal(computePedestrianGroundY(-8.5), 0.14);
  assert.equal(computePedestrianGroundY(8.5), 0.14);
  assert.equal(computePedestrianGroundY(0), 0.02);
  const midCurb = computePedestrianGroundY(6.6);
  assert.ok(midCurb > 0.02 && midCurb < 0.14, 'curb step must interpolate smoothly');
});

test('crosswalk safety check yields to oncoming vehicles and allows safe crossing once clear', () => {
  const oncomingCar = [{ x: -2.2, z: -30, heading: 0, speed: 9.0 }]; // moving +Z toward z = -22
  assert.equal(
    isCrosswalkSafeForPedestrian(CROSSWALK_NORTH_Z, oncomingCar),
    false,
    'pedestrian must yield to approaching vehicle',
  );

  const recedingCar = [{ x: -2.2, z: -12, heading: 0, speed: 9.0 }]; // already passed z = -22 moving +Z
  assert.equal(
    isCrosswalkSafeForPedestrian(CROSSWALK_NORTH_Z, recedingCar),
    true,
    'pedestrian may cross once vehicle has passed',
  );
});

test('wandering AI moves pedestrians, despawns exiting agents, and dynamically spawns replacements', () => {
  const crowd = seedInitialCrowd('lagos', 15.0, 'clear', [], 0, 0);
  const startPositions = new Map(crowd.agents.map((a) => [a.id, { x: a.x, z: a.z }]));

  // Force one agent into despawning at the edge so we test despawn + dynamic respawn lifecycle
  const edgeAgent = crowd.agents[0];
  edgeAgent.aiState = 'despawning';
  edgeAgent.z = SIDEWALK_DESPAWN_LIMIT_Z - 0.1;
  edgeAgent.targetZ = SIDEWALK_DESPAWN_LIMIT_Z + 1.0;
  edgeAgent.directionZ = 1;
  crowd.spawnCooldown = 0;

  let totalDespawned = 0;
  let totalSpawned = 0;

  for (let i = 0; i < 90; i++) {
    const res = stepPedestrianCrowd(
      crowd,
      {
        cityId: 'lagos',
        timeOfDay: 15.0,
        weather: 'clear',
        playerX: -8.0,
        playerZ: 0,
        colliders: [],
        vehicles: [],
      },
      0.05,
    );
    totalDespawned += res.despawnedIds.length;
    totalSpawned += res.spawned.length;
  }

  assert.ok(totalDespawned >= 1, 'exiting pedestrian should despawn beyond boulevard limit');
  assert.ok(totalSpawned >= 1, 'dynamic spawner should replenish departing pedestrians');

  // Verify remaining original pedestrians actually walked meaningful distances along sidewalks
  let movedCount = 0;
  for (const a of crowd.agents) {
    const prev = startPositions.get(a.id);
    if (prev && Math.hypot(a.x - prev.x, a.z - prev.z) > 1.0) {
      movedCount++;
    }
  }
  assert.ok(movedCount >= 5, `expected wandering pedestrians to move along sidewalks (moved=${movedCount})`);
});

test('all city crowd Ara 3D preset names exist in ara3d PRESET_NAMES', async () => {
  const { PRESET_NAMES } = await import('ara3d');
  const valid = new Set(PRESET_NAMES);
  for (const cityKey of ['lagos', 'london', 'atlanta'] as const) {
    const profile = CITY_CROWD_PROFILES[cityKey];
    for (const preset of profile.araPresets) {
      assert.ok(valid.has(preset), `Crowd Ara preset "${preset}" for ${cityKey} must exist in PRESET_NAMES`);
    }
  }
});

test('waypoint pathfinding computes shortest sidewalk and zebra-crosswalk routes across both sides', () => {
  assert.equal(Object.keys(PEDESTRIAN_WAYPOINT_GRAPH).length, 14);
  assert.equal(findNearestWaypointNode(-9.5, -11.2, 'west'), 'w_shop_north');
  assert.equal(findNearestWaypointNode(9.5, 11.8, 'east'), 'e_shop_south');

  // Same-sidewalk shortest path
  const sameSide = findShortestWaypointPath('w_north_plaza', 'w_shop_south');
  assert.deepEqual(sameSide, ['w_north_plaza', 'w_cw_north', 'w_shop_north', 'w_shop_mid', 'w_shop_south']);

  // Cross-boulevard route from north west storefront to north east storefront uses north crosswalk
  const crossNorth = findShortestWaypointPath('w_shop_north', 'e_shop_north');
  assert.deepEqual(crossNorth, ['w_shop_north', 'w_cw_north', 'e_cw_north', 'e_shop_north']);

  // Cross-boulevard route from south west storefront to south east storefront uses south crosswalk
  const crossSouth = findShortestWaypointPath('w_shop_south', 'e_shop_south');
  assert.deepEqual(crossSouth, ['w_shop_south', 'w_cw_south', 'e_cw_south', 'e_shop_south']);
});
