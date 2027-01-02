import { randomUUID } from "node:crypto";
import { assertNotMockInProduction } from "../config";
import { assertTransactionBalanced, calculatePoolBreakdown } from "../financial";
import {
  computeLagosCalendarDueAtIso,
  computeRoomMaturityLevel,
  computeYellowRestrictionCeiling,
  createCyclePrecommitment,
  evaluateLagosPayoutWindow,
  generateVerifiablePayoutRotation,
} from "../rules";
import { AjoService } from "../service";
import type {
  IIdentityVerificationAdapter,
  INotificationAdapter,
  ITrcCoinLedgerAdapter,
} from "../adapters/types";
import type {
  AtomicCancelResult,
  AtomicCollectResult,
  AtomicJoinResult,
  AtomicPayoutSweepResult,
  AtomicReleasePayoutResult,
  CreateRoomStoreInput,
  IAjoStore,
  PublicTrustSummary,
} from "../store";
import {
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
  VerificationSource,
  type AjoCycle,
  type AjoLedgerTransaction,
  type AjoMembership,
  type AjoNotification,
  type AjoPayoutEntitlement,
  type AjoPayoutReleaseBatch,
  type AjoReservation,
  type AjoRestriction,
  type AjoRoom,
  type AjoSlotOverlayEvent,
  type AjoWorkerRunSummary,
  type ContributionObligation,
  type MultiWaySwapRequest,
  type NotificationPreferences,
  type OpsAuditRecord,
  type PayoutDeferral,
  type PayoutScheduleSlot,
  type PayoutSharingAgreement,
  type PublicUserProfile,
  type RescueSeatTransfer,
  type RestrictionAppeal,
  type RoomChatMessage,
  type RoomRenewalState,
  type TurnSwapRequest,
  type UserVerificationReference,
  type WalletAccountSummary,
} from "../types";

/**
 * Isolated test-only double implementing TRC ledger + persistence boundaries.
 * Refuses execution outside automated tests. Never bundled into production runtime paths.
 */
function guardTestOnlyHarness() {
  assertNotMockInProduction("MemoryAjoTestHarness");
  if (!process.env.VITEST && process.env.NODE_ENV !== "test") {
    throw new Error("Ajo test harness cannot execute outside Vitest/test runtime.");
  }
}

export class IsolatedTestLedgerAdapter implements ITrcCoinLedgerAdapter {
  readonly mode = "isolated_test" as const;
  private readonly balances = new Map<string, number>();
  private readonly txs: AjoLedgerTransaction[] = [];
  private readonly idemMap = new Map<string, AjoLedgerTransaction>();
  simulateFailureForUserIds = new Set<string>();
  enforceLiveFlag = false;

  constructor(initialBalances: Record<string, number> = {}) {
    guardTestOnlyHarness();
    for (const [uid, bal] of Object.entries(initialBalances)) {
      this.balances.set(this.walletAcc(uid), bal);
    }
  }

  walletAcc(uid: string) {
    return uid.startsWith("wallet:") ? uid : `wallet:${uid}`;
  }

  async getWalletSummary(userId: string): Promise<WalletAccountSummary> {
    return {
      userId,
      availableCoins: this.balances.get(this.walletAcc(userId)) ?? 0,
      reservedCoins: this.balances.get(`escrow:${userId}`) ?? 0,
      liveFinancialsEnabled: !this.enforceLiveFlag,
      adapterMode: "isolated_test",
      valuationNotice: "Isolated test harness balance in TRC Coin units.",
    };
  }

  async checkAvailableBalance(userId: string, requiredCoins: number) {
    const cur = this.balances.get(this.walletAcc(userId)) ?? 0;
    return cur >= requiredCoins;
  }

  async executeDoubleEntry(req: Parameters<ITrcCoinLedgerAdapter["executeDoubleEntry"]>[0]) {
    guardTestOnlyHarness();
    if (this.enforceLiveFlag && process.env.TRC_AJO_REAL_VALUE !== "1") {
      return {
        success: false,
        idempotentReplay: false,
        transaction: null,
        errorCode: "AJO_REAL_VALUE_DISABLED",
        errorMessage: "Live financials disabled.",
      };
    }

    const replay = this.idemMap.get(req.idempotencyKey);
    if (replay) {
      return {
        success: true,
        idempotentReplay: true,
        transaction: replay,
        ledgerTxnId: replay.id,
      };
    }

    assertTransactionBalanced(req.entries);

    // Fail-closed simulation hook + overdraft prevention
    for (const leg of req.entries) {
      if (leg.direction === "DEBIT" && leg.accountType === "USER_WALLET") {
        const uid = leg.accountId.replace(/^wallet:/, "").replace(/^user:/, "").replace(/:trc_coin$/, "");
        if (this.simulateFailureForUserIds.has(uid)) {
          return {
            success: false,
            idempotentReplay: false,
            transaction: null,
            errorCode: "LEDGER_FAILURE",
            errorMessage: "Simulated wallet failure",
          };
        }
        const cur = this.balances.get(this.walletAcc(uid)) ?? 0;
        if (cur < leg.amountCoins) {
          return {
            success: false,
            idempotentReplay: false,
            transaction: null,
            errorCode: "INSUFFICIENT_FUNDS",
            errorMessage: `Insufficient TRC Coin (${cur} < ${leg.amountCoins})`,
          };
        }
      }
    }

    for (const leg of req.entries) {
      const key =
        leg.accountType === "USER_WALLET"
          ? this.walletAcc(
              leg.accountId.replace(/^user:/, "").replace(/:trc_coin$/, "")
            )
          : leg.accountId;
      const cur = this.balances.get(key) ?? 0;
      this.balances.set(
        key,
        leg.direction === "CREDIT" ? cur + leg.amountCoins : cur - leg.amountCoins
      );
    }

    const tx: AjoLedgerTransaction = {
      id: `tx_${randomUUID().slice(0, 8)}`,
      idempotencyKey: req.idempotencyKey,
      roomId: req.roomId,
      cycleNumber: req.cycleNumber,
      transactionType: req.transactionType,
      description: req.description,
      entries: req.entries,
      createdAt: new Date().toISOString(),
      adapterSource: "ISOLATED_TEST_LEDGER",
    };

    this.txs.push(tx);
    this.idemMap.set(req.idempotencyKey, tx);
    return {
      success: true,
      idempotentReplay: false,
      transaction: tx,
      ledgerTxnId: tx.id,
    };
  }

  async listTransactions(filter?: { roomId?: string; userId?: string }) {
    return this.txs.filter((t) => {
      if (filter?.roomId && t.roomId !== filter.roomId) return false;
      if (
        filter?.userId &&
        !t.entries.some((e) => e.accountId.includes(filter.userId!))
      ) {
        return false;
      }
      return true;
    });
  }
}

export class MemoryIdentityVerificationAdapter
  implements IIdentityVerificationAdapter
{
  readonly records = new Map<string, UserVerificationReference>();

  constructor(initial: UserVerificationReference[] = []) {
    guardTestOnlyHarness();
    for (const r of initial) this.records.set(r.userId, r);
  }

  async getVerificationStatus(userId: string): Promise<UserVerificationReference> {
    return (
      this.records.get(userId) ?? {
        userId,
        verified: false,
        status: "UNVERIFIED",
        source: VerificationSource.NONE,
        verifiedAt: null,
        livenessChecked: false,
        voluntaryIdAttested: false,
        reusedFromTrc: false,
      }
    );
  }

  async startDiditVerification(params: { userId: string; callbackUrl: string }) {
    return {
      sessionId: `didit-test-${params.userId}`,
      url: `https://verification.didit.me/session/test-${params.userId}?cb=${encodeURIComponent(params.callbackUrl)}`,
    };
  }

  async submitOpsAttestation(params: {
    targetUserId: string;
    actorOpsUserId: string;
    status: "VERIFIED" | "REJECTED";
    source: "TRC_ADMIN" | "BVN_NIN_ATTESTED" | "AJO_LIVENESS";
    opaqueVaultRef?: string;
  }) {
    const rec: UserVerificationReference = {
      userId: params.targetUserId,
      verified: params.status === "VERIFIED",
      status: params.status,
      source: VerificationSource[params.source],
      verifiedAt: params.status === "VERIFIED" ? new Date().toISOString() : null,
      livenessChecked: params.status === "VERIFIED",
      voluntaryIdAttested: params.source === "BVN_NIN_ATTESTED",
      reusedFromTrc: params.source === "TRC_ADMIN",
      opaqueProviderRef: params.opaqueVaultRef ?? "ops-test",
    };
    this.records.set(params.targetUserId, rec);
    return rec;
  }
}

export class MemoryNotificationAdapter implements INotificationAdapter {
  readonly items: AjoNotification[] = [];
  private readonly prefs = new Map<string, NotificationPreferences>();

  async getPreferences(userId: string): Promise<NotificationPreferences> {
    return (
      this.prefs.get(userId) ?? {
        userId,
        contributions: true,
        payouts: true,
        swapsAndFlex: true,
        roomActivity: true,
        trustAndAppeals: true,
      }
    );
  }

