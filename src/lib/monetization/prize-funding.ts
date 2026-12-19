/**
 * TRC Advertising, Sponsorship & Reconciled Prize-Funding Contracts.
 *
 * Enforces Section 6.G non-negotiable business safeguards:
 * 1. Ad placements MUST NEVER interrupt active gameplay or obscure questions/timers/buzzers/controls.
 * 2. Projected ad impressions NEVER guarantee or fund real-money prize pools.
 * 3. Required funding lifecycle:
 *    projected -> earned_unreconciled -> reconciled -> reserved -> prize_funded -> winners_verified -> payout_posted
 * 4. Generates zero-sum double-entry posting payloads compatible with `public.trc_coin_post_transaction`.
 */

export type SponsorTier = "principal" | "supporting";

export const ALLOWED_AD_PLACEMENTS = [
  "dashboard",
  "competition_page",
  "registration",
  "waiting_room",
  "round_break",
  "results",
  "podium",
  "leaderboard",
  "boxing_ring_led",
  "boxing_arena_billboard",
  "boxing_arena_tv",
  "boxing_entrance_screen",
  "boxing_break_screen",
] as const;

export const FORBIDDEN_GAMEPLAY_SURFACES = [
  "active_question",
  "active_timer",
  "buzzer_dock",
  "game_controls",
  "live_penalty_aim",
  "live_board_move",
  "boxing_punch_overlay",
] as const;

export type AllowedAdPlacement = (typeof ALLOWED_AD_PLACEMENTS)[number];
export type ForbiddenGameplaySurface = (typeof FORBIDDEN_GAMEPLAY_SURFACES)[number];
export type AnyUiSurface = AllowedAdPlacement | ForbiddenGameplaySurface;

export function isAdPlacementAllowed(surface: string): surface is AllowedAdPlacement {
  return (ALLOWED_AD_PLACEMENTS as readonly string[]).includes(surface);
}

export interface SponsorCampaignWindow {
  campaignId: string;
  sponsorId: string;
  tier: SponsorTier;
  categoryKey: string;
  exclusiveCategory: boolean;
  startsAtMs: number;
  endsAtMs: number;
  approvedByAdmin: boolean;
}

/** Validate sponsor exclusivity & admin approval for overlapping flight periods. */
export function validateSponsorCampaignApproval(
  existing: readonly SponsorCampaignWindow[],
  candidate: SponsorCampaignWindow
): { ok: true } | { ok: false; reason: string } {
  if (!candidate.approvedByAdmin) {
    return { ok: false, reason: "Sponsor campaign requires explicit admin approval" };
  }
  if (candidate.endsAtMs <= candidate.startsAtMs) {
    return { ok: false, reason: "Campaign period end must be after start" };
  }

  for (const other of existing) {
    if (other.campaignId === candidate.campaignId) continue;
    const overlaps =
      candidate.startsAtMs < other.endsAtMs && candidate.endsAtMs > other.startsAtMs;
    if (!overlaps) continue;

    if (
      (candidate.tier === "principal" && other.tier === "principal") ||
      ((candidate.exclusiveCategory || other.exclusiveCategory) &&
        candidate.categoryKey === other.categoryKey)
    ) {
      return {
        ok: false,
        reason: `Conflicts with active sponsor campaign ${other.campaignId}`,
      };
    }
  }
  return { ok: true };
}

export type PrizeFundingStatus =
  | "projected"
  | "earned_unreconciled"
  | "reconciled"
  | "reserved"
  | "prize_funded"
  | "winners_verified"
  | "payout_posted"
  | "cancelled_refunded";

export interface PrizeFundingRecord {
  eventId: string;
  sponsorId: string | null;
  status: PrizeFundingStatus;
  projectedRevenueNgn: number;
  earnedRevenueNgn: number;
  reconciledReceiptNgn: number;
  requiredPrizePoolTrc: number;
  reservedTrc: number;
  reconciliationRef: string | null;
}

/**
 * Only events whose actual received & reconciled revenue backs the full prize reserve
 * may be advertised or guaranteed as prize-funded.
 */
