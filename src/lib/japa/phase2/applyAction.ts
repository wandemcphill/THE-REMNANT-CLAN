import { getFoodItem, getGymActivity } from './catalogues';
import { advanceVitalState } from './decay';
import {
  clampVital,
  DailyLifeActionRequest,
  DailyLifeActionResult,
  VitalEffect,
  VitalKey,
  VitalMap,
  VitalState,
} from './types';

function computeDeltas(before: VitalMap, after: VitalMap): Partial<Record<VitalKey, number>> {
  const out: Partial<Record<VitalKey, number>> = {};
  (Object.keys(before) as VitalKey[]).forEach((k) => {
    const diff = Math.round((after[k] - before[k]) * 10) / 10;
    if (diff !== 0) out[k] = diff;
  });
  return out;
}

function addOrRefreshEffect(
  effects: VitalEffect[],
  kind: VitalEffect['kind'],
  label: string,
  nowIso: string,
  durationMinutes: number,
): VitalEffect[] {
  const nowMs = Date.parse(nowIso) || Date.now();
  const expiresAtIso = new Date(nowMs + durationMinutes * 60_000).toISOString();
  const filtered = effects.filter((e) => e.kind !== kind);
  return [
    ...filtered,
    {
      id: `eff_${kind}`,
      kind,
      label,
      expiresAtIso,
    },
  ];
}

/**
 * Pure reference action applicator used for local predictive execution until
 * TRC's `/api/japa/vitals/action` endpoint ships. Enforces revision checks,
 * idempotency keys, city-scoped items/activities, cooldowns, and energy gates.
 */
