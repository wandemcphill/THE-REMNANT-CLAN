import { expect, test } from 'vitest';

const assert = {
  equal: (actual: unknown, expected: unknown, message?: string) => expect(actual, message).toBe(expected),
  ok: (value: unknown, message?: string) => expect(!!value, message).toBe(true),
};
import {
  PHASE8_CONSEQUENCES_SCHEMA,
  applyPhase8ActionLocal,
  createInitialConsequencesState,
  toPhase8HudSlice,
} from './index';

test('Phase 8 handles non-graphic hearing, community service, and lawful safety training', () => {
  const initial = createInitialConsequencesState('char_p8', 'london', '2026-06-02T10:00:00.000Z');
  assert.equal(initial.cases.length, 1);

  const heard = applyPhase8ActionLocal(initial, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_h1',
    expectedRevision: initial.revision,
    actionType: 'attend_hearing',
    clientAtIso: '2026-06-02T10:05:00.000Z',
    cityId: 'london',
    districtId: 'southbank',
    characterId: 'char_p8',
    caseId: initial.cases[0].caseId,
    hearingResponse: 'accept_community_service',
  });
  assert.equal(heard.ok, true);
  assert.equal(heard.state.cases[0].status, 'resolved');
  assert.ok(heard.state.communityServiceHoursRequired >= 2);

  const served = applyPhase8ActionLocal(heard.state, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_s1',
    expectedRevision: heard.state.revision,
    actionType: 'complete_community_service',
    clientAtIso: '2026-06-02T10:10:00.000Z',
    cityId: 'london',
    districtId: 'southbank',
    characterId: 'char_p8',
    serviceId: 'svc_promenade_greenery',
  });
  assert.equal(served.ok, true);
  assert.equal(served.state.communityServiceHoursCompleted, 2);

  const trained = applyPhase8ActionLocal(served.state, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_t1',
    expectedRevision: served.state.revision,
    actionType: 'complete_safety_course',
    clientAtIso: '2026-06-02T10:15:00.000Z',
    cityId: 'london',
    districtId: 'southbank',
    characterId: 'char_p8',
    courseId: 'safe_urban_awareness',
  });
  assert.equal(trained.ok, true);
  assert.ok(trained.state.safetyPreparedness > initial.safetyPreparedness);
  assert.equal(trained.state.completedSafetyCourseIds.length, 1);
});

test('Phase 8 strictly requires confirmPermanent: true for permanent actions and locks canonical death', () => {
  const initial = createInitialConsequencesState('char_p8', 'atlanta', '2026-06-02T10:00:00.000Z');

  // Reject retirement without confirmPermanent
  const deniedRetire = applyPhase8ActionLocal(initial, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_r0',
    expectedRevision: initial.revision,
    actionType: 'retire_permanently',
    clientAtIso: '2026-06-02T10:20:00.000Z',
    cityId: 'atlanta',
    districtId: 'midtown',
    characterId: 'char_p8',
    confirmPermanent: false,
  });
  assert.equal(deniedRetire.ok, false);
  assert.equal(deniedRetire.rejectCode, 'permanent_confirmation_required');

  // Approve retirement with confirmPermanent: true
  const retired = applyPhase8ActionLocal(initial, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_r1',
    expectedRevision: initial.revision,
    actionType: 'retire_permanently',
    clientAtIso: '2026-06-02T10:21:00.000Z',
    cityId: 'atlanta',
    districtId: 'midtown',
    characterId: 'char_p8',
    confirmPermanent: true,
    permanentNote: 'Stepping back to mentor younger residents.',
  });
  assert.equal(retired.ok, true);
  assert.equal(retired.state.lifeStage, 'retired');
  assert.equal(retired.state.isRetired, true);

  // Reject canonical death without confirmPermanent
  const deniedEnd = applyPhase8ActionLocal(retired.state, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_d0',
    expectedRevision: retired.state.revision,
    actionType: 'record_canonical_death',
    clientAtIso: '2026-06-02T10:25:00.000Z',
    cityId: 'atlanta',
    districtId: 'midtown',
    characterId: 'char_p8',
  });
  assert.equal(deniedEnd.ok, false);
  assert.equal(deniedEnd.rejectCode, 'permanent_confirmation_required');

  // Approve canonical death with confirmPermanent: true
  const archived = applyPhase8ActionLocal(retired.state, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_d1',
    expectedRevision: retired.state.revision,
    actionType: 'record_canonical_death',
    clientAtIso: '2026-06-02T10:26:00.000Z',
    cityId: 'atlanta',
    districtId: 'midtown',
    characterId: 'char_p8',
    confirmPermanent: true,
    permanentNote: 'Legacy passed to next generation.',
  });
  assert.equal(archived.ok, true);
  assert.equal(archived.state.isDeceased, true);
  assert.equal(archived.state.lifeStage, 'deceased');

  // Subsequent mutation is irreversibly blocked
  const afterEnd = applyPhase8ActionLocal(archived.state, {
    schema: PHASE8_CONSEQUENCES_SCHEMA,
    idempotencyKey: 'p8_after',
    expectedRevision: archived.state.revision,
    actionType: 'complete_community_service',
    clientAtIso: '2026-06-02T10:30:00.000Z',
    cityId: 'atlanta',
    districtId: 'midtown',
    characterId: 'char_p8',
    serviceId: 'svc_promenade_greenery',
  });
  assert.equal(afterEnd.ok, false);
  assert.equal(afterEnd.rejectCode, 'character_deceased_locked');

  // Verify HUD slice & zero money fines
  const slice = toPhase8HudSlice(archived.state, 'local_predictive');
  assert.equal(slice.isDeceased, true);
  assert.equal(slice.lifeStageLabel, 'Canonical Legacy');
  const serialized = JSON.stringify(archived.state).toLowerCase();
  assert.ok(!serialized.includes('fine') && !serialized.includes('trc coin') && !serialized.includes('wallet'));
});
