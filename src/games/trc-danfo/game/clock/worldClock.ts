/**
 * TRC Danfo — Continuous Shared World Clock & Independent Weather / Flooding System
 *
 * Distinct continuous phases:
 * - Dawn: 05:30 - 07:00
 * - Day: 07:00 - 17:30
 * - Twilight: 17:30 - 19:00 (explicit blue-grey ambient + sunset horizon + progressive lights)
 * - Night: 19:00 - 05:30 (dark roads, headlights, floodlit billboards, lit windows)
 */

import type { TimePhase, WeatherType } from '../../types';

export interface SkyLightingParams {
  timePhase: TimePhase;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunIntensity: number;
  sunColorHex: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  fogColorHex: number;
  fogDensity: number;
  skyTopHex: number;
  skyHorizonHex: number;
  streetlightsIntensity: number; // 0 (day) -> 1 (night)
  billboardEmissive: number; // 0.25 (day) -> 1.15 (night)
  headlightsRecommended: boolean;
  rushHourMultiplier: number;
}

export function getTimePhase(minutesOfDay: number): TimePhase {
  const m = ((minutesOfDay % 1440) + 1440) % 1440;
  if (m >= 330 && m < 420) return 'dawn'; // 05:30 - 07:00
  if (m >= 420 && m < 1050) return 'day'; // 07:00 - 17:30
  if (m >= 1050 && m < 1140) return 'twilight'; // 17:30 - 19:00
  return 'night';
}

