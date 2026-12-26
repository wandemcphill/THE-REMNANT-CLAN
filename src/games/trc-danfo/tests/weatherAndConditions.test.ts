import { describe, expect, it } from 'vitest';
import {
  estimateVisibilityMeters,
  evaluateLagosCalendar,
  evaluateLagosDayPeriod,
} from '../game/clock/lagosCalendar';
import { evaluateRoadConditions, getEdgeConditionImpact } from '../game/roads/roadConditions';

describe('Phase 7 — Lagos Calendar, Day Periods, Visibility & Road Conditions', () => {
  it('classifies all 5 day periods and 3 seasons accurately', () => {
    expect(evaluateLagosDayPeriod(6 * 60).period).toBe('dawn');
    expect(evaluateLagosDayPeriod(8 * 60).period).toBe('morning_rush');
    expect(evaluateLagosDayPeriod(13 * 60).period).toBe('afternoon');
    expect(evaluateLagosDayPeriod(18 * 60).period).toBe('evening');
    expect(evaluateLagosDayPeriod(23 * 60).period).toBe('night');

    expect(evaluateLagosCalendar(5, 10 * 60).season).toBe('dry');
    expect(evaluateLagosCalendar(18, 15 * 60).season).toBe('rainy');
    expect(evaluateLagosCalendar(27, 10 * 60).season).toBe('august_break');
  });

  it('reduces visibility in heavy rain / harmattan haze and produces flood defects during rainy season', () => {
    expect(estimateVisibilityMeters('heavy_rain', 'rainy')).toBeLessThan(120);
    expect(estimateVisibilityMeters('clear', 'dry')).toBeGreaterThan(500);
    expect(estimateVisibilityMeters('overcast', 'dry')).toBeLessThan(300); // harmattan haze

    const rainy = evaluateLagosCalendar(18, 16 * 60);
    const defects = evaluateRoadConditions(rainy);
    expect(defects.some((d) => d.kind === 'flooded_road' || d.kind === 'temp_closure')).toBe(true);
    const floodEdge = defects.find((d) => d.kind === 'flooded_road' || d.kind === 'temp_closure')!;
    const impact = getEdgeConditionImpact(floodEdge.edgeId, defects);
    expect(impact.speedMultiplier).toBeLessThan(0.6);
  });
});
