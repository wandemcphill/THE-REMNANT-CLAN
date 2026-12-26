import { describe, expect, it } from 'vitest';
import { evaluateLagosCalendar } from '../game/clock/lagosCalendar';
import { buildSimulatedTrafficFeed, TRAFFIC_PROVIDER_AUDIT } from '../game/traffic/trafficProvider';
import { evaluateRoadConditions, getEdgeConditionImpact } from '../game/roads/roadConditions';
import {
  computeAlternativeRoutes,
  detectOffRoute,
  turnInstructionForStep,
} from '../game/roads/roadGraph';
import {
  createRoadChallenge,
  LAGOS_ROAD_CHALLENGE_PRESETS,
  stepRoadChallenge,
} from '../game/challenge/roadChallengeService';

describe('TRC Danfo Dual Driving Modes, Maps & Real Lagos Conditions', () => {
  it('evaluates Dry Season, Rainy Season, and August Break independently', () => {
    const dry = evaluateLagosCalendar(3, 9 * 60);
    const rainy = evaluateLagosCalendar(18, 15 * 60);
    const august = evaluateLagosCalendar(27, 11 * 60);

    expect(dry.season).toBe('dry');
    expect(rainy.season).toBe('rainy');
    expect(august.season).toBe('august_break');
    expect(rainy.drainageOverflowLevel).toBeGreaterThan(dry.drainageOverflowLevel);
  });

  it('labels simulated traffic honestly and never claims LIVE without keys', () => {
    const feed = buildSimulatedTrafficFeed({ rushHourMultiplier: 1.3, weather: 'heavy_rain', seed: 4 });
    expect(feed.source).toBe('SIMULATED');
    expect(Object.keys(feed.segments).length).toBeGreaterThan(8);
    expect(Object.values(feed.segments).every((s) => s.source === 'SIMULATED')).toBe(true);
    expect(TRAFFIC_PROVIDER_AUDIT.some((p) => p.provider.includes('Google Maps') && p.status === 'RESTRICTED_TOS')).toBe(true);
    expect(TRAFFIC_PROVIDER_AUDIT.some((p) => p.provider.includes('Waze') && p.status === 'PARTNERSHIP_REQUIRED')).toBe(true);
  });

  it('models potholes, roadworks, and seasonal flooding with physics multipliers', () => {
    const rainyCal = evaluateLagosCalendar(19, 16 * 60);
    const defects = evaluateRoadConditions(rainyCal);
    expect(defects.length).toBeGreaterThan(0);
    expect(defects.some((d) => d.kind === 'flooded_road' || d.kind === 'temp_closure')).toBe(true);
    const impact = getEdgeConditionImpact(defects[0].edgeId, defects);
    expect(impact.speedMultiplier).toBeLessThan(1);
    expect(impact.fuelMultiplier).toBeGreaterThanOrEqual(1);
  });

  it('computes alternative Fastest, Shortest, and Low-Traffic routes and detects off-route', () => {
    const feed = buildSimulatedTrafficFeed({ rushHourMultiplier: 1.25, weather: 'clear' });
    const alts = computeAlternativeRoutes({
      fromNodeId: 'ojota_park',
      toNodeId: 'yaba_sabo',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.25,
      trafficSegments: feed.segments,
    });
    expect(alts.length).toBe(3);
    const route = alts[0].route;
    expect(detectOffRoute(route, 0, -190)).toBe(false);
    expect(detectOffRoute(route, 250, -190)).toBe(true);

    const turn = turnInstructionForStep(route, 0, -190);
    expect(turn).not.toBeNull();
    expect(turn?.streetName.length).toBeGreaterThan(0);
  });

  it('creates synchronised Lagos Road Challenge sessions and computes player vs rival ETAs', () => {
    expect(LAGOS_ROAD_CHALLENGE_PRESETS.length).toBe(4);
    const session = createRoadChallenge({
      presetId: 'ikorodu_yaba',
      vehicleClass: 'yellow_danfo',
      weather: 'clear',
      rushHourMultiplier: 1.1,
      trafficSource: 'SIMULATED',
      seasonLabel: 'Dry Season',
      nowSec: 10,
      seed: 42,
    });
    expect(session).not.toBeNull();
    expect(session?.status).toBe('active');
    const stepped = stepRoadChallenge({
      session: session!,
      playerX: -10,
      playerZ: 70,
      playerSpeedMps: 12,
      dt: 1.0,
    });
    expect(stepped.opponentDistanceRemainingM).toBeLessThan(session!.opponentDistanceRemainingM);
  });
});
