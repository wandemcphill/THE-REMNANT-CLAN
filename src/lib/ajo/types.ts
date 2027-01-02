/**
 * TRC AJO / ISUSU — Native TRC Domain Types & Data Structures
 *
 * All monetary amounts are denominated strictly in TRC Coin (ledger-backed
 * units matching TRC's Ordinary wallet). Never hardcode a fiat exchange rate.
 */

export enum ContributionFrequency {
  DAILY = "DAILY",
  WEEKLY = "WEEKLY",
  BIWEEKLY = "BIWEEKLY",
  MONTHLY = "MONTHLY",
  CUSTOM = "CUSTOM",
}

export enum RoomMaturityLevel {
  NEW = "NEW",
  ESTABLISHED = "ESTABLISHED",
  PROVEN = "PROVEN",
  TRUSTED = "TRUSTED",
  LONGSTANDING = "LONGSTANDING",
}

export enum RoomRecruitmentStatus {
  RECRUITING = "RECRUITING",
  LOCKED_ACTIVE = "LOCKED_ACTIVE",
  COMPLETED_RENEWAL = "COMPLETED_RENEWAL",
  RESTRUCTURING = "RESTRUCTURING",
  CANCELLED = "CANCELLED",
}

export enum ContributionStatus {
  RESERVED = "RESERVED",
  PENDING = "PENDING",
  PAID = "PAID",
  OVERDUE = "OVERDUE",
  FAILED = "FAILED",
  REFUNDED = "REFUNDED",
  CANCELLED = "CANCELLED",
}

export enum PayoutStatus {
  SCHEDULED = "SCHEDULED",
  HOLD_UNDERFUNDED = "HOLD_UNDERFUNDED",
  AVAILABLE = "AVAILABLE",
  RELEASED = "RELEASED",
}

export enum RestrictionSeverity {
  NONE = "NONE",
  YELLOW = "YELLOW",
  RED = "RED",
}

export enum VerificationSource {
  NONE = "NONE",
  TRC_DATING = "TRC_DATING",
  TRC_ADMIN = "TRC_ADMIN",
  AJO_LIVENESS = "AJO_LIVENESS",
  BVN_NIN_ATTESTED = "BVN_NIN_ATTESTED",
}

export enum SwapStatus {
  PENDING = "PENDING",
  COUNTERED = "COUNTERED",
  ACCEPTED = "ACCEPTED",
  DECLINED = "DECLINED",
  EXPIRED = "EXPIRED",
  CANCELLED = "CANCELLED",
}

export enum FlexStatus {
  PENDING = "PENDING",
  COUNTERED = "COUNTERED",
  ACCEPTED = "ACCEPTED",
  DECLINED = "DECLINED",
  EXPIRED = "EXPIRED",
  SETTLED = "SETTLED",
}

export enum DeferralStatus {
  OPEN = "OPEN",
  OFFERED = "OFFERED",
  ACCEPTED = "ACCEPTED",
  DECLINED = "DECLINED",
  EXPIRED = "EXPIRED",
  CANCELLED = "CANCELLED",
}

export enum RescueSeatStatus {
  OPEN = "OPEN",
  PROPOSED = "PROPOSED",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
  RESTRUCTURED = "RESTRUCTURED",
}

export enum RenewalDecisionType {
  CONTINUE_SAME = "CONTINUE_SAME",
  UPGRADE_HIGHER_CONTRIBUTION = "UPGRADE_HIGHER_CONTRIBUTION",
  LEAVE_AFTER_CYCLE = "LEAVE_AFTER_CYCLE",
}

export enum AppealStatus {
  PENDING = "PENDING",
  UNDER_REVIEW = "UNDER_REVIEW",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}