/**
 * A lobby badge is allowed only when the reserve row and its settlement both satisfy
 * `canAdvertisePrizePool`. A funded status without a reconciled cash receipt stays hidden.
 */
export function reserveBacksAdvertisedPrize(input: {
  fundingStatus: string;
  reservedTrc: number;
  requiredPrizeTrc: number;
  settlementStatus: string | null;
  reconciledNgn: number;
  externalReference: string | null;
}): boolean {
  if (input.settlementStatus !== "reconciled") return false;
  const statuses: readonly PrizeFundingStatus[] = [
    "projected",
    "earned_unreconciled",
    "reconciled",
    "reserved",
    "prize_funded",
    "winners_verified",
    "payout_posted",
    "cancelled_refunded",
  ];
  if (!statuses.includes(input.fundingStatus as PrizeFundingStatus)) return false;
  return canAdvertisePrizePool({
    eventId: "reserve",
    sponsorId: null,
    status: input.fundingStatus as PrizeFundingStatus,
    projectedRevenueNgn: 0,
    earnedRevenueNgn: 0,
    reconciledReceiptNgn: input.reconciledNgn,
    requiredPrizePoolTrc: input.requiredPrizeTrc,
    reservedTrc: input.reservedTrc,
    reconciliationRef: input.externalReference,
  });
}

export function canAdvertisePrizePool(record: PrizeFundingRecord): boolean {
  const fundedStatuses = new Set<PrizeFundingStatus>([
    "prize_funded",
    "winners_verified",
    "payout_posted",
  ]);
  if (!fundedStatuses.has(record.status)) return false;
  if (!record.reconciliationRef || !record.reconciliationRef.trim()) return false;
  if (record.reconciledReceiptNgn <= 0) return false;
  if (record.reservedTrc < record.requiredPrizePoolTrc || record.requiredPrizePoolTrc <= 0) {
    return false;
  }
  return true;
}

export function transitionPrizeFunding(
  record: PrizeFundingRecord,
  action:
    | { type: "reconcile_receipt"; amountNgn: number; ref: string }
    | { type: "reserve_trc"; trcAmount: number }
    | { type: "mark_prize_funded" }
    | { type: "verify_winners" }
    | { type: "mark_payout_posted" }
    | { type: "cancel_refund" }
): PrizeFundingRecord {
  switch (action.type) {
    case "reconcile_receipt": {
      if (action.amountNgn <= 0 || !action.ref.trim()) {
        throw new Error("Valid reconciled receipt amount and reference required");
      }
      return {
        ...record,
        status: "reconciled",
        reconciledReceiptNgn: record.reconciledReceiptNgn + action.amountNgn,
        reconciliationRef: action.ref.trim(),
      };
    }
    case "reserve_trc": {
      if (record.status !== "reconciled" || record.reconciledReceiptNgn <= 0) {
        throw new Error("Cannot reserve prize pool before revenue receipt is reconciled");
      }
      if (action.trcAmount <= 0) {
        throw new Error("Reservation TRC amount must be positive");
      }
      return {
        ...record,
        status: "reserved",
        reservedTrc: record.reservedTrc + action.trcAmount,
      };
    }
    case "mark_prize_funded": {
      if (record.status !== "reserved") {
        throw new Error("Must reserve reconciled TRC before marking prize-funded");
      }
      if (record.reservedTrc < record.requiredPrizePoolTrc) {
        throw new Error("Reserved TRC is less than required prize pool");
      }
      return { ...record, status: "prize_funded" };
    }
    case "verify_winners": {
      if (record.status !== "prize_funded") {
        throw new Error("Event must be prize_funded before verifying winners");
      }
      return { ...record, status: "winners_verified" };
    }
    case "mark_payout_posted": {
      if (record.status !== "winners_verified") {
        throw new Error("Winners must be verified before payout posting");
      }
      return { ...record, status: "payout_posted" };
    }
    case "cancel_refund": {
      if (record.status === "cancelled_refunded") {
        return record;
      }
      if (record.status === "payout_posted") {
        throw new Error("Cannot cancel prize funding after payout has been posted");
      }
      return { ...record, status: "cancelled_refunded" };
    }
  }
}