  async updatePreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferences, "userId">>
  ) {
    const next = { ...(await this.getPreferences(userId)), ...patch };
    this.prefs.set(userId, next);
    return next;
  }

  async dispatch(params: Parameters<INotificationAdapter["dispatch"]>[0]) {
    const item: AjoNotification = {
      id: `notif_${randomUUID().slice(0, 8)}`,
      userId: params.userId,
      roomId: params.roomId,
      cycleNumber: params.cycleNumber ?? null,
      category: params.category,
      title: params.title,
      body: params.body,
      read: false,
      createdAt: new Date().toISOString(),
    };
    this.items.push(item);
    return item;
  }

  async listForUser(userId: string) {
    return this.items.filter((i) => i.userId === userId);
  }
  async markRead(userId: string, id: string) {
    const found = this.items.find((i) => i.id === id && i.userId === userId);
    if (found) found.read = true;
  }
  async markAllRead(userId: string) {
    for (const i of this.items) if (i.userId === userId) i.read = true;
  }
}

export class MemoryAjoStore implements IAjoStore {
  users = new Map<string, PublicUserProfile>();
  rooms = new Map<string, AjoRoom>();
  cycles = new Map<string, AjoCycle>();
  precommits = new Map<
    string,
    { secretHex: string; precommitmentHash: string; precommitmentCreatedAt: string }
  >();
  members = new Map<string, AjoMembership>();
  reservations = new Map<string, AjoReservation>();
  obligations = new Map<string, ContributionObligation>();
  schedules = new Map<string, PayoutScheduleSlot>();
  entitlements = new Map<string, AjoPayoutEntitlement>();
  releaseBatches = new Map<string, AjoPayoutReleaseBatch>();
  overlayEvents = new Map<string, AjoSlotOverlayEvent>();
  swaps = new Map<string, TurnSwapRequest>();
  multiSwaps = new Map<string, MultiWaySwapRequest>();
  flexOffers = new Map<string, PayoutSharingAgreement>();
  deferrals = new Map<string, PayoutDeferral>();
  rescueListings = new Map<string, RescueSeatTransfer>();
  renewals = new Map<string, RoomRenewalState>();
  messages: RoomChatMessage[] = [];
  restrictions: AjoRestriction[] = [];
  appeals: RestrictionAppeal[] = [];
  auditLogs: OpsAuditRecord[] = [];
  workerRuns: AjoWorkerRunSummary[] = [];

