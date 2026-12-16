import type { CityId } from '@/games/japa/studio/contracts/types';

/**
 * Authoritative Phase 6 Shared Social Life & Soft Favor Ledger schema identifier.
 * Mirrors TRC's `japa.phase6.shared.v1` contract so `JapaPhase6HostPort`
 * can swap seamlessly from LocalPredictivePhase6HostPort to `/api/japa/shared`.
 *
 * Isolation guarantee:
 * - Soft social reciprocity unit is strictly `favor` — NEVER Coin, TRC Coin, wallet,
 *   raffle, prize balance, salary, tuition, or shop prices.
 * - Every favor mutation writes an immutable, idempotent `FavorLedgerEntry`.
 */
export const PHASE6_SHARED_SCHEMA = 'japa.phase6.shared.v1' as const;

export const PHASE6_INITIAL_FAVOR = 12;
export const PHASE6_HOST_EVENT_FAVOR_AWARD = 4;
export const PHASE6_ATTEND_EVENT_FAVOR_AWARD = 2;
export const PHASE6_MAX_FAVOR_CAP = 999;

export type SharedSocialHubTab = 'events' | 'gifts' | 'ledger';

export type SharedEventCategory =
  | 'community_circle'
  | 'food_and_coffee'
  | 'arts_and_music'
  | 'wellness_group'
  | 'career_salon';

export interface SharedSocialEvent {
  eventId: string;
  cityId: CityId;
  title: string;
  hostId: string;
  hostName: string;
  venueLabel: string;
  category: SharedEventCategory;
  description: string;
  startsLabel: string;
  createdAtIso: string;
  attendeeIds: string[];
  attendeeNames: string[];
  /** Non-monetary goodwill favor earned by attending once */
  attendanceFavorAward: number;
  isAsyncFriendly: boolean;
}

export interface SoftGiftDef {
  giftId: string;
  name: string;
  cityScope: CityId | 'global';
  description: string;
  /** Soft social favor shared (never money or Coin) */
  favorCost: number;
  category: 'hospitality' | 'encouragement' | 'culture' | 'craft';
}

export interface GiftRecord {
  recordId: string;
  atIso: string;
  cityId: CityId;
  giftId: string;
  giftName: string;
  recipientId: string;
  recipientName: string;
  favorShared: number;
  note: string;
}

export type FavorLedgerKind =
  | 'opening_goodwill'
  | 'host_event'
  | 'attend_event'
  | 'send_gift'
  | 'community_agreement';

export interface FavorLedgerEntry {
  entryId: string;
  atIso: string;
  cityId: CityId;
  kind: FavorLedgerKind;
  deltaFavor: number;
  resultingFavor: number;
  counterpartyName: string;
  note: string;
  idempotencyKey: string;
}

export interface SharedSocialState {
  schema: typeof PHASE6_SHARED_SCHEMA;
  revision: number;
  characterId: string;
  cityId: CityId;
  /** Soft goodwill favor counter — never Coin or wallet */
  favorBalance: number;
  favorEarnedTotal: number;
  favorSharedTotal: number;
  events: SharedSocialEvent[];
  giftHistory: GiftRecord[];
  ledger: FavorLedgerEntry[];
  lastGiftAtIso: string | null;
  lastUpdatedAtIso: string;
  recentIdempotencyKeys?: string[];
}

export type Phase6ActionType =
  | 'tick'
  | 'host_event'
  | 'attend_event'
  | 'send_soft_gift';

export interface Phase6ActionRequest {
  schema: typeof PHASE6_SHARED_SCHEMA;
  idempotencyKey: string;
  expectedRevision: number;
  actionType: Phase6ActionType;
  clientAtIso: string;
  cityId: CityId;
  districtId: string;
  characterId: string;
  characterName?: string;
  interactionId?: string;
  eventId?: string;
  hostEventPayload?: {
    title: string;
    venueLabel: string;
    category: SharedEventCategory;
    description: string;
    startsLabel?: string;
  };
  giftId?: string;
  recipientId?: string;
  recipientName?: string;
  giftNote?: string;
}

export type Phase6ActionRejectCode =
  | 'revision_conflict'
  | 'invalid_request'
  | 'unknown_event'
  | 'already_attending'
  | 'unknown_gift'
  | 'wrong_city'
  | 'insufficient_favor'
  | 'rate_limited'
  | 'idempotency_replay';

export interface Phase6ActionResult {
  ok: boolean;
  state: SharedSocialState;
  appliedAction?: Phase6ActionType;
  rejectCode?: Phase6ActionRejectCode;
  message: string;
  ledgerEntry?: FavorLedgerEntry;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}

export interface Phase6HudSharedSlice {
  /** Soft favor counter — always displayed as Favor, never Coin/wallet */
  favorBalance: number;
  favorLabel: 'Favor';
  eventsAttendedCount: number;
  eventsHostedCount: number;
  giftsSharedCount: number;
  cityEventCount: number;
  sharedRevision: number;
  authorityMode: 'local_predictive' | 'trc_authoritative';
}