export enum NotificationCategory {
  ROOM_LIFECYCLE = "ROOM_LIFECYCLE",
  CONTRIBUTIONS = "CONTRIBUTIONS",
  PAYOUTS = "PAYOUTS",
  SWAPS_AND_FLEX = "SWAPS_AND_FLEX",
  DEFERRALS = "DEFERRALS",
  RESCUE_SEAT = "RESCUE_SEAT",
  RENEWAL = "RENEWAL",
  TRUST_AND_RESTRICTIONS = "TRUST_AND_RESTRICTIONS",
  APPEALS = "APPEALS",
}

export type AjoRole = "MEMBER" | "OPS_AUDITOR";

export interface UserVerificationReference {
  userId: string;
  verified: boolean;
  status: "UNVERIFIED" | "PENDING" | "VERIFIED" | "REJECTED";
  source: VerificationSource;
  verifiedAt: string | null;
  expiresAt?: string | null;
  livenessChecked: boolean;
  voluntaryIdAttested: boolean;
  reusedFromTrc: boolean;
  opaqueProviderRef?: string | null;
}

export interface CompletedContributionRecord {
  roomId: string;
  roomName: string;
  cycleNumber: number;
  contributionAmountCoins: number;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  completedAt: string;
  cleanCompletion: boolean;
}

export interface UserReputation {
  userId: string;
  greenAjoStars: number;
  completedCyclesCount: number;
  completedCommitmentsCount: number;
  highestCompletedAmountCoins: number;
  highestCompletedFrequency: ContributionFrequency | null;
  highestCompletedCustomDays?: number;
  missedContributionsCount: number;
  defaultsCount: number;
  resolvedDefaultsCount: number;
  unresolvedObligationsCoins: number;
  payoutsReceivedCount: number;
  swapsCompletedCount: number;
  flexAgreementsCompletedCount: number;
  trustScore: number;
  completedHistory: CompletedContributionRecord[];
}

export interface AjoRestriction {
  id: string;
  userId: string;
  severity: RestrictionSeverity;
  reasonCode:
    | "PRE_PAYOUT_INCOMPLETE"
    | "POST_PAYOUT_UNRESOLVED_DEFAULT"
    | "OPS_RESTRICTION";
  label: string;
  description: string;
  previousCommitmentCoins: number;
  maxAllowedContributionCoins: number | null;
  unresolvedAmountCoins: number;
  roomId: string;
  cycleNumber: number;
  active: boolean;
  visibleOnTrcAndDatingProfile: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: AjoRole;
  trcClanRole?: string;
  bio: string;
  locationLabel: string;
  joinedTrcAt: string;
  verification: UserVerificationReference;
  reputation: UserReputation;
  activeRestrictions: AjoRestriction[];
}

export interface RoomReputation {
  roomId: string;
  maturityLevel: RoomMaturityLevel;
  completedCycles: number;
  cleanCompletedCycles: number;
  totalSettledPayoutPositions: number;
  successfulFinancialSettlements: number;
  defaultIncidents: number;
  rescueSeatReplacements: number;
  restructuringEvents: number;
  returningMembersCount: number;
  hasUnresolvedObligations: boolean;
}

export interface RoomTemplate {
  id: string;
  name: string;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  defaultParticipants: number;
  defaultContributionCoins: number;
  description: string;
}

export interface AjoRoom {
  id: string; // Permanent UUID in Postgres / opaque ID
  roomCode: string; // Permanent human-shareable identity code, e.g., TRC-AJO-4821
  slug: string; // Permanent shareable URL path segment (/ajo/rooms/<slugOrId>)
  name: string;
  description: string;
  category: string;
  visualAccent: string;
  createdByUserId: string;
  foundingMemberIds: string[];
  parentRoomId?: string;
  contributionAmountCoins: number;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  maxParticipants: number;
  currentCycleNumber: number;
  recruitmentStatus: RoomRecruitmentStatus;
  proposedStartDate: string;
  contributionDueDayLabel: string;
  gracePeriodHours: number;
  reputation: RoomReputation;
  createdAt: string;
}

