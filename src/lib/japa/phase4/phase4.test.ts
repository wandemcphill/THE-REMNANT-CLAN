import { describe, expect, it } from 'vitest';
import {
  applyPhase4ActionLocal,
  createInitialRelationshipsState,
  PHASE4_RELATIONSHIPS_SCHEMA,
  PHASE4_STARTER_BONDS,
  SOCIAL_VENUES_CATALOGUE,
  toPhase4HudSlice,
} from './index';

const NOW = '2026-12-15T15:00:00.000Z';

describe('JAPA Phase 4 contracts (Studio 0.9.0)', () => {

it('Phase 4 adult-only guard blocks underage player and underage bond subjects', () => {
  const state = createInitialRelationshipsState('char_01', 'lagos', 26, NOW);

  const underagePlayer = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_underage_player',
    expectedRevision: state.revision,
    actionType: 'social_interact',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    playerAgeYears: 17,
    subjectId: 'npc_lagos_adaora',
    interactionKind: 'converse',
  });
  expect(underagePlayer.ok).toBe(false);
  expect(underagePlayer.rejectCode).toBe('underage');

  const underageSubject = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_underage_subject',
    expectedRevision: state.revision,
    actionType: 'add_bond',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectProfile: {
      subjectId: 'sub_minor',
      displayName: 'Young Person',
      ageYears: 16,
      occupation: 'Student',
      cityId: 'lagos',
    },
  });
  expect(underageSubject.ok).toBe(false);
  expect(underageSubject.rejectCode).toBe('underage');

  for (const bond of PHASE4_STARTER_BONDS) {
    expect(bond.ageYears >= 18, `starter bond ${bond.subjectId} must be adult`).toBeTruthy();
  }
});

it('Phase 4 social venue hangout updates emotions, bond stats, and memory timeline', () => {
  const initial = createInitialRelationshipsState('char_01', 'lagos', 26, NOW);
  const res = applyPhase4ActionLocal(initial, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_hangout_1',
    expectedRevision: initial.revision,
    actionType: 'social_interact',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_adaora',
    interactionKind: 'venue_hangout',
    venueId: 'venue.lagos.buka_espresso',
  });

  expect(res.ok).toBe(true);
  expect(res.state.revision).toBe(2);
  expect(res.state.emotions.connection > initial.emotions.connection).toBeTruthy();
  expect(res.state.emotions.stress < initial.emotions.stress).toBeTruthy();
  const adaora = res.state.bonds.find((b) => b.subjectId === 'npc_lagos_adaora')!;
  expect(adaora.affinity > 56).toBeTruthy();
  expect(adaora.trust > 58).toBeTruthy();
  expect(res.state.memories.length).toBe(initial.memories.length + 1);
  expect(res.memory?.venueId).toBe('venue.lagos.buka_espresso');
});

it('Phase 4 consent & rejection agency persists and respects boundaries', () => {
  let state = createInitialRelationshipsState('char_01', 'lagos', 26, NOW);

  // Tunde is not open to romance -> proposing dating records declined consent
  const firstAdvance = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_tunde_date_1',
    expectedRevision: state.revision,
    actionType: 'propose_stage',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_tunde',
    targetStage: 'dating',
  });
  expect(firstAdvance.ok).toBe(true);
  state = firstAdvance.state;
  const tunde = state.bonds.find((b) => b.subjectId === 'npc_lagos_tunde')!;
  expect(tunde.romanticConsent).toBe('declined');
  expect(tunde.stage).toBe('acquaintance');

  // Repeating romantic proposal after rejection must remain rejected
  const secondAdvance = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_tunde_date_2',
    expectedRevision: state.revision,
    actionType: 'propose_stage',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_tunde',
    targetStage: 'dating',
  });
  expect(secondAdvance.ok).toBe(false);
  expect(secondAdvance.rejectCode).toBe('consent_declined');

  // Pausing romance invites in Consent & Boundaries blocks proposals even to open subjects
  const pauseRes = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_pause_romance',
    expectedRevision: state.revision,
    actionType: 'update_boundaries',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    boundaryPatch: { allowRomanceInvites: false, locationBoundary: 'off' },
  });
  expect(pauseRes.ok).toBe(true);
  state = pauseRes.state;

  const blockedByBoundaries = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_adaora_date_paused',
    expectedRevision: state.revision,
    actionType: 'propose_stage',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_adaora',
    targetStage: 'dating',
  });
  expect(blockedByBoundaries.ok).toBe(false);
  expect(blockedByBoundaries.rejectCode).toBe('boundaries_disabled');
});

it('Phase 4 block/report, revision conflict, idempotency, and zero-currency invariants', () => {
  let state = createInitialRelationshipsState('char_01', 'lagos', 26, NOW);
  const blk = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_blk_1',
    expectedRevision: state.revision,
    actionType: 'toggle_block',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_emeka',
    blocked: true,
  });
  expect(blk.ok).toBe(true);
  state = blk.state;

  // Replay rejected
  const replay = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_blk_1',
    expectedRevision: state.revision,
    actionType: 'toggle_block',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_emeka',
    blocked: true,
  });
  expect(replay.ok).toBe(false);
  expect(replay.rejectCode).toBe('idempotency_replay');

  // Revision conflict rejected
  const stale = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_stale_1',
    expectedRevision: 99,
    actionType: 'tick',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
  });
  expect(stale.ok).toBe(false);
  expect(stale.rejectCode).toBe('revision_conflict');

  // Interacting with blocked contact rejected
  const blockedInteract = applyPhase4ActionLocal(state, {
    schema: PHASE4_RELATIONSHIPS_SCHEMA,
    idempotencyKey: 'p4_blocked_msg',
    expectedRevision: state.revision,
    actionType: 'social_interact',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    subjectId: 'npc_lagos_emeka',
    interactionKind: 'converse',
  });
  expect(blockedInteract.ok).toBe(false);
  expect(blockedInteract.rejectCode).toBe('blocked');

  const slice = toPhase4HudSlice(state, 'local_predictive');
  expect(slice.relationshipsRevision).toBe(state.revision);

  const serialized = JSON.stringify({ state, venues: SOCIAL_VENUES_CATALOGUE }).toLowerCase();
  for (const forbidden of ['trc_coin', 'wallet', 'raffle', 'salary', 'tuition', 'price']) {
    expect(serialized.includes(forbidden)).toBe(false, `Phase 4 must not contain ${forbidden}`);
  }
});

});
