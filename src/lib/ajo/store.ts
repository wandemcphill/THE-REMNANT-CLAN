import type {
  AjoCycle,
  AjoMembership,
  AjoPayoutEntitlement,
  AjoPayoutReleaseBatch,
  AjoReservation,
  AjoRestriction,
  AjoRoom,
  AjoSlotOverlayEvent,
  AjoWorkerRunSummary,
  ContributionFrequency,
  ContributionObligation,
  MultiWaySwapRequest,
  OpsAuditRecord,
  PayoutDeferral,
  PayoutScheduleSlot,
  PayoutSharingAgreement,
  PublicUserProfile,
  RescueSeatTransfer,
  RestrictionAppeal,
  RoomChatMessage,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  RoomRenewalState,
  TurnSwapRequest,
} from "./types";

export interface CreateRoomStoreInput {
  roomCode: string;
  name: string;
  description: string;
  category: string;
  visualAccent: string;
  contributionDueDayLabel: string;
  createdByUserId: string;
  parentRoomId?: string;
  contributionAmountCoins: number;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  maxParticipants: number;
  gracePeriodHours: number;
  isPublic?: boolean;
  tags?: string[];
}

export interface AtomicJoinResult {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  reservationId?: string;
  slotId?: string | null;
  cycleId?: string;
  ledgerTxnId?: string | null;
  locked?: boolean;
  seatsFilled?: number;
  targetMemberCount?: number;
  orderedSlotIds?: string[];
  orderedUserIds?: string[];
  unverifiedUserIds?: string[];
}

export interface AtomicCancelResult {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  reservationId?: string;
  slotId?: string | null;
  releasedCoins?: number;
  ledgerTxnId?: string | null;
}

export interface AtomicCollectResult {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  slotId?: string | null;
  status?: string;
  defaultLevel?: "YELLOW" | "RED" | null;
  reason?: string;
  ledgerTxnId?: string | null;
  roundFullyFunded?: boolean;
}

export interface AtomicReleasePayoutResult {
  ok: boolean;
  code?: string;
  replayed?: boolean;
  entitlementId?: string;
  slotId?: string | null;
  grossPoolCoins?: number;
  feeCoins?: number;
  netPoolCoins?: number;
  unpaidCount?: number;
  ledgerTxnId?: string | null;
  lateRecovery?: boolean;
  cycleCompleted?: boolean;
}

export interface AtomicPayoutSweepResult {
  ok: boolean;
  liveFinancialsEnabled: boolean;
  leaseBusy: boolean;
  batchesClaimed: number;
  entitlementsReleased: number;
  entitlementsReplayed: number;
  missedWindowsDetected: number;
  errors: Array<{ entitlementId: string; slotId?: string; reason: string }>;
}

export interface PublicTrustSummary {
  userId: string;
  completedCleanCycles: number;
  greenAjoStars: number;
  trustScore: number;
  activeRedDefaults: number;
}

/**
 * Persistence seam for TRC Ajo / Isusu.
 *
 * Production uses `SupabaseAjoStore` (PostgreSQL row locking via `trc_ajo_*` RPCs).
 * Unit/domain tests use an isolated test store.
 */
export interface IAjoStore {
  getPublicTrustSummaries(userIds: string[]): Promise<PublicTrustSummary[]>;
  getUserProfile(userId: string): Promise<PublicUserProfile | null>;
  getUserProfiles(userIds: string[]): Promise<PublicUserProfile[]>;

  listRooms(): Promise<AjoRoom[]>;
  listUserRooms(userId: string): Promise<AjoRoom[]>;
  getRoomByIdOrCode(idOrCode: string): Promise<AjoRoom | null>;
  listSisterRooms(roomId: string): Promise<AjoRoom[]>;

  getCurrentCycle(roomId: string): Promise<AjoCycle | null>;
  getCycle(roomId: string, cycleNumber: number): Promise<AjoCycle | null>;
  listCyclesForRoom(roomId: string): Promise<AjoCycle[]>;

