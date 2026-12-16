import { getSoftGift } from './catalogues';
import {
  FavorLedgerEntry,
  FavorLedgerKind,
  GiftRecord,
  PHASE6_ATTEND_EVENT_FAVOR_AWARD,
  PHASE6_HOST_EVENT_FAVOR_AWARD,
  PHASE6_MAX_FAVOR_CAP,
  PHASE6_SHARED_SCHEMA,
  Phase6ActionRejectCode,
  Phase6ActionRequest,
  Phase6ActionResult,
  SharedSocialEvent,
  SharedSocialState,
} from './types';

function reject(
  state: SharedSocialState,
  rejectCode: Phase6ActionRejectCode,
  message: string,
): Phase6ActionResult {
  return {
    ok: false,
    state,
    rejectCode,
    message,
    authorityMode: 'local_predictive',
  };
}

function makeLedgerEntry(
  req: Phase6ActionRequest,
  revision: number,
  kind: FavorLedgerKind,
  deltaFavor: number,
  resultingFavor: number,
  counterpartyName: string,
  note: string,
): FavorLedgerEntry {
  return {
    entryId: `p6_led_${revision}_${kind}_${req.idempotencyKey.slice(-6)}`,
    atIso: req.clientAtIso,
    cityId: req.cityId,
    kind,
    deltaFavor,
    resultingFavor,
    counterpartyName,
    note,
    idempotencyKey: req.idempotencyKey,
  };
}

/**
 * Pure reference implementer for Phase 6 (`japa.phase6.shared.v1`).
 * Soft social reciprocity uses `favor` exclusively — never Coin, wallet, or prices.
 */
