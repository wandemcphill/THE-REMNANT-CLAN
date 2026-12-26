import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RealRoadLaneSegment } from '../game/roads/laneNetwork';
import {
  shouldPedestrianWaitAtCrossing,
  stepMappedLaneTrafficAgent,
  type TrafficAgent,
} from '../game/traffic/trafficAndPedestrians';

const multiLaneSeg: RealRoadLaneSegment = {
  id: 'seg_exp_test',
  name: 'Agege Motor Road Test',
  roadClass: 'trunk',
  oneWay: false,
  laneCount: 4,
  laneWidthM: 3.5,
  widthM: 14,
  speedLimitKmh: 60,
  elevationY: 0,
  points: [
    [0, 0],
    [0, 120],
  ],
};

function makeAgent(id: string, x: number, z: number, speedMps: number, extra?: Partial<TrafficAgent>): TrafficAgent {
  return {
    id,
    kind: 'danfo',
    glbModelId: 'lagos_danfo_bus',
    mesh: new THREE.Group(),
    edgeIndex: 0,
    direction: 1,
    t: 0,
    speedMps,
    maxSpeedMps: 14,
    laneOffset: 1.75,
    x,
    y: 0,
    z,
    heading: 0,
    isBrokenDown: false,
    laneSegId: multiLaneSeg.id,
    lanePointIdx: 0,
    laneT: z / 120,
    laneDirection: 1,
    laneIndex: 0,
    laneOffsetM: 1.75,
    laneSpeedMps: speedMps,
    ...extra,
  };
}

describe('Phase 3 — Traffic Overtaking, Breakdown Pull-Over & Pedestrian Crossing Yield', () => {
  it('smoothly initiates lane change around a broken-down lead vehicle on a 4-lane road without teleporting', () => {
    const map = new Map([[multiLaneSeg.id, multiLaneSeg]]);
    const broken = makeAgent('lead_broken', -1.75, 28, 0, { isBrokenDown: true });
    const follower = makeAgent('follower', -1.75, 20, 12);
    const prevOff = follower.laneOffsetM!;

    for (let i = 0; i < 6; i++) {
      stepMappedLaneTrafficAgent({
        agent: broken,
        laneSegmentsById: map,
        dt: 0.1,
        elapsedSec: i * 0.1,
        playerX: 500,
        playerZ: 500,
        rushHourMultiplier: 1,
        isGreenAtNode: () => true,
        humanActors: [],
        allTraffic: [broken, follower],
      });
      stepMappedLaneTrafficAgent({
        agent: follower,
        laneSegmentsById: map,
        dt: 0.1,
        elapsedSec: i * 0.1,
        playerX: 500,
        playerZ: 500,
        rushHourMultiplier: 1,
        isGreenAtNode: () => true,
        humanActors: [],
        allTraffic: [broken, follower],
      });
    }

    expect(broken.hazardActive).toBe(true);
    expect(broken.turningSignal).toBe('hazard');
    expect(broken.laneOffsetM!).toBeGreaterThan(prevOff); // pulled toward kerb
    expect(follower.isOvertaking).toBe(true);
    expect(follower.laneIndex).toBe(1);
    expect(Math.abs(follower.laneOffsetM! - prevOff)).toBeLessThan(3.0); // smooth lerp, never teleported
  });

  it('tells crossing pedestrians to wait when a moving vehicle is approaching dangerously close', () => {
    const approaching = makeAgent('car_1', 0, 20, 8, { heading: 0 });
    expect(shouldPedestrianWaitAtCrossing(0, 28, [approaching])).toBe(true);
    expect(shouldPedestrianWaitAtCrossing(0, 50, [approaching])).toBe(false);
    const stopped = makeAgent('car_2', 0, 20, 0, { heading: 0 });
    expect(shouldPedestrianWaitAtCrossing(0, 25, [stopped])).toBe(false);
  });
});
