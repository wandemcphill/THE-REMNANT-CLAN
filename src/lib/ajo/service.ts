import { randomUUID } from "node:crypto";
import { assertAjoFeatureEnabled, assertAjoLiveFinancialsEnv } from "./config";
import { AjoDomainError } from "./errors";
import {
  calculatePoolBreakdown,
  calculateRescueSeatOptions,
  escapeCsvCell,
  reconcileLedger,
} from "./financial";
import {
  computeYellowRestrictionCeiling,
  detectSwapConflict,
  evaluateEntryQualification,
  verifyCycleRotationProof,
} from "./rules";
import type {
  IIdentityVerificationAdapter,
  INotificationAdapter,
  ITrcCoinLedgerAdapter,
} from "./adapters/types";
import type { IAjoStore, PublicTrustSummary } from "./store";
import {
  AppealStatus,
  ContributionFrequency,
  ContributionStatus,
  DeferralStatus,
  FlexStatus,
  NotificationCategory,
  PayoutStatus,
  RescueSeatStatus,
  RestrictionSeverity,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  SwapStatus,
  type AjoCycle,
  type AjoRestriction,
  type AjoRole,
  type AjoRoom,
  type EligibilityEvaluation,
  type FinancialReconciliationReport,
  type MultiWaySwapLeg,
  type MultiWaySwapRequest,
  type OpsAuditRecord,
  type OpsRoomRiskItem,
  type PayoutDeferral,
  type PayoutSharingAgreement,
  type PublicRoomPreview,
  type PublicUserProfile,
  type RescueSeatMarketplaceItem,
  type RescueSeatTransfer,
  type RestrictionAppeal,
  type RoomChatMessage,
  type RoomDetailView,
  type RoomRenewalState,
  type TurnSwapRequest,
} from "./types";

function computeCycleScheduleDates(
  startIso: string,
  periodIndex: number,
  frequency: ContributionFrequency,
  customDays?: number
): string {
  const d = new Date(startIso);
  const steps = Math.max(0, periodIndex - 1);
  if (frequency === ContributionFrequency.DAILY) {
    d.setUTCDate(d.getUTCDate() + steps);
  } else if (frequency === ContributionFrequency.WEEKLY) {
    d.setUTCDate(d.getUTCDate() + steps * 7);
  } else if (frequency === ContributionFrequency.BIWEEKLY) {
    d.setUTCDate(d.getUTCDate() + steps * 14);
  } else if (frequency === ContributionFrequency.MONTHLY) {
    d.setUTCMonth(d.getUTCMonth() + steps);
  } else {
    d.setUTCDate(d.getUTCDate() + steps * Math.max(1, customDays ?? 30));
  }
  return d.toISOString();
}

export interface AjoServiceOptions {
  /** Enforces `TRC_AJO_REAL_VALUE === "1"` in production/staging; only disabled when explicitly injected by isolated tests. */
  enforceRealValueFlag?: boolean;
}

/**
 * Core TRC Ajo / Isusu Domain & Application Service.
 *
 * Every mutation receives an already-authenticated server actor (`userId` + `role`),
 * delegates concurrency & ledger movements to atomic persistence + `ITrcCoinLedgerAdapter`,
 * notifies affected participants via TRC Notifications, and isolates chat per cycle.
 */
export class AjoService {
  readonly enforceRealValueFlag: boolean;

  constructor(
    readonly store: IAjoStore,
    readonly financialAdapter: ITrcCoinLedgerAdapter,
    readonly verificationAdapter: IIdentityVerificationAdapter,
    readonly notificationAdapter: INotificationAdapter,
    options?: AjoServiceOptions
  ) {
    this.enforceRealValueFlag = options?.enforceRealValueFlag ?? true;
  }

  private assertLiveFinancialsAllowed(): void {
    if (this.enforceRealValueFlag) {
      assertAjoFeatureEnabled();
      assertAjoLiveFinancialsEnv();
    }
  }

  async getPublicTrustSummaries(userIds: string[]): Promise<PublicTrustSummary[]> {
    return this.store.getPublicTrustSummaries(userIds);
  }

  async getPublicProfile(userId: string): Promise<PublicUserProfile | null> {
    return this.store.getUserProfile(userId);
  }

  async listPublicRoomPreviews(): Promise<PublicRoomPreview[]> {
    const rooms = await this.store.listRooms();
    const previews: PublicRoomPreview[] = [];

    for (const room of rooms) {
      const cycle = await this.store.getCurrentCycle(room.id);
      if (!cycle) continue;
      const members = await this.store.listMembers(cycle.id);
      const occupiedSlots = members.filter(
        (m) => m.status === "RESERVED" || m.status === "ACTIVE" || m.status === "COMPLETED"
      ).length;
      const breakdown = calculatePoolBreakdown(
        room.contributionAmountCoins,
        room.maxParticipants
      );
      previews.push({
        room,
        occupiedSlots,
        openSlots: Math.max(0, room.maxParticipants - occupiedSlots),
        grossPoolCoins: breakdown.grossPoolCoins,
        serviceFeeCoins: breakdown.serviceFeeCoins,
        netPayoutCoins: breakdown.netPayoutCoins,
        precommitmentHash: cycle.precommitmentHash,
        shareUrlPath: `/ajo/rooms/${room.id}`,
      });
    }
    return previews;
  }

  async getHomeDashboard(userId: string) {
    const [profile, wallet, allRooms, userRooms, notifications, prefs, restrictions, appeals] =
      await Promise.all([
        this.store.getUserProfile(userId),
        this.financialAdapter.getWalletSummary(userId),
        this.listPublicRoomPreviews(),
        this.store.listUserRooms(userId),
        this.notificationAdapter.listForUser(userId),
        this.notificationAdapter.getPreferences(userId),
        this.store.listRestrictions({ userId }),
        this.store.listAppeals({ userId }),
      ]);

    const myObligations = await this.store.listObligations({ userId });
    const openRescueSeats = await this.listRescueSeatMarketplace(userId);

    return {
      profile,
      wallet,
      myRooms: allRooms.filter((p) => userRooms.some((r) => r.id === p.room.id)),
      marketplaceRooms: allRooms,
      upcomingObligations: myObligations.filter(
        (o) => o.status === ContributionStatus.PENDING || o.status === ContributionStatus.OVERDUE
      ),
      notifications,
      preferences: prefs,
      restrictions,
      appeals,
      openRescueSeats,
    };
  }

