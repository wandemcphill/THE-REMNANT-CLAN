import { describe, expect, it } from 'vitest';
import {
  applyPhase6ActionLocal,
  createInitialSharedSocialState,
  PHASE6_ATTEND_EVENT_FAVOR_AWARD,
  PHASE6_HOST_EVENT_FAVOR_AWARD,
  PHASE6_INITIAL_FAVOR,
  PHASE6_SHARED_SCHEMA,
  SOFT_GIFTS_CATALOGUE,
  toPhase6HudSlice,
} from './index';

const NOW = '2026-12-15T15:00:00.000Z';

describe('JAPA Phase 6 contracts (Studio 0.9.0)', () => {

it('Phase 6 host event, attend event, and send soft gift record durable favor ledger entries', () => {
  let state = createInitialSharedSocialState('char_01', 'lagos', NOW);
  expect(state.favorBalance).toBe(PHASE6_INITIAL_FAVOR);

  // Attend existing Lagos shared event
  const attend = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_attend_1',
    expectedRevision: state.revision,
    actionType: 'attend_event',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    characterName: 'Adaeze Okafor',
    eventId: 'evt_lagos_vi_coffee_circle',
  });
  expect(attend.ok).toBe(true);
  state = attend.state;
  expect(state.favorBalance).toBe(PHASE6_INITIAL_FAVOR + PHASE6_ATTEND_EVENT_FAVOR_AWARD);
  expect(attend.ledgerEntry?.kind).toBe('attend_event');

  // Cannot double-attend same event
  const doubleAttend = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_attend_2',
    expectedRevision: state.revision,
    actionType: 'attend_event',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    characterName: 'Adaeze Okafor',
    eventId: 'evt_lagos_vi_coffee_circle',
  });
  expect(doubleAttend.ok).toBe(false);
  expect(doubleAttend.rejectCode).toBe('already_attending');

  // Host a new shared event
  const hosted = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_host_1',
    expectedRevision: state.revision,
    actionType: 'host_event',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    characterName: 'Adaeze Okafor',
    hostEventPayload: {
      title: 'Crescent Sunset Tea Salon',
      venueLabel: 'Buka & Espresso Corner',
      category: 'community_circle',
      description: 'Neighbors swapping stories across Lagos, London, and Atlanta.',
    },
  });
  expect(hosted.ok).toBe(true);
  state = hosted.state;
  expect(
    state.favorBalance).toBe(PHASE6_INITIAL_FAVOR + PHASE6_ATTEND_EVENT_FAVOR_AWARD + PHASE6_HOST_EVENT_FAVOR_AWARD,
  );
  expect(hosted.ledgerEntry?.kind).toBe('host_event');

  // Send a soft gift -> deducts Favor & appends immutable ledger entry
  const beforeGiftFavor = state.favorBalance;
  const giftRes = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_gift_1',
    expectedRevision: state.revision,
    actionType: 'send_soft_gift',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    giftId: 'gift.lagos.zobo_pitcher',
    recipientId: 'npc_lagos_adaora',
    recipientName: 'Adaora Nwosu',
    giftNote: 'Thanks for the warm welcome to VI!',
  });
  expect(giftRes.ok).toBe(true);
  state = giftRes.state;
  expect(state.favorBalance).toBe(beforeGiftFavor - 3);
  expect(state.giftHistory.length).toBe(1);
  expect(giftRes.ledgerEntry?.deltaFavor).toBe(-3);

  // Replay with same idempotencyKey cannot double-spend
  const replayGift = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_gift_1',
    expectedRevision: state.revision,
    actionType: 'send_soft_gift',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    giftId: 'gift.lagos.zobo_pitcher',
    recipientId: 'npc_lagos_adaora',
    recipientName: 'Adaora Nwosu',
  });
  expect(replayGift.ok).toBe(false);
  expect(replayGift.rejectCode).toBe('idempotency_replay');
  expect(state.favorBalance).toBe(beforeGiftFavor - 3);
});

it('Phase 6 enforces insufficient_favor guard, wrong_city guard, and strict favor-only vocabulary', () => {
  const state = {
    ...createInitialSharedSocialState('char_01', 'lagos', NOW),
    favorBalance: 1,
  };

  const tooCostly = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_insufficient',
    expectedRevision: state.revision,
    actionType: 'send_soft_gift',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    giftId: 'gift.global.home_cooked_plate',
    recipientId: 'npc_lagos_adaora',
    recipientName: 'Adaora Nwosu',
  });
  expect(tooCostly.ok).toBe(false);
  expect(tooCostly.rejectCode).toBe('insufficient_favor');

  const wrongCity = applyPhase6ActionLocal(state, {
    schema: PHASE6_SHARED_SCHEMA,
    idempotencyKey: 'p6_wrong_city',
    expectedRevision: state.revision,
    actionType: 'attend_event',
    clientAtIso: NOW,
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    characterId: 'char_01',
    eventId: 'evt_london_redchurch_exchange',
  });
  expect(wrongCity.ok).toBe(false);
  expect(wrongCity.rejectCode).toBe('wrong_city');

  const hud = toPhase6HudSlice(state, 'local_predictive');
  expect(hud.favorLabel).toBe('Favor');

  // Strict zero-Coin / zero-wallet / zero-price verification
  const serialized = JSON.stringify({ state, gifts: SOFT_GIFTS_CATALOGUE, hud }).toLowerCase();
  for (const forbidden of ['trc_coin', 'coin', 'wallet', 'raffle', 'salary', 'tuition', 'price']) {
    expect(serialized.includes(forbidden)).toBe(false, `Phase 6 must not contain "${forbidden}"`);
  }
});

});
