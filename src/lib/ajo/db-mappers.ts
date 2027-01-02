import { calculatePoolBreakdown } from "./financial";
import { computeRoomMaturityLevel } from "./rules";
import {
  AppealStatus,
  ContributionFrequency,
  ContributionStatus,
  DeferralStatus,
  FlexStatus,
  PayoutStatus,
  RescueSeatStatus,
  RestrictionSeverity,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  SwapStatus,
  type AjoCycle,
  type AjoMembership,
  type AjoPayoutEntitlement,
  type AjoPayoutReleaseBatch,
  type AjoReservation,
  type AjoRestriction,
  type AjoRoom,
  type AjoSlotOverlayEvent,
  type ContributionObligation,
  type MultiWaySwapRequest,
  type OpsAuditRecord,
  type PayoutDeferral,
  type PayoutScheduleSlot,
  type PayoutSharingAgreement,
  type RescueSeatTransfer,
  type RestrictionAppeal,
  type RoomChatMessage,
  type TurnSwapRequest,
} from "./types";

const ALLOWED_DB_CATEGORIES = new Set([
  "weekly_savers",
  "monthly_savers",
  "business_traders",
  "salary_earners",
  "high_value",
  "diaspora_circle",
  "community_project",
  "starter_newbies",
]);

export function toDbCategory(cat: string): string {
  const normalized = cat
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
  if (ALLOWED_DB_CATEGORIES.has(normalized)) return normalized;
  if (normalized.includes("week")) return "weekly_savers";
  if (normalized.includes("month")) return "monthly_savers";
  if (normalized.includes("business") || normalized.includes("trader")) {
    return "business_traders";
  }
  if (normalized.includes("salary")) return "salary_earners";
  if (normalized.includes("high") || normalized.includes("vip")) return "high_value";
  if (normalized.includes("diaspora")) return "diaspora_circle";
  if (normalized.includes("community") || normalized.includes("project")) {
    return "community_project";
  }
  return "starter_newbies";
}

export function toDbFrequency(freq: ContributionFrequency): string {
  return freq.toLowerCase();
}

export function fromDbFrequency(freq: string): ContributionFrequency {
  switch (freq.toLowerCase()) {
    case "daily":
      return ContributionFrequency.DAILY;
    case "weekly":
      return ContributionFrequency.WEEKLY;
    case "biweekly":
      return ContributionFrequency.BIWEEKLY;
    case "monthly":
      return ContributionFrequency.MONTHLY;
    case "custom":
      return ContributionFrequency.CUSTOM;
    default:
      return ContributionFrequency.WEEKLY;
  }
}

export function toDbTier(tier: RoomMaturityLevel): string {
  return tier === RoomMaturityLevel.NEW ? "new_room" : tier.toLowerCase();
}

export function fromDbTier(tier: string): RoomMaturityLevel {
  switch (tier.toLowerCase()) {
    case "new_room":
    case "new":
      return RoomMaturityLevel.NEW;
    case "established":
      return RoomMaturityLevel.ESTABLISHED;
    case "proven":
      return RoomMaturityLevel.PROVEN;
    case "trusted":
      return RoomMaturityLevel.TRUSTED;
    case "longstanding":
      return RoomMaturityLevel.LONGSTANDING;
    default:
      return RoomMaturityLevel.NEW;
  }
}

export function toDbRoomStatus(s: RoomRecruitmentStatus): string {
  switch (s) {
    case RoomRecruitmentStatus.RECRUITING:
      return "OPEN_RECRUITING";
    case RoomRecruitmentStatus.LOCKED_ACTIVE:
      return "LOCKED_ACTIVE";
    case RoomRecruitmentStatus.COMPLETED_RENEWAL:
      return "COMPLETED";
    case RoomRecruitmentStatus.RESTRUCTURING:
      return "PAUSED_INTERVENTION";
    case RoomRecruitmentStatus.CANCELLED:
      return "ARCHIVED";
  }
}