  private locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly ledger: IsolatedTestLedgerAdapter,
    private readonly verif: MemoryIdentityVerificationAdapter
  ) {
    guardTestOnlyHarness();
  }

  /** Serializes concurrent calls on the same key (simulates Postgres FOR UPDATE). */
  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((res) => {
      release = res;
    });
    const queued = prev.catch(() => undefined).then(() => gate);
    this.locks.set(key, queued);
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
    }
  }

  seedUser(profile: PublicUserProfile) {
    this.users.set(profile.id, profile);
    this.verif.records.set(profile.id, profile.verification);
    for (const r of profile.activeRestrictions) {
      this.restrictions.push(r);
    }
  }

  async getPublicTrustSummaries(userIds: string[]): Promise<PublicTrustSummary[]> {
    return userIds
      .map((id) => this.users.get(id))
      .filter((u): u is PublicUserProfile => Boolean(u))
      .map((u) => ({
        userId: u.id,
        completedCleanCycles: u.reputation.completedCyclesCount,
        greenAjoStars: u.reputation.greenAjoStars,
        trustScore: u.reputation.trustScore,
        activeRedDefaults: u.activeRestrictions.filter(
          (r) => r.active && r.severity === RestrictionSeverity.RED
        ).length,
      }));
  }

  async getUserProfile(userId: string) {
    const base = this.users.get(userId);
    if (!base) return null;
    const latestVerif = await this.verif.getVerificationStatus(userId);
    const active = this.restrictions.filter(
      (r) => r.userId === userId && r.active
    );
    return {
      ...base,
      verification: latestVerif,
      activeRestrictions: active,
      reputation: {
        ...base.reputation,
        unresolvedObligationsCoins: active.reduce(
          (s, r) => s + r.unresolvedAmountCoins,
          0
        ),
      },
    };
  }

  async getUserProfiles(userIds: string[]) {
    const out: PublicUserProfile[] = [];
    for (const id of userIds) {
      const p = await this.getUserProfile(id);
      if (p) out.push(p);
    }
    return out;
  }

  async listRooms() {
    return [...this.rooms.values()];
  }

  async listUserRooms(userId: string) {
    const roomIds = new Set<string>();
    for (const m of this.members.values()) {
      if (m.userId === userId) roomIds.add(m.roomId);
    }
    return [...this.rooms.values()].filter(
      (r) => r.createdByUserId === userId || roomIds.has(r.id)
    );
  }

  async getRoomByIdOrCode(idOrCode: string) {
    return (
      this.rooms.get(idOrCode) ??
      [...this.rooms.values()].find((r) => r.roomCode === idOrCode) ??
      null
    );
  }

  async listSisterRooms(roomId: string) {
    return [...this.rooms.values()].filter((r) => r.parentRoomId === roomId);
  }

  async getCurrentCycle(roomId: string) {
    const list = [...this.cycles.values()]
      .filter((c) => c.roomId === roomId)
      .sort((a, b) => b.cycleNumber - a.cycleNumber);
    return list[0] ?? null;
  }

  async getCycle(roomId: string, cycleNumber: number) {
    return (
      [...this.cycles.values()].find(
        (c) => c.roomId === roomId && c.cycleNumber === cycleNumber
      ) ?? null
    );
  }

  async listCyclesForRoom(roomId: string) {
    return [...this.cycles.values()]
      .filter((c) => c.roomId === roomId)
      .sort((a, b) => a.cycleNumber - b.cycleNumber);
  }

  async listMembers(cycleId: string) {
    return [...this.members.values()].filter((m) => m.cycleId === cycleId);
  }

  async listReservations(cycleId: string) {
    return [...this.reservations.values()].filter((r) => r.cycleId === cycleId);
  }

  async listPayoutSchedules(cycleId: string) {
    const cycleObs = [...this.obligations.values()].filter(
      (o) => o.cycleId === cycleId
    );
    return [...this.schedules.values()]
      .filter((s) => s.cycleId === cycleId)
      .sort((a, b) => a.periodIndex - b.periodIndex)
      .map((s) => ({
        ...s,
        collectedAmountCoins: cycleObs
          .filter(
            (o) =>
              o.periodIndex === s.periodIndex &&
              o.status === ContributionStatus.PAID
          )
          .reduce((sum, o) => sum + o.amountCoins, 0),
      }));
  }

  async listPayoutEntitlements(cycleId: string) {
    return [...this.entitlements.values()]
      .filter((e) => e.cycleId === cycleId)
      .sort((a, b) => a.effectiveTurn - b.effectiveTurn || a.dueLocalDate.localeCompare(b.dueLocalDate));
  }

  async listPayoutReleaseBatches(cycleId?: string) {
    return [...this.releaseBatches.values()]
      .filter((b) => !cycleId || b.cycleId === cycleId)
      .sort((a, b) => b.dueLocalDate.localeCompare(a.dueLocalDate));
  }

  async listSlotOverlayEvents(cycleId: string) {
    return [...this.overlayEvents.values()]
      .filter((e) => e.cycleId === cycleId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listObligations(filter: {
    cycleId?: string;
    userId?: string;
    slotId?: string;
    dueOnly?: boolean;
    asOfIso?: string;
  }) {
    const cutoff = Date.parse(filter.asOfIso ?? new Date().toISOString());
    return [...this.obligations.values()].filter((o) => {
      if (filter.cycleId && o.cycleId !== filter.cycleId) return false;
      if (filter.userId && o.userId !== filter.userId) return false;
      if (filter.slotId && o.slotId !== filter.slotId) return false;
      if (filter.dueOnly) {
        if (o.status === ContributionStatus.PAID) return false;
        if (Date.parse(o.dueDate) > cutoff) return false;
      }
      return true;
    });
  }

  async createRoomWithInitialCycle(input: CreateRoomStoreInput) {
    const id = randomUUID();
    const cycleId = randomUUID();
    const nowIso = new Date().toISOString();
    const precommit = createCyclePrecommitment(cycleId, nowIso);
    this.precommits.set(cycleId, precommit);

    const pool = calculatePoolBreakdown(
      input.contributionAmountCoins,
      input.maxParticipants
    );

    const room: AjoRoom = {
      id,
      roomCode: input.roomCode,
      slug: id,
      name: input.name,
      description: input.description,
      category: input.category,
      visualAccent: input.visualAccent,
      createdByUserId: input.createdByUserId,
      foundingMemberIds: [],
      parentRoomId: input.parentRoomId,
      contributionAmountCoins: input.contributionAmountCoins,
      frequency: input.frequency,
      customIntervalDays: input.customIntervalDays,
      maxParticipants: input.maxParticipants,
      currentCycleNumber: 1,
      recruitmentStatus: RoomRecruitmentStatus.RECRUITING,
      proposedStartDate: nowIso,
      contributionDueDayLabel: input.contributionDueDayLabel,
      gracePeriodHours: input.gracePeriodHours,
      reputation: {
        roomId: id,
        maturityLevel: RoomMaturityLevel.NEW,
        completedCycles: 0,
        cleanCompletedCycles: 0,
        totalSettledPayoutPositions: 0,
        successfulFinancialSettlements: 0,
        defaultIncidents: 0,
        rescueSeatReplacements: 0,
        restructuringEvents: 0,
        returningMembersCount: 0,
        hasUnresolvedObligations: false,
      },
      createdAt: nowIso,
    };
    this.rooms.set(id, room);

    const cycle: AjoCycle = {
      id: cycleId,
      roomId: id,
      cycleNumber: 1,
      contributionAmountCoins: input.contributionAmountCoins,
      frequency: input.frequency,
      customIntervalDays: input.customIntervalDays,
      participantCount: input.maxParticipants,
      grossPoolCoins: pool.grossPoolCoins,
      serviceFeeRate: 0.03,
      serviceFeeCoins: pool.serviceFeeCoins,
      netPayoutCoins: pool.netPayoutCoins,
      status: RoomRecruitmentStatus.RECRUITING,
      startDate: nowIso,
      currentPeriodIndex: 1,
      lockedAt: null,
      completedAt: null,
      precommitmentHash: precommit.precommitmentHash,
      precommitmentCreatedAt: precommit.precommitmentCreatedAt,
      allocationAudit: null,
      chatRoomId: `room-${id}-cycle-1`,
    };
    this.cycles.set(cycleId, cycle);
    return { room, cycle };
  }

  async joinAndReserveSeatAtomic(params: {
    roomId: string;
    userId: string;
    recurringDebitAuthorized: boolean;
    idempotencyKey: string;
    clientEntropy?: string;
    nowIso?: string;
  }): Promise<AtomicJoinResult> {
    return this.withLock(`room:${params.roomId}`, async () => {
      const replay = [...this.reservations.values()].find(
        (r) => r.idempotencyKey === params.idempotencyKey
      );
      if (replay) {
        return {
          ok: true,
          replayed: true,
          reservationId: replay.id,
          slotId: replay.slotId ?? null,
          cycleId: replay.cycleId,
          ledgerTxnId: replay.ledgerTxnId ?? null,
        };
      }

      const room = await this.getRoomByIdOrCode(params.roomId);
      if (!room) return { ok: false, code: "ROOM_NOT_FOUND" };
      const cycle = await this.getCurrentCycle(room.id);
      if (!cycle || cycle.status !== RoomRecruitmentStatus.RECRUITING) {
        return { ok: false, code: "CYCLE_NOT_RECRUITING" };
      }

      const cycleMembers = await this.listMembers(cycle.id);
      if (cycleMembers.length >= room.maxParticipants) {
        return { ok: false, code: "ROOM_FULL" };
      }

      const txRes = await this.ledger.executeDoubleEntry({
        idempotencyKey: `hold:${params.idempotencyKey}`,
        roomId: room.id,
        cycleNumber: cycle.cycleNumber,
        transactionType: "RESERVATION_HOLD",
        description: `Reservation hold for ${room.roomCode}`,
        entries: [
          {
            accountId: `wallet:${params.userId}`,
            accountType: "USER_WALLET",
            direction: "DEBIT",
            amountCoins: cycle.contributionAmountCoins,
          },
          {
            accountId: "platform:trc_coin:ajo_escrow",
            accountType: "ROOM_RESERVATION_ESCROW",
            direction: "CREDIT",
            amountCoins: cycle.contributionAmountCoins,
          },
        ],
      });

      if (!txRes.success) {
        return {
          ok: false,
          code: txRes.errorCode || "INSUFFICIENT_BALANCE",
        };
      }

      const nowIso = params.nowIso ?? new Date().toISOString();
      const resId = `res_${randomUUID().slice(0, 8)}`;
      const slotId = `mem_${randomUUID().slice(0, 8)}`;
      const reservation: AjoReservation = {
        id: resId,
        roomId: room.id,
        cycleId: cycle.id,
        userId: params.userId,
        slotId,
        amountCoins: cycle.contributionAmountCoins,
        status: "RESERVED",
        idempotencyKey: params.idempotencyKey,
        ledgerTxnId: txRes.ledgerTxnId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.reservations.set(resId, reservation);

      const ren = this.renewals.get(`${room.id}:${cycle.cycleNumber - 1}`);
      const isReturning = Boolean(
        ren?.memberChoices.some(
          (c) => c.userId === params.userId && c.decision !== "LEAVE_AFTER_CYCLE"
        )
      );

      const mem: AjoMembership = {
        id: slotId,
        roomId: room.id,
        cycleId: cycle.id,
        cycleNumber: cycle.cycleNumber,
        userId: params.userId,
        payoutPosition: null,
        payoutReceived: false,
        joinedAt: nowIso,
        isReturningMember: isReturning,
        recurringDebitAuthorized: params.recurringDebitAuthorized,
        recurringAuthorizedAt: nowIso,
        status: "RESERVED",
      };
      this.members.set(mem.id, mem);

      const updatedMembers = await this.listMembers(cycle.id);
      let locked = false;
      let orderedSlotIds: string[] | undefined;
      let orderedUserIds: string[] | undefined;

      if (updatedMembers.length === room.maxParticipants) {
        // Verify every distinct slot owner before locking.
        const distinctOwners = [...new Set(updatedMembers.map((m) => m.userId))];
        const unverified: string[] = [];
        for (const ownerId of distinctOwners) {
          const v = await this.verif.getVerificationStatus(ownerId);
          if (!v.verified) unverified.push(ownerId);
        }
        if (unverified.length > 0) {
          return {
            ok: true,
            replayed: false,
            reservationId: resId,
            slotId,
            cycleId: cycle.id,
            ledgerTxnId: txRes.ledgerTxnId,
            locked: false,
            code: "UNVERIFIED_SLOT_OWNER",
            unverifiedUserIds: unverified,
            seatsFilled: updatedMembers.length,
            targetMemberCount: room.maxParticipants,
          };
        }

        locked = true;
        const precommit = this.precommits.get(cycle.id);
        const audit = generateVerifiablePayoutRotation({
          cycleId: cycle.id,
          roomId: room.id,
          cycleNumber: cycle.cycleNumber,
          memberUserIds: updatedMembers.map((m) => m.id),
          precommitment: precommit,
          clientEntropy: params.clientEntropy,
        });
        orderedSlotIds = audit.resultingOrderUserIds;
        orderedUserIds = orderedSlotIds.map(
          (sid) => updatedMembers.find((x) => x.id === sid)!.userId
        );

        cycle.status = RoomRecruitmentStatus.LOCKED_ACTIVE;
        cycle.lockedAt = nowIso;
        cycle.startDate = nowIso;
        cycle.allocationAudit = {
          ...audit,
          resultingOrderUserIds: orderedUserIds,
        };
        room.recruitmentStatus = RoomRecruitmentStatus.LOCKED_ACTIVE;

        for (const r of this.reservations.values()) {
          if (r.cycleId === cycle.id && r.status === "RESERVED") {
            r.status = "CONFIRMED";
          }
        }

        const pool = calculatePoolBreakdown(
          cycle.contributionAmountCoins,
          room.maxParticipants
        );

        orderedSlotIds.forEach((sid, idx) => {
          const turn = idx + 1;
          const m = updatedMembers.find((x) => x.id === sid)!;
          const uid = m.userId;
          m.status = "ACTIVE";
          m.payoutPosition = turn;

          const { dueLocalDate, dueAtIso } = computeLagosCalendarDueAtIso({
            anchorIso: nowIso,
            frequency: cycle.frequency,
            customIntervalDays: cycle.customIntervalDays,
            periodNumber: turn - 1,
          });

          const entId = `ent_${cycle.id}_${sid}`;
          this.entitlements.set(entId, {
            id: entId,
            roomId: room.id,
            cycleId: cycle.id,
            cycleNumber: cycle.cycleNumber,
            slotId: sid,
            originalTurn: turn,
            effectiveTurn: turn,
            originalOwnerUserId: uid,
            recipientUserId: uid,
            dueLocalDate,
            dueAt: dueAtIso,
            timezone: "Africa/Lagos",
            grossAmountCoins: pool.grossPoolCoins,
            feeRate: 0.03,
            feeAmountCoins: pool.serviceFeeCoins,
            netAmountCoins: pool.netPayoutCoins,
            status: turn === 1 ? "READY" : "SCHEDULED",
            idempotencyKey: `ajo:entitlement:${cycle.id}:slot:${sid}`,
            releaseBatchId: null,
            releaseLedgerRef: null,
            releaseLedgerTxnId: null,
            releasedAt: null,
            lateRecovery: false,
            lateRecoveryReason: null,
            shareAllocations: [
              { recipientUserId: uid, amountTrc: pool.netPayoutCoins, reason: "PRIMARY_TURN" },
            ],
          });

          const schedId = `slot_${cycle.id}_${turn}`;
          this.schedules.set(schedId, {
            id: schedId,
            roomId: room.id,
            cycleId: cycle.id,
            cycleNumber: cycle.cycleNumber,
            periodIndex: turn,
            dueDate: dueAtIso,
            originalUserId: uid,
            currentRecipientUserId: uid,
            grossPoolCoins: pool.grossPoolCoins,
            serviceFeeCoins: pool.serviceFeeCoins,
            netDistributableCoins: pool.netPayoutCoins,
            collectedAmountCoins: turn === 1 ? pool.grossPoolCoins : 0,
            status: turn === 1 ? PayoutStatus.AVAILABLE : PayoutStatus.SCHEDULED,
            releasedAt: null,
            activeSwapId: null,
            activeFlexAgreementIds: [],
            shareAllocations: [
              {
                recipientUserId: uid,
                slotId: sid,
                percentage: 100,
                amountCoins: pool.netPayoutCoins,
              },
            ],
            ledgerTransactionId: null,
          });

          for (let rIdx = 1; rIdx <= room.maxParticipants; rIdx++) {
            const { dueAtIso: obDueIso } = computeLagosCalendarDueAtIso({
              anchorIso: nowIso,
              frequency: cycle.frequency,
              customIntervalDays: cycle.customIntervalDays,
              periodNumber: rIdx - 1,
            });
            const grace = new Date(
              Date.parse(obDueIso) + room.gracePeriodHours * 3600_000
            ).toISOString();
            const obId = `ob_${cycle.id}_p${rIdx}_${sid}`;
            this.obligations.set(obId, {
              id: obId,
              roomId: room.id,
              cycleId: cycle.id,
              cycleNumber: cycle.cycleNumber,
              periodIndex: rIdx,
              userId: uid,
              slotId: sid,
              amountCoins: cycle.contributionAmountCoins,
              dueDate: obDueIso,
              graceDeadline: grace,
              status:
                rIdx === 1 ? ContributionStatus.PAID : ContributionStatus.PENDING,
              attemptCount: rIdx === 1 ? 1 : 0,
              idempotencyKey: `ajo:ob:${cycle.id}:r${rIdx}:slot:${sid}`,
              paidAt: rIdx === 1 ? nowIso : null,
              ledgerTransactionId: rIdx === 1 ? txRes.ledgerTxnId ?? null : null,
              failureReason: null,
            });
          }
        });
      }

      return {
        ok: true,
        replayed: false,
        reservationId: resId,
        slotId,
        cycleId: cycle.id,
        ledgerTxnId: txRes.ledgerTxnId,
        locked,
        seatsFilled: updatedMembers.length,
        targetMemberCount: room.maxParticipants,
        orderedSlotIds,
        orderedUserIds,
      };
    });
  }

  async cancelReservationAtomic(params: {
    roomId: string;
    userId: string;
    reservationId?: string;
    slotId?: string;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicCancelResult> {
    return this.withLock(`room:${params.roomId}`, async () => {
      const room = await this.getRoomByIdOrCode(params.roomId);
      if (!room) return { ok: false, code: "ROOM_NOT_FOUND" };
      const cycle = await this.getCurrentCycle(room.id);
      if (!cycle || cycle.status !== RoomRecruitmentStatus.RECRUITING) {
        return { ok: false, code: "CANNOT_CANCEL_AFTER_LOCK" };
      }

      const res = [...this.reservations.values()].find(
        (r) =>
          r.cycleId === cycle.id &&
          r.userId === params.userId &&
          r.status === "RESERVED" &&
          (!params.reservationId || r.id === params.reservationId) &&
          (!params.slotId || r.slotId === params.slotId)
      );
      if (!res) return { ok: false, code: "RESERVATION_NOT_FOUND" };

      const txRes = await this.ledger.executeDoubleEntry({
        idempotencyKey: `release:${res.id}`,
        roomId: room.id,
        cycleNumber: cycle.cycleNumber,
        transactionType: "RESERVATION_RELEASE",
        description: `Pre-lock release for ${room.roomCode}`,
        entries: [
          {
            accountId: "platform:trc_coin:ajo_escrow",
            accountType: "ROOM_RESERVATION_ESCROW",
            direction: "DEBIT",
            amountCoins: res.amountCoins,
          },
          {
            accountId: `wallet:${params.userId}`,
            accountType: "USER_WALLET",
            direction: "CREDIT",
            amountCoins: res.amountCoins,
          },
        ],
      });
      if (!txRes.success) return { ok: false, code: "RELEASE_FAILED" };

      const cancelledSlotId = res.slotId ?? null;
      res.status = "REFUNDED";
      if (cancelledSlotId) {
        this.members.delete(cancelledSlotId);
      } else {
        for (const [mid, m] of this.members.entries()) {
          if (m.cycleId === cycle.id && m.userId === params.userId) {
            this.members.delete(mid);
            break;
          }
        }
      }
      return {
        ok: true,
        replayed: false,
        reservationId: res.id,
        slotId: cancelledSlotId,
        releasedCoins: res.amountCoins,
        ledgerTxnId: txRes.ledgerTxnId,
      };
    });
  }

  async releasePayoutEntitlementAtomic(params: {
    entitlementId: string;
    batchId?: string;
    idempotencyKey?: string;
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicReleasePayoutResult> {
    return this.withLock(`ent:${params.entitlementId}`, async () => {
      const ent = this.entitlements.get(params.entitlementId);
      if (!ent) return { ok: false, code: "ENTITLEMENT_NOT_FOUND" };
      if (ent.status === "RELEASED") {
        return {
          ok: true,
          replayed: true,
          entitlementId: ent.id,
          slotId: ent.slotId,
          ledgerTxnId: ent.releaseLedgerTxnId,
        };
      }

      const nowIso = params.nowIso ?? new Date().toISOString();
      const win = evaluateLagosPayoutWindow(ent.dueLocalDate, nowIso);
      if (win === "BEFORE_WINDOW") {
        return { ok: false, code: "PAYOUT_WINDOW_NOT_OPEN" };
      }
      if (win === "MISSED_WINDOW" && !params.allowLateRecovery) {
        return { ok: false, code: "PAYOUT_WINDOW_MISSED" };
      }

      const obs = [...this.obligations.values()].filter(
        (o) => o.cycleId === ent.cycleId && o.periodIndex === ent.effectiveTurn
      );
      const unpaid = obs.filter((o) => o.status !== ContributionStatus.PAID).length;
      if (unpaid > 0) {
        ent.status = "HOLD_UNDERFUNDED";
        return { ok: false, code: "UNDERFUNDED_POOL", unpaidCount: unpaid };
      }

      const entries: Array<{
        accountId: string;
        accountType: "USER_WALLET" | "ROOM_RESERVATION_ESCROW" | "TRC_FEE_REVENUE";
        direction: "DEBIT" | "CREDIT";
        amountCoins: number;
      }> = [
        {
          accountId: "platform:trc_coin:ajo_escrow",
          accountType: "ROOM_RESERVATION_ESCROW",
          direction: "DEBIT",
          amountCoins: ent.grossAmountCoins,
        },
        {
          accountId: "platform:trc_coin:fee",
          accountType: "TRC_FEE_REVENUE",
          direction: "CREDIT",
          amountCoins: ent.feeAmountCoins,
        },
      ];
      for (const a of ent.shareAllocations) {
        entries.push({
          accountId: `wallet:${a.recipientUserId}`,
          accountType: "USER_WALLET",
          direction: "CREDIT",
          amountCoins: a.amountTrc,
        });
      }

      const txRes = await this.ledger.executeDoubleEntry({
        idempotencyKey: ent.idempotencyKey,
        roomId: ent.roomId,
        cycleNumber: ent.cycleNumber,
        transactionType: "PAYOUT_DISBURSEMENT",
        description: `Slot entitlement payout (${ent.slotId})`,
        entries,
      });
      if (!txRes.success) return { ok: false, code: "LEDGER_POST_FAILED" };

      ent.status = "RELEASED";
      ent.releaseBatchId = params.batchId ?? ent.releaseBatchId;
      ent.releaseLedgerTxnId = txRes.ledgerTxnId ?? null;
      ent.releasedAt = nowIso;
      ent.lateRecovery = win === "MISSED_WINDOW";
      ent.lateRecoveryReason = ent.lateRecovery
        ? params.lateRecoveryReason ?? "AUDITED_LATE_RECOVERY"
        : null;

      const mem = this.members.get(ent.slotId);
      if (mem) mem.payoutReceived = true;

      const remaining = [...this.entitlements.values()].filter(
        (e) => e.cycleId === ent.cycleId && e.status !== "RELEASED"
      ).length;

      return {
        ok: true,
        replayed: false,
        entitlementId: ent.id,
        slotId: ent.slotId,
        grossPoolCoins: ent.grossAmountCoins,
        feeCoins: ent.feeAmountCoins,
        netPoolCoins: ent.netAmountCoins,
        ledgerTxnId: txRes.ledgerTxnId ?? null,
        lateRecovery: ent.lateRecovery,
        cycleCompleted: remaining === 0,
      };
    });
  }

  async sweepDuePayoutsAtomic(params?: {
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicPayoutSweepResult> {
    return this.withLock("global:payout-sweep", async () => {
      const nowIso = params?.nowIso ?? new Date().toISOString();
      const allowLate = params?.allowLateRecovery ?? false;
      let batchesClaimed = 0;
      let entitlementsReleased = 0;
      let entitlementsReplayed = 0;
      let missedWindowsDetected = 0;
      const errors: Array<{ entitlementId: string; slotId?: string; reason: string }> = [];

      const byBatchKey = new Map<string, AjoPayoutEntitlement[]>();
      for (const e of this.entitlements.values()) {
        if (e.status === "RELEASED" || e.status === "CANCELLED") continue;
        const win = evaluateLagosPayoutWindow(e.dueLocalDate, nowIso);
        if (win === "MISSED_WINDOW") {
          missedWindowsDetected += 1;
          const bKey = `${e.cycleId}:${e.dueLocalDate}`;
          if (!this.releaseBatches.has(bKey)) {
            const openIso = new Date(`${e.dueLocalDate}T00:00:00+01:00`).toISOString();
            const closeIso = new Date(Date.parse(openIso) + 3 * 3600_000).toISOString();
            this.releaseBatches.set(bKey, {
              id: `batch_${bKey}`,
              cycleId: e.cycleId,
              dueLocalDate: e.dueLocalDate,
              timezone: "Africa/Lagos",
              windowOpensAt: openIso,
              windowClosesAt: closeIso,
              status: "MISSED_WINDOW",
              idempotencyKey: `ajo:batch:${bKey}`,
              claimedAt: null,
              completedAt: null,
              missedWindowAt: nowIso,
              lateRecovery: false,
              lastError: "Payout window [00:00, 03:00) Africa/Lagos expired",
            });
          }
          if (!allowLate) continue;
        }
        if (win === "BEFORE_WINDOW") continue;
        const key = `${e.cycleId}:${e.dueLocalDate}`;
        const list = byBatchKey.get(key) ?? [];
        list.push(e);
        byBatchKey.set(key, list);
      }

      for (const [bKey, ents] of byBatchKey.entries()) {
        batchesClaimed += 1;
        const first = ents[0];
        const openIso = new Date(`${first.dueLocalDate}T00:00:00+01:00`).toISOString();
        const closeIso = new Date(Date.parse(openIso) + 3 * 3600_000).toISOString();
        const batch: AjoPayoutReleaseBatch = this.releaseBatches.get(bKey) ?? {
          id: `batch_${bKey}`,
          cycleId: first.cycleId,
          dueLocalDate: first.dueLocalDate,
          timezone: "Africa/Lagos",
          windowOpensAt: openIso,
          windowClosesAt: closeIso,
          status: "PROCESSING",
          idempotencyKey: `ajo:batch:${bKey}`,
          claimedAt: nowIso,
          completedAt: null,
          missedWindowAt: null,
          lateRecovery: allowLate,
          lastError: null,
        };
        this.releaseBatches.set(bKey, batch);

        let anyFail = false;
        for (const e of ents) {
          const res = await this.releasePayoutEntitlementAtomic({
            entitlementId: e.id,
            batchId: batch.id,
            nowIso,
            allowLateRecovery: allowLate,
            lateRecoveryReason: params?.lateRecoveryReason,
          });
          if (res.ok) {
            if (res.replayed) entitlementsReplayed += 1;
            else entitlementsReleased += 1;
          } else {
            anyFail = true;
            errors.push({
              entitlementId: e.id,
              slotId: e.slotId,
              reason: res.code ?? "RELEASE_FAILED",
            });
          }
        }
        batch.status = anyFail ? "FAILED" : "RELEASED";
        if (!anyFail) batch.completedAt = nowIso;
      }

      return {
        ok: true,
        liveFinancialsEnabled: true,
        leaseBusy: false,
        batchesClaimed,
        entitlementsReleased,
        entitlementsReplayed,
        missedWindowsDetected,
        errors,
      };
    });
  }

  async collectObligationAtomic(params: {
    obligationId: string;
    idempotencyKey: string;
    requireConsent: boolean;
    nowIso?: string;
  }): Promise<AtomicCollectResult> {
    return this.withLock(`ob:${params.obligationId}`, async () => {
      const ob = this.obligations.get(params.obligationId);
      if (!ob) return { ok: false, code: "OBLIGATION_NOT_FOUND" };
      if (ob.status === ContributionStatus.PAID) {
        return {
          ok: true,
          replayed: true,
          status: "PAID",
          ledgerTxnId: ob.ledgerTransactionId,
        };
      }

      const mem = [...this.members.values()].find(
        (m) => m.cycleId === ob.cycleId && m.userId === ob.userId
      );
      if (params.requireConsent && (!mem || !mem.recurringDebitAuthorized)) {
        return { ok: false, code: "CONSENT_REQUIRED" };
      }

      const nowIso = params.nowIso ?? new Date().toISOString();
      const txRes = await this.ledger.executeDoubleEntry({
        idempotencyKey: params.idempotencyKey || ob.idempotencyKey,
        roomId: ob.roomId,
        cycleNumber: ob.cycleNumber,
        transactionType: "SCHEDULED_CONTRIBUTION",
        description: `Round #${ob.periodIndex} collection`,
        entries: [
          {
            accountId: `wallet:${ob.userId}`,
            accountType: "USER_WALLET",
            direction: "DEBIT",
            amountCoins: ob.amountCoins,
          },
          {
            accountId: "platform:trc_coin:ajo_escrow",
            accountType: "ROOM_CYCLE_POOL",
            direction: "CREDIT",
            amountCoins: ob.amountCoins,
          },
        ],
      });

      if (!txRes.success) {
        ob.attemptCount += 1;
        ob.failureReason = txRes.errorMessage || "Wallet debit failed";

        const nowMs = Date.parse(nowIso);
        const graceMs = Date.parse(ob.graceDeadline);
        let defaultLevel: "YELLOW" | "RED" | null = null;

        if (nowMs > graceMs) {
          ob.status = ContributionStatus.OVERDUE;
          defaultLevel = mem?.payoutReceived ? "RED" : "YELLOW";
          const alreadyRestricted = this.restrictions.some(
            (r) =>
              r.userId === ob.userId &&
              r.roomId === ob.roomId &&
              r.cycleNumber === ob.cycleNumber &&
              r.active
          );
          if (!alreadyRestricted) {
            this.restrictions.push({
              id: `restr_${randomUUID().slice(0, 8)}`,
              userId: ob.userId,
              severity:
                defaultLevel === "RED"
                  ? RestrictionSeverity.RED
                  : RestrictionSeverity.YELLOW,
              reasonCode:
                defaultLevel === "RED"
                  ? "POST_PAYOUT_UNRESOLVED_DEFAULT"
                  : "PRE_PAYOUT_INCOMPLETE",
              label:
                defaultLevel === "RED"
                  ? "Active Red Marker — Post-Payout Default"
                  : "Active Yellow Marker — Contribution Ceiling",
              description: `Defaulted past grace on Round #${ob.periodIndex}`,
              previousCommitmentCoins: ob.amountCoins,
              maxAllowedContributionCoins:
                defaultLevel === "YELLOW"
                  ? computeYellowRestrictionCeiling(ob.amountCoins)
                  : 0,
              unresolvedAmountCoins: ob.amountCoins,
              roomId: ob.roomId,
              cycleNumber: ob.cycleNumber,
              active: true,
              visibleOnTrcAndDatingProfile: true,
              createdAt: nowIso,
              resolvedAt: null,
            });
          }

          for (const slot of this.schedules.values()) {
            if (
              slot.cycleId === ob.cycleId &&
              slot.periodIndex === ob.periodIndex &&
              slot.status !== PayoutStatus.RELEASED
            ) {
              slot.status = PayoutStatus.HOLD_UNDERFUNDED;
            }
          }
        } else if (nowMs > Date.parse(ob.dueDate)) {
          ob.status = ContributionStatus.OVERDUE;
        }

        return {
          ok: false,
          code: "COLLECTION_FAILED",
          status: ob.status,
          defaultLevel,
          reason: ob.failureReason,
        };
      }

      ob.status = ContributionStatus.PAID;
      ob.attemptCount += 1;
      ob.paidAt = nowIso;
      ob.ledgerTransactionId = txRes.ledgerTxnId ?? null;
      ob.failureReason = null;

      const u = this.users.get(ob.userId);
      if (u) u.reputation.completedCommitmentsCount += 1;

      const roundObs = [...this.obligations.values()].filter(
        (o) => o.cycleId === ob.cycleId && o.periodIndex === ob.periodIndex
      );
      const allPaid = roundObs.every((o) => o.status === ContributionStatus.PAID);
      if (allPaid) {
        for (const slot of this.schedules.values()) {
          if (
            slot.cycleId === ob.cycleId &&
            slot.periodIndex === ob.periodIndex &&
            slot.status !== PayoutStatus.RELEASED
          ) {
            slot.status = PayoutStatus.AVAILABLE;
          }
        }
      }

      return {
        ok: true,
        replayed: false,
        status: "PAID",
        ledgerTxnId: ob.ledgerTransactionId,
        roundFullyFunded: allPaid,
      };
    });
  }

  async releasePayoutAtomic(params: {
    cycleId: string;
    periodIndex: number;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicReleasePayoutResult> {
    return this.withLock(`payout:${params.cycleId}:${params.periodIndex}`, async () => {
      const cycle = this.cycles.get(params.cycleId);
      if (!cycle) return { ok: false, code: "CYCLE_NOT_FOUND" };
      const room = this.rooms.get(cycle.roomId)!;

      const slot = [...this.schedules.values()].find(
        (s) => s.cycleId === params.cycleId && s.periodIndex === params.periodIndex
      );
      if (!slot) return { ok: false, code: "SCHEDULE_NOT_FOUND" };
      if (slot.status === PayoutStatus.RELEASED) {
        return {
          ok: true,
          replayed: true,
          ledgerTxnId: slot.ledgerTransactionId,
        };
      }

      const unpaid = [...this.obligations.values()].filter(
        (o) =>
          o.cycleId === params.cycleId &&
          o.periodIndex === params.periodIndex &&
          o.status !== ContributionStatus.PAID
      );

      if (unpaid.length > 0) {
        slot.status = PayoutStatus.HOLD_UNDERFUNDED;
        return {
          ok: false,
          code: "UNDERFUNDED_POOL",
          unpaidCount: unpaid.length,
        };
      }

      const txRes = await this.ledger.executeDoubleEntry({
        idempotencyKey: params.idempotencyKey || `payout:${slot.id}`,
        roomId: room.id,
        cycleNumber: cycle.cycleNumber,
        transactionType: "PAYOUT_DISBURSEMENT",
        description: `Round #${slot.periodIndex} pool release`,
        entries: [
          {
            accountId: "platform:trc_coin:ajo_escrow",
            accountType: "ROOM_CYCLE_POOL",
            direction: "DEBIT",
            amountCoins: slot.grossPoolCoins,
          },
          {
            accountId: "platform:trc_coin:fee",
            accountType: "TRC_FEE_REVENUE",
            direction: "CREDIT",
            amountCoins: slot.serviceFeeCoins,
          },
          ...slot.shareAllocations.map((a) => ({
            accountId: `wallet:${a.recipientUserId}`,
            accountType: "USER_WALLET" as const,
            direction: "CREDIT" as const,
            amountCoins: a.amountCoins,
          })),
        ],
      });

      if (!txRes.success) return { ok: false, code: "LEDGER_RELEASE_FAILED" };

      const nowIso = params.nowIso ?? new Date().toISOString();
      slot.status = PayoutStatus.RELEASED;
      slot.releasedAt = nowIso;
      slot.ledgerTransactionId = txRes.ledgerTxnId ?? null;

      for (const m of this.members.values()) {
        if (m.cycleId === cycle.id && m.userId === slot.currentRecipientUserId) {
          m.payoutReceived = true;
        }
      }

      const completed = params.periodIndex >= room.maxParticipants;
      if (completed) {
        cycle.status = RoomRecruitmentStatus.COMPLETED_RENEWAL;
        cycle.completedAt = nowIso;
        room.recruitmentStatus = RoomRecruitmentStatus.COMPLETED_RENEWAL;
        const hasDefault = [...this.obligations.values()].some(
          (o) => o.cycleId === cycle.id && o.status === ContributionStatus.OVERDUE
        );
        if (!hasDefault) {
          room.reputation.cleanCompletedCycles += 1;
          room.reputation.completedCycles += 1;
          room.reputation.maturityLevel = computeRoomMaturityLevel(
            room.reputation.cleanCompletedCycles
          );
          for (const m of this.members.values()) {
            if (m.cycleId === cycle.id) {
              m.status = "COMPLETED";
              const u = this.users.get(m.userId);
              if (u) {
                u.reputation.completedCyclesCount += 1;
                u.reputation.greenAjoStars += 1;
                u.reputation.completedHistory.push({
                  roomId: room.id,
                  roomName: room.name,
                  cycleNumber: cycle.cycleNumber,
                  contributionAmountCoins: cycle.contributionAmountCoins,
                  frequency: cycle.frequency,
                  customIntervalDays: cycle.customIntervalDays,
                  completedAt: nowIso,
                  cleanCompletion: true,
                });
              }
            }
          }
        }
      } else {
        cycle.currentPeriodIndex = params.periodIndex + 1;
      }

      return {
        ok: true,
        replayed: false,
        grossPoolCoins: slot.grossPoolCoins,
        feeCoins: slot.serviceFeeCoins,
        netPoolCoins: slot.netDistributableCoins,
        ledgerTxnId: slot.ledgerTransactionId,
        cycleCompleted: completed,
      };
    });
  }

  async listTurnSwaps(cycleId: string) {
    return [...this.swaps.values()].filter((s) => s.cycleId === cycleId);
  }
  async insertTurnSwap(swap: Omit<TurnSwapRequest, "id">) {
    const row: TurnSwapRequest = { id: `sw_${randomUUID().slice(0, 8)}`, ...swap };
    this.swaps.set(row.id, row);
    return row;
  }
  async updateTurnSwapStatus(swapId: string, patch: Partial<TurnSwapRequest>) {
    const row = this.swaps.get(swapId);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async executeTurnSwapAtomic(params: { offerId: string; actorUserId: string; nowIso?: string }) {
    return this.withLock(`swap:${params.offerId}`, async () => {
      const offer = this.swaps.get(params.offerId);
      if (!offer) return { ok: false, code: "SWAP_NOT_FOUND" };
      if (!offer.agreedByUserIds.includes(params.actorUserId)) {
        offer.agreedByUserIds.push(params.actorUserId);
      }
      if (
        !(
          offer.agreedByUserIds.includes(offer.requesterUserId) &&
          offer.agreedByUserIds.includes(offer.targetUserId)
        )
      ) {
        return { ok: true, executed: false, awaitingOtherParty: true };
      }

      const mA = [...this.members.values()].find(
        (m) => m.cycleId === offer.cycleId && m.userId === offer.requesterUserId
      )!;
      const mB = [...this.members.values()].find(
        (m) => m.cycleId === offer.cycleId && m.userId === offer.targetUserId
      )!;
      mA.payoutPosition = offer.proposedRequesterNewPeriod;
      mB.payoutPosition = offer.proposedTargetNewPeriod;

      for (const s of this.schedules.values()) {
        if (s.cycleId === offer.cycleId && s.periodIndex === offer.requesterOriginalPeriod) {
          s.currentRecipientUserId = offer.targetUserId;
          s.shareAllocations = [{ recipientUserId: offer.targetUserId, percentage: 100, amountCoins: s.netDistributableCoins }];
        } else if (s.cycleId === offer.cycleId && s.periodIndex === offer.targetOriginalPeriod) {
          s.currentRecipientUserId = offer.requesterUserId;
          s.shareAllocations = [{ recipientUserId: offer.requesterUserId, percentage: 100, amountCoins: s.netDistributableCoins }];
        }
      }

      offer.status = SwapStatus.ACCEPTED;
      offer.resolvedAt = params.nowIso ?? new Date().toISOString();
      return { ok: true, executed: true };
    });
  }

  async listMultiWaySwaps(cycleId: string) {
    return [...this.multiSwaps.values()].filter((s) => s.cycleId === cycleId);
  }
  async insertMultiWaySwap(swap: Omit<MultiWaySwapRequest, "id">) {
    const row: MultiWaySwapRequest = { id: `msw_${randomUUID().slice(0, 8)}`, ...swap };
    this.multiSwaps.set(row.id, row);
    return row;
  }
  async executeMultiWaySwapAtomic(params: { swapId: string; actorUserId: string; nowIso?: string }) {
    return this.withLock(`mswap:${params.swapId}`, async () => {
      const sw = this.multiSwaps.get(params.swapId);
      if (!sw) return { ok: false, code: "MULTIWAY_NOT_FOUND" };
      const leg = sw.legs.find((l) => l.userId === params.actorUserId);
      if (!leg) return { ok: false, code: "NOT_REQUIRED_PARTICIPANT" };
      leg.accepted = true;

      if (!sw.legs.every((l) => l.accepted)) {
        return { ok: true, executed: false };
      }

      for (const l of sw.legs) {
        const mem = [...this.members.values()].find(
          (m) => m.cycleId === sw.cycleId && m.userId === l.userId
        )!;
        mem.payoutPosition = l.toPeriod;
        const slot = [...this.schedules.values()].find(
          (s) => s.cycleId === sw.cycleId && s.periodIndex === l.toPeriod
        );
        if (slot) {
          slot.currentRecipientUserId = l.userId;
          slot.shareAllocations = [
            { recipientUserId: l.userId, percentage: 100, amountCoins: slot.netDistributableCoins },
          ];
        }
      }
      sw.status = SwapStatus.ACCEPTED;
      sw.resolvedAt = params.nowIso ?? new Date().toISOString();
      return { ok: true, executed: true };
    });
  }
  async rejectMultiWaySwap(swapId: string, nowIso: string) {
    const sw = this.multiSwaps.get(swapId);
    if (sw) {
      sw.status = SwapStatus.DECLINED;
      sw.resolvedAt = nowIso;
    }
  }

  async listFlexOffers(cycleId: string) {
    return [...this.flexOffers.values()].filter((f) => f.cycleId === cycleId);
  }
  async insertFlexOffer(offer: Omit<PayoutSharingAgreement, "id">) {
    const row: PayoutSharingAgreement = { id: `flex_${randomUUID().slice(0, 8)}`, ...offer };
    this.flexOffers.set(row.id, row);
    return row;
  }
  async updateFlexOffer(offerId: string, patch: Partial<PayoutSharingAgreement>) {
    const row = this.flexOffers.get(offerId);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async acceptFlexAtomic(params: { offerId: string; actorUserId: string; nowIso?: string }) {
    return this.withLock(`flex:${params.offerId}`, async () => {
      const ag = this.flexOffers.get(params.offerId);
      if (!ag) return { ok: false, code: "FLEX_NOT_FOUND" };
      if (params.actorUserId !== ag.targetUserId) {
        return { ok: false, code: "PARTNER_APPROVAL_REQUIRED" };
      }

      const applyOnSlot = (periodIdx: number, pct: number, partnerId: string) => {
        const slot = [...this.schedules.values()].find(
          (s) => s.cycleId === ag.cycleId && s.periodIndex === periodIdx
        );
        if (!slot) return false;
        const otherPct = slot.shareAllocations
          .filter((a) => a.recipientUserId !== slot.currentRecipientUserId)
          .reduce((s, a) => s + a.percentage, 0);
        if (otherPct + pct >= 100) return false;

        const partnerAmt = Math.floor((slot.netDistributableCoins * pct) / 100);
        const others = slot.shareAllocations.filter(
          (a) => a.recipientUserId !== slot.currentRecipientUserId
        );
        const otherSum = others.reduce((s, a) => s + a.amountCoins, 0);
        const ownerAmt = slot.netDistributableCoins - otherSum - partnerAmt;
        slot.shareAllocations = [
          {
            recipientUserId: slot.currentRecipientUserId,
            percentage: 100 - otherPct - pct,
            amountCoins: ownerAmt,
          },
          ...others,
          { recipientUserId: partnerId, percentage: pct, amountCoins: partnerAmt },
        ];
        return true;
      };

      if (!applyOnSlot(ag.targetPeriodIndex, ag.requestedPercentOfTarget, ag.requesterUserId)) {
        return { ok: false, code: "FLEX_EXCEEDS_NET_POOL" };
      }
      if (ag.agreementType === "RECIPROCAL" && ag.reciprocalPercentOfRequester > 0) {
        if (!applyOnSlot(ag.requesterPeriodIndex, ag.reciprocalPercentOfRequester, ag.targetUserId)) {
          return { ok: false, code: "FLEX_EXCEEDS_NET_POOL" };
        }
      }

      ag.status = FlexStatus.ACCEPTED;
      ag.targetAcceptedAt = params.nowIso ?? new Date().toISOString();
      return { ok: true, accepted: true };
    });
  }

  async listDeferrals(cycleId: string) {
    return [...this.deferrals.values()].filter((d) => d.cycleId === cycleId);
  }
  async insertDeferral(d: Omit<PayoutDeferral, "id">) {
    const row: PayoutDeferral = { id: `def_${randomUUID().slice(0, 8)}`, ...d };
    this.deferrals.set(row.id, row);
    return row;
  }
  async updateDeferralStatus(deferralId: string, patch: Partial<PayoutDeferral>) {
    const d = this.deferrals.get(deferralId);
    if (d) Object.assign(d, patch);
  }
  async acceptDeferralVolunteerAtomic(params: {
    deferralId: string;
    volunteerUserId?: string;
    volunteerSlotId?: string;
    directTargetTurn?: number;
    nowIso?: string;
  }) {
    const d = this.deferrals.get(params.deferralId);
    if (!d || d.status !== DeferralStatus.OPEN) return { ok: false, code: "DEFERRAL_NOT_OPEN" };
    const req = [...this.members.values()].find(
      (m) =>
        m.cycleId === d.cycleId &&
        m.userId === d.deferringUserId &&
        m.status === "ACTIVE" &&
        (!d.requesterSlotId || m.id === d.requesterSlotId)
    );
    if (!req) return { ok: false, code: "REQUESTER_NOT_FOUND" };

    if (!params.volunteerSlotId && params.directTargetTurn) {
      req.payoutPosition = params.directTargetTurn;
      const reqEnt = [...this.entitlements.values()].find(
        (e) => e.cycleId === d.cycleId && e.slotId === req.id
      );
      const targetEnt = [...this.entitlements.values()].find(
        (e) => e.cycleId === d.cycleId && e.effectiveTurn === params.directTargetTurn
      );
      if (reqEnt && targetEnt) {
        reqEnt.effectiveTurn = targetEnt.effectiveTurn;
        reqEnt.dueLocalDate = targetEnt.dueLocalDate;
        reqEnt.dueAt = targetEnt.dueAt;
      }
      d.volunteerOriginalPeriodIndex = params.directTargetTurn;
      d.status = DeferralStatus.ACCEPTED;
      d.resolvedAt = params.nowIso ?? new Date().toISOString();
      return { ok: true, volunteerRound: params.directTargetTurn };
    }

    const vol = [...this.members.values()].find(
      (m) =>
        m.cycleId === d.cycleId &&
        m.status === "ACTIVE" &&
        (params.volunteerSlotId
          ? m.id === params.volunteerSlotId
          : m.userId === params.volunteerUserId)
    );
    if (!vol || !vol.payoutPosition || vol.payoutPosition <= d.originalPeriodIndex) {
      return { ok: false, code: "VOLUNTEER_NOT_ELIGIBLE" };
    }
    const volRound = vol.payoutPosition;
    vol.payoutPosition = d.originalPeriodIndex;
    req.payoutPosition = volRound;
    d.volunteerUserId = vol.userId;
    d.volunteerSlotId = vol.id;
    d.volunteerOriginalPeriodIndex = volRound;
    d.status = DeferralStatus.ACCEPTED;
    d.resolvedAt = params.nowIso ?? new Date().toISOString();
    return { ok: true, volunteerRound: volRound };
  }

  async listRescueListings(filter?: { roomId?: string; cycleId?: string; status?: string }) {
    return [...this.rescueListings.values()].filter((r) => {
      if (filter?.roomId && r.roomId !== filter.roomId) return false;
      if (filter?.cycleId && r.cycleId !== filter.cycleId) return false;
      if (filter?.status && r.status !== filter.status) return false;
      return true;
    });
  }
  async getRescueListing(id: string) {
    return this.rescueListings.get(id) ?? null;
  }
  async insertRescueListing(listing: Omit<RescueSeatTransfer, "id">) {
    const row: RescueSeatTransfer = { id: `rsc_${randomUUID().slice(0, 8)}`, ...listing };
    this.rescueListings.set(row.id, row);
    return row;
  }
  async updateRescueListing(id: string, patch: Partial<RescueSeatTransfer>) {
    const row = this.rescueListings.get(id);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async executeRescueTransferAtomic(params: { listingId: string; idempotencyKey: string; nowIso?: string }) {
    const l = this.rescueListings.get(params.listingId);
    if (!l || !l.incomingUserId || !l.incomingAcceptedAt) {
      return { ok: false, code: "DUAL_CONSENT_REQUIRED" };
    }
    const txRes = await this.ledger.executeDoubleEntry({
      idempotencyKey: `rescue:${l.id}`,
      roomId: l.roomId,
      cycleNumber: 1,
      transactionType: "RESCUE_SEAT_SETTLEMENT",
      description: `Rescue seat settlement`,
      entries: [
        { accountId: `wallet:${l.incomingUserId}`, accountType: "USER_WALLET", direction: "DEBIT", amountCoins: l.proposedSettlementCoins },
        { accountId: `wallet:${l.outgoingUserId}`, accountType: "USER_WALLET", direction: "CREDIT", amountCoins: l.proposedSettlementCoins },
      ],
    });
    if (!txRes.success) return { ok: false, code: "SETTLEMENT_FAILED" };

    const outMem = [...this.members.values()].find(
      (m) => m.cycleId === l.cycleId && m.userId === l.outgoingUserId
    )!;
    outMem.status = "REPLACED_OUT";
    outMem.payoutPosition = null;

    const inMem: AjoMembership = {
      id: `mem_${randomUUID().slice(0, 8)}`,
      roomId: l.roomId,
      cycleId: l.cycleId,
      cycleNumber: outMem.cycleNumber,
      userId: l.incomingUserId,
      payoutPosition: l.payoutPosition,
      payoutReceived: false,
      joinedAt: params.nowIso ?? new Date().toISOString(),
      isReturningMember: false,
      recurringDebitAuthorized: true,
      recurringAuthorizedAt: params.nowIso ?? new Date().toISOString(),
      status: "ACTIVE",
    };
    this.members.set(inMem.id, inMem);

    for (const o of this.obligations.values()) {
      if (o.cycleId === l.cycleId && o.userId === l.outgoingUserId && o.status !== ContributionStatus.PAID) {
        o.userId = l.incomingUserId;
      }
    }
    for (const s of this.schedules.values()) {
      if (s.cycleId === l.cycleId && s.currentRecipientUserId === l.outgoingUserId && s.status !== PayoutStatus.RELEASED) {
        s.currentRecipientUserId = l.incomingUserId;
        s.shareAllocations = [{ recipientUserId: l.incomingUserId, percentage: 100, amountCoins: s.netDistributableCoins }];
      }
    }

    l.status = RescueSeatStatus.COMPLETED;
    l.completedAt = params.nowIso ?? new Date().toISOString();
    return { ok: true, ledgerTxnId: txRes.ledgerTxnId ?? null };
  }

  async getRenewalState(roomId: string, fromCycleNumber: number) {
    return this.renewals.get(`${roomId}:${fromCycleNumber}`) ?? null;
  }

  async upsertRenewalDecision(params: Parameters<IAjoStore["upsertRenewalDecision"]>[0]) {
    const key = `${params.roomId}:${params.fromCycleNumber}`;
    const existing = this.renewals.get(key) ?? {
      roomId: params.roomId,
      completedCycleNumber: params.fromCycleNumber,
      proposedUpgradeAmountCoins: params.proposedAmountCoins,
      proposedByUserId: params.userId,
      memberChoices: [],
      agreedNextAmountCoins: params.proposedAmountCoins,
      sisterRoomIds: [],
      launchedNextCycle: false,
    };
    existing.memberChoices = existing.memberChoices.filter((c) => c.userId !== params.userId);
    existing.memberChoices.push({
      userId: params.userId,
      decision: params.decision === "CONTINUE" ? ("CONTINUE_SAME" as RoomRenewalState["memberChoices"][number]["decision"]) : ("LEAVE_AFTER_CYCLE" as RoomRenewalState["memberChoices"][number]["decision"]),
      proposedAmountCoins: params.proposedAmountCoins,
      decidedAt: new Date().toISOString(),
    });
    existing.agreedNextAmountCoins = params.proposedAmountCoins;
    this.renewals.set(key, existing);
    return existing;
  }

  async launchRenewalAtomic(params: { roomId: string; fromCycleNumber: number; nowIso?: string }) {
    const room = await this.getRoomByIdOrCode(params.roomId);
    const ren = this.renewals.get(`${params.roomId}:${params.fromCycleNumber}`);
    if (!room || !ren) return { ok: false, code: "RENEWAL_NOT_FOUND" };
    const returning = ren.memberChoices
      .filter((c) => c.decision !== "LEAVE_AFTER_CYCLE")
      .map((c) => c.userId);
    if (returning.length < 1) return { ok: false, code: "NO_RETURNING_MEMBERS" };

    const nextCycleNumber = params.fromCycleNumber + 1;
    const cycleId = randomUUID();
    const nowIso = params.nowIso ?? new Date().toISOString();
    const precommit = createCyclePrecommitment(cycleId, nowIso);
    this.precommits.set(cycleId, precommit);

    const pool = calculatePoolBreakdown(ren.agreedNextAmountCoins, room.maxParticipants);
    const nextCycle: AjoCycle = {
      id: cycleId,
      roomId: room.id,
      cycleNumber: nextCycleNumber,
      contributionAmountCoins: ren.agreedNextAmountCoins,
      frequency: room.frequency,
      customIntervalDays: room.customIntervalDays,
      participantCount: room.maxParticipants,
      grossPoolCoins: pool.grossPoolCoins,
      serviceFeeRate: 0.03,
      serviceFeeCoins: pool.serviceFeeCoins,
      netPayoutCoins: pool.netPayoutCoins,
      status: RoomRecruitmentStatus.RECRUITING,
      startDate: nowIso,
      currentPeriodIndex: 1,
      lockedAt: null,
      completedAt: null,
      precommitmentHash: precommit.precommitmentHash,
      precommitmentCreatedAt: precommit.precommitmentCreatedAt,
      allocationAudit: null,
      chatRoomId: `room-${room.id}-cycle-${nextCycleNumber}`,
    };
    this.cycles.set(cycleId, nextCycle);
    room.currentCycleNumber = nextCycleNumber;
    room.contributionAmountCoins = ren.agreedNextAmountCoins;
    room.recruitmentStatus = RoomRecruitmentStatus.RECRUITING;
    ren.launchedNextCycle = true;

    return {
      ok: true,
      newCycleId: cycleId,
      cycleNumber: nextCycleNumber,
      returningUserIds: returning,
    };
  }

  async listChatMessages(roomId: string, cycleNumber: number) {
    return this.messages.filter(
      (m) => m.roomId === roomId && m.cycleNumber === cycleNumber
    );
  }
  async insertChatMessage(msg: Omit<RoomChatMessage, "id">) {
    const row: RoomChatMessage = { id: `msg_${randomUUID().slice(0, 8)}`, ...msg };
    this.messages.push(row);
    return row;
  }
  async toggleChatReaction(messageId: string, userId: string, emoji: string) {
    const msg = this.messages.find((m) => m.id === messageId);
    if (!msg) return null;
    const set = new Set(msg.reactions[emoji] ?? []);
    if (set.has(userId)) set.delete(userId);
    else set.add(userId);
    msg.reactions[emoji] = [...set];
    return msg;
  }

  async listRestrictions(filter?: { userId?: string; activeOnly?: boolean }) {
    return this.restrictions.filter((r) => {
      if (filter?.userId && r.userId !== filter.userId) return false;
      if (filter?.activeOnly && !r.active) return false;
      return true;
    });
  }
  async createRestriction(r: Omit<AjoRestriction, "id">) {
    const row: AjoRestriction = { id: `restr_${randomUUID().slice(0, 8)}`, ...r };
    this.restrictions.push(row);
    return row;
  }
  async updateRestriction(restrictionId: string, patch: Partial<AjoRestriction>) {
    const row = this.restrictions.find((r) => r.id === restrictionId);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async listAppeals(filter?: { userId?: string; status?: string }) {
    return this.appeals.filter((a) => {
      if (filter?.userId && a.userId !== filter.userId) return false;
      if (filter?.status && a.status !== filter.status) return false;
      return true;
    });
  }
  async insertAppeal(appeal: Omit<RestrictionAppeal, "id">) {
    const row: RestrictionAppeal = { id: `ap_${randomUUID().slice(0, 8)}`, ...appeal };
    this.appeals.push(row);
    return row;
  }
  async updateAppeal(appealId: string, patch: Partial<RestrictionAppeal>) {
    const row = this.appeals.find((a) => a.id === appealId);
    if (!row) return null;
    Object.assign(row, patch);
    return row;
  }
  async setRoomStatusAsOps(params: {
    roomId: string;
    cycleId: string;
    roomStatus: RoomRecruitmentStatus;
    tier?: RoomMaturityLevel;
  }) {
    const r = this.rooms.get(params.roomId);
    const c = this.cycles.get(params.cycleId);
    if (r) {
      r.recruitmentStatus = params.roomStatus;
      if (params.tier) r.reputation.maturityLevel = params.tier;
    }
    if (c) c.status = params.roomStatus;
  }
  async insertOpsAuditLog(log: Omit<OpsAuditRecord, "id">) {
    const row: OpsAuditRecord = { id: `aud_${randomUUID().slice(0, 8)}`, ...log };
    this.auditLogs.push(row);
    return row;
  }
  async listOpsAuditLogs(limit = 100) {
    return this.auditLogs.slice(-limit).reverse();
  }
  async recordWorkerRun(run: Omit<AjoWorkerRunSummary, "id">) {
    const row: AjoWorkerRunSummary = { id: `run_${randomUUID().slice(0, 8)}`, ...run };
    this.workerRuns.push(row);
    return row;
  }
  async listWorkerRuns(limit = 30) {
    return this.workerRuns.slice(-limit).reverse();
  }
}

export function createIsolatedAjoTestHarness(
  balances: Record<string, number> = {}
) {
  guardTestOnlyHarness();
  const ledger = new IsolatedTestLedgerAdapter(balances);
  const verif = new MemoryIdentityVerificationAdapter();
  const notif = new MemoryNotificationAdapter();
  const store = new MemoryAjoStore(ledger, verif);
  const service = new AjoService(store, ledger, verif, notif, {
    enforceRealValueFlag: false,
  });

  const makeUser = (
    id: string,
    opts?: Partial<PublicUserProfile> & { verified?: boolean; source?: VerificationSource }
  ): PublicUserProfile => {
    const prof: PublicUserProfile = {
      id,
      username: id,
      displayName: opts?.displayName ?? id,
      avatarUrl: null,
      role: opts?.role ?? "MEMBER",
      bio: "",
      locationLabel: "Lagos",
      joinedTrcAt: "2026-01-01T00:00:00.000Z",
      verification: opts?.verification ?? {
        userId: id,
        verified: opts?.verified ?? true,
        status: (opts?.verified ?? true) ? "VERIFIED" : "UNVERIFIED",
        source: opts?.source ?? VerificationSource.TRC_DATING,
        verifiedAt: (opts?.verified ?? true) ? "2026-01-01T00:00:00.000Z" : null,
        livenessChecked: opts?.verified ?? true,
        voluntaryIdAttested: false,
        reusedFromTrc: (opts?.source ?? VerificationSource.TRC_DATING) !== VerificationSource.AJO_LIVENESS,
      },
      reputation: opts?.reputation ?? {
        userId: id,
        greenAjoStars: 0,
        completedCyclesCount: 0,
        completedCommitmentsCount: 0,
        highestCompletedAmountCoins: 0,
        highestCompletedFrequency: null,
        missedContributionsCount: 0,
        defaultsCount: 0,
        resolvedDefaultsCount: 0,
        unresolvedObligationsCoins: 0,
        payoutsReceivedCount: 0,
        swapsCompletedCount: 0,
        flexAgreementsCompletedCount: 0,
        trustScore: 75,
        completedHistory: [],
      },
      activeRestrictions: opts?.activeRestrictions ?? [],
    };
    store.seedUser(prof);
    return prof;
  };

  return { service, store, ledger, verif, notif, makeUser };
}
