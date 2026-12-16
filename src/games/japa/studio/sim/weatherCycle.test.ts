import { test } from 'vitest';
import assert from './vitestAssert';
import { getCityById } from '../contracts/cityCatalogue';
import {
  applyWeatherCondition,
  computeRealWorldCityTime,
  computeSkyGradientPalette,
  createInitialWeatherCycleState,
  getCitySignatureWeather,
  getDayPhaseLabel,
  getWeatherConditionLabel,
  stepWeatherAndDayNightCycle,
} from './weatherCycle';

test('real-time day/night cycle advances time in live and fast modes, wraps 24h, and pauses cleanly', () => {
  const live = createInitialWeatherCycleState('lagos', 23.9, 'clear', false, 'live_cycle', false);
  stepWeatherAndDayNightCycle(live, { utcOffsetHours: 1, dt: 0.2 });
  assert.ok(live.timeOfDay > 23.9, 'live_cycle should advance time gently');

  // Wrap past midnight cleanly
  for (let i = 0; i < 15; i++) {
    stepWeatherAndDayNightCycle(live, { utcOffsetHours: 1, dt: 0.1 });
  }
  assert.ok(live.timeOfDay >= 0 && live.timeOfDay < 1.0, `Expected wrap past midnight, got ${live.timeOfDay}`);

  // Fast cycle advances 10x faster than live cycle
  const fast = createInitialWeatherCycleState('london', 12.0, 'clear', false, 'fast_cycle', false);
  stepWeatherAndDayNightCycle(fast, { utcOffsetHours: 0, dt: 0.2 });
  assert.ok(fast.timeOfDay > 12.2, 'fast_cycle should visibly accelerate solar progression');

  // Paused freezes the clock
  const paused = createInitialWeatherCycleState('atlanta', 18.25, 'clear', false, 'paused', false);
  stepWeatherAndDayNightCycle(paused, { utcOffsetHours: -5, dt: 0.2 });
  assert.equal(paused.timeOfDay, 18.25);
});

test('real-world clock mode reflects Lagos (UTC+1), London (UTC+0), and Atlanta (UTC-5) offsets', () => {
  // 2026-06-15T15:30:00Z
  const epochMs = Date.UTC(2026, 5, 15, 15, 30, 0);
  assert.equal(Number(computeRealWorldCityTime(1, epochMs).toFixed(2)), 16.5);
  assert.equal(Number(computeRealWorldCityTime(0, epochMs).toFixed(2)), 15.5);
  assert.equal(Number(computeRealWorldCityTime(-5, epochMs).toFixed(2)), 10.5);
});

test('dynamic weather transitions automatically across cities and respects calm-weather comfort lock', () => {
  const london = createInitialWeatherCycleState('london', 14.0, 'clear', false, 'live_cycle', true);
  london.nextWeatherShiftSec = 0.05;

  let shifted = false;
  for (let i = 0; i < 40; i++) {
    const res = stepWeatherAndDayNightCycle(london, { utcOffsetHours: 0, dt: 0.1 });
    if (res.weatherShifted) shifted = true;
    if (shifted) break;
    london.nextWeatherShiftSec = Math.min(london.nextWeatherShiftSec, 0.05);
  }
  assert.equal(shifted, true, 'dynamic weather should shift when enabled');

  // Phase 9 calm-weather comfort filter forces clear skies, no fog, and no heat haze
  london.weather = 'rain';
  london.fogEnabled = true;
  london.heatHazeEnabled = true;
  stepWeatherAndDayNightCycle(london, { utcOffsetHours: 0, dt: 0.2, forceCalmClearWeather: true });
  assert.equal(london.weather, 'clear');
  assert.equal(london.fogEnabled, false);
  assert.equal(london.heatHazeEnabled, false);
  assert.equal(london.condition, 'clear');
});