export function formatWorldClock(minutesOfDay: number): string {
  const m = ((Math.floor(minutesOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const mins = m % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function lerpHex(hexA: number, hexB: number, t: number): number {
  const ct = Math.max(0, Math.min(1, t));
  const rA = (hexA >> 16) & 255;
  const gA = (hexA >> 8) & 255;
  const bA = hexA & 255;
  const rB = (hexB >> 16) & 255;
  const gB = (hexB >> 8) & 255;
  const bB = hexB & 255;
  const r = Math.round(rA + (rB - rA) * ct);
  const g = Math.round(gA + (gB - gA) * ct);
  const b = Math.round(bA + (bB - bA) * ct);
  return (r << 16) | (g << 8) | b;
}

/**
 * Evaluates physically coherent Lagos sky, directional sun, hemisphere fill, fog,
 * and streetlight/billboard activation across the continuous 24h cycle and weather.
 */
export function evaluateWorldLighting(
  minutesOfDay: number,
  weather: WeatherType,
): SkyLightingParams {
  const m = ((minutesOfDay % 1440) + 1440) % 1440;
  const hour = m / 60;
  const timePhase = getTimePhase(m);

  // Rush hour Lagos traffic multiplier
  const rushHourMultiplier =
    (hour >= 7 && hour <= 10) || (hour >= 16.5 && hour <= 20)
      ? 1.32
      : hour >= 22 || hour < 5
        ? 0.45
        : 0.92;

  // Base day / twilight / night anchors
  let sunIntensity = 2.25;
  let sunColorHex = 0xfff0d4;
  let hemiSkyHex = 0x8ec5ea;
  let hemiGroundHex = 0x6f5a44;
  let hemiIntensity = 0.85;
  let fogColorHex = 0xc9dbe6;
  let skyTopHex = 0x4b8ec8;
  let skyHorizonHex = 0xd6e5ee;
  let streetlightsIntensity = 0;
  let billboardEmissive = 0.25;

  if (timePhase === 'dawn') {
    const t = (m - 330) / 90; // 0 -> 1
    sunIntensity = lerpNum(0.3, 1.9, t);
    sunColorHex = lerpHex(0xff8e53, 0xffe4b8, t);
    hemiSkyHex = lerpHex(0x3a4a6a, 0x8ec5ea, t);
    hemiGroundHex = lerpHex(0x2d2a34, 0x6f5a44, t);
    hemiIntensity = lerpNum(0.42, 0.8, t);
    fogColorHex = lerpHex(0x363d52, 0xc9dbe6, t);
    skyTopHex = lerpHex(0x1f2b48, 0x4b8ec8, t);
    skyHorizonHex = lerpHex(0xc87452, 0xd6e5ee, t);
    streetlightsIntensity = lerpNum(0.85, 0, t);
    billboardEmissive = lerpNum(0.95, 0.28, t);
  } else if (timePhase === 'twilight') {
    // 17:30 (1050) -> 19:00 (1140): Distinct warm sunset transitioning into blue-grey dusk
    const t = (m - 1050) / 90;
    sunIntensity = lerpNum(1.45, 0.12, t);
    sunColorHex = lerpHex(0xff7d3b, 0x6a5c7e, t);
    hemiSkyHex = lerpHex(0x647896, 0x26324a, t); // Blue-grey ambient transition
    hemiGroundHex = lerpHex(0x4b4244, 0x1b1e28, t);
    hemiIntensity = lerpNum(0.68, 0.34, t);
    fogColorHex = lerpHex(0x7c727e, 0x1e2536, t);
    skyTopHex = lerpHex(0x374c70, 0x111829, t);
    skyHorizonHex = lerpHex(0xd9734a, 0x2a334a, t);
    streetlightsIntensity = lerpNum(0.15, 0.95, t);
    billboardEmissive = lerpNum(0.45, 1.08, t);
  } else if (timePhase === 'night') {
    sunIntensity = 0.22; // Soft moonlight rim
    sunColorHex = 0x7d98c8;
    hemiSkyHex = 0x1b263d;
    hemiGroundHex = 0x11131a;
    hemiIntensity = 0.32;
    fogColorHex = 0x0f1420;
    skyTopHex = 0x080c17;
    skyHorizonHex = 0x151e30;
    streetlightsIntensity = 1.0;
    billboardEmissive = 1.15;
  }

  // Sun angle across day
  const dayNorm = Math.max(0, Math.min(1, (m - 360) / 760));
  const sunElevationDeg = timePhase === 'night' ? 28 : Math.max(8, Math.sin(dayNorm * Math.PI) * 68);
  const sunAzimuthDeg = lerpNum(65, 295, dayNorm);

  // Weather atmospheric modulation (independent of clock)
  let fogDensity = timePhase === 'night' ? 0.0046 : 0.0022;
  if (weather === 'overcast') {
    sunIntensity *= 0.65;
    fogColorHex = lerpHex(fogColorHex, timePhase === 'night' ? 0x141822 : 0x8d99a6, 0.48);
    skyTopHex = lerpHex(skyTopHex, timePhase === 'night' ? 0x111520 : 0x667485, 0.55);
    fogDensity += 0.0014;
  } else if (weather === 'light_rain') {
    sunIntensity *= 0.48;
    fogColorHex = lerpHex(fogColorHex, timePhase === 'night' ? 0x121824 : 0x73808e, 0.65);
    skyTopHex = lerpHex(skyTopHex, timePhase === 'night' ? 0x0e131e : 0x4f5c6b, 0.72);
    fogDensity += 0.0028;
    streetlightsIntensity = Math.max(streetlightsIntensity, 0.45);
  } else if (weather === 'heavy_rain') {
    sunIntensity *= 0.32;
    fogColorHex = lerpHex(fogColorHex, timePhase === 'night' ? 0x0d121c : 0x525e6c, 0.78);
    skyTopHex = lerpHex(skyTopHex, timePhase === 'night' ? 0x0a0e16 : 0x3b4654, 0.85);
    fogDensity += 0.0048;
    streetlightsIntensity = Math.max(streetlightsIntensity, 0.75);
  }

  return {
    timePhase,
    sunElevationDeg,
    sunAzimuthDeg,
    sunIntensity,
    sunColorHex,
    hemiSkyHex,
    hemiGroundHex,
    hemiIntensity,
    fogColorHex,
    fogDensity,
    skyTopHex,
    skyHorizonHex,
    streetlightsIntensity,
    billboardEmissive,
    headlightsRecommended:
      timePhase === 'twilight' || timePhase === 'night' || weather === 'heavy_rain',
    rushHourMultiplier,
  };
}

/**
 * Scheduled weather changes. Returns null on hours that should leave the current sky alone,
 * so a manual change is not overwritten every minute.
 */
/**
 * React clock state lags the engine while driving. Only large jumps are player or save changes.
 * A gap across midnight is the engine wrapping first; copying the old day back would rewind time.
 */
export function shouldAcceptWorldClock(engineMinutes: number, reactMinutes: number): boolean {
  const drift = Math.abs(reactMinutes - engineMinutes);
  if (drift > 1200) return false;
  return drift > 2;
}

export function weatherForCareerHour(day: number, hour: number): WeatherType | null {
  if (hour === 14) return day % 2 === 0 ? 'light_rain' : 'overcast';
  if (hour === 16 && day % 3 === 0) return 'heavy_rain';
  if (hour === 19) return 'clear';
  return null;
}

/** Physics traction & braking factors derived from current weather and flood state */
export function getRoadSurfacePhysics(weather: WeatherType, inFloodZone: boolean): {
  tractionFactor: number;
  brakingFactor: number;
  dragFactor: number;
  roadRoughness: number;
} {
  if (inFloodZone && (weather === 'heavy_rain' || weather === 'light_rain')) {
    return {
      tractionFactor: 0.55,
      brakingFactor: 0.52,
      dragFactor: 2.35, // Deep water slows vehicle & strains engine
      roadRoughness: 0.14,
    };
  }
  switch (weather) {
    case 'heavy_rain':
      return { tractionFactor: 0.68, brakingFactor: 0.64, dragFactor: 1.25, roadRoughness: 0.18 };
    case 'light_rain':
      return { tractionFactor: 0.82, brakingFactor: 0.78, dragFactor: 1.1, roadRoughness: 0.32 };
    case 'overcast':
      return { tractionFactor: 0.96, brakingFactor: 0.96, dragFactor: 1.0, roadRoughness: 0.78 };
    default:
      return { tractionFactor: 1.0, brakingFactor: 1.0, dragFactor: 1.0, roadRoughness: 0.86 };
  }
}
