import { describe, expect, it } from 'vitest';
import {
  applyPhase5ActionLocal,
  createInitialSocialPhoneState,
  PHASE5_DISCOVERABLE_PEERS,
  PHASE5_SOCIAL_SCHEMA,
  toPhase5HudSlice,
} from './index';

const NOW = '2026-12-15T15:00:00.000Z';

describe('JAPA Phase 5 contracts (Studio 0.9.0)', () => {
  it('virtual phone identity never exposes real telephone numbers and blocks underage discovery', () => {
    const state = createInitialSocialPhoneState('char_01', 'Adaeze Okafor', 'lagos', 26, NOW);
    expect(state.phoneIdentity.handle.startsWith('@')).toBe(true);
    expect(state.phoneIdentity.virtualCode.startsWith('JAPA-')).toBe(true);
    expect(/\+?\d{7,}/.test(state.phoneIdentity.handle)).toBe(false);

    for (const peer of PHASE5_DISCOVERABLE_PEERS) {
      expect(peer.ageYears).toBeGreaterThanOrEqual(18);
    }

    const underageDiscovery = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_minor_discover',
      expectedRevision: state.revision,
      actionType: 'introduce_peer',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      peerId: 'minor_peer',
      peerCandidate: {
        peerId: 'minor_peer',
        displayName: 'Minor Candidate',
        ageYears: 16,
        handle: '@minor.test',
        occupation: 'Student',
      },
    });
    expect(underageDiscovery.ok).toBe(false);
    expect(underageDiscovery.rejectCode).toBe('underage');
  });

  it('discover, exchange contact, send message, accept invitation, and presence check-in flow', () => {
    let state = createInitialSocialPhoneState('char_01', 'Adaeze Okafor', 'lagos', 26, NOW);

    const intro = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_intro_segun',
      expectedRevision: state.revision,
      actionType: 'introduce_peer',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      peerId: 'peer_lagos_segun',
    });
    expect(intro.ok).toBe(true);
    state = intro.state;

    const swap = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_swap_segun',
      expectedRevision: state.revision,
      actionType: 'exchange_contact',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      peerId: 'peer_lagos_segun',
    });
    expect(swap.ok).toBe(true);
    state = swap.state;
    expect(state.contacts.some((c) => c.contactId === 'peer_lagos_segun')).toBe(true);

    const msg = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_msg_segun',
      expectedRevision: state.revision,
      actionType: 'send_message',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      contactId: 'peer_lagos_segun',
      messageBody: 'Great meeting you by the Victoria Island Plaza Board!',
    });
    expect(msg.ok).toBe(true);
    state = msg.state;
    const thread = state.threads.find((t) => t.contactId === 'peer_lagos_segun')!;
    expect(thread.messages.length).toBe(2);

    const accept = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_accept_inv',
      expectedRevision: state.revision,
      actionType: 'respond_invitation',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      invitationId: 'p5_inv_lagos_coffee',
      invitationResponse: 'accepted',
    });
    expect(accept.ok).toBe(true);
    state = accept.state;
    expect(state.invitations.find((i) => i.invitationId === 'p5_inv_lagos_coffee')?.status).toBe(
      'accepted',
    );

    const pres = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_presence_1',
      expectedRevision: state.revision,
      actionType: 'update_presence',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      presencePatch: {
        status: 'available',
        discoverable: true,
        locationSharing: 'contacts_only',
        locationDurationMinutes: 30,
      },
    });
    expect(pres.ok).toBe(true);
    state = pres.state;
    expect(state.presence.locationSharing).toBe('contacts_only');
    expect(state.presence.locationExpiresAtIso).toBeTruthy();

    const checkin = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_checkin_1',
      expectedRevision: state.revision,
      actionType: 'checkin_lobby_node',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      lobbyNodeLabel: 'VI Crescent Plaza Node',
    });
    expect(checkin.ok).toBe(true);
    state = checkin.state;
    expect(state.presence.checkedInAtIso).toBe(NOW);

    const hud = toPhase5HudSlice(state, 'local_predictive');
    expect(hud.authorityMode).toBe('local_predictive');
    expect(hud.socialRevision).toBe(state.revision);
  });

  it('rejects empty messages, blocked messaging, and contains zero currency fields', () => {
    let state = createInitialSocialPhoneState('char_01', 'Adaeze Okafor', 'lagos', 26, NOW);

    const empty = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_empty_msg',
      expectedRevision: state.revision,
      actionType: 'send_message',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      contactId: 'npc_lagos_adaora',
      messageBody: '   ',
    });
    expect(empty.ok).toBe(false);
    expect(empty.rejectCode).toBe('empty_message');

    const blk = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_blk_adaora',
      expectedRevision: state.revision,
      actionType: 'toggle_block_contact',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      contactId: 'npc_lagos_adaora',
      blocked: true,
    });
    expect(blk.ok).toBe(true);
    state = blk.state;

    const blockedMsg = applyPhase5ActionLocal(state, {
      schema: PHASE5_SOCIAL_SCHEMA,
      idempotencyKey: 'p5_blocked_send',
      expectedRevision: state.revision,
      actionType: 'send_message',
      clientAtIso: NOW,
      cityId: 'lagos',
      districtId: 'lagos_vi_waterfront',
      characterId: 'char_01',
      contactId: 'npc_lagos_adaora',
      messageBody: 'Hello',
    });
    expect(blockedMsg.ok).toBe(false);
    expect(blockedMsg.rejectCode).toBe('blocked');

    const serialized = JSON.stringify(state).toLowerCase();
    for (const forbidden of ['trc_coin', 'wallet', 'raffle', 'salary', 'tuition', 'price']) {
      expect(serialized.includes(forbidden)).toBe(false);
    }
  });
});