export function fromDbRoomStatus(s: string): RoomRecruitmentStatus {
  switch (s) {
    case "OPEN_RECRUITING":
    case "DRAFT":
    case "RECRUITING":
      return RoomRecruitmentStatus.RECRUITING;
    case "LOCKED_ACTIVE":
    case "ACTIVE":
      return RoomRecruitmentStatus.LOCKED_ACTIVE;
    case "COMPLETED":
      return RoomRecruitmentStatus.COMPLETED_RENEWAL;
    case "PAUSED_INTERVENTION":
    case "PAUSED":
    case "RESTRUCTURED":
      return RoomRecruitmentStatus.RESTRUCTURING;
    case "ARCHIVED":
      return RoomRecruitmentStatus.CANCELLED;
    default:
      return RoomRecruitmentStatus.RECRUITING;
  }
}

export function fromDbObligationStatus(s: string): ContributionStatus {
  switch (s) {
    case "SCHEDULED":
    case "COLLECTING":
    case "RETRYING":
      return ContributionStatus.PENDING;
    case "PAID":
    case "RECOVERED":
      return ContributionStatus.PAID;
    case "OVERDUE_GRACE":
    case "DEFAULTED_YELLOW":
    case "DEFAULTED_RED":
      return ContributionStatus.OVERDUE;
    default:
      return ContributionStatus.PENDING;
  }
}

export function fromDbPayoutStatus(s: string): PayoutStatus {
  switch (s) {
    case "HOLD_UNDERFUNDED":
      return PayoutStatus.HOLD_UNDERFUNDED;
    case "READY":
      return PayoutStatus.AVAILABLE;
    case "RELEASED":
      return PayoutStatus.RELEASED;
    default:
      return PayoutStatus.SCHEDULED;
  }
}

export type DbRow = Record<string, any>;

export function mapRoomRow(r: DbRow): AjoRoom {
  const cleanCycles = Number(r.completed_clean_cycles ?? 0);
  return {
    id: String(r.id),
    roomCode: String(r.room_code),
    slug: String(r.id),
    name: String(r.name),
    description: String(r.description ?? ""),
    category: String(r.category),
    visualAccent: String(r.visual_accent ?? "amber"),
    createdByUserId: String(r.created_by_user_id),
    foundingMemberIds: Array.isArray(r.founding_member_ids)
      ? (r.founding_member_ids as string[])
      : [],
    parentRoomId: r.parent_room_id ? String(r.parent_room_id) : undefined,
    contributionAmountCoins: Number(r.contribution_amount_trc),
    frequency: fromDbFrequency(String(r.frequency)),
    customIntervalDays: r.custom_interval_days
      ? Number(r.custom_interval_days)
      : undefined,
    maxParticipants: Number(r.member_count),
    currentCycleNumber: Number(r.current_cycle_number ?? 1),
    recruitmentStatus: fromDbRoomStatus(String(r.status)),
    proposedStartDate: r.proposed_start_date
      ? String(r.proposed_start_date)
      : String(r.created_at),
    contributionDueDayLabel: String(
      r.contribution_due_day_label ?? "Every cycle interval"
    ),
    gracePeriodHours: Number(r.grace_period_hours ?? 48),
    reputation: {
      roomId: String(r.id),
      maturityLevel: r.tier
        ? fromDbTier(String(r.tier))
        : computeRoomMaturityLevel(cleanCycles),
      completedCycles: cleanCycles,
      cleanCompletedCycles: cleanCycles,
      totalSettledPayoutPositions: cleanCycles * Number(r.member_count),
      successfulFinancialSettlements: cleanCycles * Number(r.member_count),
      defaultIncidents: 0,
      rescueSeatReplacements: 0,
      restructuringEvents: 0,
      returningMembersCount: 0,
      hasUnresolvedObligations: false,
    },
    createdAt: String(r.created_at),
  };
}