  /**
   * Returns room detail cleanly scoped by viewer authentication and cycle membership:
   * - Unauthenticated visitors receive strictly sanitized public room preview (`members: []`, `obligations: []`, `chatMessages: []`, etc.)
   * - Authenticated non-members see public summary + own eligibility evaluation (`members` safe display badges only, zero financial obligations/chat!)
   * - Authenticated cycle members (or Ops auditors where permitted) receive full schedule, obligations (masked or own/cycle-level), swaps, flex, deferrals, and cycle-isolated chat!
   */
  async getRoomDetails(
    roomIdOrCode: string,
    viewerUserId?: string,
    cycleNumber?: number
  ): Promise<RoomDetailView> {
    const room = await this.store.getRoomByIdOrCode(roomIdOrCode);
    if (!room) {
      throw new AjoDomainError("ROOM_NOT_FOUND", "Ajo room not found.", 404);
    }

    const cycles = await this.store.listCyclesForRoom(room.id);
    const targetCycleNumber = cycleNumber ?? room.currentCycleNumber;
    const cycle =
      (await this.store.getCycle(room.id, targetCycleNumber)) ??
      (await this.store.getCurrentCycle(room.id));

    if (!cycle) {
      throw new AjoDomainError("CYCLE_NOT_FOUND", "Room cycle not found.", 404);
    }

    const allMembers = await this.store.listMembers(cycle.id);
    const activeMembers = allMembers.filter(
      (m) => m.status === "RESERVED" || m.status === "ACTIVE" || m.status === "COMPLETED"
    );
    const occupiedSlots = activeMembers.length;
    const openSlots = Math.max(0, room.maxParticipants - occupiedSlots);
    const sisterRooms = await this.store.listSisterRooms(room.id);

    if (!viewerUserId) {
      return {
        room,
        cycle: { ...cycle, allocationAudit: null },
        occupiedSlots,
        openSlots,
        shareUrlPath: `/ajo/rooms/${room.id}`,
        isViewerAuthenticated: false,
        isViewerMember: false,
        viewerEligibility: null,
        members: [],
        payoutSchedule: [],
        obligations: [],
        swaps: [],
        multiWaySwaps: [],
        flexAgreements: [],
        deferrals: [],
        rescueSeats: [],
        renewal: null,
        sisterRooms,
        chatMessages: [],
        pastCycleNumbers: cycles.map((c) => c.cycleNumber),
      };
    }

    const viewerProfile = await this.store.getUserProfile(viewerUserId);
    const isOps = viewerProfile?.role === "OPS_AUDITOR";
    const viewerMembership = activeMembers.find((m) => m.userId === viewerUserId);
    const isViewerMember = Boolean(viewerMembership);

    let viewerEligibility: EligibilityEvaluation | null = null;
    if (viewerProfile) {
      const wallet = await this.financialAdapter.getWalletSummary(viewerUserId);
      viewerEligibility = evaluateEntryQualification({
        user: viewerProfile,
        room,
        currentOccupiedSlots: occupiedSlots,
        alreadyMemberInCycle: isViewerMember,
        availableWalletCoins: wallet.availableCoins,
      });
    }

    const memberIds = activeMembers.map((m) => m.userId);
    const memberProfiles = await this.store.getUserProfiles(memberIds);
    const profileMap = new Map(memberProfiles.map((p) => [p.id, p]));

    const membersView = activeMembers
      .map((membership) => ({
        membership,
        profile: profileMap.get(membership.userId)!,
      }))
      .filter((x) => Boolean(x.profile));

    // Only cycle members (or authorized Ops) can view detailed payout schedules, obligations, swaps, and Flex
    if (!isViewerMember && !isOps) {
      return {
        room,
        cycle,
        occupiedSlots,
        openSlots,
        shareUrlPath: `/ajo/rooms/${room.id}`,
        isViewerAuthenticated: true,
        isViewerMember: false,
        viewerEligibility,
        members: membersView,
        payoutSchedule: [],
        obligations: [],
        swaps: [],
        multiWaySwaps: [],
        flexAgreements: [],
        deferrals: [],
        rescueSeats: await this.store.listRescueListings({
          cycleId: cycle.id,
          status: "OPEN",
        }),
        renewal: null,
        sisterRooms,
        chatMessages: [],
        pastCycleNumbers: cycles.map((c) => c.cycleNumber),
      };
    }

    const [
      payoutSchedule,
      payoutEntitlements,
      slotOverlays,
      reservations,
      obligations,
      swaps,
      multiWaySwaps,
      flexAgreements,
      deferrals,
      rescueSeats,
      renewal,
      chatMessages,
    ] = await Promise.all([
      this.store.listPayoutSchedules(cycle.id),
      this.store.listPayoutEntitlements(cycle.id),
      this.store.listSlotOverlayEvents(cycle.id),
      this.store.listReservations(cycle.id),
      this.store.listObligations({ cycleId: cycle.id }),
      this.store.listTurnSwaps(cycle.id),
      this.store.listMultiWaySwaps(cycle.id),
      this.store.listFlexOffers(cycle.id),
      this.store.listDeferrals(cycle.id),
      this.store.listRescueListings({ cycleId: cycle.id }),
      this.store.getRenewalState(room.id, cycle.cycleNumber),
      isViewerMember
        ? this.store.listChatMessages(room.id, cycle.cycleNumber)
        : Promise.resolve([]),
    ]);

    const viewerSlots = activeMembers.filter((m) => m.userId === viewerUserId);
    const viewerObligations = obligations.filter((o) => o.userId === viewerUserId);
    const viewerEntitlements = payoutEntitlements.filter(
      (e) =>
        e.recipientUserId === viewerUserId ||
        e.originalOwnerUserId === viewerUserId ||
        viewerSlots.some((s) => s.id === e.slotId)
    );
    const viewerReservations = reservations.filter(
      (r) => r.userId === viewerUserId
    );
    const accountTotals = {
      ownedSlotCount: viewerSlots.length,
      totalContributionPerRoundCoins:
        viewerSlots.length * cycle.contributionAmountCoins,
      totalPaidCoins: viewerObligations
        .filter((o) => o.status === ContributionStatus.PAID)
        .reduce((acc, o) => acc + o.amountCoins, 0),
      totalRemainingObligationsCoins: viewerObligations
        .filter((o) => o.status !== ContributionStatus.PAID)
        .reduce((acc, o) => acc + o.amountCoins, 0),
      totalExpectedNetPayoutCoins:
        viewerEntitlements.length > 0
          ? viewerEntitlements.reduce((acc, e) => acc + e.netAmountCoins, 0)
          : viewerSlots.length * cycle.netPayoutCoins,
      totalReleasedNetPayoutCoins: viewerEntitlements
        .filter((e) => e.status === "RELEASED")
        .reduce((acc, e) => acc + e.netAmountCoins, 0),
    };

    return {
      room,
      cycle,
      occupiedSlots,
      openSlots,
      shareUrlPath: `/ajo/rooms/${room.id}`,
      isViewerAuthenticated: true,
      isViewerMember,
      viewerEligibility,
      members: membersView,
      viewerReservations,
      payoutSchedule,
      payoutEntitlements: isOps ? payoutEntitlements : viewerEntitlements,
      slotOverlays,
      accountTotals,
      obligations: isOps ? obligations : viewerObligations,
      swaps,
      multiWaySwaps,
      flexAgreements,
      deferrals,
      rescueSeats,
      renewal,
      sisterRooms,
      chatMessages,
      pastCycleNumbers: cycles.map((c) => c.cycleNumber),
    };
  }

  async createRoom(params: {
    creatorUserId: string;
    name: string;
    description: string;
    category: string;
    contributionAmountCoins: number;
    frequency: ContributionFrequency;
    customIntervalDays?: number;
    maxParticipants: number;
    gracePeriodHours?: number;
    contributionDueDayLabel?: string;
    visualAccent?: string;
    parentRoomId?: string;
    isPublic?: boolean;
  }): Promise<{ room: AjoRoom; cycle: AjoCycle }> {
    assertAjoFeatureEnabled();

    const creator = await this.store.getUserProfile(params.creatorUserId);
    if (!creator) {
      throw new AjoDomainError("USER_NOT_FOUND", "TRC member profile not found.", 404);
    }
    if (!creator.verification.verified) {
      throw new AjoDomainError(
        "UNVERIFIED",
        "Complete TRC verification or Didit check before creating an Ajo room.",
        403
      );
    }
    if (
      creator.activeRestrictions.some(
        (r) => r.active && r.severity === RestrictionSeverity.RED
      )
    ) {
      throw new AjoDomainError(
        "RED_RESTRICTION",
        "Members with an unresolved Red Default cannot create new rooms.",
        403
      );
    }
    if (params.maxParticipants < 3 || params.maxParticipants > 24) {
      throw new AjoDomainError(
        "INVALID_MEMBER_COUNT",
        "Ajo room size must be between 3 and 24 members.",
        400
      );
    }
    if (params.contributionAmountCoins < 100) {
      throw new AjoDomainError(
        "INVALID_AMOUNT",
        "Minimum Ajo contribution per period is 100 TRC Coin.",
        400
      );
    }

    const roomCode = `TRC-AJO-${Math.floor(1000 + Math.random() * 9000)}-${Date.now()
      .toString(36)
      .slice(-4)
      .toUpperCase()}`;

    const created = await this.store.createRoomWithInitialCycle({
      roomCode,
      name: params.name.trim(),
      description: params.description.trim(),
      category: params.category || "starter_newbies",
      visualAccent: params.visualAccent || "amber",
      contributionDueDayLabel:
        params.contributionDueDayLabel || "Aligned to cycle schedule",
      createdByUserId: params.creatorUserId,
      parentRoomId: params.parentRoomId,
      contributionAmountCoins: Math.round(params.contributionAmountCoins),
      frequency: params.frequency,
      customIntervalDays: params.customIntervalDays,
      maxParticipants: params.maxParticipants,
      gracePeriodHours: params.gracePeriodHours ?? 48,
      isPublic: params.isPublic ?? true,
      tags: [],
    });

    await this.notificationAdapter.dispatch({
      userId: params.creatorUserId,
      roomId: created.room.id,
      cycleNumber: 1,
      category: NotificationCategory.ROOM_LIFECYCLE,
      title: `Ajo Room Created: ${created.room.name}`,
      body: `Permanent room ${created.room.roomCode} is open for recruitment (${params.maxParticipants} seats, ${params.contributionAmountCoins.toLocaleString()} TRC Coin). Share link: /ajo/rooms/${created.room.id}`,
      idempotencyKey: `ajo:created:${created.room.id}`,
    });

    return created;
  }

