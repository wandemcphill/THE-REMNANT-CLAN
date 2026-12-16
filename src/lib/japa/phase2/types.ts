import type { CityId } from '@/games/japa/studio/contracts/types';

export const PHASE2_VITALS_SCHEMA = 'japa.phase2.vitals.v1' as const;

export type VitalKey =
  | 'hunger'
  | 'hydration'
  | 'sleep'
  | 'energy'
  | 'hygiene'
  | 'fitness'
  | 'health';

export const VITAL_KEYS: readonly VitalKey[] = [
  'hunger',
  'hydration',
  'sleep',
  'energy',
  'hygiene',
  'fitness',
  'health',
] as const;

export type VitalMap = Record<VitalKey, number>;

export type VitalEffectKind =
  | 'well_fed'
  | 'hydrated'
  | 'well_rested'
  | 'fresh'
  | 'workout_pump'
  | 'hungry'
  | 'dehydrated'
  | 'fatigued'
  | 'unwashed';

export interface VitalEffect {
  id: string;
  kind: VitalEffectKind;
  label: string;
  expiresAtIso: string;
}

export interface VitalState {
  schema: typeof PHASE2_VITALS_SCHEMA;
  revision: number;
  characterId: string;
  cityId: CityId;
  vitals: VitalMap;
  lastTickAtIso: string;
  worldTimeOfDay: number; // 0..24
  fitnessProgress: number; // 0..100 toward +1 fitness
  activeEffects: VitalEffect[];
  lastActionAtByKey?: Record<string, string>;
  recentIdempotencyKeys?: string[];
}

export const DEFAULT_VITALS: Readonly<VitalMap> = Object.freeze({
  hunger: 82,
  hydration: 84,
  sleep: 85,
  energy: 86,
  hygiene: 88,
  fitness: 54,
  health: 92,
});

/**
 * Wall-clock decay rates per real hour (gradual, forgiving daily cadence;
 * health never drains unless hunger, hydration, or sleep reaches critical).
 */
export const BASELINE_DECAY_PER_WALL_HOUR: Readonly<Record<VitalKey, number>> = Object.freeze({
  hunger: 12,
  hydration: 16,
  sleep: 9,
  energy: 11,
  hygiene: 7,
  fitness: 0.4,
  health: 0,
});

export const VITAL_THRESHOLDS = Object.freeze({
  critical: 15,
  low: 30,
  healthy: 65,
  optimal: 85,
});

export type PostureCondition = 'optimal' | 'steady' | 'fatigued' | 'exhausted';

export interface LocomotionModifiers {
  walkMul: number;
  sprintAllowed: boolean;
  postureState: PostureCondition;
  reason: string | null;
}

export function clampVital(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value * 10) / 10));
}

/**
 * Pure modifier derivation from validated vitals — drives client walk speed,
 * sprint gating, and subtle posture/toast feedback without inventing new rules.
 */
export function deriveLocomotionModifiers(vitals: VitalMap): LocomotionModifiers {
  const criticalCount =
    (vitals.hunger <= VITAL_THRESHOLDS.critical ? 1 : 0) +
    (vitals.hydration <= VITAL_THRESHOLDS.critical ? 1 : 0) +
    (vitals.sleep <= VITAL_THRESHOLDS.critical ? 1 : 0) +
    (vitals.health <= VITAL_THRESHOLDS.critical ? 1 : 0);

  if (vitals.energy <= VITAL_THRESHOLDS.critical || criticalCount >= 2) {
    return {
      walkMul: 0.65,
      sprintAllowed: false,
      postureState: 'exhausted',
      reason: 'Exhausted — rest, hydrate, or eat to restore full movement.',
    };
  }

  if (
    vitals.energy <= VITAL_THRESHOLDS.low ||
    vitals.hydration <= VITAL_THRESHOLDS.low ||
    vitals.sleep <= VITAL_THRESHOLDS.low ||
    vitals.hunger <= VITAL_THRESHOLDS.critical
  ) {
    const lowReason =
      vitals.hydration <= VITAL_THRESHOLDS.low
        ? 'Dehydrated — drink water or tea to sprint again.'
        : vitals.sleep <= VITAL_THRESHOLDS.low
          ? 'Sleep-deprived — rest in bed to restore sprinting.'
          : vitals.hunger <= VITAL_THRESHOLDS.critical
            ? 'Very hungry — grab a meal to regain full stride.'
            : 'Low energy — sprinting paused until you rest or eat.';
    return {
      walkMul: 0.82,
      sprintAllowed: false,
      postureState: 'fatigued',
      reason: lowReason,
    };
  }

  // Slight conditioning bonus for high fitness & strong energy/health
  const fitBonus = vitals.fitness >= 75 && vitals.energy >= 60 ? 1.06 : 1.0;
  return {
    walkMul: fitBonus,
    sprintAllowed: true,
    postureState: fitBonus > 1 ? 'optimal' : 'steady',
    reason: null,
  };
}

export type DailyLifeActionType =
  | 'tick'
  | 'eat'
  | 'drink'
  | 'cook'
  | 'sleep'
  | 'rest'
  | 'hygiene'
  | 'exercise'
  | 'gym_session';

export interface DailyLifeActionRequest {
  idempotencyKey: string;
  expectedRevision: number;
  actionType: DailyLifeActionType;
  clientAtIso: string;
  worldTimeOfDay: number;
  cityId: CityId;
  districtId: string;
  interactionId?: string;
  itemId?: string;
  activityId?: string;
  durationSeconds?: number;
}

export type DailyLifeActionRejectCode =
  | 'revision_conflict'
  | 'unknown_item'
  | 'unknown_activity'
  | 'wrong_city'
  | 'wrong_venue'
  | 'cooldown'
  | 'vitals_blocked'
  | 'invalid_request'
  | 'unauthorized';

export interface DailyLifeActionResult {
  ok: boolean;
  state: VitalState;
  appliedAction?: DailyLifeActionType;
  rejectCode?: DailyLifeActionRejectCode;
  message: string;
  deltas?: Partial<Record<VitalKey, number>>;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export type FoodVenueKind = 'cafe_counter' | 'home_stove' | 'home_fridge';

export interface FoodItemDef {
  itemId: string;
  name: string;
  description: string;
  cityScope: CityId | 'global';
  actionType: 'eat' | 'drink' | 'cook';
  venues: readonly FoodVenueKind[];
  deltas: Partial<Record<VitalKey, number>>;
  effectKind?: VitalEffectKind;
  effectLabel?: string;
}

export type ExerciseVenueKind = 'gym_station' | 'park_circuit' | 'home_mat';

export interface GymActivityDef {
  activityId: string;
  name: string;
  description: string;
  cityScope: CityId | 'global';
  category: 'cardio' | 'strength' | 'flexibility' | 'sport';
  actionType: 'exercise' | 'gym_session';
  venues: readonly ExerciseVenueKind[];
  minEnergyRequired: number;
  fitnessProgressGain: number;
  deltas: Partial<Record<VitalKey, number>>;
  cooldownSeconds: number;
}

export interface Phase2HudVitalsSlice {
  vitals: VitalMap;
  vitalRevision: number;
  fitnessProgress: number;
  locomotionWalkMul: number;
  sprintAllowed: boolean;
  postureState: PostureCondition;
  locomotionReason: string | null;
  activeEffects: VitalEffect[];
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