export interface AllocationAuditRecord {
  cycleId: string;
  roomId: string;
  cycleNumber: number;
  precommitmentHash: string;
  precommitmentCreatedAt: string;
  allocatedAt: string;
  entropySource: string;
  clientEntropy: string;
  algorithm: string;
  commitmentHash: string;
  resultingOrderUserIds: string[];
}

export interface AjoCycle {
  id: string;
  roomId: string;
  cycleNumber: number;
  contributionAmountCoins: number;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  participantCount: number;
  grossPoolCoins: number;
  serviceFeeRate: number; // Strictly 0.03 (3%)
  serviceFeeCoins: number;
  netPayoutCoins: number;
  status: RoomRecruitmentStatus;
  startDate: string;
  currentPeriodIndex: number;
  lockedAt: string | null;
  completedAt: string | null;
  precommitmentHash: string | null;
  precommitmentCreatedAt: string | null;
  allocationAudit: AllocationAuditRecord | null;
  chatRoomId: string;
}

export interface AjoMembership {
  id: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  userId: string;
  payoutPosition: number | null;
  payoutReceived: boolean;
  joinedAt: string;
  isReturningMember: boolean;
  recurringDebitAuthorized: boolean;
  recurringAuthorizedAt: string | null;
  status: "RESERVED" | "ACTIVE" | "COMPLETED" | "REPLACED_OUT" | "DEFAULTED";
}

