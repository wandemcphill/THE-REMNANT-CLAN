import { CityId, CityLightingPalette, WeatherMode } from '../contracts/types';
import { computeTimeOfDayState } from './interactionSystem';

export type DayNightCycleMode =
  | 'live_cycle'
  | 'fast_cycle'
  | 'real_world_clock'
  | 'paused';

export type DayPhaseLabel =
  | 'Midnight'
  | 'Dawn'
  | 'Morning'
  | 'Midday'
  | 'Afternoon'
  | 'Sunset'
  | 'Dusk'
  | 'Night';

export type WeatherCondition =
  | 'clear'
  | 'tropical_rainstorm'
  | 'london_fog'
  | 'atlanta_heat_haze';

export interface DynamicWeatherCycleState {
  cityId: CityId;
  timeOfDay: number; // 0..24
  cycleMode: DayNightCycleMode;
  dynamicWeatherEnabled: boolean;
  condition: WeatherCondition;
  weather: WeatherMode;
  fogEnabled: boolean;
  heatHazeEnabled: boolean;
  /** Smooth 0..1 visual intensity for rain particles, audio, and wet asphalt */
  rainIntensity: number;
  /** Smooth 0..1 tropical storm intensity (heavy wind slant, splashes, lightning/thunder) */
  stormIntensity: number;
  /** Smooth 0..1 visual intensity for dense London fog & drifting mist banks */
  fogIntensity: number;
  /** Smooth 0..1 visual intensity for Atlanta heat haze shimmer & rising thermal dust */
  heatHazeIntensity: number;
  /** Transient 0..1 sheet-lightning flash pulse during tropical rainstorms */
  lightningFlash: number;
  /** Countdown in seconds until next distant lightning flash during tropical storms */
  nextLightningSec: number;
  /** Oscillatory -1..1 wind gust envelope for storm slant and atmospheric audio */
  windGust: number;
  /** Accumulated weather simulation time in seconds */
  weatherElapsedSec: number;
  /** Countdown in seconds until next automatic city climate shift */
  nextWeatherShiftSec: number;
  rngState: number;
}

export interface CityClimateProfile {
  cityId: CityId;
  signatureCondition: WeatherCondition;
  rainProbability: number;
  fogProbability: number;
  heatHazeProbability: number;
  minShiftIntervalSec: number;
  maxShiftIntervalSec: number;
}

export const CITY_CLIMATE_PROFILES: Record<'lagos' | 'london' | 'atlanta', CityClimateProfile> = {
  lagos: {
    cityId: 'lagos',
    signatureCondition: 'tropical_rainstorm',
    rainProbability: 0.44,
    fogProbability: 0.12,
    heatHazeProbability: 0.18,
    minShiftIntervalSec: 42,
    maxShiftIntervalSec: 76,
  },
  london: {
    cityId: 'london',
    signatureCondition: 'london_fog',
    rainProbability: 0.36,
    fogProbability: 0.48,
    heatHazeProbability: 0.04,
    minShiftIntervalSec: 38,
    maxShiftIntervalSec: 72,
  },
  atlanta: {
    cityId: 'atlanta',
    signatureCondition: 'atlanta_heat_haze',
    rainProbability: 0.22,
    fogProbability: 0.14,
    heatHazeProbability: 0.48,
    minShiftIntervalSec: 46,
    maxShiftIntervalSec: 82,
  },
};

export function getCityClimateProfile(cityId: CityId): CityClimateProfile {
  if (cityId === 'london') return CITY_CLIMATE_PROFILES.london;
  if (cityId === 'atlanta') return CITY_CLIMATE_PROFILES.atlanta;
  return CITY_CLIMATE_PROFILES.lagos;
}

export function getCitySignatureWeather(cityId: CityId): WeatherCondition {
  return getCityClimateProfile(cityId).signatureCondition;
}

export function getWeatherConditionLabel(condition: WeatherCondition): string {
  switch (condition) {
    case 'tropical_rainstorm':
      return 'Tropical Rainstorm';
    case 'london_fog':
      return 'London Fog';
    case 'atlanta_heat_haze':
      return 'Atlanta Heat Haze';
    default:
      return 'Clear Skies';
  }
}

export function deriveWeatherCondition(
  weather: WeatherMode,
  fogEnabled: boolean,
  heatHazeEnabled: boolean,
): WeatherCondition {
  if (weather === 'rain') return 'tropical_rainstorm';
  if (fogEnabled) return 'london_fog';
  if (heatHazeEnabled) return 'atlanta_heat_haze';
  return 'clear';
}

