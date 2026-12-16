import { InteractablePoint, Vec3 } from '../contracts/types';

export function findNearestInteractable(
  playerPos: Vec3,
  interactables: readonly InteractablePoint[],
): InteractablePoint | null {
  let best: InteractablePoint | null = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < interactables.length; i++) {
    const item = interactables[i];
    const dx = item.position.x - playerPos.x;
    const dz = item.position.z - playerPos.z;
    const distSq = dx * dx + dz * dz;
    const maxSq = item.radius * item.radius;
    if (distSq <= maxSq && distSq < bestDistSq) {
      bestDistSq = distSq;
      best = item;
    }
  }

  return best;
}

export interface TimeOfDayLightingState {
  sunElevationRad: number;
  sunAzimuthRad: number;
  daylightFactor: number; // 0 = night, 1 = bright day
  sunsetFactor: number; // 0..1 peak at sunrise/sunset
  nightLightIntensity: number; // 0 = off, 1 = full streetlamp/window glow
  formattedClock: string;
}

export function computeTimeOfDayState(timeOfDayHours: number): TimeOfDayLightingState {
  const h = ((timeOfDayHours % 24) + 24) % 24;
  // Sun rises around 6:00, peaks at 12:30, sets around 19:00
  const sunPhase = ((h - 6) / 13) * Math.PI;
  const sinElev = Math.sin(sunPhase);
  const sunElevationRad = Math.max(-0.35, Math.min(Math.PI * 0.45, sinElev * 1.15));
  const sunAzimuthRad = -Math.PI * 0.75 + (h / 24) * Math.PI * 2;

  const daylightFactor = Math.max(0, Math.min(1, (sinElev + 0.18) / 0.82));
  // Peak sunset/sunrise glow near h=6.5 and h=18.3
  const dawnPeak = Math.exp(-Math.pow((h - 6.4) / 1.3, 2));
  const duskPeak = Math.exp(-Math.pow((h - 18.4) / 1.4, 2));
  const sunsetFactor = Math.max(dawnPeak, duskPeak);

  const nightLightIntensity = Math.max(0, Math.min(1, 1 - daylightFactor * 1.35));

  const hoursInt = Math.floor(h);
  const minutesInt = Math.floor((h - hoursInt) * 60);
  const formattedClock = `${String(hoursInt).padStart(2, '0')}:${String(minutesInt).padStart(2, '0')}`;

  return {
    sunElevationRad,
    sunAzimuthRad,
    daylightFactor,
    sunsetFactor,
    nightLightIntensity,
    formattedClock,
  };
}

export interface EnvironmentPresetSpec {
  id: 'dawn' | 'midday' | 'golden_hour' | 'midnight';
  label: string;
  shortLabel: string;
  timeOfDay: number;
  description: string;
}

export const ENVIRONMENT_PRESETS: readonly EnvironmentPresetSpec[] = [
  {
    id: 'dawn',
    label: 'Early Dawn',
    shortLabel: 'Dawn',
    timeOfDay: 6.4,
    description: 'Cool morning mist and low sunrise glow',
  },
  {
    id: 'midday',
    label: 'Bright Midday',
    shortLabel: 'Midday',
    timeOfDay: 12.5,
    description: 'High overhead sun and crisp shadows',
  },
  {
    id: 'golden_hour',
    label: 'Golden Hour Sunset',
    shortLabel: 'Golden Hour',
    timeOfDay: 18.25,
    description: 'Warm amber low sun and glowing facades',
  },
  {
    id: 'midnight',
    label: 'Midnight Streetlights',
    shortLabel: 'Midnight',
    timeOfDay: 0.0,
    description: 'Deep night sky with illuminated streetlamps and towers',
  },
] as const;

export interface ComputedAtmosphereMetrics {
  fogDensity: number;
  roadRoughness: number;
  streetLampEmissive: number;
  streetLampPointIntensity: number;
  windowEmissive: number;
  environmentIntensity: number;
}

export function computeEnvironmentAtmosphere(params: {
  daylightFactor: number;
  nightLightIntensity: number;
  baseFogDay: number;
  baseFogNight: number;
  weather: 'clear' | 'rain';
  fogEnabled: boolean;
}): ComputedAtmosphereMetrics {
  const { daylightFactor, nightLightIntensity, baseFogDay, baseFogNight, weather, fogEnabled } = params;
  const baseFog = baseFogNight + (baseFogDay - baseFogNight) * daylightFactor;
  const rainFogAdd = weather === 'rain' ? 0.005 : 0;
  const denseFogAdd = fogEnabled ? 0.022 : 0;
  const fogDensity = baseFog + rainFogAdd + denseFogAdd;

  // Wet asphalt reflects streetlights and sky much more strongly when raining
  const roadRoughness = weather === 'rain' ? 0.34 : 0.84;

  // Midnight streetlights shine brightly; dusk gently ramps them up
  const streetLampEmissive = 0.2 + nightLightIntensity * 2.8;
  const streetLampPointIntensity = nightLightIntensity * 34;
  const windowEmissive = 0.1 + nightLightIntensity * 1.15;
  const environmentIntensity = (0.18 + daylightFactor * 0.82) * (weather === 'rain' ? 0.88 : 1.0);

  return {
    fogDensity,
    roadRoughness,
    streetLampEmissive,
    streetLampPointIntensity,
    windowEmissive,
    environmentIntensity,
  };
}

