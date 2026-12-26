import { describe, expect, it } from 'vitest';
import { computeRoutePlan, NODE_MAP } from '../game/roads/roadGraph';
import {
  buildNavigationSteps,
  computeSafePullOverOffset,
  evaluateLiveNavigation,
  rerouteFromPosition,
} from '../game/roads/navigationEngine';

describe('Phase 4 — Turn-by-Turn Navigation, Off-Route Detection & Rerouting', () => {
  it('builds turn-by-turn steps and flags flood/pothole/traffic hazards along a real route', () => {
    const route = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'yaba_sabo',
      vehicleClass: 'yellow_danfo',
      weather: 'heavy_rain',
      rushHourMultiplier: 1.2,
    })!;
    expect(route).toBeTruthy();
    const steps = buildNavigationSteps(route, [
      {
        id: 'test_flood',
        edgeId: route.steps[0].edgeId,
        kind: 'flooded_road',
        severity: 0.7,
        x: 0,
        z: -120,
        label: 'Flooded',
        source: 'simulated_seasonal',
        lastUpdatedIso: new Date().toISOString(),
        speedMultiplier: 0.45,
        tyreWearMultiplier: 1.25,
        suspensionBounceMultiplier: 1.15,
        fuelMultiplier: 1.38,
      },
    ]);
    expect(steps.length).toBe(route.steps.length + 1);
    expect(steps[steps.length - 1].maneuver).toBe('arrive');
    expect(steps[0].hasFlood).toBe(true);
  });

  it('detects off-route deviation, triggers reroute suggestion, and recalculates route from position', () => {
    const route = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'yaba_sabo',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    })!;

    const onRoute = evaluateLiveNavigation({
      playerX: NODE_MAP['ojota_park'].x,
      playerZ: NODE_MAP['ojota_park'].z,
      speedMps: 10,
      route,
    });
    expect(onRoute.offRoute).toBe(false);
    expect(onRoute.arrived).toBe(false);

    const offRoute = evaluateLiveNavigation({
      playerX: 160,
      playerZ: -180,
      speedMps: 8,
      route,
    });
    expect(offRoute.offRoute).toBe(true);
    expect(offRoute.shouldSuggestReroute).toBe(true);

    const rerouted = rerouteFromPosition({
      fromX: 118,
      fromZ: -52,
      destinationNodeId: 'yaba_sabo',
      preference: 'shortest',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    });
    expect(rerouted).toBeTruthy();
    expect(rerouted!.destinationNodeId).toBe('yaba_sabo');
  });

  it('recognises arrival at destination and computes right-hand safe kerb pull-over offset', () => {
    const route = computeRoutePlan({
      fromNodeId: 'ojota_park',
      toNodeId: 'maryland_jct',
      vehicleClass: 'keke_napep',
      weather: 'clear',
      rushHourMultiplier: 1.0,
    })!;
    const arrived = evaluateLiveNavigation({
      playerX: NODE_MAP['maryland_jct'].x,
      playerZ: NODE_MAP['maryland_jct'].z,
      speedMps: 0,
      route,
    });
    expect(arrived.arrived).toBe(true);
    expect(arrived.remainingDistanceM).toBe(0);

    const offFwd = computeSafePullOverOffset(
      { id: 's', name: 'Test', roadClass: 'secondary', oneWay: false, laneCount: 2, laneWidthM: 3.5, widthM: 7, speedLimitKmh: 40, elevationY: 0, points: [[0,0],[0,50]] },
      1,
      1.0,
    );
    expect(offFwd).toBeGreaterThan(1.5);
    expect(offFwd).toBeLessThan(3.5);
  });
});