export function mapCycleRow(
  c: DbRow,
  orderedUserIds: string[] = []
): AjoCycle {
  const pool = calculatePoolBreakdown(
    Number(c.contribution_amount_trc),
    Number(c.target_member_count)
  );
  return {
    id: String(c.id),
    roomId: String(c.room_id),
    cycleNumber: Number(c.cycle_number),
    contributionAmountCoins: Number(c.contribution_amount_trc),
    frequency: fromDbFrequency(String(c.frequency)),
    customIntervalDays: c.custom_interval_days
      ? Number(c.custom_interval_days)
      : undefined,
    participantCount: Number(c.target_member_count),
    grossPoolCoins: pool.grossPoolCoins,
    serviceFeeRate: 0.03,
    serviceFeeCoins: pool.serviceFeeCoins,
    netPayoutCoins: pool.netPayoutCoins,
    status: fromDbRoomStatus(String(c.status)),
    startDate: String(c.started_at ?? c.created_at),
    currentPeriodIndex: Number(c.current_round ?? 1),
    lockedAt: c.locked_at ? String(c.locked_at) : null,
    completedAt: c.completed_at ? String(c.completed_at) : null,
    precommitmentHash: c.precommitment_hash
      ? String(c.precommitment_hash)
      : null,
    precommitmentCreatedAt: c.precommitment_created_at
      ? String(c.precommitment_created_at)
      : null,
    allocationAudit: c.allocation_commitment_hash
      ? {
          cycleId: String(c.id),
          roomId: String(c.room_id),
          cycleNumber: Number(c.cycle_number),
          precommitmentHash: String(c.precommitment_hash ?? ""),
          precommitmentCreatedAt: String(
            c.precommitment_created_at ?? c.created_at
          ),
          allocatedAt: String(
            c.allocation_revealed_at ?? c.locked_at ?? c.created_at
          ),
          entropySource: String(c.allocation_entropy_seed ?? ""),
          clientEntropy: String(c.allocation_client_entropy ?? ""),
          algorithm: String(
            c.allocation_algorithm ?? "trc-ajo-unbiased-fy-sha256-v2"
          ),
          commitmentHash: String(c.allocation_commitment_hash),
          resultingOrderUserIds: orderedUserIds,
        }
      : null,
    chatRoomId: `room-${c.room_id}-cycle-${c.cycle_number}`,
  };
}

export function mapMemberRow(m: DbRow): AjoMembership {
  const statusMap: Record<string, AjoMembership["status"]> = {
    RESERVED: "RESERVED",
    ACTIVE: "ACTIVE",
    EXITED_RESCUED: "REPLACED_OUT",
    COMPLETED: "COMPLETED",
    DEFAULTED: "DEFAULTED",
  };
  return {
    id: String(m.id),
    roomId: String(m.room_id),
    cycleId: String(m.cycle_id),
    cycleNumber: Number(m.cycle_number),
    userId: String(m.user_id),
    payoutPosition: m.assigned_turn != null ? Number(m.assigned_turn) : null,
    payoutReceived: Boolean(m.payout_received),
    joinedAt: String(m.joined_at),
    isReturningMember: Boolean(m.returning_member),
    recurringDebitAuthorized: Boolean(m.auto_collect_consent),
    recurringAuthorizedAt: m.auto_collect_consent ? String(m.joined_at) : null,
    status: statusMap[String(m.status)] ?? "ACTIVE",
  };
}