export function applyDailyLifeActionLocal(
  currentState: VitalState,
  req: DailyLifeActionRequest,
): DailyLifeActionResult {
  if (!req || !req.idempotencyKey || !req.actionType || !req.clientAtIso) {
    return {
      ok: false,
      state: currentState,
      rejectCode: 'invalid_request',
      message: 'Malformed daily life action request.',
      authorityMode: 'local_predictive',
    };
  }

  // Idempotent replay protection
  if (currentState.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return {
      ok: true,
      state: currentState,
      appliedAction: req.actionType,
      message: 'Action already applied.',
      authorityMode: 'local_predictive',
    };
  }

  // Optimistic concurrency guard
  if (req.expectedRevision !== currentState.revision) {
    return {
      ok: false,
      state: currentState,
      rejectCode: 'revision_conflict',
      message: 'Vitals state changed — reconciling to latest revision.',
      authorityMode: 'local_predictive',
    };
  }

  const ticked = advanceVitalState(currentState, req.clientAtIso, req.worldTimeOfDay);
  const nextVitals: VitalMap = { ...ticked.vitals };
  let nextFitnessProgress = ticked.fitnessProgress;
  let nextEffects = [...ticked.activeEffects];
  const lastActions: Record<string, string> = { ...(ticked.lastActionAtByKey ?? {}) };
  let message = 'Vitals updated.';

  if (req.actionType === 'tick') {
    const nextState: VitalState = {
      ...ticked,
      cityId: req.cityId,
      revision: currentState.revision + 1,
      recentIdempotencyKeys: [
        req.idempotencyKey,
        ...(currentState.recentIdempotencyKeys ?? []),
      ].slice(0, 32),
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: 'tick',
      message: 'Vitals synced.',
      deltas: computeDeltas(currentState.vitals, nextState.vitals),
      authorityMode: 'local_predictive',
    };
  }

  if (req.actionType === 'eat' || req.actionType === 'drink' || req.actionType === 'cook') {
    if (!req.itemId) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'unknown_item',
        message: 'No food or drink item specified.',
        authorityMode: 'local_predictive',
      };
    }
    const item = getFoodItem(req.itemId);
    if (!item) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'unknown_item',
        message: `Unknown catalogue item: ${req.itemId}`,
        authorityMode: 'local_predictive',
      };
    }
    if (item.cityScope !== 'global' && item.cityScope !== req.cityId) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'wrong_city',
        message: `${item.name} is not available in this city.`,
        authorityMode: 'local_predictive',
      };
    }

    (Object.entries(item.deltas) as [VitalKey, number][]).forEach(([key, delta]) => {
      nextVitals[key] = clampVital(nextVitals[key] + delta);
    });
    if (item.effectKind && item.effectLabel) {
      nextEffects = addOrRefreshEffect(nextEffects, item.effectKind, item.effectLabel, req.clientAtIso, 45);
    }
    message =
      req.actionType === 'cook'
        ? `Cooked & enjoyed ${item.name}`
        : req.actionType === 'drink'
          ? `Drank ${item.name}`
          : `Ate ${item.name}`;
  } else if (req.actionType === 'sleep') {
    const hoursFactor = Math.max(0.5, Math.min(2, (req.durationSeconds ?? 21600) / 21600));
    nextVitals.sleep = clampVital(nextVitals.sleep + 44 * hoursFactor);
    nextVitals.energy = clampVital(nextVitals.energy + 40 * hoursFactor);
    nextVitals.health = clampVital(nextVitals.health + 4 * hoursFactor);
    nextVitals.hunger = clampVital(nextVitals.hunger - 6 * hoursFactor);
    nextVitals.hydration = clampVital(nextVitals.hydration - 8 * hoursFactor);
    nextEffects = addOrRefreshEffect(nextEffects, 'well_rested', 'Well rested', req.clientAtIso, 60);
    message = 'Rested deeply in bed — sleep and energy restored.';
  } else if (req.actionType === 'rest') {
    nextVitals.energy = clampVital(nextVitals.energy + 18);
    nextVitals.sleep = clampVital(nextVitals.sleep + 10);
    nextVitals.health = clampVital(nextVitals.health + 1);
    message = 'Took a short breather — energy steadied.';
  } else if (req.actionType === 'hygiene') {
    nextVitals.hygiene = clampVital(nextVitals.hygiene + 48);
    nextVitals.energy = clampVital(nextVitals.energy + 6);
    nextVitals.health = clampVital(nextVitals.health + 1);
    nextEffects = addOrRefreshEffect(nextEffects, 'fresh', 'Fresh & clean', req.clientAtIso, 60);
    message = 'Showered and refreshed — hygiene restored.';
  } else if (req.actionType === 'exercise' || req.actionType === 'gym_session') {
    if (!req.activityId) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'unknown_activity',
        message: 'No exercise activity specified.',
        authorityMode: 'local_predictive',
      };
    }
    const act = getGymActivity(req.activityId);
    if (!act) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'unknown_activity',
        message: `Unknown fitness activity: ${req.activityId}`,
        authorityMode: 'local_predictive',
      };
    }
    if (act.cityScope !== 'global' && act.cityScope !== req.cityId) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'wrong_city',
        message: `${act.name} is specific to another city.`,
        authorityMode: 'local_predictive',
      };
    }
    if (nextVitals.energy < act.minEnergyRequired) {
      return {
        ok: false,
        state: currentState,
        rejectCode: 'vitals_blocked',
        message: `Too fatigued for ${act.name} — eat or rest first.`,
        authorityMode: 'local_predictive',
      };
    }
    const lastIso = lastActions[act.activityId];
    if (lastIso) {
      const elapsedSec = (Date.parse(req.clientAtIso) - Date.parse(lastIso)) / 1000;
      if (Number.isFinite(elapsedSec) && elapsedSec >= 0 && elapsedSec < act.cooldownSeconds) {
        return {
          ok: false,
          state: currentState,
          rejectCode: 'cooldown',
          message: `Catch your breath before starting another ${act.name} set.`,
          authorityMode: 'local_predictive',
        };
      }
    }

    (Object.entries(act.deltas) as [VitalKey, number][]).forEach(([key, delta]) => {
      nextVitals[key] = clampVital(nextVitals[key] + delta);
    });

    // Gradual physical conditioning: 100 fitnessProgress -> +1 fitness (never instant body jumps)
    nextFitnessProgress += act.fitnessProgressGain;
    let fitnessGained = 0;
    while (nextFitnessProgress >= 100) {
      nextFitnessProgress -= 100;
      nextVitals.fitness = clampVital(nextVitals.fitness + 1);
      fitnessGained++;
    }
    lastActions[act.activityId] = req.clientAtIso;
    nextEffects = addOrRefreshEffect(nextEffects, 'workout_pump', `Trained: ${act.name}`, req.clientAtIso, 40);
    message =
      fitnessGained > 0
        ? `Completed ${act.name} · Fitness +${fitnessGained}!`
        : `Completed ${act.name} · Conditioning ${Math.round(nextFitnessProgress)}%`;
  } else {
    return {
      ok: false,
      state: currentState,
      rejectCode: 'invalid_request',
      message: 'Unsupported action type.',
      authorityMode: 'local_predictive',
    };
  }

  const nextState: VitalState = {
    ...ticked,
    cityId: req.cityId,
    revision: currentState.revision + 1,
    vitals: nextVitals,
    fitnessProgress: Math.round(nextFitnessProgress * 10) / 10,
    activeEffects: nextEffects,
    lastActionAtByKey: lastActions,
    recentIdempotencyKeys: [
      req.idempotencyKey,
      ...(currentState.recentIdempotencyKeys ?? []),
    ].slice(0, 32),
  };

  return {
    ok: true,
    state: nextState,
    appliedAction: req.actionType,
    message,
    deltas: computeDeltas(ticked.vitals, nextState.vitals),
    authorityMode: 'local_predictive',
  };
}