test('city signature weather profiles map Lagos tropical rainstorms, London fog, and Atlanta heat haze with lightning cues', () => {
  assert.equal(getCitySignatureWeather('lagos'), 'tropical_rainstorm');
  assert.equal(getCitySignatureWeather('london'), 'london_fog');
  assert.equal(getCitySignatureWeather('atlanta'), 'atlanta_heat_haze');

  assert.equal(getWeatherConditionLabel('tropical_rainstorm'), 'Tropical Rainstorm');
  assert.equal(getWeatherConditionLabel('london_fog'), 'London Fog');
  assert.equal(getWeatherConditionLabel('atlanta_heat_haze'), 'Atlanta Heat Haze');

  const lagos = createInitialWeatherCycleState('lagos', 15.0, 'clear', false, 'paused', false);
  applyWeatherCondition(lagos, 'tropical_rainstorm', true);
  assert.equal(lagos.condition, 'tropical_rainstorm');
  assert.equal(lagos.weather, 'rain');
  assert.equal(lagos.stormIntensity, 1);

  // Advance until sheet-lightning fires & triggers thunder cue
  lagos.nextLightningSec = 0.05;
  const strikeStep = stepWeatherAndDayNightCycle(lagos, { utcOffsetHours: 1, dt: 0.1 });
  assert.equal(strikeStep.thunderTriggered, true, 'tropical rainstorm should emit thunder cue on lightning strike');
  assert.ok(lagos.lightningFlash > 0.5, 'lightning flash pulse should peak on strike');

  // Flash should decay cleanly over subsequent frames
  for (let i = 0; i < 8; i++) {
    stepWeatherAndDayNightCycle(lagos, { utcOffsetHours: 1, dt: 0.1 });
  }
  assert.equal(lagos.lightningFlash, 0, 'lightning flash should decay back to 0');

  // Atlanta heat haze preset
  const atlanta = createInitialWeatherCycleState('atlanta', 13.5, 'clear', false, 'paused', false);
  applyWeatherCondition(atlanta, 'atlanta_heat_haze', true);
  assert.equal(atlanta.condition, 'atlanta_heat_haze');
  assert.equal(atlanta.heatHazeEnabled, true);
  assert.equal(atlanta.heatHazeIntensity, 1);
  assert.equal(atlanta.rainIntensity, 0);

  // London fog preset
  const london = createInitialWeatherCycleState('london', 14.5, 'clear', false, 'paused', false);
  applyWeatherCondition(london, 'london_fog', true);
  assert.equal(london.condition, 'london_fog');
  assert.equal(london.fogEnabled, true);
  assert.equal(london.fogIntensity, 1);
});

test('sunset sky palette distinguishes midday, golden-hour sunset, midnight stars, tropical storms, fog, and Atlanta heat haze', () => {
  for (const cityId of ['lagos', 'london', 'atlanta'] as const) {
    const city = getCityById(cityId)!;
    const midday = computeSkyGradientPalette(12.5, city.lighting, 0, 0, 0, 0);
    const sunset = computeSkyGradientPalette(18.3, city.lighting, 0, 0, 0, 0);
    const midnight = computeSkyGradientPalette(0.0, city.lighting, 0, 0, 0, 0);
    const rainyFog = computeSkyGradientPalette(18.3, city.lighting, 1, 1, 0, 0);
    const heatHaze = computeSkyGradientPalette(13.5, city.lighting, 0, 0, 1, 0);
    const lightning = computeSkyGradientPalette(15.0, city.lighting, 1, 0, 0, 0.9);
    const stormDark = computeSkyGradientPalette(15.0, city.lighting, 1, 0, 0, 0);

    assert.equal(midday.phaseLabel, 'Midday');
    assert.equal(sunset.phaseLabel, 'Sunset');
    assert.equal(midnight.phaseLabel, 'Midnight');

    assert.notEqual(sunset.horizonHex, midday.horizonHex, `${cityId} sunset horizon should differ from midday`);
    assert.notEqual(heatHaze.horizonHex, midday.horizonHex, `${cityId} heat haze horizon should warm noticeably`);
    assert.notEqual(lightning.zenithHex, stormDark.zenithHex, `${cityId} lightning flash should brighten storm sky`);
    assert.ok(midnight.starOpacity > 0.5 && midnight.moonOpacity > 0.5, `${cityId} clear midnight should reveal moon & stars`);
    assert.ok(rainyFog.sunDiscOpacity < sunset.sunDiscOpacity, `${cityId} rain & fog should veil sun disc`);
  }

  assert.equal(getDayPhaseLabel(6.2), 'Dawn');
  assert.equal(getDayPhaseLabel(18.25), 'Sunset');
});
