import {
  BASELINE_DECAY_PER_WALL_HOUR,
  clampVital,
  VITAL_THRESHOLDS,
  VitalEffect,
  VitalMap,
  VitalState,
} from './types';

/**
 * Pure wall-clock vital decay over `elapsedSeconds`.
 * Health only drains when hunger, hydration, or sleep reaches the critical threshold.
 */
export function tickVitals(vitals: VitalMap, elapsedSeconds: number): VitalMap {
  if (!Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) {
    return { ...vitals };
  }

  // Cap single jump to 24 wall-hours so offline return never causes sudden absurd collapse
  const hours = Math.min(elapsedSeconds / 3600, 24);

  const hunger = clampVital(vitals.hunger - BASELINE_DECAY_PER_WALL_HOUR.hunger * hours);
  const hydration = clampVital(vitals.hydration - BASELINE_DECAY_PER_WALL_HOUR.hydration * hours);
  const sleep = clampVital(vitals.sleep - BASELINE_DECAY_PER_WALL_HOUR.sleep * hours);
  const energy = clampVital(vitals.energy - BASELINE_DECAY_PER_WALL_HOUR.energy * hours);
  const hygiene = clampVital(vitals.hygiene - BASELINE_DECAY_PER_WALL_HOUR.hygiene * hours);
  const fitness = clampVital(vitals.fitness - BASELINE_DECAY_PER_WALL_HOUR.fitness * hours);

  let healthDelta = 0;
  if (hunger <= VITAL_THRESHOLDS.critical) healthDelta -= 4.5 * hours;
  if (hydration <= VITAL_THRESHOLDS.critical) healthDelta -= 6.0 * hours;
  if (sleep <= VITAL_THRESHOLDS.critical) healthDelta -= 3.0 * hours;

  // Gradual natural recovery when well-nourished, hydrated, and rested
  if (
    hunger >= VITAL_THRESHOLDS.healthy &&
    hydration >= VITAL_THRESHOLDS.healthy &&
    sleep >= VITAL_THRESHOLDS.healthy
  ) {
    healthDelta += 2.0 * hours;
  }

  const health = clampVital(vitals.health + healthDelta);

  return {
    hunger,
    hydration,
    sleep,
    energy,
    hygiene,
    fitness,
    health,
  };
}

export function pruneExpiredEffects(effects: VitalEffect[], nowIso: string): VitalEffect[] {
  const nowMs = Date.parse(nowIso);
  if (!Number.isFinite(nowMs)) return [...effects];
  return effects.filter((ef) => {
    const exp = Date.parse(ef.expiresAtIso);
    return Number.isFinite(exp) && exp > nowMs;
  });
}

/**
 * Advances a full VitalState forward to `nowIso` without bumping revision
 * (callers bump revision when applying a committed action).
 */
export function advanceVitalState(
  state: VitalState,
  nowIso: string,
  worldTimeOfDay?: number,
): VitalState {
  const prevMs = Date.parse(state.lastTickAtIso);
  const nowMs = Date.parse(nowIso);
  const elapsedSeconds =
    Number.isFinite(prevMs) && Number.isFinite(nowMs) && nowMs > prevMs
      ? (nowMs - prevMs) / 1000
      : 0;

  return {
    ...state,
    vitals: tickVitals(state.vitals, elapsedSeconds),
    lastTickAtIso: Number.isFinite(nowMs) ? nowIso : state.lastTickAtIso,
    worldTimeOfDay:
      typeof worldTimeOfDay === 'number' && Number.isFinite(worldTimeOfDay)
        ? ((worldTimeOfDay % 24) + 24) % 24
        : state.worldTimeOfDay,
    activeEffects: pruneExpiredEffects(state.activeEffects, nowIso),
  };
}