export interface AjoReservation {
  id: string;
  roomId: string;
  cycleId: string;
  userId: string;
  slotId?: string | null;
  amountCoins: number;
  status: "RESERVED" | "CONFIRMED" | "CANCELLED" | "REFUNDED";
  idempotencyKey: string;
  ledgerTxnId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContributionObligation {
  id: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  periodIndex: number;
  userId: string;
  slotId?: string | null;
  amountCoins: number;
  dueDate: string;
  graceDeadline: string;
  status: ContributionStatus;
  attemptCount: number;
  idempotencyKey: string;
  paidAt: string | null;
  ledgerTransactionId: string | null;
  failureReason: string | null;
}

export interface PayoutShareAllocation {
  recipientUserId: string;
  slotId?: string | null;
  percentage: number;
  amountCoins: number;
  sourceAgreementId?: string;
}

export interface PayoutScheduleSlot {
  id: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  periodIndex: number;
  dueDate: string;
  originalUserId: string;
  currentRecipientUserId: string;
  grossPoolCoins: number;
  serviceFeeCoins: number;
  netDistributableCoins: number;
  collectedAmountCoins: number;
  status: PayoutStatus;
  releasedAt: string | null;
  activeSwapId: string | null;
  activeFlexAgreementIds: string[];
  shareAllocations: PayoutShareAllocation[];
  ledgerTransactionId: string | null;
}

export interface AjoPayoutEntitlement {
  id: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  slotId: string;
  originalTurn: number;
  effectiveTurn: number;
  originalOwnerUserId: string;
  recipientUserId: string;
  dueLocalDate: string;
  dueAt: string;
  timezone: "Africa/Lagos";
  grossAmountCoins: number;
  feeRate: number;
  feeAmountCoins: number;
  netAmountCoins: number;
  status: "SCHEDULED" | "HOLD_UNDERFUNDED" | "READY" | "RELEASED" | "CANCELLED";
  idempotencyKey: string;
  releaseBatchId: string | null;
  releaseLedgerRef: string | null;
  releaseLedgerTxnId: string | null;
  releasedAt: string | null;
  lateRecovery: boolean;
  lateRecoveryReason: string | null;
  shareAllocations: Array<{
    recipientUserId: string;
    amountTrc: number;
    reason?: string;
    offerId?: string;
  }>;
}

export interface AjoPayoutReleaseBatch {
  id: string;
  cycleId: string;
  dueLocalDate: string;
  timezone: "Africa/Lagos";
  windowOpensAt: string;
  windowClosesAt: string;
  status: "PENDING" | "PROCESSING" | "RELEASED" | "FAILED" | "MISSED_WINDOW" | "CANCELLED";
  idempotencyKey: string;
  claimedAt: string | null;
  completedAt: string | null;
  missedWindowAt: string | null;
  lateRecovery: boolean;
  lastError: string | null;
}

export interface AjoSlotOverlayEvent {
  id: string;
  roomId: string;
  cycleId: string;
  eventType: "TURN_SWAP" | "MULTIWAY_SWAP" | "PAYOUT_SHARE" | "DEFERRAL" | "RESCUE_TRANSFER";
  createdByUserId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AjoAccountSlotTotals {
  ownedSlotCount: number;
  totalContributionPerRoundCoins: number;
  totalPaidCoins: number;
  totalRemainingObligationsCoins: number;
  totalExpectedNetPayoutCoins: number;
  totalReleasedNetPayoutCoins: number;
}

export interface TurnSwapRequest {
  id: string;
  roomId: string;
  cycleId: string;
  requesterUserId: string;
  requesterSlotId?: string | null;
  requesterOriginalPeriod: number;
  targetUserId: string;
  targetSlotId?: string | null;
  targetOriginalPeriod: number;
  proposedRequesterNewPeriod: number;
  proposedTargetNewPeriod: number;
  incentiveCoins?: number;
  agreedByUserIds: string[];
  agreedSlotIds?: string[];
  counterOfferNote?: string;
  status: SwapStatus;
  expiresAt: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PayoutSharingAgreement {
  id: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  agreementType: "RECIPROCAL" | "ONE_SIDED";
  requesterUserId: string;
  requesterSlotId?: string | null;
  requesterPeriodIndex: number;
  targetUserId: string;
  targetSlotId?: string | null;
  targetPeriodIndex: number;
  requestedPercentOfTarget: number;
  reciprocalPercentOfRequester: number;
  effectiveTargetDate: string;
  effectiveRequesterDate: string;
  status: FlexStatus;
  requesterAcceptedAt: string;
  targetAcceptedAt: string | null;
  counterOfferNote?: string;
  counterProposedByUserId?: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface MultiWaySwapLeg {
  userId: string;
  slotId?: string | null;
  fromPeriod: number;
  toPeriod: number;
  accepted: boolean;
}

export interface MultiWaySwapRequest {
  id: string;
  roomId: string;
  cycleId: string;
  initiatorUserId: string;
  legs: MultiWaySwapLeg[];
  requiredSlotIds?: string[];
  acceptedSlotIds?: string[];
  status: SwapStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface PayoutDeferral {
  id: string;
  roomId: string;
  cycleId: string;
  deferringUserId: string;
  requesterSlotId?: string | null;
  originalPeriodIndex: number;
  preferredLaterPeriodIndex: number | null;
  volunteerUserId: string | null;
  volunteerSlotId?: string | null;
  volunteerOriginalPeriodIndex: number | null;
  note: string;
  status: DeferralStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface RescueSeatOption {
  id: string;
  label: string;
  settlementToOutgoingCoins: number;
  incomingRemainingContributionsCoins: number;
  incomingTotalCostCoins: number;
  incomingExpectedNetPayoutCoins: number;
  incomingNetGainOrDeltaCoins: number;
  outgoingNetRecoveryCoins: number;
  description: string;
}

export interface RescueSeatTransfer {
  id: string;
  roomId: string;
  cycleId: string;
  slotId?: string | null;
  outgoingUserId: string;
  payoutPosition: number;
  paidContributionsCoins: number;
  remainingContributionsCoins: number;
  futureGrossPayoutCoins: number;
  futureNetPayoutCoins: number;
  proposedSettlementCoins: number;
  incomingUserId: string | null;
  outgoingAcceptedAt: string;
  incomingAcceptedAt: string | null;
  status: RescueSeatStatus;
  options: RescueSeatOption[];
  createdAt: string;
  completedAt: string | null;
}

export interface RoomRenewalMemberChoice {
  userId: string;
  decision: RenewalDecisionType;
  proposedAmountCoins?: number;
  decidedAt: string;
}

export interface RoomRenewalState {
  roomId: string;
  completedCycleNumber: number;
  proposedUpgradeAmountCoins: number | null;
  proposedByUserId: string | null;
  memberChoices: RoomRenewalMemberChoice[];
  agreedNextAmountCoins: number;
  sisterRoomIds: string[];
  launchedNextCycle: boolean;
}

export interface RoomChatMessage {
  id: string;
  chatRoomId: string;
  roomId: string;
  cycleId: string;
  cycleNumber: number;
  senderUserId: string | null;
  senderDisplayName?: string;
  messageType:
    | "USER"
    | "SYSTEM_CONTRIBUTION"
    | "SYSTEM_SWAP"
    | "SYSTEM_PAYOUT"
    | "SYSTEM_GENERAL"
    | "INTRO";
  body: string;
  replyToMessageId: string | null;
  reactions: Record<string, string[]>;
  readByUserIds: string[];
  createdAt: string;
}

export interface AjoNotification {
  id: string;
  userId: string;
  roomId: string | null;
  cycleNumber?: number | null;
  category: NotificationCategory;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  userId: string;
  contributions: boolean;
  payouts: boolean;
  swapsAndFlex: boolean;
  roomActivity: boolean;
  trustAndAppeals: boolean;
}

export type LedgerAccountType =
  | "USER_WALLET"
  | "ROOM_RESERVATION_ESCROW"
  | "ROOM_CYCLE_POOL"
  | "TRC_FEE_REVENUE"
  | "RESCUE_SETTLEMENT_CLEARING";

export interface DoubleEntryLeg {
  accountId: string;
  accountType: LedgerAccountType;
  direction: "DEBIT" | "CREDIT";
  amountCoins: number;
}

export interface AjoLedgerTransaction {
  id: string;
  idempotencyKey: string;
  roomId: string | null;
  cycleNumber: number | null;
  transactionType:
    | "RESERVATION_HOLD"
    | "RESERVATION_RELEASE"
    | "ROOM_LOCK_CONFIRMATION"
    | "SCHEDULED_CONTRIBUTION"
    | "PAYOUT_DISBURSEMENT"
    | "TRC_SERVICE_FEE"
    | "RESCUE_SEAT_SETTLEMENT"
    | "AUTHORIZED_REFUND"
    | "OPS_CORRECTION";
  description: string;
  entries: DoubleEntryLeg[];
  createdAt: string;
  adapterSource: "TRC_PRODUCTION_LEDGER" | "ISOLATED_TEST_LEDGER";
}

export interface FinancialReconciliationReport {
  checkedAt: string;
  totalTransactions: number;
  totalDebitsCoins: number;
  totalCreditsCoins: number;
  isBalanced: boolean;
  discrepancyCoins: number;
  totalActivePoolCoins: number;
  totalReservedCoins: number;
  totalTrcFeeCollectedCoins: number;
  underfundedSlotsCount: number;
  adapterMode: "production_trc" | "isolated_test";
}

export interface EligibilityEvaluation {
  eligible: boolean;
  roomId: string;
  userId: string;
  requiredCompletedCycles: number;
  userCompletedCycles: number;
  qualifiedViaHigherValueException: boolean;
  normalizedTargetMonthlyCoins: number;
  normalizedUserHighestMonthlyCoins: number;
  reasons: string[];
  blockingCode:
    | null
    | "UNVERIFIED"
    | "RED_RESTRICTION"
    | "YELLOW_CEILING_EXCEEDED"
    | "INSUFFICIENT_CYCLE_HISTORY"
    | "ALREADY_MEMBER"
    | "ROOM_FULL"
    | "ROOM_NOT_RECRUITING"
    | "INSUFFICIENT_BALANCE";
}

export interface RestrictionAppeal {
  id: string;
  restrictionId: string;
  userId: string;
  statement: string;
  evidenceSummary: string;
  status: AppealStatus;
  reviewedByOpsUserId: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface OpsAuditRecord {
  id: string;
  actorUserId: string;
  action: string;
  targetType: "ROOM" | "USER" | "APPEAL" | "LEDGER" | "TRANSACTION";
  targetId: string;
  justification: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface WalletAccountSummary {
  userId: string;
  availableCoins: number;
  reservedCoins: number;
  liveFinancialsEnabled: boolean;
  adapterMode: "production_trc" | "isolated_test";
  valuationNotice: string;
}

export interface RescueSeatMarketplaceItem {
  seat: RescueSeatTransfer;
  roomName: string;
  roomId: string;
  frequency: ContributionFrequency;
  customIntervalDays?: number;
  contributionAmountCoins: number;
  outgoingMemberName: string;
  viewerEligible: boolean;
  viewerIneligibilityReason: string | null;
}

export interface OpsRoomRiskItem {
  roomId: string;
  roomName: string;
  cycleNumber: number;
  status: RoomRecruitmentStatus;
  currentPeriodIndex: number;
  maxParticipants: number;
  overdueObligationsCount: number;
  overdueAmountCoins: number;
  underfundedHoldCount: number;
  openRescueSeatsCount: number;
  riskLevel: "HEALTHY" | "WATCH" | "CRITICAL";
}

export interface PublicRoomPreview {
  room: AjoRoom;
  occupiedSlots: number;
  openSlots: number;
  grossPoolCoins: number;
  serviceFeeCoins: number;
  netPayoutCoins: number;
  precommitmentHash: string | null;
  shareUrlPath: string;
}

export interface RoomDetailView {
  room: AjoRoom;
  cycle: AjoCycle;
  occupiedSlots: number;
  openSlots: number;
  shareUrlPath: string;
  isViewerAuthenticated: boolean;
  isViewerMember: boolean;
  viewerEligibility: EligibilityEvaluation | null;
  members: Array<{
    membership: AjoMembership;
    profile: PublicUserProfile;
  }>;
  viewerReservations?: AjoReservation[];
  payoutSchedule: PayoutScheduleSlot[];
  payoutEntitlements?: AjoPayoutEntitlement[];
  slotOverlays?: AjoSlotOverlayEvent[];
  accountTotals?: AjoAccountSlotTotals;
  obligations: ContributionObligation[];
  swaps: TurnSwapRequest[];
  multiWaySwaps: MultiWaySwapRequest[];
  flexAgreements: PayoutSharingAgreement[];
  deferrals: PayoutDeferral[];
  rescueSeats: RescueSeatTransfer[];
  renewal: RoomRenewalState | null;
  sisterRooms: AjoRoom[];
  chatMessages: RoomChatMessage[];
  pastCycleNumbers: number[];
}

export interface AjoWorkerRunSummary {
  id: string;
  sweepKind?: "COLLECTION" | "PAYOUT_RELEASE";
  triggerSource: string;
  startedAt: string;
  completedAt: string;
  dueChecked: number;
  collectedCount: number;
  failedCount: number;
  defaultedCount: number;
  payoutsMarkedReady: number;
  batchesClaimed?: number;
  entitlementsReleased?: number;
  missedWindowsDetected?: number;
  liveFinancialsEnabled: boolean;
  errors: Array<{ obligationId: string; reason: string }>;
}

export interface AjoPayoutSweepSummary {
  id: string;
  sweepKind: "PAYOUT_RELEASE";
  triggerSource: string;
  startedAt: string;
  completedAt: string;
  leaseBusy: boolean;
  batchesClaimed: number;
  entitlementsReleased: number;
  entitlementsReplayed: number;
  missedWindowsDetected: number;
  liveFinancialsEnabled: boolean;
  errors: Array<{ entitlementId: string; slotId?: string; reason: string }>;
}
