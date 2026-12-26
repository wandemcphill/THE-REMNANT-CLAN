/**
 * TRC Danfo — Independent Accelerated Lagos Calendar & Seasonal Weather Engine
 *
 * Strictly decoupled from real-world traffic timestamps.
 * Virtual 30-day Lagos seasonal cycle:
 * - Days  1–12: Dry Season (harmattan haze / clear warm light, low rain)
 * - Days 13–24: Rainy Season (frequent heavy showers, drainage overflow, flood closures)
 * - Days 25–30: August Break (cooler overcast break with intermittent light drizzle)
 */

import type { LagosCalendarState, LagosSeason, WeatherType } from '../../types';

const SEASON_LABELS: Record<LagosSeason, string> = {
  dry: 'Dry Season',
  rainy: 'Rainy Season',
  august_break: 'August Break',
};

export function evaluateLagosCalendar(
  dayNumber: number,
  minutesOfDay: number,
): LagosCalendarState {
  const safeDay = Math.max(1, Math.floor(dayNumber));
  const dayOfCycle = ((safeDay - 1) % 30) + 1;
  const hour = (((minutesOfDay % 1440) + 1440) % 1440) / 60;

  let season: LagosSeason = 'dry';
  let baseRain = 0.05;
  let overflowBase = 0.08;
  let floodClosureThreshold = 0.78;

  if (dayOfCycle >= 13 && dayOfCycle <= 24) {
    season = 'rainy';
    baseRain = 0.52;
    overflowBase = 0.48;
  } else if (dayOfCycle >= 25) {
    season = 'august_break';
    baseRain = 0.22;
    overflowBase = 0.2;
  }

  // Afternoon convective buildup typical of Lagos (13:00–18:30)
  const afternoonPeak = hour >= 13 && hour <= 18.5 ? 0.28 : hour >= 6 && hour <= 10 ? 0.08 : 0.04;
  const deterministicWave = Math.sin(safeDay * 1.7 + hour * 0.45) * 0.14;
  const rainfallIntensity = Math.max(0, Math.min(1, Number((baseRain + afternoonPeak * (season === 'dry' ? 0.35 : 1) + deterministicWave).toFixed(2))));

  const drainageOverflowLevel = Math.max(
    0,
    Math.min(1, Number((overflowBase + rainfallIntensity * 0.52).toFixed(2))),
  );

  let suggestedWeather: WeatherType = 'clear';
  if (rainfallIntensity >= 0.72) suggestedWeather = 'heavy_rain';
  else if (rainfallIntensity >= 0.36) suggestedWeather = 'light_rain';
  else if (season === 'august_break' || rainfallIntensity >= 0.24) suggestedWeather = 'overcast';

  return {
    dayNumber: safeDay,
    dayOfCycle,
    season,
    seasonLabel: SEASON_LABELS[season],
    rainfallIntensity,
    drainageOverflowLevel,
    floodClosureThreshold,
    suggestedWeather,
  };
}
