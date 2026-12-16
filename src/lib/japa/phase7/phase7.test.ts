import { expect, test } from 'vitest';

const assert = {
  equal: (actual: unknown, expected: unknown, message?: string) => expect(actual, message).toBe(expected),
  ok: (value: unknown, message?: string) => expect(!!value, message).toBe(true),
};
import {
  PHASE7_VENTURES_SCHEMA,
  applyPhase7ActionLocal,
  createInitialVenturesState,
  toPhase7HudSlice,
} from './index';

const BASE_CTX = {
  careerStanding: 25,
  credentialIds: ['cred_digital_craft'],
  favorBalance: 14,
};

test('Phase 7 leases property, maintains it, and enforces cross-phase context gates', () => {
  const initial = createInitialVenturesState('char_p7', 'lagos', '2026-06-01T10:00:00.000Z');

  // Gate check: insufficient favor rejects lease
  const denied = applyPhase7ActionLocal(initial, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_k1',
    expectedRevision: initial.revision,
    actionType: 'lease_property',
    clientAtIso: '2026-06-01T10:01:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    propertyId: 'prop_lagos_vi_studio',
    context: { careerStanding: 0, credentialIds: [], favorBalance: 1 },
  });
  assert.equal(denied.ok, false);
  assert.equal(denied.rejectCode, 'insufficient_favor');

  // Approved lease with context
  const leased = applyPhase7ActionLocal(initial, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_k2',
    expectedRevision: initial.revision,
    actionType: 'lease_property',
    clientAtIso: '2026-06-01T10:02:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    propertyId: 'prop_lagos_vi_studio',
    context: BASE_CTX,
  });
  assert.equal(leased.ok, true);
  assert.equal(leased.state.properties.length, 1);
  assert.equal(leased.state.properties[0].tenure, 'leased');
  assert.equal(leased.state.ventureEquity, initial.ventureEquity - 6);

  // Maintenance succeeds
  const maintained = applyPhase7ActionLocal(leased.state, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_k3',
    expectedRevision: leased.state.revision,
    actionType: 'maintain_property',
    clientAtIso: '2026-06-01T10:05:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    propertyId: 'prop_lagos_vi_studio',
    context: BASE_CTX,
  });
  assert.equal(maintained.ok, true);
  assert.equal(maintained.state.properties[0].maintenanceCount, 1);
});

test('Phase 7 launches venture, runs cycle for soft units, and sends diaspora remittance', () => {
  const initial = createInitialVenturesState('char_p7', 'lagos', '2026-06-01T10:00:00.000Z');

  const launched = applyPhase7ActionLocal(initial, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_v1',
    expectedRevision: initial.revision,
    actionType: 'launch_venture',
    clientAtIso: '2026-06-01T10:10:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    ventureId: 'vent_lagos_roastery',
    context: BASE_CTX,
  });
  assert.equal(launched.ok, true);
  assert.equal(launched.state.ventures.length, 1);

  const cycled = applyPhase7ActionLocal(launched.state, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_v2',
    expectedRevision: launched.state.revision,
    actionType: 'run_venture_cycle',
    clientAtIso: '2026-06-01T10:15:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    ventureId: 'vent_lagos_roastery',
    context: BASE_CTX,
  });
  assert.equal(cycled.ok, true);
  assert.ok(cycled.state.ventureEquity > launched.state.ventureEquity);
  assert.ok(cycled.state.supportUnits > launched.state.supportUnits);

  const remitted = applyPhase7ActionLocal(cycled.state, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_r1',
    expectedRevision: cycled.state.revision,
    actionType: 'send_remittance',
    clientAtIso: '2026-06-01T10:20:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    channelId: 'remit_family_support',
    recipientLabel: 'Auntie Shade',
    remittanceNote: 'Thinking of everyone home in Lagos.',
    context: BASE_CTX,
  });
  assert.equal(remitted.ok, true);
  assert.equal(remitted.state.remittances.length, 1);
  assert.equal(remitted.state.remittances[0].recipientLabel, 'Auntie Shade');
});

test('Phase 7 enforces migration permit before cross-city relocation & handles idempotency/revision', () => {
  const initial = createInitialVenturesState('char_p7', 'lagos', '2026-06-01T10:00:00.000Z');

  // Cannot relocate to London without permit
  const blocked = applyPhase7ActionLocal(initial, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_m0',
    expectedRevision: initial.revision,
    actionType: 'relocate_city',
    clientAtIso: '2026-06-01T10:22:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    targetCityId: 'london',
    context: BASE_CTX,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.rejectCode, 'permit_required');

  // Apply for London permit
  const permitRes = applyPhase7ActionLocal(initial, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_m1',
    expectedRevision: initial.revision,
    actionType: 'apply_migration_permit',
    clientAtIso: '2026-06-01T10:25:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    targetCityId: 'london',
    context: BASE_CTX,
  });
  assert.equal(permitRes.ok, true);
  assert.equal(permitRes.state.permits.length, 2);

  // Replay same key is idempotent
  const replay = applyPhase7ActionLocal(permitRes.state, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_m1',
    expectedRevision: initial.revision,
    actionType: 'apply_migration_permit',
    clientAtIso: '2026-06-01T10:25:01.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    targetCityId: 'london',
    context: BASE_CTX,
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.rejectCode, 'idempotency_replay');

  // Now relocate succeeds
  const moved = applyPhase7ActionLocal(permitRes.state, {
    schema: PHASE7_VENTURES_SCHEMA,
    idempotencyKey: 'p7_m2',
    expectedRevision: permitRes.state.revision,
    actionType: 'relocate_city',
    clientAtIso: '2026-06-01T10:30:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p7',
    targetCityId: 'london',
    context: BASE_CTX,
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.relocatedToCityId, 'london');
  assert.equal(moved.state.homeCityId, 'london');

  // HUD slice & zero currency check
  const slice = toPhase7HudSlice(moved.state, 'local_predictive');
  assert.equal(slice.equityLabel, 'Venture Equity');
  assert.equal(slice.supportLabel, 'Support Units');
  assert.equal(slice.approvedPermitsCount, 2);
  const serialized = JSON.stringify(moved.state).toLowerCase();
  assert.ok(!serialized.includes('trc coin') && !serialized.includes('wallet') && !serialized.includes('raffle'));
});