/**
 * Applies a regional weather condition preset immediately to the weather cycle state.
 */
export function applyWeatherCondition(
  state: DynamicWeatherCycleState,
  condition: WeatherCondition,
  immediate = true,
): void {
  state.condition = condition;
  if (condition === 'tropical_rainstorm') {
    state.weather = 'rain';
    state.fogEnabled = false;
    state.heatHazeEnabled = false;
    if (immediate) {
      state.rainIntensity = 1;
      state.stormIntensity = 1;
      state.fogIntensity = 0;
      state.heatHazeIntensity = 0;
      state.nextLightningSec = 3.2;
    }
  } else if (condition === 'london_fog') {
    state.weather = 'clear';
    state.fogEnabled = true;
    state.heatHazeEnabled = false;
    if (immediate) {
      state.rainIntensity = 0;
      state.stormIntensity = 0;
      state.fogIntensity = 1;
      state.heatHazeIntensity = 0;
      state.lightningFlash = 0;
    }
  } else if (condition === 'atlanta_heat_haze') {
    state.weather = 'clear';
    state.fogEnabled = false;
    state.heatHazeEnabled = true;
    if (immediate) {
      state.rainIntensity = 0;
      state.stormIntensity = 0;
      state.fogIntensity = 0;
      state.heatHazeIntensity = 1;
      state.lightningFlash = 0;
    }
  } else {
    state.weather = 'clear';
    state.fogEnabled = false;
    state.heatHazeEnabled = false;
    if (immediate) {
      state.rainIntensity = 0;
      state.stormIntensity = 0;
      state.fogIntensity = 0;
      state.heatHazeIntensity = 0;
      state.lightningFlash = 0;
    }
  }
}

/**
 * Returns game-hours elapsed per real-world second for the active cycle mode.
 * - `live_cycle`: ~0.12 hr/s (full 24h cycle in ~3.3 minutes; gently visible in real time)
 * - `fast_cycle`: 1.2 hr/s (full 24h cycle in 20 seconds for timelapse viewing)
 * - `paused` / `real_world_clock`: 0 (real_world_clock derives from UTC timestamp directly)
 */
export function getDayNightHoursPerSecond(mode: DayNightCycleMode): number {
  if (mode === 'live_cycle') return 0.12;
  if (mode === 'fast_cycle') return 1.2;
  return 0;
}

/**
 * Computes real-world local decimal hours (0..24) for a city given UTC offset and epoch ms.
 */
export function computeRealWorldCityTime(utcOffsetHours: number, nowEpochMs = Date.now()): number {
  const d = new Date(nowEpochMs);
  const utcHours =
    d.getUTCHours() +
    d.getUTCMinutes() / 60 +
    d.getUTCSeconds() / 3600;
  return (((utcHours + utcOffsetHours) % 24) + 24) % 24;
}

export function getDayPhaseLabel(timeOfDayHours: number): DayPhaseLabel {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  if (h >= 5.25 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 11.25) return 'Morning';
  if (h >= 11.25 && h < 14.5) return 'Midday';
  if (h >= 14.5 && h < 17.25) return 'Afternoon';
  if (h >= 17.25 && h < 19.35) return 'Sunset';
  if (h >= 19.35 && h < 21.0) return 'Dusk';
  if (h >= 21.0 || h < 1.5) return 'Midnight';
  return 'Night';
}