  /**
   * Expresses interest and funds a seat reservation via real TRC Coin escrow hold.
   * Atomically locks the cycle, generates precommitted unbiased payout rotation,
   * and creates the full payout/contribution schedule if the final seat fills.
   */
  async expressInterest(params: {
    roomId: string;
    userId: string;
    recurringDebitAuthorized: boolean;
    idempotencyKey?: string;
    clientEntropy?: string;
    nowIso?: string;
  }) {
    this.assertLiveFinancialsAllowed();

    if (!params.recurringDebitAuthorized) {
      throw new AjoDomainError(
        "CONSENT_REQUIRED",
        "Explicit recurring contribution authorization is required to reserve a seat.",
        400
      );
    }

    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) {
      throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    }
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) {
      throw new AjoDomainError("CYCLE_NOT_FOUND", "Active recruiting cycle missing.", 404);
    }

    const [profile, wallet, members] = await Promise.all([
      this.store.getUserProfile(params.userId),
      this.financialAdapter.getWalletSummary(params.userId),
      this.store.listMembers(cycle.id),
    ]);

    if (!profile) {
      throw new AjoDomainError("USER_NOT_FOUND", "User profile not found.", 404);
    }

    const active = members.filter(
      (m) => m.status === "RESERVED" || m.status === "ACTIVE" || m.status === "COMPLETED"
    );

    const eligibility = evaluateEntryQualification({
      user: profile,
      room,
      currentOccupiedSlots: active.length,
      alreadyMemberInCycle: active.some((m) => m.userId === params.userId),
      availableWalletCoins: wallet.availableCoins,
      allowMultipleSlots: true,
      viewerSlotCount: active.filter((m) => m.userId === params.userId).length,
    });

    if (!eligibility.eligible) {
      throw new AjoDomainError(
        eligibility.blockingCode || "NOT_ELIGIBLE",
        eligibility.reasons[0] || "Not eligible to join this Ajo room.",
        eligibility.blockingCode === "INSUFFICIENT_BALANCE" ? 402 : 403
      );
    }

    const idempotencyKey =
      params.idempotencyKey?.trim() ||
      `join-${room.id}-c${cycle.cycleNumber}-${params.userId}-${randomUUID()}`;

    const result = await this.store.joinAndReserveSeatAtomic({
      roomId: room.id,
      userId: params.userId,
      recurringDebitAuthorized: params.recurringDebitAuthorized,
      idempotencyKey,
      clientEntropy: params.clientEntropy,
      nowIso: params.nowIso,
    });

    if (!result.ok) {
      const code = result.code || "RESERVATION_FAILED";
      const status =
        code === "AJO_REAL_VALUE_DISABLED"
          ? 503
          : code === "INSUFFICIENT_BALANCE"
            ? 402
            : 409;
      throw new AjoDomainError(
        code,
        `Could not reserve slot (${code}). No funds were charged.`,
        status
      );
    }

    const notifySlotKey = result.reservationId ?? result.slotId ?? idempotencyKey;
    await this.notificationAdapter.dispatch({
      userId: params.userId,
      roomId: room.id,
      cycleNumber: cycle.cycleNumber,
      category: NotificationCategory.ROOM_LIFECYCLE,
      title: result.locked
        ? `Slot Confirmed & Room Locked — ${room.name}`
        : `Slot Reserved in ${room.name}`,
      body: result.locked
        ? `${room.name} filled all ${room.maxParticipants} slots! Your verifiable payout schedule is now live.`
        : `Reserved slot ${result.slotId ? result.slotId.slice(0, 8) : ""} with ${room.contributionAmountCoins.toLocaleString()} TRC Coin held in escrow (${result.seatsFilled}/${room.maxParticipants} filled).`,
      idempotencyKey: `ajo:notify:join:${room.id}:${cycle.cycleNumber}:${notifySlotKey}`,
    });

    if (result.locked) {
      const updatedMembers = await this.store.listMembers(cycle.id);
      const turnsByOwner = new Map<string, number[]>();
      for (const m of updatedMembers) {
        if (m.payoutPosition == null) continue;
        const arr = turnsByOwner.get(m.userId) ?? [];
        arr.push(m.payoutPosition);
        turnsByOwner.set(m.userId, arr);
      }

      for (const [ownerId, turns] of turnsByOwner.entries()) {
        if (ownerId === params.userId) continue;
        const sortedTurns = [...turns].sort((a, b) => a - b);
        const turnLabel =
          sortedTurns.length === 1
            ? `Period #${sortedTurns[0]}`
            : `Periods ${sortedTurns.map((t) => `#${t}`).join(", ")}`;
        await this.notificationAdapter.dispatch({
          userId: ownerId,
          roomId: room.id,
          cycleNumber: cycle.cycleNumber,
          category: NotificationCategory.PAYOUTS,
          title: `Cycle Locked & Rotation Published — ${room.name}`,
          body: `All ${room.maxParticipants} slots confirmed! Your ${sortedTurns.length} slot(s) are assigned to ${turnLabel}.`,
          idempotencyKey: `ajo:notify:lock:${cycle.id}:${ownerId}`,
        });
      }

      await this.store.insertChatMessage({
        chatRoomId: cycle.chatRoomId,
        roomId: room.id,
        cycleId: cycle.id,
        cycleNumber: cycle.cycleNumber,
        senderUserId: null,
        senderDisplayName: "TRC Ajo System",
        messageType: "SYSTEM_GENERAL",
        body: `All ${room.maxParticipants} slots funded and locked. Cryptographic payout rotation verified (${cycle.precommitmentHash?.slice(0, 12) ?? "precommitted"}...).`,
        replyToMessageId: null,
        reactions: {},
        readByUserIds: [],
        createdAt: new Date().toISOString(),
      });
    }

    return result;
  }

  async cancelReservation(params: {
    roomId: string;
    userId: string;
    reservationId?: string;
    slotId?: string;
    idempotencyKey?: string;
    nowIso?: string;
  }) {
    this.assertLiveFinancialsAllowed();
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) {
      throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    }

    let reservationId = params.reservationId;
    let slotId = params.slotId;
    if (!reservationId && !slotId) {
      const cycle = await this.store.getCurrentCycle(room.id);
      if (cycle) {
        const activeHolds = (await this.store.listReservations(cycle.id)).filter(
          (r) => r.userId === params.userId && r.status === "RESERVED"
        );
        if (activeHolds.length > 1) {
          throw new AjoDomainError(
            "SLOT_OR_RESERVATION_ID_REQUIRED",
            "You hold multiple pending slots in this cycle. Specify the exact reservationId or slotId to cancel.",
            400
          );
        }
        if (activeHolds.length === 1) {
          reservationId = activeHolds[0].id;
          slotId = activeHolds[0].slotId ?? undefined;
        }
      }
    }

    const res = await this.store.cancelReservationAtomic({
      roomId: room.id,
      userId: params.userId,
      reservationId,
      slotId,
      idempotencyKey:
        params.idempotencyKey ||
        `cancel-${room.id}-c${room.currentCycleNumber}-${reservationId ?? slotId ?? params.userId}-${Date.now()}`,
      nowIso: params.nowIso,
    });

    if (!res.ok) {
      throw new AjoDomainError(
        res.code || "CANNOT_CANCEL",
        res.code === "CANNOT_CANCEL_AFTER_LOCK"
          ? "Cannot cancel a reservation after the cycle is locked. Use Ajo Rescue Seat instead."
          : "Reservation could not be cancelled.",
        409
      );
    }

    await this.notificationAdapter.dispatch({
      userId: params.userId,
      roomId: room.id,
      cycleNumber: room.currentCycleNumber,
      category: NotificationCategory.ROOM_LIFECYCLE,
      title: `Slot Reservation Released — ${room.name}`,
      body: `${(res.releasedCoins ?? room.contributionAmountCoins).toLocaleString()} TRC Coin has been released back to your TRC Ordinary wallet.`,
      idempotencyKey: `ajo:notify:cancel:${room.id}:${res.reservationId ?? reservationId ?? params.userId}`,
    });

    return res;
  }

  async attemptScheduledContribution(params: {
    obligationId: string;
    actorUserId: string;
    actorRole: AjoRole | "SYSTEM_CRON";
    idempotencyKey?: string;
    nowIso?: string;
  }) {
    this.assertLiveFinancialsAllowed();
    const nowIso = params.nowIso ?? new Date().toISOString();
    const list = await this.store.listObligations({});
    const ob = list.find((o) => o.id === params.obligationId);
    if (!ob) {
      throw new AjoDomainError("OBLIGATION_NOT_FOUND", "Obligation not found.", 404);
    }

    if (
      params.actorRole !== "SYSTEM_CRON" &&
      params.actorRole !== "OPS_AUDITOR" &&
      params.actorUserId !== ob.userId
    ) {
      throw new AjoDomainError(
        "UNAUTHORIZED_COLLECTION",
        "You are not authorized to trigger collection for another member.",
        403
      );
    }

    const members = await this.store.listMembers(ob.cycleId);
    const membership = members.find((m) => m.userId === ob.userId);
    if (!membership || (!membership.recurringDebitAuthorized && params.actorRole === "SYSTEM_CRON")) {
      throw new AjoDomainError(
        "CONSENT_REQUIRED",
        "Member has not authorized recurring contribution collection.",
        403
      );
    }

    const res = await this.store.collectObligationAtomic({
      obligationId: ob.id,
      idempotencyKey: params.idempotencyKey || ob.idempotencyKey || `collect:${ob.id}`,
      requireConsent: params.actorRole === "SYSTEM_CRON",
      nowIso,
    });

    if (res.ok) {
      // Clear any active restriction linked to this obligation's cycle if no other unpaid arrears exist
      const userRestrictions = await this.store.listRestrictions({
        userId: ob.userId,
        activeOnly: true,
      });
      const cycleObs = await this.store.listObligations({
        cycleId: ob.cycleId,
        userId: ob.userId,
      });
      const remainingOverdue = cycleObs.filter(
        (o) => o.id !== ob.id && o.status === ContributionStatus.OVERDUE
      );
      if (remainingOverdue.length === 0) {
        for (const restr of userRestrictions) {
          if (restr.roomId === ob.roomId && restr.cycleNumber === ob.cycleNumber) {
            await this.store.updateRestriction(restr.id, {
              active: false,
              resolvedAt: nowIso,
              unresolvedAmountCoins: 0,
            });
          }
        }
      }

      await this.notificationAdapter.dispatch({
        userId: ob.userId,
        roomId: ob.roomId,
        cycleNumber: ob.cycleNumber,
        category: NotificationCategory.CONTRIBUTIONS,
        title: `Contribution Confirmed (Round ${ob.periodIndex})`,
        body: `${ob.amountCoins.toLocaleString()} TRC Coin collected for Round ${ob.periodIndex}.`,
        idempotencyKey: `ajo:notify:paid:${ob.id}`,
      });
    } else {
      await this.notificationAdapter.dispatch({
        userId: ob.userId,
        roomId: ob.roomId,
        cycleNumber: ob.cycleNumber,
        category: res.defaultLevel
          ? NotificationCategory.TRUST_AND_RESTRICTIONS
          : NotificationCategory.CONTRIBUTIONS,
        title: res.defaultLevel
          ? `${res.defaultLevel} Restriction Applied — Unpaid Round ${ob.periodIndex}`
          : `Contribution Retry Needed (Round ${ob.periodIndex})`,
        body: res.defaultLevel
          ? `Your Round ${ob.periodIndex} contribution remained unpaid after the grace window. A ${res.defaultLevel} marker was recorded.`
          : `Could not debit ${ob.amountCoins.toLocaleString()} TRC Coin (${res.reason || res.code}). Fund your TRC wallet before grace ends.`,
        idempotencyKey: `ajo:notify:fail:${ob.id}:${res.status || "retry"}`,
      });
    }

    return res;
  }

  async releasePayoutForPeriod(params: {
    roomId: string;
    cycleNumber: number;
    periodIndex: number;
    actorUserId: string;
    actorRole: AjoRole | "SYSTEM_CRON";
    idempotencyKey?: string;
    nowIso?: string;
  }) {
    this.assertLiveFinancialsAllowed();
    if (params.actorRole !== "SYSTEM_CRON" && params.actorRole !== "OPS_AUDITOR") {
      throw new AjoDomainError(
        "PAYOUT_RELEASE_FORBIDDEN",
        "Only verified automated workers or TRC Operations may release pool payouts.",
        403
      );
    }

    const cycle = await this.store.getCycle(params.roomId, params.cycleNumber);
    if (!cycle) {
      throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle not found.", 404);
    }

    const res = await this.store.releasePayoutAtomic({
      cycleId: cycle.id,
      periodIndex: params.periodIndex,
      idempotencyKey:
        params.idempotencyKey || `release-${cycle.id}-p${params.periodIndex}`,
      nowIso: params.nowIso,
    });

    if (!res.ok) {
      throw new AjoDomainError(
        res.code || "UNDERFUNDED_POOL",
        res.code === "UNDERFUNDED_POOL"
          ? `Payout blocked: ${res.unpaidCount ?? "some"} member contribution(s) remain unpaid. TRC never subsidizes underfunded pools.`
          : `Payout release blocked (${res.code}).`,
        409
      );
    }

    const schedules = await this.store.listPayoutSchedules(cycle.id);
    const slot = schedules.find((s) => s.periodIndex === params.periodIndex);
    if (slot) {
      for (const alloc of slot.shareAllocations) {
        await this.notificationAdapter.dispatch({
          userId: alloc.recipientUserId,
          roomId: cycle.roomId,
          cycleNumber: cycle.cycleNumber,
          category: NotificationCategory.PAYOUTS,
          title: `Ajo Payout Released — Period ${params.periodIndex}`,
          body: `${alloc.amountCoins.toLocaleString()} TRC Coin credited to your TRC Ordinary wallet (3% TRC service fee deducted from gross pool).`,
          idempotencyKey: `ajo:notify:payout:${slot.id}:${alloc.recipientUserId}`,
        });
      }
    }

    return res;
  }

  async requestTurnSwap(params: {
    roomId: string;
    requesterUserId: string;
    requesterSlotId?: string;
    targetUserId: string;
    targetSlotId?: string;
    note?: string;
    incentiveCoins?: number;
  }): Promise<TurnSwapRequest> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle || cycle.status !== RoomRecruitmentStatus.LOCKED_ACTIVE) {
      throw new AjoDomainError("CYCLE_NOT_ACTIVE", "Cycle must be locked and active for swaps.", 409);
    }

    const members = await this.store.listMembers(cycle.id);
    const reqMem = members.find(
      (m) =>
        m.userId === params.requesterUserId &&
        m.status === "ACTIVE" &&
        (!params.requesterSlotId || m.id === params.requesterSlotId)
    );
    const tgtMem = members.find(
      (m) =>
        m.userId === params.targetUserId &&
        m.status === "ACTIVE" &&
        (!params.targetSlotId || m.id === params.targetSlotId) &&
        (!reqMem || m.id !== reqMem.id)
    );

    if (!reqMem || !tgtMem || !reqMem.payoutPosition || !tgtMem.payoutPosition) {
      throw new AjoDomainError("NOT_ACTIVE_MEMBERS", "Both swap slots must belong to active cycle members.", 400);
    }
    if (reqMem.payoutReceived || tgtMem.payoutReceived) {
      throw new AjoDomainError("TURN_ALREADY_PAID", "Cannot swap a slot whose payout was already released.", 409);
    }

    const existingSwaps = await this.store.listTurnSwaps(cycle.id);
    const conflict = detectSwapConflict({
      requesterUserId: params.requesterUserId,
      targetUserId: params.targetUserId,
      requesterOriginalPeriod: reqMem.payoutPosition,
      targetOriginalPeriod: tgtMem.payoutPosition,
      existingSwaps,
    });
    if (conflict) {
      throw new AjoDomainError("SWAP_CONFLICT", conflict, 409);
    }

    const now = new Date();
    const created = await this.store.insertTurnSwap({
      roomId: room.id,
      cycleId: cycle.id,
      requesterUserId: params.requesterUserId,
      requesterSlotId: reqMem.id,
      requesterOriginalPeriod: reqMem.payoutPosition,
      targetUserId: params.targetUserId,
      targetSlotId: tgtMem.id,
      targetOriginalPeriod: tgtMem.payoutPosition,
      proposedRequesterNewPeriod: tgtMem.payoutPosition,
      proposedTargetNewPeriod: reqMem.payoutPosition,
      incentiveCoins: params.incentiveCoins ?? 0,
      agreedByUserIds: [params.requesterUserId],
      agreedSlotIds: [reqMem.id],
      counterOfferNote: params.note?.trim(),
      status: SwapStatus.PENDING,
      expiresAt: new Date(now.getTime() + 48 * 3600_000).toISOString(),
      createdAt: now.toISOString(),
      resolvedAt: null,
    });

    await this.notificationAdapter.dispatch({
      userId: params.targetUserId,
      actorUserId: params.requesterUserId,
      roomId: room.id,
      cycleNumber: cycle.cycleNumber,
      category: NotificationCategory.SWAPS_AND_FLEX,
      title: `Turn Swap Request — ${room.name}`,
      body: `A fellow member requested to swap slot ${reqMem.id.slice(0, 8)} (Period #${reqMem.payoutPosition}) for your slot ${tgtMem.id.slice(0, 8)} (Period #${tgtMem.payoutPosition}).`,
    });

    return created;
  }

  async respondToTurnSwap(params: {
    swapId: string;
    actorUserId: string;
    consentSlotId?: string;
    action: "ACCEPT" | "COUNTER" | "DECLINE" | "CANCEL";
    counterNote?: string;
    roomId?: string;
  }) {
    if (params.action === "ACCEPT") {
      const exec = await this.store.executeTurnSwapAtomic({
        offerId: params.swapId,
        actorUserId: params.actorUserId,
        consentSlotId: params.consentSlotId,
      });
      if (!exec.ok) {
        throw new AjoDomainError(
          exec.code || "SWAP_FAILED",
          "Could not execute turn swap.",
          409
        );
      }
      return exec;
    }

    const updated = await this.store.updateTurnSwapStatus(params.swapId, {
      status:
        params.action === "COUNTER"
          ? SwapStatus.COUNTERED
          : params.action === "DECLINE"
            ? SwapStatus.DECLINED
            : SwapStatus.CANCELLED,
      counterOfferNote: params.counterNote?.trim(),
      resolvedAt:
        params.action === "COUNTER" ? null : new Date().toISOString(),
    });
    if (!updated) {
      throw new AjoDomainError("SWAP_NOT_FOUND", "Swap request not found.", 404);
    }
    return { ok: true, swap: updated };
  }

  async proposeMultiWaySwap(params: {
    roomId: string;
    initiatorUserId: string;
    legs: Array<{ userId: string; slotId?: string; fromPeriod: number; toPeriod: number }>;
  }): Promise<MultiWaySwapRequest> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle missing.", 404);

    if (params.legs.length < 3) {
      throw new AjoDomainError("INVALID_MULTIWAY_SWAP", "Multi-way swap requires at least 3 slots.", 400);
    }

    const fromSet = [...params.legs.map((l) => l.fromPeriod)].sort((a, b) => a - b);
    const toSet = [...params.legs.map((l) => l.toPeriod)].sort((a, b) => a - b);
    if (fromSet.join(",") !== toSet.join(",")) {
      throw new AjoDomainError(
        "INVALID_PERMUTATION",
        "Multi-way swap periods must form an exact permutation with no collisions.",
        400
      );
    }

    const members = await this.store.listMembers(cycle.id);
    const formattedLegs: MultiWaySwapLeg[] = params.legs.map((l) => {
      const matched = members.find(
        (m) =>
          m.status === "ACTIVE" &&
          (l.slotId
            ? m.id === l.slotId
            : m.userId === l.userId && m.payoutPosition === l.fromPeriod)
      );
      return {
        userId: l.userId,
        slotId: l.slotId ?? matched?.id ?? null,
        fromPeriod: l.fromPeriod,
        toPeriod: l.toPeriod,
        accepted: l.userId === params.initiatorUserId,
      };
    });

    const created = await this.store.insertMultiWaySwap({
      roomId: room.id,
      cycleId: cycle.id,
      initiatorUserId: params.initiatorUserId,
      legs: formattedLegs,
      requiredSlotIds: formattedLegs
        .map((l) => l.slotId)
        .filter((id): id is string => Boolean(id)),
      acceptedSlotIds: formattedLegs
        .filter((l) => l.accepted && l.slotId)
        .map((l) => l.slotId as string),
      status: SwapStatus.PENDING,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });

    const notifiedOwners = new Set<string>();
    for (const leg of formattedLegs) {
      if (leg.userId !== params.initiatorUserId && !notifiedOwners.has(leg.userId)) {
        notifiedOwners.add(leg.userId);
        await this.notificationAdapter.dispatch({
          userId: leg.userId,
          actorUserId: params.initiatorUserId,
          roomId: room.id,
          cycleNumber: cycle.cycleNumber,
          category: NotificationCategory.SWAPS_AND_FLEX,
          title: `Multi-Way Turn Swap Proposal — ${room.name}`,
          body: `You are invited to move from Period #${leg.fromPeriod} to Period #${leg.toPeriod} once all ${formattedLegs.length} slot owners approve.`,
        });
      }
    }

    return created;
  }

  async respondMultiWaySwap(params: {
    swapId: string;
    actorUserId: string;
    consentSlotId?: string;
    accept: boolean;
  }) {
    if (!params.accept) {
      await this.store.rejectMultiWaySwap(params.swapId, new Date().toISOString());
      return { ok: true, executed: false, status: SwapStatus.DECLINED };
    }
    const res = await this.store.executeMultiWaySwapAtomic({
      swapId: params.swapId,
      actorUserId: params.actorUserId,
      consentSlotId: params.consentSlotId,
    });
    if (!res.ok) {
      throw new AjoDomainError(res.code || "MULTIWAY_FAILED", "Multi-way swap failed.", 409);
    }
    return res;
  }

  async proposeFlexAgreement(params: {
    roomId: string;
    requesterUserId: string;
    requesterSlotId?: string;
    targetUserId: string;
    targetSlotId?: string;
    agreementType: "RECIPROCAL" | "ONE_SIDED";
    requestedPercentOfTarget: number;
    reciprocalPercentOfRequester?: number;
    note?: string;
  }): Promise<PayoutSharingAgreement> {
    if (
      params.requestedPercentOfTarget <= 0 ||
      params.requestedPercentOfTarget >= 100
    ) {
      throw new AjoDomainError("INVALID_FLEX_PCT", "Requested share must be between 1% and 99%.", 400);
    }
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle missing.", 404);

    const members = await this.store.listMembers(cycle.id);
    const reqMem = members.find(
      (m) =>
        m.userId === params.requesterUserId &&
        m.status === "ACTIVE" &&
        (!params.requesterSlotId || m.id === params.requesterSlotId)
    );
    const tgtMem = members.find(
      (m) =>
        m.userId === params.targetUserId &&
        m.status === "ACTIVE" &&
        (!params.targetSlotId || m.id === params.targetSlotId) &&
        (!reqMem || m.id !== reqMem.id)
    );

    if (!reqMem || !tgtMem || !reqMem.payoutPosition || !tgtMem.payoutPosition) {
      throw new AjoDomainError("NOT_ACTIVE_MEMBERS", "Both slots must belong to active cycle members.", 400);
    }

    const now = new Date();
    const created = await this.store.insertFlexOffer({
      roomId: room.id,
      cycleId: cycle.id,
      cycleNumber: cycle.cycleNumber,
      agreementType: params.agreementType,
      requesterUserId: params.requesterUserId,
      requesterSlotId: reqMem.id,
      requesterPeriodIndex: reqMem.payoutPosition,
      targetUserId: params.targetUserId,
      targetSlotId: tgtMem.id,
      targetPeriodIndex: tgtMem.payoutPosition,
      requestedPercentOfTarget: params.requestedPercentOfTarget,
      reciprocalPercentOfRequester:
        params.agreementType === "RECIPROCAL"
          ? (params.reciprocalPercentOfRequester ?? params.requestedPercentOfTarget)
          : 0,
      effectiveTargetDate: computeCycleScheduleDates(
        cycle.startDate,
        tgtMem.payoutPosition,
        cycle.frequency,
        cycle.customIntervalDays
      ),
      effectiveRequesterDate: computeCycleScheduleDates(
        cycle.startDate,
        reqMem.payoutPosition,
        cycle.frequency,
        cycle.customIntervalDays
      ),
      status: FlexStatus.PENDING,
      requesterAcceptedAt: now.toISOString(),
      targetAcceptedAt: null,
      counterOfferNote: params.note?.trim(),
      expiresAt: new Date(now.getTime() + 72 * 3600_000).toISOString(),
      createdAt: now.toISOString(),
    });

    await this.notificationAdapter.dispatch({
      userId: params.targetUserId,
      actorUserId: params.requesterUserId,
      roomId: room.id,
      cycleNumber: cycle.cycleNumber,
      category: NotificationCategory.SWAPS_AND_FLEX,
      title: `Ajo Flex Sharing Proposal — ${room.name}`,
      body: `Proposed ${params.requestedPercentOfTarget}% share agreement on slot ${tgtMem.id.slice(0, 8)} (Period #${tgtMem.payoutPosition}).`,
    });

    return created;
  }

  async respondToFlexAgreement(params: {
    agreementId: string;
    actorUserId: string;
    action: "ACCEPT" | "COUNTER" | "DECLINE";
    counterRequestedPercent?: number;
    counterReciprocalPercent?: number;
    note?: string;
  }) {
    if (params.action === "ACCEPT") {
      const res = await this.store.acceptFlexAtomic({
        offerId: params.agreementId,
        actorUserId: params.actorUserId,
      });
      if (!res.ok) {
        throw new AjoDomainError(
          res.code || "FLEX_ACCEPT_FAILED",
          res.code === "FLEX_EXCEEDS_NET_POOL"
            ? "Cumulative Flex share allocations cannot exceed 100% of net payout."
            : "Could not accept Ajo Flex agreement.",
          409
        );
      }
      return res;
    }

    const updated = await this.store.updateFlexOffer(params.agreementId, {
      status:
        params.action === "COUNTER" ? FlexStatus.COUNTERED : FlexStatus.DECLINED,
      ...(params.counterRequestedPercent !== undefined
        ? { requestedPercentOfTarget: params.counterRequestedPercent }
        : {}),
      ...(params.counterReciprocalPercent !== undefined
        ? { reciprocalPercentOfRequester: params.counterReciprocalPercent }
        : {}),
      counterOfferNote: params.note?.trim(),
    });

    if (!updated) {
      throw new AjoDomainError("FLEX_NOT_FOUND", "Ajo Flex offer not found.", 404);
    }
    return { ok: true, agreement: updated };
  }

  async requestPayoutDeferral(params: {
    roomId: string;
    userId: string;
    slotId?: string;
    preferredLaterPeriodIndex?: number | null;
    note?: string;
  }): Promise<PayoutDeferral> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle missing.", 404);

    const members = await this.store.listMembers(cycle.id);
    const mem = members.find(
      (m) =>
        m.userId === params.userId &&
        m.status === "ACTIVE" &&
        (!params.slotId || m.id === params.slotId)
    );
    if (!mem || !mem.payoutPosition || mem.payoutReceived) {
      throw new AjoDomainError("DEFERRAL_NOT_ELIGIBLE", "You must hold an upcoming un-paid payout slot.", 400);
    }

    const created = await this.store.insertDeferral({
      roomId: room.id,
      cycleId: cycle.id,
      deferringUserId: params.userId,
      requesterSlotId: mem.id,
      originalPeriodIndex: mem.payoutPosition,
      preferredLaterPeriodIndex: params.preferredLaterPeriodIndex ?? null,
      volunteerUserId: null,
      volunteerSlotId: null,
      volunteerOriginalPeriodIndex: null,
      note: params.note?.trim() || "Voluntary payout deferral request",
      status: DeferralStatus.OPEN,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });

    const notified = new Set<string>();
    for (const m of members) {
      if (m.userId !== params.userId && !m.payoutReceived && !notified.has(m.userId)) {
        notified.add(m.userId);
        await this.notificationAdapter.dispatch({
          userId: m.userId,
          actorUserId: params.userId,
          roomId: room.id,
          cycleNumber: cycle.cycleNumber,
          category: NotificationCategory.DEFERRALS,
          title: `Voluntary Deferral Available — ${room.name}`,
          body: `A member holding Period #${mem.payoutPosition} offered to defer later. Volunteering is optional.`,
        });
      }
    }

    return created;
  }

  async volunteerForDeferral(params: {
    deferralId: string;
    volunteerUserId?: string;
    volunteerSlotId?: string;
    directTargetTurn?: number;
  }) {
    const res = await this.store.acceptDeferralVolunteerAtomic({
      deferralId: params.deferralId,
      volunteerUserId: params.volunteerUserId,
      volunteerSlotId: params.volunteerSlotId,
      directTargetTurn: params.directTargetTurn,
    });
    if (!res.ok) {
      throw new AjoDomainError(
        res.code || "DEFERRAL_VOLUNTEER_FAILED",
        "Could not accept deferral volunteer swap.",
        409
      );
    }
    return res;
  }

  async retainOriginalTurnOnDeferral(params: {
    deferralId: string;
    actorUserId: string;
  }): Promise<void> {
    await this.store.updateDeferralStatus(params.deferralId, {
      status: DeferralStatus.DECLINED,
      resolvedAt: new Date().toISOString(),
    });
  }

  async createRescueSeatListing(params: {
    roomId: string;
    outgoingUserId: string;
    slotId?: string;
    proposedSettlementCoins?: number;
  }): Promise<RescueSeatTransfer> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle || cycle.status !== RoomRecruitmentStatus.LOCKED_ACTIVE) {
      throw new AjoDomainError("CYCLE_NOT_ACTIVE", "Rescue Seat is only for active locked cycles.", 409);
    }

    const members = await this.store.listMembers(cycle.id);
    const mem = members.find(
      (m) =>
        m.userId === params.outgoingUserId &&
        m.status === "ACTIVE" &&
        (!params.slotId || m.id === params.slotId)
    );
    if (!mem || !mem.payoutPosition || mem.payoutReceived) {
      throw new AjoDomainError(
        "CANNOT_LIST_PAID_SEAT",
        "Slots that have already collected payout cannot be transferred without Ops restructuring.",
        409
      );
    }

    const obs = await this.store.listObligations({
      cycleId: cycle.id,
      userId: params.outgoingUserId,
      slotId: mem.id,
    });
    const paid = obs
      .filter((o) => o.status === ContributionStatus.PAID)
      .reduce((s, o) => s + o.amountCoins, 0);
    const remaining = obs
      .filter((o) => o.status !== ContributionStatus.PAID)
      .reduce((s, o) => s + o.amountCoins, 0);

    if (remaining <= 0) {
      throw new AjoDomainError("NO_REMAINING_OBLIGATIONS", "No remaining contributions to transfer.", 400);
    }

    const options = calculateRescueSeatOptions({
      paidContributionsCoins: paid,
      remainingContributionsCoins: remaining,
      futureGrossPayoutCoins: cycle.grossPoolCoins,
      futureNetPayoutCoins: cycle.netPayoutCoins,
    });

    const created = await this.store.insertRescueListing({
      roomId: room.id,
      cycleId: cycle.id,
      slotId: mem.id,
      outgoingUserId: params.outgoingUserId,
      payoutPosition: mem.payoutPosition,
      paidContributionsCoins: paid,
      remainingContributionsCoins: remaining,
      futureGrossPayoutCoins: cycle.grossPoolCoins,
      futureNetPayoutCoins: cycle.netPayoutCoins,
      proposedSettlementCoins:
        params.proposedSettlementCoins ?? options[1]?.settlementToOutgoingCoins ?? paid,
      incomingUserId: null,
      outgoingAcceptedAt: new Date().toISOString(),
      incomingAcceptedAt: null,
      status: RescueSeatStatus.OPEN,
      options,
      createdAt: new Date().toISOString(),
      completedAt: null,
    });

    created.options = options;
    return created;
  }

  async listRescueSeatMarketplace(
    viewerUserId?: string
  ): Promise<RescueSeatMarketplaceItem[]> {
    const listings = await this.store.listRescueListings({});
    const open = listings.filter(
      (l) => l.status === RescueSeatStatus.OPEN || l.status === RescueSeatStatus.PROPOSED
    );
    const viewer = viewerUserId ? await this.store.getUserProfile(viewerUserId) : null;
    const wallet = viewerUserId
      ? await this.financialAdapter.getWalletSummary(viewerUserId)
      : null;

    const results: RescueSeatMarketplaceItem[] = [];
    for (const seat of open) {
      const [room, cycle, outgoing] = await Promise.all([
        this.store.getRoomByIdOrCode(seat.roomId),
        this.store.getCycle(seat.roomId, 1),
        this.store.getUserProfile(seat.outgoingUserId),
      ]);
      if (!room) continue;

      const options = calculateRescueSeatOptions({
        paidContributionsCoins: seat.paidContributionsCoins,
        remainingContributionsCoins: seat.remainingContributionsCoins,
        futureGrossPayoutCoins: seat.futureGrossPayoutCoins,
        futureNetPayoutCoins: seat.futureNetPayoutCoins,
      });

      let eligible = false;
      let reason: string | null = "Sign in to view eligibility.";
      if (viewer && wallet) {
        if (seat.outgoingUserId === viewer.id) {
          reason = "This is your own slot listing.";
        } else if (!viewer.verification.verified) {
          reason = "TRC verification required to take over a Rescue Slot.";
        } else if (
          viewer.activeRestrictions.some(
            (r) => r.active && r.severity === RestrictionSeverity.RED
          )
        ) {
          reason = "Blocked by active Red Marker default.";
        } else if (wallet.availableCoins < seat.proposedSettlementCoins) {
          reason = `Requires ${seat.proposedSettlementCoins.toLocaleString()} TRC Coin settlement.`;
        } else {
          eligible = true;
          reason = null;
        }
      }

      results.push({
        seat: { ...seat, options },
        roomName: room.name,
        roomId: room.id,
        frequency: room.frequency,
        customIntervalDays: room.customIntervalDays,
        contributionAmountCoins: cycle?.contributionAmountCoins ?? room.contributionAmountCoins,
        outgoingMemberName: outgoing?.displayName ?? "Outgoing Member",
        viewerEligible: eligible,
        viewerIneligibilityReason: reason,
      });
    }
    return results;
  }

  async acceptRescueSeatTakeover(params: {
    listingId: string;
    incomingUserId: string;
    actorUserId: string;
    settlementCoins?: number;
    idempotencyKey?: string;
  }) {
    this.assertLiveFinancialsAllowed();

    const listing = await this.store.getRescueListing(params.listingId);
    if (!listing) {
      throw new AjoDomainError("LISTING_NOT_FOUND", "Rescue seat listing not found.", 404);
    }

    const incoming = await this.store.getUserProfile(params.incomingUserId);
    if (!incoming || !incoming.verification.verified) {
      throw new AjoDomainError("UNVERIFIED", "Incoming replacement must be verified.", 403);
    }

    const settlement = params.settlementCoins ?? listing.proposedSettlementCoins;
    const hasBalance = await this.financialAdapter.checkAvailableBalance(
      params.incomingUserId,
      settlement
    );
    if (!hasBalance) {
      throw new AjoDomainError("INSUFFICIENT_BALANCE", "Insufficient TRC Coin for settlement.", 402);
    }

    // Record incoming acceptance + target selection, then execute only once BOTH accepted
    await this.store.updateRescueListing(listing.id, {
      incomingUserId: params.incomingUserId,
      proposedSettlementCoins: settlement,
      incomingAcceptedAt: new Date().toISOString(),
    });

    const exec = await this.store.executeRescueTransferAtomic({
      listingId: listing.id,
      idempotencyKey: params.idempotencyKey || `rescue:${listing.id}:${params.incomingUserId}`,
    });

    if (!exec.ok) {
      throw new AjoDomainError(
        exec.code || "RESCUE_TRANSFER_FAILED",
        `Rescue transfer blocked (${exec.code}).`,
        409
      );
    }

    await Promise.all([
      this.notificationAdapter.dispatch({
        userId: listing.outgoingUserId,
        roomId: listing.roomId,
        category: NotificationCategory.RESCUE_SEAT,
        title: "Rescue Seat Settled",
        body: `Your seat transfer completed and ${settlement.toLocaleString()} TRC Coin settlement was credited.`,
      }),
      this.notificationAdapter.dispatch({
        userId: params.incomingUserId,
        roomId: listing.roomId,
        category: NotificationCategory.RESCUE_SEAT,
        title: "Rescue Seat Takeover Confirmed",
        body: `You assumed Period #${listing.payoutPosition} with clear remaining obligations.`,
      }),
    ]);

    return exec;
  }

  async submitRenewalDecision(params: {
    roomId: string;
    userId: string;
    continueNextCycle: boolean;
    proposedAmountCoins?: number;
    proposedFrequency?: ContributionFrequency;
    proposedMemberCount?: number;
  }): Promise<RoomRenewalState> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle missing.", 404);

    return this.store.upsertRenewalDecision({
      roomId: room.id,
      fromCycleNumber: cycle.cycleNumber,
      previousCycleId: cycle.id,
      proposedAmountCoins:
        params.proposedAmountCoins ?? room.contributionAmountCoins,
      proposedFrequency: params.proposedFrequency ?? room.frequency,
      proposedCustomIntervalDays: room.customIntervalDays,
      proposedMemberCount: params.proposedMemberCount ?? room.maxParticipants,
      userId: params.userId,
      decision: params.continueNextCycle ? "CONTINUE" : "OPT_OUT",
    });
  }

  async launchNextCycleFromRenewal(params: {
    roomId: string;
    actorUserId: string;
  }) {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);

    const res = await this.store.launchRenewalAtomic({
      roomId: room.id,
      fromCycleNumber: room.currentCycleNumber,
    });
    if (!res.ok) {
      throw new AjoDomainError(
        res.code || "RENEWAL_LAUNCH_FAILED",
        res.code === "NO_RETURNING_MEMBERS"
          ? "At least 1 returning member is required to keep the room open."
          : "Could not launch renewal cycle.",
        409
      );
    }

    const updatedRoom = (await this.store.getRoomByIdOrCode(room.id))!;
    const nextCycle = (await this.store.getCurrentCycle(room.id))!;
    return {
      room: updatedRoom,
      nextCycle,
      returningCount: res.returningUserIds?.length ?? 0,
      openSpacesToRecruit: updatedRoom.maxParticipants,
    };
  }

  async createLinkedSisterRoom(params: {
    parentRoomId: string;
    creatorUserId: string;
    name: string;
    contributionAmountCoins: number;
    frequency?: ContributionFrequency;
    maxParticipants?: number;
  }) {
    const parent = await this.store.getRoomByIdOrCode(params.parentRoomId);
    if (!parent) throw new AjoDomainError("ROOM_NOT_FOUND", "Parent room not found.", 404);
    return this.createRoom({
      creatorUserId: params.creatorUserId,
      name: params.name,
      description: `Linked sister upgrade branch from ${parent.name} (${parent.roomCode}).`,
      category: parent.category,
      contributionAmountCoins: params.contributionAmountCoins,
      frequency: params.frequency ?? parent.frequency,
      customIntervalDays: parent.customIntervalDays,
      maxParticipants: params.maxParticipants ?? parent.maxParticipants,
      gracePeriodHours: parent.gracePeriodHours,
      parentRoomId: parent.id,
    });
  }

  /**
   * Cycle-isolated chat access: user MUST be an active/reserved/completed member of THAT exact cycle!
   */
  async getRoomChatMessages(params: {
    roomId: string;
    cycleNumber: number;
    requesterUserId: string;
  }): Promise<RoomChatMessage[]> {
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCycle(room.id, params.cycleNumber);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle not found.", 404);

    const members = await this.store.listMembers(cycle.id);
    const isCycleParticipant = members.some(
      (m) =>
        m.userId === params.requesterUserId &&
        (m.status === "RESERVED" || m.status === "ACTIVE" || m.status === "COMPLETED")
    );
    if (!isCycleParticipant) {
      throw new AjoDomainError(
        "CHAT_ACCESS_DENIED",
        "Private room chat is strictly isolated to verified participants of that exact cycle.",
        403
      );
    }

    return this.store.listChatMessages(room.id, params.cycleNumber);
  }

  async sendRoomChatMessage(params: {
    roomId: string;
    cycleNumber: number;
    senderUserId: string;
    senderDisplayName: string;
    body: string;
  }): Promise<RoomChatMessage> {
    const trimmed = params.body.trim();
    if (!trimmed) {
      throw new AjoDomainError("EMPTY_MESSAGE", "Message body cannot be empty.", 400);
    }
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCycle(room.id, params.cycleNumber);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle not found.", 404);

    const members = await this.store.listMembers(cycle.id);
    const isCycleParticipant = members.some(
      (m) =>
        m.userId === params.senderUserId &&
        (m.status === "RESERVED" || m.status === "ACTIVE")
    );
    if (!isCycleParticipant) {
      throw new AjoDomainError(
        "CHAT_ACCESS_DENIED",
        "Only active or reserved members of this cycle may send chat messages.",
        403
      );
    }

    return this.store.insertChatMessage({
      chatRoomId: cycle.chatRoomId,
      roomId: room.id,
      cycleId: cycle.id,
      cycleNumber: cycle.cycleNumber,
      senderUserId: params.senderUserId,
      senderDisplayName: params.senderDisplayName,
      messageType: "USER",
      body: trimmed.slice(0, 2000),
      replyToMessageId: null,
      reactions: {},
      readByUserIds: [params.senderUserId],
      createdAt: new Date().toISOString(),
    });
  }

  async toggleChatReaction(params: {
    roomId: string;
    cycleNumber: number;
    messageId: string;
    userId: string;
    emoji: string;
  }) {
    await this.getRoomChatMessages({
      roomId: params.roomId,
      cycleNumber: params.cycleNumber,
      requesterUserId: params.userId,
    });
    return this.store.toggleChatReaction(params.messageId, params.userId, params.emoji);
  }

  async submitAppeal(params: {
    userId: string;
    restrictionId: string;
    statement: string;
    evidenceSummary?: string;
  }): Promise<RestrictionAppeal> {
    const restrictions = await this.store.listRestrictions({ userId: params.userId });
    const target = restrictions.find((r) => r.id === params.restrictionId);
    if (!target) {
      throw new AjoDomainError("RESTRICTION_NOT_FOUND", "Restriction not found.", 404);
    }
    const appeal = await this.store.insertAppeal({
      restrictionId: target.id,
      userId: params.userId,
      statement: params.statement.trim(),
      evidenceSummary: params.evidenceSummary?.trim() ?? "",
      status: AppealStatus.PENDING,
      reviewedByOpsUserId: null,
      resolutionNotes: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });

    await this.notificationAdapter.dispatch({
      userId: params.userId,
      roomId: target.roomId || null,
      category: NotificationCategory.APPEALS,
      title: "Appeal Submitted",
      body: "Your restriction appeal was submitted to TRC Operations for audited review.",
    });

    return appeal;
  }

  async getOperationsConsoleData(actorUserId: string) {
    const actor = await this.store.getUserProfile(actorUserId);
    if (!actor || actor.role !== "OPS_AUDITOR") {
      throw new AjoDomainError(
        "OPS_ROLE_REQUIRED",
        "TRC Operations Auditor access required.",
        403
      );
    }

    const [previews, appeals, restrictions, auditLogs, txs, rescueSeats, workerRuns] =
      await Promise.all([
        this.listPublicRoomPreviews(),
        this.store.listAppeals({}),
        this.store.listRestrictions({}),
        this.store.listOpsAuditLogs(100),
        this.financialAdapter.listTransactions(),
        this.listRescueSeatMarketplace(actorUserId),
        this.store.listWorkerRuns(20),
      ]);

    const rec = reconcileLedger(txs);
    const allObligations = await this.store.listObligations({});
    const riskRadar: OpsRoomRiskItem[] = [];

    for (const p of previews) {
      const cycle = await this.store.getCurrentCycle(p.room.id);
      if (!cycle) continue;
      const obs = allObligations.filter((o) => o.cycleId === cycle.id);
      const overdue = obs.filter((o) => o.status === ContributionStatus.OVERDUE);
      const scheds = await this.store.listPayoutSchedules(cycle.id);
      const underfunded = scheds.filter(
        (s) => s.status === PayoutStatus.HOLD_UNDERFUNDED
      ).length;
      const openRescues = rescueSeats.filter((r) => r.roomId === p.room.id).length;

      riskRadar.push({
        roomId: p.room.id,
        roomName: p.room.name,
        cycleNumber: cycle.cycleNumber,
        status: p.room.recruitmentStatus,
        currentPeriodIndex: cycle.currentPeriodIndex,
        maxParticipants: p.room.maxParticipants,
        overdueObligationsCount: overdue.length,
        overdueAmountCoins: overdue.reduce((s, o) => s + o.amountCoins, 0),
        underfundedHoldCount: underfunded,
        openRescueSeatsCount: openRescues,
        riskLevel:
          underfunded > 0 || overdue.length > 0
            ? "CRITICAL"
            : openRescues > 0
              ? "WATCH"
              : "HEALTHY",
      });
    }

    const reconciliation: FinancialReconciliationReport = {
      checkedAt: new Date().toISOString(),
      totalTransactions: txs.length,
      totalDebitsCoins: rec.totalDebitsCoins,
      totalCreditsCoins: rec.totalCreditsCoins,
      isBalanced: rec.isBalanced,
      discrepancyCoins: rec.discrepancyCoins,
      totalActivePoolCoins: previews
        .filter((p) => p.room.recruitmentStatus === RoomRecruitmentStatus.LOCKED_ACTIVE)
        .reduce((s, p) => s + p.grossPoolCoins, 0),
      totalReservedCoins: previews
        .filter((p) => p.room.recruitmentStatus === RoomRecruitmentStatus.RECRUITING)
        .reduce((s, p) => s + p.occupiedSlots * p.room.contributionAmountCoins, 0),
      totalTrcFeeCollectedCoins: rec.totalTrcFeeCollectedCoins,
      underfundedSlotsCount: riskRadar.reduce(
        (s, r) => s + r.underfundedHoldCount,
        0
      ),
      adapterMode: this.financialAdapter.mode,
    };

    return {
      reconciliation,
      riskRadar,
      appeals,
      restrictions,
      auditLogs,
      rescueSeats,
      workerRuns,
      recentTransactions: txs.slice(0, 50),
    };
  }

  async resolveAppealAsOps(params: {
    opsUserId: string;
    appealId: string;
    decision: "APPROVED" | "REJECTED";
    resolutionNotes: string;
  }): Promise<RestrictionAppeal> {
    const actor = await this.store.getUserProfile(params.opsUserId);
    if (!actor || actor.role !== "OPS_AUDITOR") {
      throw new AjoDomainError("OPS_ROLE_REQUIRED", "Ops Auditor required.", 403);
    }
    if (params.resolutionNotes.trim().length < 5) {
      throw new AjoDomainError("JUSTIFICATION_REQUIRED", "Mandatory resolution justification (>=5 chars) required.", 400);
    }

    const appeals = await this.store.listAppeals({});
    const appeal = appeals.find((a) => a.id === params.appealId);
    if (!appeal) throw new AjoDomainError("APPEAL_NOT_FOUND", "Appeal not found.", 404);

    const nowIso = new Date().toISOString();
    const updated = await this.store.updateAppeal(appeal.id, {
      status:
        params.decision === "APPROVED"
          ? AppealStatus.APPROVED
          : AppealStatus.REJECTED,
      reviewedByOpsUserId: params.opsUserId,
      resolutionNotes: params.resolutionNotes.trim(),
      resolvedAt: nowIso,
    });

    if (params.decision === "APPROVED") {
      await this.store.updateRestriction(appeal.restrictionId, {
        active: false,
        resolvedAt: nowIso,
        unresolvedAmountCoins: 0,
      });
    }

    await this.store.insertOpsAuditLog({
      actorUserId: params.opsUserId,
      action: `APPEAL_${params.decision}`,
      targetType: "APPEAL",
      targetId: appeal.id,
      justification: params.resolutionNotes.trim(),
      metadata: { restrictionId: appeal.restrictionId, targetUserId: appeal.userId },
      createdAt: nowIso,
    });

    await this.notificationAdapter.dispatch({
      userId: appeal.userId,
      actorUserId: params.opsUserId,
      roomId: null,
      category: NotificationCategory.APPEALS,
      title: `Appeal ${params.decision}`,
      body: params.resolutionNotes.trim(),
    });

    return updated!;
  }

  async createDirectRestrictionAsOps(params: {
    opsUserId: string;
    targetUserId: string;
    severity: RestrictionSeverity.YELLOW | RestrictionSeverity.RED;
    reason: string;
    previousCommitmentCoins?: number;
  }): Promise<AjoRestriction> {
    const actor = await this.store.getUserProfile(params.opsUserId);
    if (!actor || actor.role !== "OPS_AUDITOR") {
      throw new AjoDomainError("OPS_ROLE_REQUIRED", "Ops Auditor required.", 403);
    }
    const prevCoins = params.previousCommitmentCoins ?? 10000;
    const created = await this.store.createRestriction({
      userId: params.targetUserId,
      severity: params.severity,
      reasonCode: "OPS_RESTRICTION",
      label:
        params.severity === RestrictionSeverity.RED
          ? "Active Red Marker — Ops Restriction"
          : "Active Yellow Marker — Contribution Ceiling",
      description: params.reason.trim(),
      previousCommitmentCoins: prevCoins,
      maxAllowedContributionCoins:
        params.severity === RestrictionSeverity.YELLOW
          ? computeYellowRestrictionCeiling(prevCoins)
          : 0,
      unresolvedAmountCoins: params.severity === RestrictionSeverity.RED ? prevCoins : 0,
      roomId: "",
      cycleNumber: 1,
      active: true,
      visibleOnTrcAndDatingProfile: true,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    });

    await this.store.insertOpsAuditLog({
      actorUserId: params.opsUserId,
      action: `OPS_RESTRICT_${params.severity}`,
      targetType: "USER",
      targetId: params.targetUserId,
      justification: params.reason.trim(),
      metadata: { restrictionId: created.id },
      createdAt: created.createdAt,
    });

    await this.notificationAdapter.dispatch({
      userId: params.targetUserId,
      actorUserId: params.opsUserId,
      roomId: null,
      category: NotificationCategory.TRUST_AND_RESTRICTIONS,
      title: `${params.severity} Marker Applied by TRC Operations`,
      body: params.reason.trim(),
    });

    return created;
  }

  async interveneRoomStatusAsOps(params: {
    opsUserId: string;
    roomId: string;
    action: "FREEZE" | "RESUME";
    justification: string;
  }) {
    const actor = await this.store.getUserProfile(params.opsUserId);
    if (!actor || actor.role !== "OPS_AUDITOR") {
      throw new AjoDomainError("OPS_ROLE_REQUIRED", "Ops Auditor required.", 403);
    }
    if (params.justification.trim().length < 5) {
      throw new AjoDomainError("JUSTIFICATION_REQUIRED", "Provide intervention reason.", 400);
    }
    const room = await this.store.getRoomByIdOrCode(params.roomId);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle = await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle missing.", 404);

    const nextStatus =
      params.action === "FREEZE"
        ? RoomRecruitmentStatus.RESTRUCTURING
        : RoomRecruitmentStatus.LOCKED_ACTIVE;

    await this.store.setRoomStatusAsOps({
      roomId: room.id,
      cycleId: cycle.id,
      roomStatus: nextStatus,
      tier:
        params.action === "FREEZE" ? RoomMaturityLevel.ESTABLISHED : undefined,
    });

    await this.store.insertOpsAuditLog({
      actorUserId: params.opsUserId,
      action: `ROOM_${params.action}`,
      targetType: "ROOM",
      targetId: room.id,
      justification: params.justification.trim(),
      metadata: { cycleId: cycle.id },
      createdAt: new Date().toISOString(),
    });

    return { ok: true, status: nextStatus };
  }

  /**
   * Operations-assisted Rescue Seat restructuring when no replacement member takes over
   * and affected members consent to schedule equalization. Never silently subsidizes shortfalls.
   */
  async restructureRescueSeatAsOps(params: {
    opsUserId: string;
    listingId: string;
    justification: string;
    affectedMembersConsented: boolean;
  }) {
    const actor = await this.store.getUserProfile(params.opsUserId);
    if (!actor || actor.role !== "OPS_AUDITOR") {
      throw new AjoDomainError("OPS_ROLE_REQUIRED", "Ops Auditor required.", 403);
    }
    if (!params.affectedMembersConsented) {
      throw new AjoDomainError(
        "CONSENT_REQUIRED",
        "All affected members must consent before restructuring an unresolved Rescue Seat.",
        409
      );
    }
    if (params.justification.trim().length < 5) {
      throw new AjoDomainError("JUSTIFICATION_REQUIRED", "Justification required.", 400);
    }
    const listing = await this.store.getRescueListing(params.listingId);
    if (!listing) {
      throw new AjoDomainError("LISTING_NOT_FOUND", "Rescue seat listing not found.", 404);
    }
    const updated = await this.store.updateRescueListing(listing.id, {
      status: RescueSeatStatus.RESTRUCTURED,
    });
    await this.store.insertOpsAuditLog({
      actorUserId: params.opsUserId,
      action: "RESCUE_SEAT_RESTRUCTURED",
      targetType: "ROOM",
      targetId: listing.roomId,
      justification: params.justification.trim(),
      metadata: { listingId: listing.id, outgoingUserId: listing.outgoingUserId },
      createdAt: new Date().toISOString(),
    });
    return { ok: true, listing: updated };
  }

  /**
   * Independently recomputes & verifies the precommitted, unbiased rotation for a locked cycle.
   */
  async verifyCycleRotation(
    roomIdOrCode: string,
    cycleNumber?: number
  ): Promise<{
    verified: boolean;
    cycleId: string;
    precommitmentHash: string | null;
    precommitmentCreatedAt: string | null;
    commitmentHash: string | null;
    algorithm: string | null;
    resultingOrderUserIds: string[];
  }> {
    const room = await this.store.getRoomByIdOrCode(roomIdOrCode);
    if (!room) throw new AjoDomainError("ROOM_NOT_FOUND", "Room not found.", 404);
    const cycle =
      cycleNumber !== undefined
        ? await this.store.getCycle(room.id, cycleNumber)
        : await this.store.getCurrentCycle(room.id);
    if (!cycle) throw new AjoDomainError("CYCLE_NOT_FOUND", "Cycle not found.", 404);
    if (!cycle.allocationAudit) {
      return {
        verified: false,
        cycleId: cycle.id,
        precommitmentHash: cycle.precommitmentHash,
        precommitmentCreatedAt: cycle.precommitmentCreatedAt,
        commitmentHash: null,
        algorithm: null,
        resultingOrderUserIds: [],
      };
    }
    return {
      verified: verifyCycleRotationProof(cycle.allocationAudit),
      cycleId: cycle.id,
      precommitmentHash: cycle.allocationAudit.precommitmentHash,
      precommitmentCreatedAt: cycle.allocationAudit.precommitmentCreatedAt,
      commitmentHash: cycle.allocationAudit.commitmentHash,
      algorithm: cycle.allocationAudit.algorithm,
      resultingOrderUserIds: cycle.allocationAudit.resultingOrderUserIds,
    };
  }

  /**
   * Generates a formula-injection-safe CSV statement in TRC Coin units (no invented FX columns).
   */
  async buildStatementCsv(userId: string): Promise<string> {
    const [txs, obs] = await Promise.all([
      this.financialAdapter.listTransactions({ userId }),
      this.store.listObligations({ userId }),
    ]);

    const header = [
      "Date (UTC)",
      "Record Type",
      "Room ID",
      "Cycle",
      "Direction / Status",
      "Amount (TRC Coin)",
      "Reference",
      "Description",
    ]
      .map(escapeCsvCell)
      .join(",");

    const lines = [header];
    for (const tx of txs) {
      const userLeg = tx.entries.find((e) => e.accountId.includes(userId)) ?? tx.entries[0];
      lines.push(
        [
          tx.createdAt,
          tx.transactionType,
          tx.roomId ?? "-",
          tx.cycleNumber ?? "-",
          userLeg?.direction ?? "-",
          userLeg?.amountCoins ?? 0,
          tx.id,
          tx.description,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }

    for (const o of obs) {
      lines.push(
        [
          o.dueDate,
          "CONTRIBUTION_OBLIGATION",
          o.roomId,
          o.cycleNumber,
          o.status,
          o.amountCoins,
          o.ledgerTransactionId ?? o.id,
          `Round #${o.periodIndex} scheduled contribution`,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }

    return lines.join("\n");
  }
}