export function applyPhase6ActionLocal(
  current: SharedSocialState,
  req: Phase6ActionRequest,
): Phase6ActionResult {
  if (
    !req ||
    req.schema !== PHASE6_SHARED_SCHEMA ||
    !req.idempotencyKey ||
    !req.clientAtIso
  ) {
    return reject(current, 'invalid_request', 'Invalid Phase 6 shared social payload.');
  }

  // Strict idempotency guard prevents duplicate favor awards or double-spends
  if (
    current.recentIdempotencyKeys?.includes(req.idempotencyKey) ||
    current.ledger.some((e) => e.idempotencyKey === req.idempotencyKey)
  ) {
    return reject(current, 'idempotency_replay', 'This shared social action was already recorded.');
  }

  if (req.expectedRevision !== current.revision) {
    return reject(
      current,
      'revision_conflict',
      `Shared ledger revision mismatch (expected ${req.expectedRevision}, current ${current.revision}).`,
    );
  }

  const nextRevision = current.revision + 1;
  const nextKeys = [...(current.recentIdempotencyKeys ?? []), req.idempotencyKey].slice(-48);

  const commit = (
    partial: Partial<SharedSocialState>,
    message: string,
    ledgerEntry?: FavorLedgerEntry,
  ): Phase6ActionResult => {
    const nextLedger = ledgerEntry ? [...current.ledger, ledgerEntry] : current.ledger;
    const nextState: SharedSocialState = {
      ...current,
      ...partial,
      cityId: req.cityId,
      revision: nextRevision,
      lastUpdatedAtIso: req.clientAtIso,
      ledger: nextLedger,
      recentIdempotencyKeys: nextKeys,
    };
    return {
      ok: true,
      state: nextState,
      appliedAction: req.actionType,
      message,
      ledgerEntry,
      authorityMode: 'local_predictive',
    };
  };

  switch (req.actionType) {
    case 'tick': {
      return commit({}, 'Shared social ledger synced.');
    }

    case 'host_event': {
      const payload = req.hostEventPayload;
      if (!payload) {
        return reject(current, 'invalid_request', 'Provide event title and venue to host.');
      }
      const title = payload.title.trim().slice(0, 64);
      const venueLabel = payload.venueLabel.trim().slice(0, 64);
      const description = payload.description.trim().slice(0, 180) || 'Community gathering open to district neighbors.';
      if (title.length < 3 || venueLabel.length < 2) {
        return reject(
          current,
          'invalid_request',
          'Event title (3+ chars) and venue name are required.',
        );
      }

      const hostName = req.characterName?.trim() || 'District Resident';
      const newEvent: SharedSocialEvent = {
        eventId: `evt_hosted_${nextRevision}_${req.idempotencyKey.slice(-6)}`,
        cityId: req.cityId,
        title,
        hostId: req.characterId,
        hostName,
        venueLabel,
        category: payload.category ?? 'community_circle',
        description,
        startsLabel: payload.startsLabel?.trim().slice(0, 40) || 'Open Now · Async Welcome',
        createdAtIso: req.clientAtIso,
        attendeeIds: [req.characterId],
        attendeeNames: [hostName],
        attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
        isAsyncFriendly: true,
      };

      const award = PHASE6_HOST_EVENT_FAVOR_AWARD;
      const nextFavor = Math.min(PHASE6_MAX_FAVOR_CAP, current.favorBalance + award);
      const entry = makeLedgerEntry(
        req,
        nextRevision,
        'host_event',
        award,
        nextFavor,
        venueLabel,
        `Hosted "${title}" (+${award} Favor)`,
      );

      return commit(
        {
          favorBalance: nextFavor,
          favorEarnedTotal: current.favorEarnedTotal + award,
          events: [newEvent, ...current.events],
        },
        `Hosted "${title}" at ${venueLabel} · +${award} Favor earned.`,
        entry,
      );
    }

    case 'attend_event': {
      if (!req.eventId) {
        return reject(current, 'unknown_event', 'Select a shared event to attend.');
      }
      const evt = current.events.find((e) => e.eventId === req.eventId);
      if (!evt) {
        return reject(current, 'unknown_event', 'Shared event was not found.');
      }
      if (evt.cityId !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `Travel to ${evt.cityId.toUpperCase()} to attend "${evt.title}".`,
        );
      }
      if (evt.attendeeIds.includes(req.characterId)) {
        return reject(
          current,
          'already_attending',
          `You already checked into "${evt.title}".`,
        );
      }

      const attendeeName = req.characterName?.trim() || 'District Resident';
      const award = evt.attendanceFavorAward || PHASE6_ATTEND_EVENT_FAVOR_AWARD;
      const nextFavor = Math.min(PHASE6_MAX_FAVOR_CAP, current.favorBalance + award);
      const nextEvents = current.events.map((e) =>
        e.eventId === evt.eventId
          ? {
              ...e,
              attendeeIds: [...e.attendeeIds, req.characterId],
              attendeeNames: [...e.attendeeNames, attendeeName],
            }
          : e,
      );
      const entry = makeLedgerEntry(
        req,
        nextRevision,
        'attend_event',
        award,
        nextFavor,
        evt.hostName,
        `Attended "${evt.title}" at ${evt.venueLabel} (+${award} Favor)`,
      );

      return commit(
        {
          favorBalance: nextFavor,
          favorEarnedTotal: current.favorEarnedTotal + award,
          events: nextEvents,
        },
        `Checked into "${evt.title}" · +${award} Favor earned.`,
        entry,
      );
    }

    case 'send_soft_gift': {
      if (!req.giftId) {
        return reject(current, 'unknown_gift', 'Select a soft gift to share.');
      }
      const gift = getSoftGift(req.giftId);
      if (!gift) {
        return reject(current, 'unknown_gift', 'Soft gift was not found in catalogue.');
      }
      if (gift.cityScope !== 'global' && gift.cityScope !== req.cityId) {
        return reject(
          current,
          'wrong_city',
          `${gift.name} is a local gesture available in ${gift.cityScope.toUpperCase()}.`,
        );
      }
      const recipientId = req.recipientId?.trim();
      const recipientName = req.recipientName?.trim();
      if (!recipientId || !recipientName) {
        return reject(current, 'invalid_request', 'Choose an adult contact to receive this soft gift.');
      }
      if (current.favorBalance < gift.favorCost) {
        return reject(
          current,
          'insufficient_favor',
          `Needs ${gift.favorCost} Favor (you have ${current.favorBalance} Favor). Host or attend a shared event to build goodwill.`,
        );
      }

      const nextFavor = Math.max(0, current.favorBalance - gift.favorCost);
      const note = req.giftNote?.trim().slice(0, 120) || 'Warm regards from the neighborhood.';
      const record: GiftRecord = {
        recordId: `p6_gift_${nextRevision}_${req.idempotencyKey.slice(-6)}`,
        atIso: req.clientAtIso,
        cityId: req.cityId,
        giftId: gift.giftId,
        giftName: gift.name,
        recipientId,
        recipientName,
        favorShared: gift.favorCost,
        note,
      };
      const entry = makeLedgerEntry(
        req,
        nextRevision,
        'send_gift',
        -gift.favorCost,
        nextFavor,
        recipientName,
        `Shared "${gift.name}" with ${recipientName} (-${gift.favorCost} Favor)`,
      );

      return commit(
        {
          favorBalance: nextFavor,
          favorSharedTotal: current.favorSharedTotal + gift.favorCost,
          giftHistory: [record, ...current.giftHistory],
          lastGiftAtIso: req.clientAtIso,
        },
        `Shared "${gift.name}" with ${recipientName} (-${gift.favorCost} Favor).`,
        entry,
      );
    }

    default:
      return reject(current, 'invalid_request', 'Unsupported Phase 6 shared action.');
  }
}
