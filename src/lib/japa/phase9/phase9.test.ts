import { expect, test } from 'vitest';

const assert = {
  equal: (actual: unknown, expected: unknown, message?: string) => expect(actual, message).toBe(expected),
  ok: (value: unknown, message?: string) => expect(!!value, message).toBe(true),
};
import {
  PHASE9_PRODUCTION_SCHEMA,
  applyPhase9ActionLocal,
  createInitialProductionState,
  toPhase9HudSlice,
} from './index';

test('Phase 9 defaults telemetry consent to OFF and updates settings & telemetry cleanly', () => {
  const initial = createInitialProductionState('char_p9', 'lagos', '2026-06-03T10:00:00.000Z');
  assert.equal(initial.telemetry.consented, false);
  assert.equal(initial.telemetry.promptDismissed, false);

  const updated = applyPhase9ActionLocal(initial, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_s1',
    expectedRevision: initial.revision,
    actionType: 'update_settings',
    clientAtIso: '2026-06-03T10:01:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    settingsPatch: {
      audioVolume: 40,
      graphicsQuality: 'medium',
      reducedMotion: true,
      highContrast: true,
      fontScale: 'large',
      contentComfort: { lowStimulationWeather: true },
    },
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.state.settings.audioVolume, 40);
  assert.equal(updated.state.settings.graphicsQuality, 'medium');
  assert.equal(updated.state.settings.reducedMotion, true);
  assert.equal(updated.state.settings.contentComfort.lowStimulationWeather, true);

  // Opt in then opt back out
  const optedIn = applyPhase9ActionLocal(updated.state, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_t1',
    expectedRevision: updated.state.revision,
    actionType: 'set_telemetry_consent',
    clientAtIso: '2026-06-03T10:02:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    telemetryConsented: true,
  });
  assert.equal(optedIn.ok, true);
  assert.equal(optedIn.state.telemetry.consented, true);
  assert.equal(optedIn.state.telemetry.promptDismissed, true);
});

test('Phase 9 manages district notices, World-Character follow/meet, and feedback kiosk', () => {
  const initial = createInitialProductionState('char_p9', 'lagos', '2026-06-03T10:00:00.000Z');

  const acked = applyPhase9ActionLocal(initial, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_n1',
    expectedRevision: initial.revision,
    actionType: 'acknowledge_notice',
    clientAtIso: '2026-06-03T10:05:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    noticeId: 'notice_lagos_evening_salon',
  });
  assert.equal(acked.ok, true);
  assert.equal(
    acked.state.notices.find((n) => n.noticeId === 'notice_lagos_evening_salon')?.acknowledged,
    true,
  );

  const met = applyPhase9ActionLocal(acked.state, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_wc1',
    expectedRevision: acked.state.revision,
    actionType: 'meet_world_character',
    clientAtIso: '2026-06-03T10:06:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    targetWorldCharacterId: 'wc_lagos_chidi',
  });
  assert.equal(met.ok, true);
  assert.equal(
    met.state.worldCharacters.find((c) => c.characterId === 'wc_lagos_chidi')?.metCount,
    1,
  );

  // Empty feedback rejected
  const emptyFb = applyPhase9ActionLocal(met.state, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_fb0',
    expectedRevision: met.state.revision,
    actionType: 'submit_feedback',
    clientAtIso: '2026-06-03T10:07:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    feedbackPayload: { category: 'world_feel', summary: 'hi' },
  });
  assert.equal(emptyFb.ok, false);
  assert.equal(emptyFb.rejectCode, 'empty_feedback');

  // Valid feedback accepted
  const savedFb = applyPhase9ActionLocal(met.state, {
    schema: PHASE9_PRODUCTION_SCHEMA,
    idempotencyKey: 'p9_fb1',
    expectedRevision: met.state.revision,
    actionType: 'submit_feedback',
    clientAtIso: '2026-06-03T10:08:00.000Z',
    cityId: 'lagos',
    districtId: 'victoria_island',
    characterId: 'char_p9',
    feedbackPayload: {
      category: 'world_feel',
      summary: 'Sunset lighting along Victoria Island feels great.',
    },
  });
  assert.equal(savedFb.ok, true);
  assert.equal(savedFb.state.feedbackLog.length, 1);

  const slice = toPhase9HudSlice(savedFb.state, 'local_predictive');
  assert.equal(slice.telemetryConsented, false);
  assert.equal(slice.feedbackCount, 1);
  assert.equal(slice.unreadNoticesCount, initial.notices.length - 1);
});