export interface LedgerPostingLine {
  account_code: string;
  amount: number;
}

export interface TrcLedgerTransactionPayload {
  idempotency_key: string;
  reference: string;
  reason: string;
  source_tag: string;
  external_reference: string | null;
  postings: LedgerPostingLine[];
}

/**
 * Build a balanced zero-sum transaction moving funded supply into `platform:trc_coin:ad_prize_reserve`
 * and/or `platform:trc_coin:prize_payable` without ever minting new TRC Coin.
 */
export function buildPrizeReservationLedgerPostings(input: {
  eventId: string;
  sourceAccountCode: string; // e.g. `company:${sponsorId}:trc_coin` or `platform:trc_coin:treasury`
  amountTrc: number;
  reconciliationRef: string;
}): TrcLedgerTransactionPayload {
  if (input.amountTrc <= 0 || !Number.isFinite(input.amountTrc)) {
    throw new Error("amountTrc must be positive");
  }
  if (!input.reconciliationRef.trim()) {
    throw new Error("reconciliationRef is required");
  }
  return {
    idempotency_key: `ad-prize-reserve:${input.eventId}`,
    reference: `AD-RESERVE-${input.eventId.slice(0, 12)}`,
    reason: "ad_revenue_prize_reserve",
    source_tag: "ad_revenue_prize_reserve",
    external_reference: input.reconciliationRef.trim(),
    postings: [
      { account_code: input.sourceAccountCode, amount: -input.amountTrc },
      { account_code: "platform:trc_coin:ad_prize_reserve", amount: input.amountTrc },
    ],
  };
}

/**
 * Build a balanced zero-sum winner payout transaction from `platform:trc_coin:ad_prize_reserve`
 * straight into winners' separate withdrawable prize wallets (`user:<uid>:trc_coin:withdrawable_prize`).
 */
export function buildPrizePayoutLedgerPostings(input: {
  eventId: string;
  payouts: ReadonlyArray<{ userId: string; amountTrc: number }>;
}): TrcLedgerTransactionPayload {
  if (input.payouts.length === 0) {
    throw new Error("At least 1 winner payout required");
  }
  let total = 0;
  const postings: LedgerPostingLine[] = [];
  for (const p of input.payouts) {
    if (p.amountTrc <= 0 || !Number.isFinite(p.amountTrc)) {
      throw new Error("Winner payout amount must be positive");
    }
    total += p.amountTrc;
    postings.push({
      account_code: `user:${p.userId}:trc_coin:withdrawable_prize`,
      amount: p.amountTrc,
    });
  }
  total = Math.round(total * 10000) / 10000;
  postings.unshift({
    account_code: "platform:trc_coin:ad_prize_reserve",
    amount: -total,
  });

  return {
    idempotency_key: `ad-prize-payout:${input.eventId}`,
    reference: `AD-PAYOUT-${input.eventId.slice(0, 12)}`,
    reason: "ad_prize_winner_payout",
    source_tag: "ad_prize_winner_payout",
    external_reference: input.eventId,
    postings,
  };
}

export interface AdTrafficEvent {
  eventType: "impression" | "click";
  campaignId: string;
  viewerKey: string;
  tabVisible: boolean;
  occurredAtMs: number;
}

/** Pure invalid-traffic safeguard filter (blocks background-tab views & burst duplicates). */
export function evaluateAdTrafficValidity(
  evt: AdTrafficEvent,
  recentEventTimesByViewerCampaign: ReadonlyMap<string, number>,
  dedupWindowMs = 60_000
): { valid: boolean; reason?: "hidden_tab" | "duplicate_within_window" } {
  if (!evt.tabVisible) {
    return { valid: false, reason: "hidden_tab" };
  }
  const key = `${evt.eventType}:${evt.campaignId}:${evt.viewerKey}`;
  const prevMs = recentEventTimesByViewerCampaign.get(key);
  if (prevMs !== undefined && evt.occurredAtMs - prevMs < dedupWindowMs) {
    return { valid: false, reason: "duplicate_within_window" };
  }
  return { valid: true };
}
