import { getDistrictLobbyId, getDistrictLobbyNodeName } from './catalogues';
import {
  PHASE5_MIN_ADULT_AGE,
  PHASE5_SOCIAL_SCHEMA,
  Phase5ActionRejectCode,
  Phase5ActionRequest,
  Phase5ActionResult,
  PhoneContact,
  PhoneInvitation,
  PhoneMessage,
  SocialPhoneState,
} from './types';

function reject(
  state: SocialPhoneState,
  rejectCode: Phase5ActionRejectCode,
  message: string,
): Phase5ActionResult {
  return {
    ok: false,
    state,
    rejectCode,
    message,
    authorityMode: 'local_predictive',
  };
}

/**
 * Pure reference implementer for Phase 5 (`japa.phase5.social.v1`).
 * Used by `LocalPredictivePhase5HostPort` until TRC's `/api/japa/social`
 * and realtime presence services ship.
 */
export function applyPhase5ActionLocal(
  current: SocialPhoneState,
  req: Phase5ActionRequest,
): Phase5ActionResult {
  if (
    !req ||
    req.schema !== PHASE5_SOCIAL_SCHEMA ||
    !req.idempotencyKey ||
    !req.clientAtIso
  ) {
    return reject(current, 'invalid_request', 'Invalid Phase 5 social phone payload.');
  }

  const effectivePlayerAge = req.playerAgeYears ?? current.playerAgeYears;
  if (!Number.isFinite(effectivePlayerAge) || effectivePlayerAge < PHASE5_MIN_ADULT_AGE) {
    return reject(
      current,
      'underage',
      `Social discovery and messaging require adult accounts (${PHASE5_MIN_ADULT_AGE}+).`,
    );
  }

  if (current.recentIdempotencyKeys?.includes(req.idempotencyKey)) {
    return reject(current, 'idempotency_replay', 'Social action already processed.');
  }

  if (req.expectedRevision !== current.revision) {
    return reject(
      current,
      'revision_conflict',
      `Social state revision mismatch (expected ${req.expectedRevision}, current ${current.revision}).`,
    );
  }

  const nextRevision = current.revision + 1;
  const nextKeys = [...(current.recentIdempotencyKeys ?? []), req.idempotencyKey].slice(-32);
  const nowMs = Date.parse(req.clientAtIso);

  // Expire any past-due invitations & time-limited location sharing deterministically
  const pruneExpired = (state: SocialPhoneState): SocialPhoneState => {
    let nextPresence = state.presence;
    if (
      nextPresence.locationSharing !== 'off' &&
      nextPresence.locationExpiresAtIso &&
      Number.isFinite(nowMs)
    ) {
      const expMs = Date.parse(nextPresence.locationExpiresAtIso);
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        nextPresence = {
          ...nextPresence,
          locationSharing: 'off',
          locationExpiresAtIso: null,
        };
      }
    }
    const nextInvitations = state.invitations.map((inv) => {
      if (inv.status !== 'pending' || !Number.isFinite(nowMs)) return inv;
      const expMs = Date.parse(inv.expiresAtIso);
      if (Number.isFinite(expMs) && nowMs >= expMs) {
        return { ...inv, status: 'expired' as const };
      }
      return inv;
    });
    return {
      ...state,
      presence: nextPresence,
      invitations: nextInvitations,
    };
  };

  const baseState = pruneExpired(current);

  const commit = (
    partial: Partial<SocialPhoneState>,
    message: string,
  ): Phase5ActionResult => {
    const nextState: SocialPhoneState = {
      ...baseState,
      ...partial,
      cityId: req.cityId,
      playerAgeYears: effectivePlayerAge,
      revision: nextRevision,
      lastUpdatedAtIso: req.clientAtIso,
      recentIdempotencyKeys: nextKeys,
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: req.actionType,
      message,
      authorityMode: 'local_predictive',
    };
  };

  switch (req.actionType) {
    case 'tick': {
      return commit(
        {
          presence: {
            ...baseState.presence,
            activeLobbyId: getDistrictLobbyId(req.cityId),
            activeLobbyNode: getDistrictLobbyNodeName(req.cityId),
          },
        },
        'Phone presence synced.',
      );
    }

    case 'update_presence': {
      const patch = req.presencePatch;
      if (!patch) {
        return reject(current, 'invalid_request', 'Missing presence update payload.');
      }
      const nextStatus = patch.status ?? baseState.presence.status;
      const nextDiscoverable =
        nextStatus === 'invisible'
          ? false
          : typeof patch.discoverable === 'boolean'
            ? patch.discoverable
            : baseState.presence.discoverable;
      const nextLoc = patch.locationSharing ?? baseState.presence.locationSharing;
      let nextLocExpiry = baseState.presence.locationExpiresAtIso;
      if (nextLoc === 'off') {
        nextLocExpiry = null;
      } else if (patch.locationSharing || patch.locationDurationMinutes) {
        const mins = Math.max(5, Math.min(240, patch.locationDurationMinutes ?? 30));
        const baseMs = Number.isFinite(nowMs) ? nowMs : Date.now();
        nextLocExpiry = new Date(baseMs + mins * 60_000).toISOString();
      }
      return commit(
        {
          presence: {
            ...baseState.presence,
            status: nextStatus,
            discoverable: nextDiscoverable,
            locationSharing: nextLoc,
            locationExpiresAtIso: nextLocExpiry,
            activeLobbyId: getDistrictLobbyId(req.cityId),
            activeLobbyNode: getDistrictLobbyNodeName(req.cityId),
          },
        },
        `Presence updated: ${nextStatus} · Location sharing ${nextLoc.replace('_', ' ')}.`,
      );
    }

    case 'checkin_lobby_node': {
      const nodeLabel = req.lobbyNodeLabel?.trim() || getDistrictLobbyNodeName(req.cityId);
      return commit(
        {
          presence: {
            ...baseState.presence,
            activeLobbyId: getDistrictLobbyId(req.cityId),
            activeLobbyNode: nodeLabel,
            checkedInAtIso: req.clientAtIso,
          },
        },
        `Checked in at ${nodeLabel} (Local Predictive Lobby).`,
      );
    }

    case 'introduce_peer': {
      if (req.peerCandidate) {
        if (
          !Number.isFinite(req.peerCandidate.ageYears) ||
          req.peerCandidate.ageYears < PHASE5_MIN_ADULT_AGE
        ) {
          return reject(
            current,
            'underage',
            `Social discovery strictly blocks under-${PHASE5_MIN_ADULT_AGE} subjects.`,
          );
        }
      }
      if (!req.peerId) {
        return reject(current, 'unknown_peer', 'Choose a nearby adult resident to introduce yourself to.');
      }
      const peer = baseState.discoverablePeers.find((p) => p.peerId === req.peerId);
      if (!peer) {
        return reject(current, 'unknown_peer', 'Nearby resident was not found.');
      }
      if (peer.ageYears < PHASE5_MIN_ADULT_AGE) {
        return reject(current, 'underage', 'Adult-only discovery guard triggered.');
      }
      if (peer.blocked) {
        return reject(current, 'blocked', `${peer.displayName} is blocked.`);
      }
      if (peer.declined) {
        return reject(current, 'declined', `You previously declined contact with ${peer.displayName}.`);
      }

      const nextPeers = baseState.discoverablePeers.map((p) =>
        p.peerId === peer.peerId ? { ...p, introduced: true } : p,
      );
      return commit(
        { discoverablePeers: nextPeers },
        `Introduced yourself to ${peer.displayName} (${peer.handle}).`,
      );
    }

    case 'exchange_contact': {
      if (!req.peerId) {
        return reject(current, 'unknown_peer', 'Select a nearby peer to exchange JAPA handles.');
      }
      const peer = baseState.discoverablePeers.find((p) => p.peerId === req.peerId);
      if (!peer) {
        return reject(current, 'unknown_peer', 'Nearby peer was not found.');
      }
      if (peer.ageYears < PHASE5_MIN_ADULT_AGE) {
        return reject(current, 'underage', 'Adult-only contact exchange guard triggered.');
      }
      if (peer.blocked) {
        return reject(current, 'blocked', `${peer.displayName} is blocked.`);
      }

      const nextPeers = baseState.discoverablePeers.map((p) =>
        p.peerId === peer.peerId ? { ...p, introduced: true, contactExchanged: true } : p,
      );
      const alreadyAdded = baseState.contacts.some((c) => c.contactId === peer.peerId);
      const newContact: PhoneContact = {
        contactId: peer.peerId,
        displayName: peer.displayName,
        handle: peer.handle,
        ageYears: peer.ageYears,
        occupation: peer.occupation,
        cityId: peer.cityId,
        source: 'discovered_peer',
        muted: false,
        blocked: false,
        reported: false,
        addedAtIso: req.clientAtIso,
      };
      const nextContacts = alreadyAdded ? baseState.contacts : [...baseState.contacts, newContact];
      const hasThread = baseState.threads.some((t) => t.contactId === peer.peerId);
      const nextThreads = hasThread
        ? baseState.threads
        : [
            ...baseState.threads,
            {
              contactId: peer.peerId,
              contactName: peer.displayName,
              lastMessageAtIso: req.clientAtIso,
              messages: [
                {
                  messageId: `p5_msg_${nextRevision}_hello`,
                  senderId: peer.peerId,
                  senderName: peer.displayName,
                  atIso: req.clientAtIso,
                  kind: 'text' as const,
                  body: `Good meeting you around ${peer.lobbyNodeLabel}! Glad we swapped JAPA handles.`,
                  read: false,
                },
              ],
            },
          ];

      return commit(
        {
          discoverablePeers: nextPeers,
          contacts: nextContacts,
          threads: nextThreads,
        },
        `Exchanged JAPA handles with ${peer.displayName} (${peer.handle}).`,
      );
    }

    case 'decline_peer': {
      if (!req.peerId) {
        return reject(current, 'unknown_peer', 'Select a peer to decline.');
      }
      const peer = baseState.discoverablePeers.find((p) => p.peerId === req.peerId);
      if (!peer) {
        return reject(current, 'unknown_peer', 'Nearby peer not found.');
      }
      const nextPeers = baseState.discoverablePeers.map((p) =>
        p.peerId === peer.peerId ? { ...p, declined: true } : p,
      );
      return commit(
        { discoverablePeers: nextPeers },
        `Declined discovery card for ${peer.displayName}.`,
      );
    }

    case 'send_message': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Select a contact to message.');
      }
      const contact = baseState.contacts.find((c) => c.contactId === req.contactId);
      if (!contact) {
        return reject(current, 'unknown_contact', 'Contact not found in your JAPA phone.');
      }
      if (contact.blocked) {
        return reject(current, 'blocked', `${contact.displayName} is blocked.`);
      }
      const body = req.messageBody?.trim().slice(0, 280) ?? '';
      if (!body) {
        return reject(current, 'empty_message', 'Write a message before sending.');
      }
      const msgKind = req.messageKind === 'voice_note' ? 'voice_note' : 'text';
      const outgoing: PhoneMessage = {
        messageId: `p5_msg_${nextRevision}_out_${req.idempotencyKey.slice(-5)}`,
        senderId: req.characterId,
        senderName: 'You',
        atIso: req.clientAtIso,
        kind: msgKind,
        body,
        read: true,
      };
      const existingThread = baseState.threads.find((t) => t.contactId === contact.contactId);
      const nextThreads = existingThread
        ? baseState.threads.map((t) =>
            t.contactId === contact.contactId
              ? {
                  ...t,
                  lastMessageAtIso: req.clientAtIso,
                  messages: [...t.messages.map((m) => ({ ...m, read: true })), outgoing].slice(-40),
                }
              : t,
          )
        : [
            ...baseState.threads,
            {
              contactId: contact.contactId,
              contactName: contact.displayName,
              lastMessageAtIso: req.clientAtIso,
              messages: [outgoing],
            },
          ];

      return commit(
        { threads: nextThreads },
        `Sent ${msgKind === 'voice_note' ? 'voice note' : 'message'} to ${contact.displayName}.`,
      );
    }

    case 'mark_thread_read': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Specify a message thread.');
      }
      const nextThreads = baseState.threads.map((t) =>
        t.contactId === req.contactId
          ? { ...t, messages: t.messages.map((m) => ({ ...m, read: true })) }
          : t,
      );
      return commit({ threads: nextThreads }, 'Thread marked as read.');
    }

    case 'send_invitation': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Select a contact to invite.');
      }
      const contact = baseState.contacts.find((c) => c.contactId === req.contactId);
      if (!contact) {
        return reject(current, 'unknown_contact', 'Contact not found.');
      }
      if (contact.blocked) {
        return reject(current, 'blocked', `${contact.displayName} is blocked.`);
      }
      const title = req.inviteTitle?.trim().slice(0, 64) || `Meetup with ${contact.displayName}`;
      const venueLabel = req.venueLabel?.trim().slice(0, 64) || getDistrictLobbyNodeName(req.cityId);
      const note = req.inviteNote?.trim().slice(0, 140) || 'Let us catch up in the district.';
      const baseMs = Number.isFinite(nowMs) ? nowMs : Date.now();
      const newInvite: PhoneInvitation = {
        invitationId: `p5_inv_${nextRevision}_${req.idempotencyKey.slice(-5)}`,
        fromContactId: contact.contactId,
        fromName: `Invite to ${contact.displayName}`,
        cityId: req.cityId,
        venueLabel,
        title,
        note,
        createdAtIso: req.clientAtIso,
        expiresAtIso: new Date(baseMs + 4 * 60 * 60 * 1000).toISOString(),
        status: 'accepted',
      };
      return commit(
        { invitations: [newInvite, ...baseState.invitations] },
        `Meet-up invitation sent to ${contact.displayName} (${venueLabel}).`,
      );
    }

    case 'respond_invitation': {
      if (!req.invitationId || !req.invitationResponse) {
        return reject(current, 'invalid_request', 'Specify an invitation and response.');
      }
      const inv = baseState.invitations.find((i) => i.invitationId === req.invitationId);
      if (!inv) {
        return reject(current, 'unknown_invitation', 'Invitation was not found.');
      }
      if (inv.status === 'expired') {
        return reject(current, 'invitation_expired', 'This invitation has expired.');
      }
      const nextInvitations = baseState.invitations.map((i) =>
        i.invitationId === inv.invitationId ? { ...i, status: req.invitationResponse! } : i,
      );
      return commit(
        { invitations: nextInvitations },
        req.invitationResponse === 'accepted'
          ? `Accepted invitation: ${inv.title} at ${inv.venueLabel}.`
          : `Declined invitation: ${inv.title}.`,
      );
    }

    case 'toggle_mute_contact': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Select a contact to mute or unmute.');
      }
      const contact = baseState.contacts.find((c) => c.contactId === req.contactId);
      if (!contact) {
        return reject(current, 'unknown_contact', 'Contact not found.');
      }
      const nextMuted = typeof req.muted === 'boolean' ? req.muted : !contact.muted;
      const nextContacts = baseState.contacts.map((c) =>
        c.contactId === contact.contactId ? { ...c, muted: nextMuted } : c,
      );
      return commit(
        { contacts: nextContacts },
        nextMuted ? `Muted ${contact.displayName}.` : `Unmuted ${contact.displayName}.`,
      );
    }

    case 'toggle_block_contact': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Select a contact to block or unblock.');
      }
      const contact = baseState.contacts.find((c) => c.contactId === req.contactId);
      if (!contact) {
        return reject(current, 'unknown_contact', 'Contact not found.');
      }
      const nextBlocked = typeof req.blocked === 'boolean' ? req.blocked : !contact.blocked;
      const nextContacts = baseState.contacts.map((c) =>
        c.contactId === contact.contactId ? { ...c, blocked: nextBlocked } : c,
      );
      const nextPeers = baseState.discoverablePeers.map((p) =>
        p.peerId === contact.contactId ? { ...p, blocked: nextBlocked } : p,
      );
      return commit(
        { contacts: nextContacts, discoverablePeers: nextPeers },
        nextBlocked ? `Blocked ${contact.displayName} on JAPA Phone.` : `Unblocked ${contact.displayName}.`,
      );
    }

    case 'report_contact': {
      if (!req.contactId) {
        return reject(current, 'unknown_contact', 'Select a contact to report.');
      }
      const contact = baseState.contacts.find((c) => c.contactId === req.contactId);
      if (!contact) {
        return reject(current, 'unknown_contact', 'Contact not found.');
      }
      const nextContacts = baseState.contacts.map((c) =>
        c.contactId === contact.contactId ? { ...c, blocked: true, reported: true } : c,
      );
      const nextPeers = baseState.discoverablePeers.map((p) =>
        p.peerId === contact.contactId ? { ...p, blocked: true } : p,
      );
      return commit(
        { contacts: nextContacts, discoverablePeers: nextPeers },
        `Reported and blocked ${contact.displayName}.`,
      );
    }

    default:
      return reject(current, 'invalid_request', 'Unsupported Phase 5 social action.');
  }
}