function nextRand(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createInitialWeatherCycleState(
  cityId: CityId,
  initialTimeOfDay: number,
  initialWeather: WeatherMode,
  initialFogEnabled: boolean,
  cycleMode: DayNightCycleMode = 'live_cycle',
  dynamicWeatherEnabled = true,
  initialHeatHazeEnabled = false,
): DynamicWeatherCycleState {
  const seed = cityId === 'lagos' ? 41957 : cityId === 'london' ? 88321 : 129403;
  const climate = getCityClimateProfile(cityId);
  const heatOn = initialWeather === 'rain' ? false : initialHeatHazeEnabled;
  const condition = deriveWeatherCondition(initialWeather, initialFogEnabled, heatOn);
  const isStorm = initialWeather === 'rain';
  return {
    cityId,
    timeOfDay: ((initialTimeOfDay % 24) + 24) % 24,
    cycleMode,
    dynamicWeatherEnabled,
    condition,
    weather: initialWeather,
    fogEnabled: initialFogEnabled,
    heatHazeEnabled: heatOn,
    rainIntensity: isStorm ? 1 : 0,
    stormIntensity: isStorm ? (cityId === 'lagos' ? 1 : 0.78) : 0,
    fogIntensity: initialFogEnabled ? 1 : 0,
    heatHazeIntensity: heatOn ? 1 : 0,
    lightningFlash: 0,
    nextLightningSec: cityId === 'lagos' ? 5.5 : 8.5,
    windGust: 0,
    weatherElapsedSec: 0,
    nextWeatherShiftSec: climate.minShiftIntervalSec + 10,
    rngState: seed,
  };
}

export interface WeatherCycleStepInput {
  utcOffsetHours: number;
  dt: number;
  nowEpochMs?: number;
  /** Respect Phase 9 low-stimulation clear-weather accessibility comfort setting */
  forceCalmClearWeather?: boolean;
}

export interface WeatherCycleStepResult {
  weatherShifted: boolean;
  shiftNotice: string | null;
  thunderTriggered: boolean;
  thunderIntensity: number;
}

/**
 * Advances the real-time day/night clock, smoothly interpolates rain/storm/fog/heat-haze intensities,
 * drives tropical storm wind gusts and sheet-lightning flashes, and triggers authentic
 * regional city weather shifts when dynamicWeatherEnabled is on.
 */
export function stepWeatherAndDayNightCycle(
  state: DynamicWeatherCycleState,
  input: WeatherCycleStepInput,
): WeatherCycleStepResult {
  const safeDt = Math.min(Math.max(input.dt, 0.001), 0.2);
  state.weatherElapsedSec += safeDt;

  // 1. Advance real-time day/night clock
  if (state.cycleMode === 'real_world_clock') {
    state.timeOfDay = computeRealWorldCityTime(input.utcOffsetHours, input.nowEpochMs);
  } else {
    const rate = getDayNightHoursPerSecond(state.cycleMode);
    if (rate > 0) {
      state.timeOfDay = (state.timeOfDay + rate * safeDt) % 24;
    }
  }

  let weatherShifted = false;
  let shiftNotice: string | null = null;
  let thunderTriggered = false;
  let thunderIntensity = 0;

  // 2. Dynamic regional city weather shifts (disabled when comfort filter forces calm clear weather)
  if (input.forceCalmClearWeather) {
    state.weather = 'clear';
    state.fogEnabled = false;
    state.heatHazeEnabled = false;
    state.condition = 'clear';
    state.lightningFlash = 0;
  } else if (state.dynamicWeatherEnabled) {
    state.nextWeatherShiftSec -= safeDt;
    if (state.nextWeatherShiftSec <= 0) {
      const climate = getCityClimateProfile(state.cityId);
      const tod = computeTimeOfDayState(state.timeOfDay);
      const roll = nextRand(state);

      // Modulate regional probabilities by time of day (e.g. midday favors Atlanta heat haze; dawn/night favors London fog)
      const heatBoost = tod.daylightFactor > 0.65 ? 0.14 : -0.22;
      const fogBoost = tod.nightLightIntensity > 0.35 || tod.sunsetFactor > 0.45 ? 0.14 : 0;

      const pRain = Math.max(0.08, climate.rainProbability);
      const pFog = Math.max(0.05, climate.fogProbability + fogBoost);
      const pHeat = Math.max(0.0, climate.heatHazeProbability + heatBoost);

      let nextWeather: WeatherMode = 'clear';
      let nextFog = false;
      let nextHeat = false;

      if (roll < pRain) {
        nextWeather = 'rain';
        // Coastal mist can occasionally accompany heavy rain in London/Lagos
        nextFog = nextRand(state) < (state.cityId === 'london' ? 0.45 : 0.22);
      } else if (roll < pRain + pFog) {
        nextFog = true;
      } else if (roll < pRain + pFog + pHeat) {
        nextHeat = true;
      }

      const nextCond = deriveWeatherCondition(nextWeather, nextFog, nextHeat);
      if (
        nextWeather !== state.weather ||
        nextFog !== state.fogEnabled ||
        nextHeat !== state.heatHazeEnabled
      ) {
        state.weather = nextWeather;
        state.fogEnabled = nextFog;
        state.heatHazeEnabled = nextHeat;
        state.condition = nextCond;
        weatherShifted = true;
        if (nextWeather === 'rain') {
          shiftNotice =
            state.cityId === 'lagos'
              ? 'Weather shift: Tropical rainstorm sweeping across Victoria Island.'
              : nextFog
                ? 'Weather shift: Misty rainfall moving across the district.'
                : 'Weather shift: Heavy rainfall rolling across the avenue.';
        } else if (nextFog) {
          shiftNotice =
            state.cityId === 'london'
              ? 'Weather shift: Dense London fog drifting in off the Thames.'
              : 'Weather shift: Atmospheric mist settling along the avenue.';
        } else if (nextHeat) {
          shiftNotice =
            state.cityId === 'atlanta'
              ? 'Weather shift: Georgia heat haze shimmering over Peachtree.'
              : 'Weather shift: Warm thermal heat haze rising from the asphalt.';
        } else {
          shiftNotice = 'Weather shift: Skies clearing across the district.';
        }
      }

      const span = climate.maxShiftIntervalSec - climate.minShiftIntervalSec;
      state.nextWeatherShiftSec = climate.minShiftIntervalSec + nextRand(state) * span;
    }
  }

  // Keep derived condition consistent with manual toggles
  state.condition = deriveWeatherCondition(
    state.weather,
    state.fogEnabled,
    state.heatHazeEnabled,
  );

  // 3. Smooth atmospheric intensity interpolation
  const targetRain = state.weather === 'rain' ? 1 : 0;
  const targetStorm =
    state.weather === 'rain'
      ? state.cityId === 'lagos' || state.condition === 'tropical_rainstorm'
        ? 1
        : 0.72
      : 0;
  const targetFog = state.fogEnabled ? 1 : 0;
  const targetHeat = state.heatHazeEnabled && state.weather !== 'rain' ? 1 : 0;

  const blend = Math.min(1, safeDt * 3.2);
  state.rainIntensity += (targetRain - state.rainIntensity) * blend;
  state.stormIntensity += (targetStorm - state.stormIntensity) * blend;
  state.fogIntensity += (targetFog - state.fogIntensity) * blend;
  state.heatHazeIntensity += (targetHeat - state.heatHazeIntensity) * blend;

  if (Math.abs(state.rainIntensity - targetRain) < 0.01) state.rainIntensity = targetRain;
  if (Math.abs(state.stormIntensity - targetStorm) < 0.01) state.stormIntensity = targetStorm;
  if (Math.abs(state.fogIntensity - targetFog) < 0.01) state.fogIntensity = targetFog;
  if (Math.abs(state.heatHazeIntensity - targetHeat) < 0.01) state.heatHazeIntensity = targetHeat;

  // 4. Wind gusts & sheet-lightning flashes during tropical rainstorms
  state.windGust =
    Math.sin(state.weatherElapsedSec * 0.85) * 0.65 +
    Math.sin(state.weatherElapsedSec * 2.15 + 1.3) * 0.35;

  if (state.lightningFlash > 0) {
    state.lightningFlash = Math.max(0, state.lightningFlash - safeDt * 2.9);
  }

  if (!input.forceCalmClearWeather && state.stormIntensity > 0.6) {
    state.nextLightningSec -= safeDt;
    if (state.nextLightningSec <= 0) {
      state.lightningFlash = 0.78 + nextRand(state) * 0.22;
      thunderTriggered = true;
      thunderIntensity = 0.65 + nextRand(state) * 0.35;
      const baseGap = state.cityId === 'lagos' ? 6.5 : 10.5;
      state.nextLightningSec = baseGap + nextRand(state) * 7.5;
    }
  }

  return { weatherShifted, shiftNotice, thunderTriggered, thunderIntensity };
}

export interface SkyGradientPalette {
  zenithHex: number;
  horizonHex: number;
  groundHex: number;
  sunDiscHex: number;
  sunDiscOpacity: number;
  moonOpacity: number;
  starOpacity: number;
  phaseLabel: DayPhaseLabel;
}

function lerpHex(hexA: number, hexB: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const ar = (hexA >> 16) & 0xff;
  const ag = (hexA >> 8) & 0xff;
  const ab = hexA & 0xff;
  const br = (hexB >> 16) & 0xff;
  const bg = (hexB >> 8) & 0xff;
  const bb = hexB & 0xff;
  const r = Math.round(ar + (br - ar) * c);
  const g = Math.round(ag + (bg - ag) * c);
  const b = Math.round(ab + (bb - ab) * c);
  return (r << 16) | (g << 8) | b;
}

/**
 * Computes rich 3-stop sky dome gradient colors (zenith, warm sunset/heat-haze horizon, ground bounce)
 * plus sun disc, moon, and starfield visibilities for Lagos, London, and Atlanta.
 */
export function computeSkyGradientPalette(
  timeOfDay: number,
  lighting: CityLightingPalette,
  rainIntensity: number,
  fogIntensity: number,
  heatHazeIntensity = 0,
  lightningFlash = 0,
): SkyGradientPalette {
  const tod = computeTimeOfDayState(timeOfDay);
  const rain = Math.max(0, Math.min(1, rainIntensity));
  const fog = Math.max(0, Math.min(1, fogIntensity));
  const heat = Math.max(0, Math.min(1, heatHazeIntensity));
  const flash = Math.max(0, Math.min(1, lightningFlash));

  // Zenith: deep midnight navy -> vibrant city daytime blue -> dusky indigo during sunset
  let zenith = lerpHex(lighting.nightSky, lighting.noonSky, tod.daylightFactor);
  if (tod.sunsetFactor > 0.05) {
    zenith = lerpHex(zenith, 0x3b3d6e, tod.sunsetFactor * 0.62);
  }

  // Horizon: luminous warm horizon at midday, vivid amber-coral glow at sunrise/sunset
  const dayHorizon = lerpHex(lighting.noonSky, 0xdfeaf4, 0.35);
  let horizon = lerpHex(lerpHex(lighting.nightSky, 0x1c2740, 0.45), dayHorizon, tod.daylightFactor);
  if (tod.sunsetFactor > 0.04) {
    horizon = lerpHex(horizon, lighting.sunsetSky, Math.min(1, tod.sunsetFactor * 0.96));
  }

  // Ground hemisphere reflection under horizon
  let ground = lerpHex(0x0c1018, lighting.hemiGroundDay, tod.daylightFactor);
  if (tod.sunsetFactor > 0.1) {
    ground = lerpHex(ground, 0x6b4534, tod.sunsetFactor * 0.45);
  }

  // Atlanta Heat Haze: sun-bleached amber-peach shimmer band along the horizon & warm zenith wash
  if (heat > 0.01) {
    const heatHorizon =
      tod.daylightFactor > 0.25 ? 0xf2c58a : 0x5c3e2e;
    const heatZenith =
      tod.daylightFactor > 0.25 ? 0x8db2d6 : 0x24263b;
    const heatGround =
      tod.daylightFactor > 0.25 ? 0xb58d63 : 0x2b2019;
    zenith = lerpHex(zenith, heatZenith, heat * 0.38);
    horizon = lerpHex(horizon, heatHorizon, heat * 0.68);
    ground = lerpHex(ground, heatGround, heat * 0.52);
  }

  // Tropical rainstorm monsoon overcast darkening + momentary sheet-lightning flash
  if (rain > 0.01) {
    zenith = lerpHex(zenith, 0x222c38, rain * 0.64);
    horizon = lerpHex(horizon, 0x43505e, rain * 0.62);
    ground = lerpHex(ground, 0x28313b, rain * 0.44);
  }
  if (flash > 0.02) {
    zenith = lerpHex(zenith, 0xdbeafe, flash * 0.52);
    horizon = lerpHex(horizon, 0xf0f7ff, flash * 0.42);
  }

  // London Fog cool silver-pewter atmospheric veil
  if (fog > 0.01) {
    const mistColor =
      tod.daylightFactor > 0.25
        ? tod.sunsetFactor > 0.4
          ? 0xcda188
          : 0xbcc7d1
        : 0x233042;
    zenith = lerpHex(zenith, mistColor, fog * 0.52);
    horizon = lerpHex(horizon, mistColor, fog * 0.82);
    ground = lerpHex(ground, mistColor, fog * 0.56);
  }

  const clearSkyFactor = Math.max(0.06, (1 - rain * 0.82) * (1 - fog * 0.74));
  const sunAboveHorizon = tod.sunElevationRad > -0.08 ? 1 : 0;
  const sunDiscOpacity =
    sunAboveHorizon *
    Math.min(1, tod.daylightFactor + tod.sunsetFactor * 0.85 + heat * 0.22) *
    clearSkyFactor;
  let sunDiscHex = lerpHex(0xfff4d6, 0xff7b2e, tod.sunsetFactor * 0.9);
  if (heat > 0.01) {
    sunDiscHex = lerpHex(sunDiscHex, 0xffc168, heat * 0.55);
  }

  const moonOpacity = Math.max(0, tod.nightLightIntensity - 0.15) * 1.15 * clearSkyFactor;
  const starOpacity = Math.max(0, tod.nightLightIntensity - 0.35) * 1.45 * clearSkyFactor * (1 - heat * 0.3);

  return {
    zenithHex: zenith,
    horizonHex: horizon,
    groundHex: ground,
    sunDiscHex,
    sunDiscOpacity: Math.max(0, Math.min(1, sunDiscOpacity)),
    moonOpacity: Math.max(0, Math.min(1, moonOpacity)),
    starOpacity: Math.max(0, Math.min(1, starOpacity)),
    phaseLabel: getDayPhaseLabel(timeOfDay),
  };
}
