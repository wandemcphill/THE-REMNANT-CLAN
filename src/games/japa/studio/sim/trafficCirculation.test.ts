import { test } from 'vitest';
import assert from './vitestAssert';
import {
  computeTargetTrafficCount,
  getTrafficLaneGeometries,
  getTrafficVehicleAABBs,
  seedTrafficCirculation,
  stepTrafficCirculation,
} from './trafficCirculation';

test('traffic circulation seeds distinct fleets across Lagos, London, and Atlanta respecting driveSide', () => {
  const lagos = seedTrafficCirculation('lagos', 15, 'clear');
  const london = seedTrafficCirculation('london', 15, 'clear');
  const atlanta = seedTrafficCirculation('atlanta', 15, 'clear');

  assert.equal(lagos.driveSide, 'right');
  assert.equal(london.driveSide, 'left');
  assert.equal(atlanta.driveSide, 'right');

  assert.ok(lagos.vehicles.length >= 6);
  assert.ok(london.vehicles.length >= 6);
  assert.ok(atlanta.vehicles.length >= 6);

  // Verify London left-hand boulevard northbound lane is on West (x = -2.0) vs Lagos/Atlanta on East (x = +2.0)
  const lagosLanes = getTrafficLaneGeometries('right');
  const londonLanes = getTrafficLaneGeometries('left');
  assert.equal(lagosLanes.boulevard_north.laneCoord, 2.0);
  assert.equal(londonLanes.boulevard_north.laneCoord, -2.0);
  assert.equal(lagosLanes.boulevard_south.laneCoord, -2.0);
  assert.equal(londonLanes.boulevard_south.laneCoord, 2.0);
});

test('traffic density adapts cleanly to time of day and rainy weather', () => {
  const day = computeTargetTrafficCount('lagos', 14, 'clear');
  const night = computeTargetTrafficCount('lagos', 2, 'clear');
  const rain = computeTargetTrafficCount('lagos', 14, 'rain');
  assert.ok(day > night, 'daytime traffic should be busier than midnight traffic');
  assert.ok(rain < day, 'rainy weather should slightly reduce traffic volume');
});

test('circulating traffic advances smoothly, cycles intersection signals, and prevents same-lane collisions', () => {
  const state = seedTrafficCirculation('lagos', 16, 'clear');
  const initialPositions = new Map(state.vehicles.map((v) => [v.id, { x: v.x, z: v.z }]));
  const seenPhases = new Set<string>([state.signalPhase]);

  for (let step = 0; step < 300; step++) {
    const res = stepTrafficCirculation(
      state,
      {
        cityId: 'lagos',
        timeOfDay: 16,
        weather: 'clear',
        playerX: -9.5,
        playerZ: 10,
        isPlayerOutdoors: true,
        playerVehicles: [
          { x: -5.1, z: 12, halfWidth: 0.95, halfLength: 2.25 },
          { x: 5.1, z: -6, halfWidth: 1.2, halfLength: 3.4 },
        ],
        pedestrians: [],
      },
      0.08,
    );
    seenPhases.add(res.signalPhase);

    // Ensure no two same-lane vehicles overlap
    for (let i = 0; i < state.vehicles.length; i++) {
      for (let j = i + 1; j < state.vehicles.length; j++) {
        const a = state.vehicles[i];
        const b = state.vehicles[j];
        if (a.laneId !== b.laneId) continue;
        const dist = Math.hypot(a.x - b.x, a.z - b.z);
        assert.ok(
          dist >= a.halfLength + b.halfLength - 0.1,
          `Same-lane traffic vehicles overlapped (${a.id}, ${b.id}): dist=${dist.toFixed(2)}`,
        );
      }
    }
  }

  assert.ok(seenPhases.has('ns_green') && seenPhases.has('ew_green'), 'intersection signal should cycle between N-S and E-W green');
  assert.ok(state.vehicles.length >= 5, 'traffic should replenish continuously as vehicles exit boulevard');

  // Verify vehicles actually moved from their initial coordinates
  const movedAny = state.vehicles.some((v) => {
    const start = initialPositions.get(v.id);
    return !start || Math.hypot(v.x - start.x, v.z - start.z) > 1.5;
  });
  assert.equal(movedAny, true);
});

test('circulating traffic yields and brakes cleanly for crossing pedestrians and player obstacles', () => {
  const state = seedTrafficCirculation('atlanta', 12, 'clear');
  // Position a single northbound vehicle approaching south zebra crosswalk (z = 22)
  const car = state.vehicles.find((v) => v.laneId === 'boulevard_north')!;
  car.z = 30;
  car.speed = 8.0;
  state.vehicles = [car];
  state.targetCount = 1;

  for (let i = 0; i < 40; i++) {
    stepTrafficCirculation(
      state,
      {
        cityId: 'atlanta',
        timeOfDay: 12,
        weather: 'clear',
        playerX: -9.5,
        playerZ: 10,
        isPlayerOutdoors: true,
        playerVehicles: [],
        pedestrians: [{ x: 1.5, z: 22, isCrossing: true }],
      },
      0.06,
    );
  }

  assert.equal(car.aiState, 'yielding_crosswalk');
  assert.equal(car.isBraking, true);
  assert.ok(car.speed < 0.5, `Vehicle should come to a stop for crossing pedestrian (speed=${car.speed})`);
  assert.ok(car.z > 23.0, `Vehicle should stop before the crosswalk (z=${car.z})`);

  const aabbs = getTrafficVehicleAABBs(state.vehicles);
  assert.equal(aabbs.length, state.vehicles.length);
  assert.ok(aabbs.length >= 1 && aabbs[0].maxX > aabbs[0].minX && aabbs[0].maxZ > aabbs[0].minZ);
});