export function mapReservationRow(r: DbRow): AjoReservation {
  const statusMap: Record<string, AjoReservation["status"]> = {
    PENDING_HOLD: "RESERVED",
    FUNDED_HOLD: "RESERVED",
    CONFIRMED_IN_CYCLE: "CONFIRMED",
    RELEASED: "REFUNDED",
    FAILED: "CANCELLED",
  };
  return {
    id: String(r.id),
    roomId: String(r.room_id),
    cycleId: String(r.cycle_id),
    userId: String(r.user_id),
    slotId: r.slot_id ? String(r.slot_id) : null,
    amountCoins: Number(r.amount_trc),
    status: statusMap[String(r.status)] ?? "RESERVED",
    idempotencyKey: String(r.idempotency_key),
    ledgerTxnId: r.hold_ledger_txn_id ? String(r.hold_ledger_txn_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export function mapObligationRow(o: DbRow): ContributionObligation {
  return {
    id: String(o.id),
    roomId: String(o.room_id),
    cycleId: String(o.cycle_id),
    cycleNumber: Number(o.cycle_number),
    periodIndex: Number(o.round_number),
    userId: String(o.user_id),
    slotId: o.slot_id ? String(o.slot_id) : null,
    amountCoins: Number(o.amount_trc),
    dueDate: String(o.due_at),
    graceDeadline: String(o.grace_ends_at),
    status: fromDbObligationStatus(String(o.status)),
    attemptCount: Number(o.attempt_count ?? 0),
    idempotencyKey: String(o.idempotency_key),
    paidAt: o.paid_at ? String(o.paid_at) : null,
    ledgerTransactionId: o.ledger_txn_id ? String(o.ledger_txn_id) : null,
    failureReason: o.failure_reason ? String(o.failure_reason) : null,
  };
}

export function mapScheduleRow(
  s: DbRow,
  collectedAmountCoins = 0
): PayoutScheduleSlot {
  const net = Number(s.net_pool_trc);
  const rawAllocs = Array.isArray(s.allocations) ? (s.allocations as DbRow[]) : [];
  return {
    id: String(s.id),
    roomId: String(s.room_id),
    cycleId: String(s.cycle_id),
    cycleNumber: Number(s.cycle_number),
    periodIndex: Number(s.round_number),
    dueDate: String(s.due_at),
    originalUserId: String(s.recipient_user_id),
    currentRecipientUserId: String(s.recipient_user_id),
    grossPoolCoins: Number(s.gross_pool_trc),
    serviceFeeCoins: Number(s.fee_trc),
    netDistributableCoins: net,
    collectedAmountCoins,
    status: fromDbPayoutStatus(String(s.status)),
    releasedAt: s.released_at ? String(s.released_at) : null,
    activeSwapId: null,
    activeFlexAgreementIds: [],
    shareAllocations: rawAllocs.map((a) => ({
      recipientUserId: String(a.recipientUserId),
      slotId: a.slotId ? String(a.slotId) : null,
      amountCoins: Number(a.amountTrc),
      percentage: net > 0 ? Math.round((Number(a.amountTrc) / net) * 10000) / 100 : 100,
    })),
    ledgerTransactionId: s.release_ledger_txn_id
      ? String(s.release_ledger_txn_id)
      : null,
  };
}

export function mapPayoutEntitlementRow(e: DbRow): AjoPayoutEntitlement {
  const rawAllocs = Array.isArray(e.share_allocations)
    ? (e.share_allocations as DbRow[])
    : [];
  return {
    id: String(e.id),
    roomId: String(e.room_id),
    cycleId: String(e.cycle_id),
    cycleNumber: Number(e.cycle_number),
    slotId: String(e.slot_id),
    originalTurn: Number(e.original_turn),
    effectiveTurn: Number(e.effective_turn),
    originalOwnerUserId: String(e.original_owner_user_id),
    recipientUserId: String(e.recipient_user_id),
    dueLocalDate: String(e.due_local_date),
    dueAt: String(e.due_at),
    timezone: "Africa/Lagos",
    grossAmountCoins: Number(e.gross_amount_trc),
    feeRate: Number(e.fee_rate),
    feeAmountCoins: Number(e.fee_amount_trc),
    netAmountCoins: Number(e.net_amount_trc),
    status: String(e.status) as AjoPayoutEntitlement["status"],
    idempotencyKey: String(e.idempotency_key),
    releaseBatchId: e.release_batch_id ? String(e.release_batch_id) : null,
    releaseLedgerRef: e.release_ledger_ref ? String(e.release_ledger_ref) : null,
    releaseLedgerTxnId: e.release_ledger_txn_id ? String(e.release_ledger_txn_id) : null,
    releasedAt: e.released_at ? String(e.released_at) : null,
    lateRecovery: Boolean(e.late_recovery),
    lateRecoveryReason: e.late_recovery_reason ? String(e.late_recovery_reason) : null,
    shareAllocations: rawAllocs.map((a) => ({
      recipientUserId: String(a.recipientUserId),
      amountTrc: Number(a.amountTrc),
      reason: a.reason ? String(a.reason) : undefined,
      offerId: a.offerId ? String(a.offerId) : undefined,
    })),
  };
}

export function mapPayoutReleaseBatchRow(b: DbRow): AjoPayoutReleaseBatch {
  return {
    id: String(b.id),
    cycleId: String(b.cycle_id),
    dueLocalDate: String(b.due_local_date),
    timezone: "Africa/Lagos",
    windowOpensAt: String(b.window_opens_at),
    windowClosesAt: String(b.window_closes_at),
    status: String(b.status) as AjoPayoutReleaseBatch["status"],
    idempotencyKey: String(b.idempotency_key),
    claimedAt: b.claimed_at ? String(b.claimed_at) : null,
    completedAt: b.completed_at ? String(b.completed_at) : null,
    missedWindowAt: b.missed_window_at ? String(b.missed_window_at) : null,
    lateRecovery: Boolean(b.late_recovery),
    lastError: b.last_error ? String(b.last_error) : null,
  };
}

export function mapSlotOverlayEventRow(e: DbRow): AjoSlotOverlayEvent {
  return {
    id: String(e.id),
    roomId: String(e.room_id),
    cycleId: String(e.cycle_id),
    eventType: String(e.event_type) as AjoSlotOverlayEvent["eventType"],
    createdByUserId: String(e.created_by_user_id),
    payload: (e.payload as Record<string, unknown>) ?? {},
    createdAt: String(e.created_at),
  };
}

export function mapSwapRow(s: DbRow): TurnSwapRequest {
  return {
    id: String(s.id),
    roomId: String(s.room_id),
    cycleId: String(s.cycle_id),
    requesterUserId: String(s.proposer_user_id),
    requesterSlotId: s.proposer_slot_id ? String(s.proposer_slot_id) : null,
    requesterOriginalPeriod: Number(s.proposer_round),
    targetUserId: String(s.target_user_id),
    targetSlotId: s.target_slot_id ? String(s.target_slot_id) : null,
    targetOriginalPeriod: Number(s.target_round),
    proposedRequesterNewPeriod: Number(s.target_round),
    proposedTargetNewPeriod: Number(s.proposer_round),
    incentiveCoins: Number(s.incentive_trc ?? 0),
    agreedByUserIds: Array.isArray(s.agreed_by_user_ids)
      ? (s.agreed_by_user_ids as string[])
      : [],
    agreedSlotIds: Array.isArray(s.agreed_slot_ids)
      ? (s.agreed_slot_ids as string[])
      : [],
    counterOfferNote: s.note ? String(s.note) : undefined,
    status: (s.status as SwapStatus) ?? SwapStatus.PENDING,
    expiresAt: new Date(Date.parse(String(s.created_at)) + 48 * 3600_000).toISOString(),
    createdAt: String(s.created_at),
    resolvedAt: s.resolved_at ? String(s.resolved_at) : null,
  };
}

export function mapMultiWaySwapRow(s: DbRow): MultiWaySwapRequest {
  const acceptedUsers = new Set(
    Array.isArray(s.accepted_user_ids) ? (s.accepted_user_ids as string[]) : []
  );
  const acceptedSlots = new Set(
    Array.isArray(s.accepted_slot_ids) ? (s.accepted_slot_ids as string[]) : []
  );
  const rawLegs = Array.isArray(s.legs) ? (s.legs as DbRow[]) : [];
  const statusMap: Record<string, SwapStatus> = {
    PENDING: SwapStatus.PENDING,
    EXECUTED: SwapStatus.ACCEPTED,
    REJECTED: SwapStatus.DECLINED,
    CANCELLED: SwapStatus.CANCELLED,
  };
  return {
    id: String(s.id),
    roomId: String(s.room_id),
    cycleId: String(s.cycle_id),
    initiatorUserId: String(s.initiator_user_id),
    legs: rawLegs.map((l) => ({
      userId: String(l.userId),
      slotId: l.slotId ? String(l.slotId) : null,
      fromPeriod: Number(l.fromPeriod ?? l.fromRound),
      toPeriod: Number(l.toPeriod ?? l.toRound),
      accepted: l.slotId
        ? acceptedSlots.has(String(l.slotId))
        : acceptedUsers.has(String(l.userId)),
    })),
    requiredSlotIds: Array.isArray(s.required_slot_ids)
      ? (s.required_slot_ids as string[])
      : [],
    acceptedSlotIds: Array.isArray(s.accepted_slot_ids)
      ? (s.accepted_slot_ids as string[])
      : [],
    status: statusMap[String(s.status)] ?? SwapStatus.PENDING,
    createdAt: String(s.created_at),
    resolvedAt: s.executed_at ? String(s.executed_at) : null,
  };
}

export function mapFlexRow(f: DbRow): PayoutSharingAgreement {
  return {
    id: String(f.id),
    roomId: String(f.room_id),
    cycleId: String(f.cycle_id),
    cycleNumber: 1,
    agreementType:
      f.mode === "RECIPROCAL_SWAP_SPLIT" ? "RECIPROCAL" : "ONE_SIDED",
    requesterUserId: String(f.proposer_user_id),
    requesterSlotId: f.proposer_slot_id ? String(f.proposer_slot_id) : null,
    requesterPeriodIndex: Number(f.proposer_round),
    targetUserId: String(f.partner_user_id),
    targetSlotId: f.partner_slot_id ? String(f.partner_slot_id) : null,
    targetPeriodIndex: Number(f.partner_round ?? f.proposer_round),
    requestedPercentOfTarget: Number(f.proposer_round_share_pct),
    reciprocalPercentOfRequester: f.partner_round_share_pct
      ? Number(f.partner_round_share_pct)
      : 0,
    effectiveTargetDate: String(f.created_at),
    effectiveRequesterDate: String(f.created_at),
    status: (f.status as FlexStatus) ?? FlexStatus.PENDING,
    requesterAcceptedAt: String(f.created_at),
    targetAcceptedAt: f.accepted_at ? String(f.accepted_at) : null,
    counterOfferNote: Array.isArray(f.counter_history) && f.counter_history.length > 0
      ? String((f.counter_history[f.counter_history.length - 1] as DbRow)?.note ?? "")
      : undefined,
    expiresAt: new Date(Date.parse(String(f.created_at)) + 72 * 3600_000).toISOString(),
    createdAt: String(f.created_at),
  };
}

export function mapDeferralRow(d: DbRow): PayoutDeferral {
  const statusMap: Record<string, DeferralStatus> = {
    OPEN_FOR_VOLUNTEERS: DeferralStatus.OPEN,
    VOLUNTEER_ACCEPTED: DeferralStatus.ACCEPTED,
    RETAINED_BY_ORIGINAL: DeferralStatus.DECLINED,
    CANCELLED: DeferralStatus.CANCELLED,
  };
  return {
    id: String(d.id),
    roomId: String(d.room_id),
    cycleId: String(d.cycle_id),
    deferringUserId: String(d.requester_user_id),
    requesterSlotId: d.requester_slot_id ? String(d.requester_slot_id) : null,
    originalPeriodIndex: Number(d.current_round),
    preferredLaterPeriodIndex: d.preferred_target_round
      ? Number(d.preferred_target_round)
      : null,
    volunteerUserId: d.volunteer_user_id ? String(d.volunteer_user_id) : null,
    volunteerSlotId: d.volunteer_slot_id ? String(d.volunteer_slot_id) : null,
    volunteerOriginalPeriodIndex: d.volunteer_round
      ? Number(d.volunteer_round)
      : null,
    note: String(d.reason ?? ""),
    status: statusMap[String(d.status)] ?? DeferralStatus.OPEN,
    createdAt: String(d.created_at),
    resolvedAt: d.resolved_at ? String(d.resolved_at) : null,
  };
}

export function mapRescueRow(r: DbRow): RescueSeatTransfer {
  const statusMap: Record<string, RescueSeatStatus> = {
    OPEN: RescueSeatStatus.OPEN,
    PROPOSED: RescueSeatStatus.PROPOSED,
    BOTH_ACCEPTED: RescueSeatStatus.PROPOSED,
    COMPLETED: RescueSeatStatus.COMPLETED,
    CANCELLED: RescueSeatStatus.CANCELLED,
    OPS_RESTRUCTURED: RescueSeatStatus.RESTRUCTURED,
  };
  return {
    id: String(r.id),
    roomId: String(r.room_id),
    cycleId: String(r.cycle_id),
    slotId: r.slot_id ? String(r.slot_id) : null,
    outgoingUserId: String(r.outgoing_user_id),
    payoutPosition: Number(r.current_turn),
    paidContributionsCoins: Number(r.contributions_paid_so_far_trc),
    remainingContributionsCoins: Number(r.future_contributions_remaining_trc),
    futureGrossPayoutCoins: Number(r.payout_entitlement_trc),
    futureNetPayoutCoins: Math.round(Number(r.payout_entitlement_trc) * 0.97),
    proposedSettlementCoins: Number(r.asked_settlement_trc),
    incomingUserId: r.proposed_to_user_id ? String(r.proposed_to_user_id) : null,
    outgoingAcceptedAt: String(r.created_at),
    incomingAcceptedAt: r.incoming_accepted ? String(r.completed_at ?? r.created_at) : null,
    status: statusMap[String(r.status)] ?? RescueSeatStatus.OPEN,
    options: [],
    createdAt: String(r.created_at),
    completedAt: r.completed_at ? String(r.completed_at) : null,
  };
}

export function mapRestrictionRow(r: DbRow): AjoRestriction {
  const level =
    r.level === "RED"
      ? RestrictionSeverity.RED
      : r.level === "YELLOW"
        ? RestrictionSeverity.YELLOW
        : RestrictionSeverity.NONE;
  return {
    id: String(r.id),
    userId: String(r.user_id),
    severity: level,
    reasonCode:
      (r.reason_code as AjoRestriction["reasonCode"]) ??
      (level === RestrictionSeverity.RED
        ? "POST_PAYOUT_UNRESOLVED_DEFAULT"
        : "PRE_PAYOUT_INCOMPLETE"),
    label:
      level === RestrictionSeverity.RED
        ? "Active Red Marker — Unresolved Ajo Default"
        : "Active Yellow Marker — Contribution Ceiling",
    description: String(r.reason),
    previousCommitmentCoins: Number(r.previous_commitment_trc ?? 0),
    maxAllowedContributionCoins:
      r.max_allowed_contribution_trc != null
        ? Number(r.max_allowed_contribution_trc)
        : null,
    unresolvedAmountCoins: Math.max(
      0,
      Number(r.amount_owed_trc ?? 0) - Number(r.amount_recovered_trc ?? 0)
    ),
    roomId: String(r.room_id ?? ""),
    cycleNumber: Number(r.cycle_number ?? 1),
    active: r.status === "ACTIVE" || r.status === "APPEAL_PENDING",
    visibleOnTrcAndDatingProfile: Boolean(r.visible_on_trc_and_dating ?? true),
    createdAt: String(r.created_at),
    resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
  };
}

export function mapAppealRow(a: DbRow): RestrictionAppeal {
  return {
    id: String(a.id),
    restrictionId: String(a.restriction_id),
    userId: String(a.user_id),
    statement: String(a.statement),
    evidenceSummary: String(a.evidence_note ?? ""),
    status: (a.status as AppealStatus) ?? AppealStatus.PENDING,
    reviewedByOpsUserId: a.reviewer_user_id ? String(a.reviewer_user_id) : null,
    resolutionNotes: a.resolution_note ? String(a.resolution_note) : null,
    createdAt: String(a.created_at),
    resolvedAt: a.reviewed_at ? String(a.reviewed_at) : null,
  };
}

export function mapChatMessageRow(m: DbRow): RoomChatMessage {
  return {
    id: String(m.id),
    chatRoomId: `room-${m.room_id}-cycle-${m.cycle_number}`,
    roomId: String(m.room_id),
    cycleId: String(m.cycle_id),
    cycleNumber: Number(m.cycle_number),
    senderUserId: m.sender_user_id ? String(m.sender_user_id) : null,
    senderDisplayName: m.sender_display_name
      ? String(m.sender_display_name)
      : undefined,
    messageType:
      m.message_type === "SYSTEM_EVENT" ? "SYSTEM_GENERAL" : "USER",
    body: String(m.body),
    replyToMessageId: null,
    reactions:
      m.reactions && typeof m.reactions === "object"
        ? (m.reactions as Record<string, string[]>)
        : {},
    readByUserIds: [],
    createdAt: String(m.created_at),
  };
}

export function mapOpsAuditRow(a: DbRow): OpsAuditRecord {
  return {
    id: String(a.id),
    actorUserId: String(a.actor_user_id ?? "system"),
    action: String(a.action),
    targetType: a.target_type as OpsAuditRecord["targetType"],
    targetId: String(a.target_id),
    justification: String(a.reason),
    metadata:
      a.metadata && typeof a.metadata === "object"
        ? (a.metadata as Record<string, unknown>)
        : {},
    createdAt: String(a.created_at),
  };
}