  listMembers(cycleId: string): Promise<AjoMembership[]>;
  listReservations(cycleId: string): Promise<AjoReservation[]>;
  listPayoutSchedules(cycleId: string): Promise<PayoutScheduleSlot[]>;
  listPayoutEntitlements(cycleId: string): Promise<AjoPayoutEntitlement[]>;
  listPayoutReleaseBatches(cycleId?: string): Promise<AjoPayoutReleaseBatch[]>;
  listSlotOverlayEvents(cycleId: string): Promise<AjoSlotOverlayEvent[]>;
  listObligations(filter: {
    cycleId?: string;
    userId?: string;
    slotId?: string;
    dueOnly?: boolean;
    asOfIso?: string;
  }): Promise<ContributionObligation[]>;

  createRoomWithInitialCycle(
    input: CreateRoomStoreInput
  ): Promise<{ room: AjoRoom; cycle: AjoCycle }>;

  joinAndReserveSeatAtomic(params: {
    roomId: string;
    userId: string;
    recurringDebitAuthorized: boolean;
    idempotencyKey: string;
    clientEntropy?: string;
    nowIso?: string;
  }): Promise<AtomicJoinResult>;

  cancelReservationAtomic(params: {
    roomId: string;
    userId: string;
    reservationId?: string;
    slotId?: string;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicCancelResult>;

  collectObligationAtomic(params: {
    obligationId: string;
    idempotencyKey: string;
    requireConsent: boolean;
    nowIso?: string;
  }): Promise<AtomicCollectResult>;

  releasePayoutAtomic(params: {
    cycleId: string;
    periodIndex: number;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicReleasePayoutResult>;

  releasePayoutEntitlementAtomic(params: {
    entitlementId: string;
    batchId?: string;
    idempotencyKey?: string;
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicReleasePayoutResult>;

  sweepDuePayoutsAtomic(params?: {
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicPayoutSweepResult>;

  // Swaps & Flex & Deferrals
  listTurnSwaps(cycleId: string): Promise<TurnSwapRequest[]>;
  insertTurnSwap(swap: Omit<TurnSwapRequest, "id">): Promise<TurnSwapRequest>;
  updateTurnSwapStatus(
    swapId: string,
    patch: Partial<TurnSwapRequest>
  ): Promise<TurnSwapRequest | null>;
  executeTurnSwapAtomic(params: {
    offerId: string;
    actorUserId: string;
    consentSlotId?: string;
    nowIso?: string;
  }): Promise<{ ok: boolean; code?: string; executed?: boolean; awaitingOtherParty?: boolean }>;

  listMultiWaySwaps(cycleId: string): Promise<MultiWaySwapRequest[]>;
  insertMultiWaySwap(
    swap: Omit<MultiWaySwapRequest, "id">
  ): Promise<MultiWaySwapRequest>;
  executeMultiWaySwapAtomic(params: {
    swapId: string;
    actorUserId: string;
    consentSlotId?: string;
    nowIso?: string;
  }): Promise<{ ok: boolean; code?: string; executed?: boolean }>;
  rejectMultiWaySwap(swapId: string, nowIso: string): Promise<void>;

  listFlexOffers(cycleId: string): Promise<PayoutSharingAgreement[]>;
  insertFlexOffer(
    offer: Omit<PayoutSharingAgreement, "id">
  ): Promise<PayoutSharingAgreement>;
  updateFlexOffer(
    offerId: string,
    patch: Partial<PayoutSharingAgreement>
  ): Promise<PayoutSharingAgreement | null>;
  acceptFlexAtomic(params: {
    offerId: string;
    actorUserId: string;
    nowIso?: string;
  }): Promise<{ ok: boolean; code?: string; accepted?: boolean }>;

  listDeferrals(cycleId: string): Promise<PayoutDeferral[]>;
  insertDeferral(deferral: Omit<PayoutDeferral, "id">): Promise<PayoutDeferral>;
  updateDeferralStatus(
    deferralId: string,
    patch: Partial<PayoutDeferral>
  ): Promise<void>;
  acceptDeferralVolunteerAtomic(params: {
    deferralId: string;
    volunteerUserId?: string;
    volunteerSlotId?: string;
    directTargetTurn?: number;
    nowIso?: string;
  }): Promise<{ ok: boolean; code?: string; volunteerRound?: number }>;

  // Rescue Seat
  listRescueListings(filter?: {
    roomId?: string;
    cycleId?: string;
    status?: string;
  }): Promise<RescueSeatTransfer[]>;
  getRescueListing(id: string): Promise<RescueSeatTransfer | null>;
  insertRescueListing(
    listing: Omit<RescueSeatTransfer, "id">
  ): Promise<RescueSeatTransfer>;
  updateRescueListing(
    id: string,
    patch: Partial<RescueSeatTransfer>
  ): Promise<RescueSeatTransfer | null>;
  executeRescueTransferAtomic(params: {
    listingId: string;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<{ ok: boolean; code?: string; slotId?: string | null; ledgerTxnId?: string | null }>;

  // Renewals
  getRenewalState(
    roomId: string,
    fromCycleNumber: number
  ): Promise<RoomRenewalState | null>;
  upsertRenewalDecision(params: {
    roomId: string;
    fromCycleNumber: number;
    previousCycleId: string;
    proposedAmountCoins: number;
    proposedFrequency: ContributionFrequency;
    proposedCustomIntervalDays?: number;
    proposedMemberCount: number;
    userId: string;
    decision: "CONTINUE" | "OPT_OUT";
  }): Promise<RoomRenewalState>;
  launchRenewalAtomic(params: {
    roomId: string;
    fromCycleNumber: number;
    nowIso?: string;
  }): Promise<{
    ok: boolean;
    code?: string;
    newCycleId?: string;
    cycleNumber?: number;
    returningUserIds?: string[];
  }>;

  // Chat (cycle-isolated)
  listChatMessages(
    roomId: string,
    cycleNumber: number
  ): Promise<RoomChatMessage[]>;
  insertChatMessage(
    msg: Omit<RoomChatMessage, "id">
  ): Promise<RoomChatMessage>;
  toggleChatReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<RoomChatMessage | null>;

  // Restrictions, Appeals, Ops & Worker Audits
  listRestrictions(filter?: {
    userId?: string;
    activeOnly?: boolean;
  }): Promise<AjoRestriction[]>;
  createRestriction(
    restriction: Omit<AjoRestriction, "id">
  ): Promise<AjoRestriction>;
  updateRestriction(
    restrictionId: string,
    patch: Partial<AjoRestriction>
  ): Promise<AjoRestriction | null>;

  listAppeals(filter?: {
    userId?: string;
    status?: string;
  }): Promise<RestrictionAppeal[]>;
  insertAppeal(appeal: Omit<RestrictionAppeal, "id">): Promise<RestrictionAppeal>;
  updateAppeal(
    appealId: string,
    patch: Partial<RestrictionAppeal>
  ): Promise<RestrictionAppeal | null>;

  setRoomStatusAsOps(params: {
    roomId: string;
    cycleId: string;
    roomStatus: RoomRecruitmentStatus;
    tier?: RoomMaturityLevel;
  }): Promise<void>;

  insertOpsAuditLog(log: Omit<OpsAuditRecord, "id">): Promise<OpsAuditRecord>;
  listOpsAuditLogs(limit?: number): Promise<OpsAuditRecord[]>;

  recordWorkerRun(run: Omit<AjoWorkerRunSummary, "id">): Promise<AjoWorkerRunSummary>;
  listWorkerRuns(limit?: number): Promise<AjoWorkerRunSummary[]>;
}
