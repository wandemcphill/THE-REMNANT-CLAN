import { describe, expect, it } from 'vitest';
import {
  advanceVitalState,
  applyDailyLifeActionLocal,
  createInitialVitalState,
  DEFAULT_VITALS,
  deriveLocomotionModifiers,
  getFoodItem,
  getGymActivity,
  listFoodForCity,
  listGymForCity,
  PHASE2_FOOD_CATALOGUE,
  PHASE2_GYM_CATALOGUE,
  PHASE2_VITALS_SCHEMA,
  tickVitals,
} from './index';

describe('JAPA Phase 2 contracts (Studio 0.5.0)', () => {
  it('decays needs over wall-clock and protects health when needs are healthy', () => {
    const afterOneHour = tickVitals({ ...DEFAULT_VITALS }, 3600);
    expect(afterOneHour.hunger).toBeLessThan(DEFAULT_VITALS.hunger);
    expect(afterOneHour.hydration).toBeLessThan(DEFAULT_VITALS.hydration);
    expect(afterOneHour.health).toBeGreaterThanOrEqual(DEFAULT_VITALS.health);

    const afterCriticalHour = tickVitals(
      { ...DEFAULT_VITALS, hunger: 10, hydration: 8, sleep: 12, health: 80 },
      3600,
    );
    expect(afterCriticalHour.health).toBeLessThan(80);
  });

  it('derives locomotion modifiers under fatigue', () => {
    const healthy = deriveLocomotionModifiers({ ...DEFAULT_VITALS });
    expect(healthy.sprintAllowed).toBe(true);
    expect(healthy.walkMul).toBe(1.0);

    const lowEnergy = deriveLocomotionModifiers({ ...DEFAULT_VITALS, energy: 24 });
    expect(lowEnergy.sprintAllowed).toBe(false);
    expect(lowEnergy.walkMul).toBe(0.82);

    const exhausted = deriveLocomotionModifiers({ ...DEFAULT_VITALS, energy: 10, hydration: 12 });
    expect(exhausted.sprintAllowed).toBe(false);
    expect(exhausted.walkMul).toBe(0.65);
  });

  it('seeds city food/gym catalogues without currency fields', () => {
    expect(listFoodForCity('lagos').some((f) => f.itemId === 'food.lagos.jollof_plantain')).toBe(true);
    expect(listFoodForCity('london').some((f) => f.itemId === 'food.london.flat_white')).toBe(true);
    expect(listFoodForCity('atlanta').some((f) => f.itemId === 'food.atlanta.peach_iced_tea')).toBe(
      true,
    );
    expect(getFoodItem('food.global.stove_simple_meal')).toBeTruthy();
    expect(listGymForCity('lagos').some((g) => g.activityId === 'gym.lagos.island_boxing')).toBe(true);
    expect(getGymActivity('stretch')).toBeTruthy();

    for (const item of PHASE2_FOOD_CATALOGUE) {
      expect('price' in item).toBe(false);
      expect('cost' in item).toBe(false);
    }
    for (const act of PHASE2_GYM_CATALOGUE) {
      expect('price' in act).toBe(false);
    }
  });

  it('applies actions with revision, city scope, idempotency, and cooldown', () => {
    const baseIso = '2026-12-15T12:00:00.000Z';
    let state = createInitialVitalState('japa-char-001', 'lagos', 12.0, baseIso);
    state.vitals.hunger = 45;
    state.vitals.hygiene = 40;
    state.vitals.energy = 60;
    expect(state.schema).toBe(PHASE2_VITALS_SCHEMA);

    expect(
      applyDailyLifeActionLocal(state, {
        idempotencyKey: 'k-bad-rev',
        expectedRevision: 99,
        actionType: 'hygiene',
        clientAtIso: baseIso,
        worldTimeOfDay: 12.0,
        cityId: 'lagos',
        districtId: 'lagos_vi_waterfront',
      }).rejectCode,
    ).toBe('revision_conflict');

    expect(
      applyDailyLifeActionLocal(state, {
        idempotencyKey: 'k-wrong-city',
        expectedRevision: state.revision,
        actionType: 'drink',
        itemId: 'food.london.flat_white',
        clientAtIso: baseIso,
        worldTimeOfDay: 12.0,
        cityId: 'lagos',
        districtId: 'lagos_vi_waterfront',
      }).rejectCode,
    ).toBe('wrong_city');

    const ate = applyDailyLifeActionLocal(state, {
      idempotencyKey: 'k-eat-1',
      expectedRevision: state.revision,
      actionType: 'eat',
      itemId: 'food.lagos.jollof_plantain',
      clientAtIso: '2026-12-15T12:01:00.000Z',
      worldTimeOfDay: 12.1,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
    });
    expect(ate.ok).toBe(true);
    expect(ate.state!.vitals.hunger).toBeGreaterThan(state.vitals.hunger);
    state = ate.state!;

    const replay = applyDailyLifeActionLocal(state, {
      idempotencyKey: 'k-eat-1',
      expectedRevision: state.revision - 1,
      actionType: 'eat',
      itemId: 'food.lagos.jollof_plantain',
      clientAtIso: '2026-12-15T12:01:05.000Z',
      worldTimeOfDay: 12.1,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
    });
    expect(replay.ok).toBe(true);
    expect(replay.state!.revision).toBe(state.revision);

    const shower = applyDailyLifeActionLocal(state, {
      idempotencyKey: 'k-shower-1',
      expectedRevision: state.revision,
      actionType: 'hygiene',
      clientAtIso: '2026-12-15T12:02:00.000Z',
      worldTimeOfDay: 12.2,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
    });
    expect(shower.ok).toBe(true);
    state = shower.state!;

    state = { ...state, fitnessProgress: 80 };
    const gym = applyDailyLifeActionLocal(state, {
      idempotencyKey: 'k-gym-1',
      expectedRevision: state.revision,
      actionType: 'gym_session',
      activityId: 'gym.lagos.island_boxing',
      clientAtIso: '2026-12-15T12:03:00.000Z',
      worldTimeOfDay: 12.3,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
    });
    expect(gym.ok).toBe(true);
    expect(gym.state!.vitals.fitness).toBe(state.vitals.fitness + 1);

    expect(
      applyDailyLifeActionLocal(gym.state!, {
        idempotencyKey: 'k-gym-2',
        expectedRevision: gym.state!.revision,
        actionType: 'gym_session',
        activityId: 'gym.lagos.island_boxing',
        clientAtIso: '2026-12-15T12:03:02.000Z',
        worldTimeOfDay: 12.3,
        cityId: 'lagos',
        districtId: 'lagos_vi_waterfront',
      }).rejectCode,
    ).toBe('cooldown');

    const later = advanceVitalState(gym.state!, '2026-12-15T16:00:00.000Z', 16.0);
    expect(later.activeEffects.length).toBe(0);
  });
});
