import { createServiceRoleClient } from "@/lib/automation-auth";
import { AjoDomainError } from "./errors";
import {
  fromDbFrequency,
  mapAppealRow,
  mapChatMessageRow,
  mapCycleRow,
  mapDeferralRow,
  mapFlexRow,
  mapMemberRow,
  mapMultiWaySwapRow,
  mapObligationRow,
  mapOpsAuditRow,
  mapPayoutEntitlementRow,
  mapPayoutReleaseBatchRow,
  mapRescueRow,
  mapReservationRow,
  mapRestrictionRow,
  mapRoomRow,
  mapScheduleRow,
  mapSlotOverlayEventRow,
  mapSwapRow,
  toDbCategory,
  toDbFrequency,
  toDbRoomStatus,
  toDbTier,
  type DbRow,
} from "./db-mappers";
import { computeRoomMaturityLevel } from "./rules";
import type { IIdentityVerificationAdapter } from "./adapters/types";
import type {
  AtomicCancelResult,
  AtomicCollectResult,
  AtomicJoinResult,
  AtomicPayoutSweepResult,
  AtomicReleasePayoutResult,
  CreateRoomStoreInput,
  IAjoStore,
  PublicTrustSummary,
} from "./store";
import {
  ContributionFrequency,
  ContributionStatus,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  type AjoCycle,
  type AjoMembership,
  type AjoPayoutEntitlement,
  type AjoPayoutReleaseBatch,
  type AjoReservation,
  type AjoRestriction,
  type AjoRoom,
  type AjoSlotOverlayEvent,
  type AjoWorkerRunSummary,
  type ContributionObligation,
  type MultiWaySwapRequest,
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
} from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SupabaseAjoStore implements IAjoStore {
  constructor(private readonly verification: IIdentityVerificationAdapter) {}

  private db() {
    const client = createServiceRoleClient();
    if (!client) {
      throw new AjoDomainError(
        "DATABASE_UNAVAILABLE",
        "TRC Supabase service role key is not configured.",
        503
      );
    }
    return client;
  }

  async getPublicTrustSummaries(userIds: string[]): Promise<PublicTrustSummary[]> {
    const unique = [...new Set(userIds.filter((id) => UUID_RE.test(id)))];
    if (unique.length === 0) return [];
    const { data, error } = await this.db().rpc("trc_ajo_public_trust_summaries", {
      p_user_ids: unique,
    });
    if (error || !data) return [];
    return (data as DbRow[]).map((r) => ({
      userId: String(r.user_id),
      completedCleanCycles: Number(r.completed_clean_cycles ?? 0),
      greenAjoStars: Number(r.ajo_stars ?? 0),
      trustScore: Number(r.trust_score ?? 75),
      activeRedDefaults: Number(r.active_red_defaults ?? 0),
    }));
  }

  async getUserProfile(userId: string): Promise<PublicUserProfile | null> {
    const list = await this.getUserProfiles([userId]);
    return list[0] ?? null;
  }

  async getUserProfiles(userIds: string[]): Promise<PublicUserProfile[]> {
    const unique = [...new Set(userIds.filter((id) => UUID_RE.test(id)))];
    if (unique.length === 0) return [];
    const db = this.db();

    const [{ data: profiles }, { data: trustRows }, { data: restRows }, verifs] =
      await Promise.all([
        db
          .from("profiles")
          .select("id, username, display_name, avatar_url, bio, role, created_at")
          .in("id", unique),
        db.from("ajo_trust_metrics").select("*").in("user_id", unique),
        db
          .from("ajo_restrictions")
          .select("*")
          .in("user_id", unique)
          .in("status", ["ACTIVE", "APPEAL_PENDING"]),
        Promise.all(unique.map((id) => this.verification.getVerificationStatus(id))),
      ]);

    const trustMap = new Map<string, DbRow>();
    for (const t of (trustRows as DbRow[] | null) ?? []) {
      trustMap.set(String(t.user_id), t);
    }

    const verifMap = new Map(verifs.map((v) => [v.userId, v]));
    const restMap = new Map<string, AjoRestriction[]>();
    for (const r of (restRows as DbRow[] | null) ?? []) {
      const mapped = mapRestrictionRow(r);
      const bucket = restMap.get(mapped.userId) ?? [];
      bucket.push(mapped);
      restMap.set(mapped.userId, bucket);
    }

    return ((profiles as DbRow[] | null) ?? []).map((p) => {
      const uid = String(p.id);
      const tm = trustMap.get(uid);
      const activeRestrictions = restMap.get(uid) ?? [];
      const unresolved = activeRestrictions.reduce(
        (sum, item) => sum + item.unresolvedAmountCoins,
        0
      );
      const verification = verifMap.get(uid)!;

      return {
        id: uid,
        username: String(p.username ?? uid),
        displayName: String(p.display_name || p.username || "Member"),
        avatarUrl: p.avatar_url ? String(p.avatar_url) : null,
        role:
          p.role === "mumcy_imisi" ||
          p.role === "chief_moderator" ||
          p.role === "moderator"
            ? "OPS_AUDITOR"
            : "MEMBER",
        trcClanRole: String(p.role),
        bio: String(p.bio ?? ""),
        locationLabel: "TRC Member",
        joinedTrcAt: String(p.created_at),
        verification,
        reputation: {
          userId: uid,
          greenAjoStars: Number(tm?.ajo_stars ?? 0),
          completedCyclesCount: Number(tm?.completed_clean_cycles ?? 0),
          completedCommitmentsCount: Number(tm?.total_contributions_paid ?? 0),
          highestCompletedAmountCoins: Number(tm?.highest_completed_amount_trc ?? 0),
          highestCompletedFrequency: tm?.highest_completed_frequency
            ? fromDbFrequency(String(tm.highest_completed_frequency))
            : null,
          highestCompletedCustomDays: tm?.highest_completed_custom_days
            ? Number(tm.highest_completed_custom_days)
            : undefined,
          missedContributionsCount:
            Number(tm?.yellow_defaults_history ?? 0) +
            Number(tm?.red_defaults_history ?? 0),
          defaultsCount:
            Number(tm?.yellow_defaults_history ?? 0) +
            Number(tm?.red_defaults_history ?? 0),
          resolvedDefaultsCount: 0,
          unresolvedObligationsCoins: unresolved,
          payoutsReceivedCount: 0,
          swapsCompletedCount: 0,
          flexAgreementsCompletedCount: 0,
          trustScore: Number(tm?.trust_score ?? 75),
          completedHistory: [],
        },
        activeRestrictions,
      };
    });
  }

  async listRooms(): Promise<AjoRoom[]> {
    const { data, error } = await this.db()
      .from("ajo_rooms")
      .select("*")
      .eq("is_public", true)
      .order("created_at", { ascending: false });
    if (error || !data) return [];
    return (data as DbRow[]).map(mapRoomRow);
  }

  async listUserRooms(userId: string): Promise<AjoRoom[]> {
    const db = this.db();
    const [{ data: memRows }, { data: createdRows }] = await Promise.all([
      db.from("ajo_room_members").select("room_id").eq("user_id", userId),
      db.from("ajo_rooms").select("*").eq("created_by_user_id", userId),
    ]);
    const ids = new Set<string>(
      ((memRows as DbRow[] | null) ?? []).map((m) => String(m.room_id))
    );
    const created = ((createdRows as DbRow[] | null) ?? []).map(mapRoomRow);
    const missing = [...ids].filter((id) => !created.some((r) => r.id === id));
    if (missing.length === 0) return created;

    const { data: extra } = await db
      .from("ajo_rooms")
      .select("*")
      .in("id", missing);
    return [...created, ...((extra as DbRow[] | null) ?? []).map(mapRoomRow)];
  }

  async getRoomByIdOrCode(idOrCode: string): Promise<AjoRoom | null> {
    const db = this.db();
    const query = UUID_RE.test(idOrCode)
      ? db.from("ajo_rooms").select("*").eq("id", idOrCode)
      : db.from("ajo_rooms").select("*").eq("room_code", idOrCode);
    const { data } = await query.maybeSingle();
    return data ? mapRoomRow(data as DbRow) : null;
  }

  async listSisterRooms(roomId: string): Promise<AjoRoom[]> {
    const { data } = await this.db()
      .from("ajo_rooms")
      .select("*")
      .eq("parent_room_id", roomId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapRoomRow);
  }

  async getCurrentCycle(roomId: string): Promise<AjoCycle | null> {
    const { data } = await this.db()
      .from("ajo_cycles")
      .select("*")
      .eq("room_id", roomId)
      .order("cycle_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) return null;
    const cycleId = String((data as DbRow).id);
    const { data: rotRows } = await this.db()
      .from("ajo_payout_rotations")
      .select("user_id, turn_number")
      .eq("cycle_id", cycleId)
      .order("turn_number", { ascending: true });
    const ordered = ((rotRows as DbRow[] | null) ?? []).map((r) =>
      String(r.user_id)
    );
    return mapCycleRow(data as DbRow, ordered);
  }

  async getCycle(roomId: string, cycleNumber: number): Promise<AjoCycle | null> {
    const { data } = await this.db()
      .from("ajo_cycles")
      .select("*")
      .eq("room_id", roomId)
      .eq("cycle_number", cycleNumber)
      .maybeSingle();
    if (!data) return null;
    const cycleId = String((data as DbRow).id);
    const { data: rotRows } = await this.db()
      .from("ajo_payout_rotations")
      .select("user_id, turn_number")
      .eq("cycle_id", cycleId)
      .order("turn_number", { ascending: true });
    return mapCycleRow(
      data as DbRow,
      ((rotRows as DbRow[] | null) ?? []).map((r) => String(r.user_id))
    );
  }

  async listCyclesForRoom(roomId: string): Promise<AjoCycle[]> {
    const { data } = await this.db()
      .from("ajo_cycles")
      .select("*")
      .eq("room_id", roomId)
      .order("cycle_number", { ascending: true });
    return ((data as DbRow[] | null) ?? []).map((c) => mapCycleRow(c));
  }

  async listMembers(cycleId: string): Promise<AjoMembership[]> {
    const { data } = await this.db()
      .from("ajo_room_members")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("assigned_turn", { ascending: true, nullsFirst: false });
    return ((data as DbRow[] | null) ?? []).map(mapMemberRow);
  }

  async listReservations(cycleId: string): Promise<AjoReservation[]> {
    const { data } = await this.db()
      .from("ajo_seat_reservations")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: true });
    return ((data as DbRow[] | null) ?? []).map(mapReservationRow);
  }

  async listPayoutSchedules(cycleId: string): Promise<PayoutScheduleSlot[]> {
    const db = this.db();
    const [{ data: schedRows }, { data: obRows }] = await Promise.all([
      db
        .from("ajo_payout_schedules")
        .select("*")
        .eq("cycle_id", cycleId)
        .order("round_number", { ascending: true }),
      db
        .from("ajo_contribution_obligations")
        .select("round_number, amount_trc, status")
        .eq("cycle_id", cycleId),
    ]);

    const collectedByRound = new Map<number, number>();
    for (const o of (obRows as DbRow[] | null) ?? []) {
      if (o.status === "PAID" || o.status === "RECOVERED") {
        const rn = Number(o.round_number);
        collectedByRound.set(
          rn,
          (collectedByRound.get(rn) ?? 0) + Number(o.amount_trc)
        );
      }
    }

    return ((schedRows as DbRow[] | null) ?? []).map((s) =>
      mapScheduleRow(s, collectedByRound.get(Number(s.round_number)) ?? 0)
    );
  }

  async listPayoutEntitlements(cycleId: string): Promise<AjoPayoutEntitlement[]> {
    const { data } = await this.db()
      .from("ajo_payout_entitlements")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("effective_turn", { ascending: true })
      .order("due_local_date", { ascending: true });
    return ((data as DbRow[] | null) ?? []).map(mapPayoutEntitlementRow);
  }

  async listPayoutReleaseBatches(cycleId?: string): Promise<AjoPayoutReleaseBatch[]> {
    let q = this.db()
      .from("ajo_payout_release_batches")
      .select("*")
      .order("due_local_date", { ascending: false });
    if (cycleId) q = q.eq("cycle_id", cycleId);
    const { data } = await q;
    return ((data as DbRow[] | null) ?? []).map(mapPayoutReleaseBatchRow);
  }

  async listSlotOverlayEvents(cycleId: string): Promise<AjoSlotOverlayEvent[]> {
    const { data } = await this.db()
      .from("ajo_slot_overlay_events")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapSlotOverlayEventRow);
  }

  async listObligations(filter: {
    cycleId?: string;
    userId?: string;
    slotId?: string;
    dueOnly?: boolean;
    asOfIso?: string;
  }): Promise<ContributionObligation[]> {
    let q = this.db()
      .from("ajo_contribution_obligations")
      .select("*")
      .order("round_number", { ascending: true });
    if (filter.cycleId) q = q.eq("cycle_id", filter.cycleId);
    if (filter.userId) q = q.eq("user_id", filter.userId);
    if (filter.slotId) q = q.eq("slot_id", filter.slotId);
    if (filter.dueOnly) {
      q = q
        .in("status", ["SCHEDULED", "RETRYING", "OVERDUE_GRACE"])
        .lte("due_at", filter.asOfIso ?? new Date().toISOString());
    }
    const { data } = await q;
    return ((data as DbRow[] | null) ?? []).map(mapObligationRow);
  }

  async createRoomWithInitialCycle(
    input: CreateRoomStoreInput
  ): Promise<{ room: AjoRoom; cycle: AjoCycle }> {
    const { data, error } = await this.db().rpc(
      "trc_ajo_create_room_with_cycle",
      {
        p_room_code: input.roomCode,
        p_name: input.name,
        p_description: input.description,
        p_category: toDbCategory(input.category),
        p_tier: toDbTier(RoomMaturityLevel.NEW),
        p_contribution_trc: input.contributionAmountCoins,
        p_frequency: toDbFrequency(input.frequency),
        p_member_count: input.maxParticipants,
        p_grace_hours: input.gracePeriodHours,
        p_requires_extra: input.contributionAmountCoins >= 25000,
        p_created_by: input.createdByUserId,
        p_is_public: input.isPublic ?? true,
        p_tags: input.tags ?? [],
        p_parent_room_id: input.parentRoomId ?? null,
        p_custom_days: input.customIntervalDays ?? null,
        p_visual_accent: input.visualAccent,
        p_due_label: input.contributionDueDayLabel,
      }
    );

    if (error || !data) {
      throw new AjoDomainError(
        "ROOM_CREATE_FAILED",
        error?.message || "Failed to create Ajo room.",
        500
      );
    }

    const res = data as { room_id: string; cycle_id: string };
    const room = await this.getRoomByIdOrCode(res.room_id);
    const cycle = await this.getCurrentCycle(res.room_id);
    if (!room || !cycle) {
      throw new AjoDomainError("ROOM_CREATE_FAILED", "Created room missing.", 500);
    }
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
    const { data, error } = await this.db().rpc("trc_ajo_join_reserve_slot", {
      p_room_id: params.roomId,
      p_user_id: params.userId,
      p_auto_collect: params.recurringDebitAuthorized,
      p_idempotency_key: params.idempotencyKey,
      p_client_entropy: params.clientEntropy ?? "",
      p_now: params.nowIso ?? new Date().toISOString(),
    });
    if (error || !data) {
      return {
        ok: false,
        code: error?.message?.includes("insufficient")
          ? "INSUFFICIENT_BALANCE"
          : "JOIN_RESERVATION_FAILED",
      };
    }
    const r = data as DbRow;
    const lockRes = (r.lock_result as DbRow | undefined) ?? {};
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : lockRes.code ? String(lockRes.code) : undefined,
      replayed: Boolean(r.replayed),
      reservationId: r.reservation_id ? String(r.reservation_id) : undefined,
      slotId: r.slot_id ? String(r.slot_id) : null,
      cycleId: r.cycle_id ? String(r.cycle_id) : undefined,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
      locked: Boolean(lockRes.locked),
      seatsFilled: r.seats_filled ? Number(r.seats_filled) : undefined,
      targetMemberCount: r.target_member_count
        ? Number(r.target_member_count)
        : undefined,
      orderedSlotIds: Array.isArray(lockRes.ordered_slot_ids)
        ? (lockRes.ordered_slot_ids as string[])
        : undefined,
      orderedUserIds: Array.isArray(lockRes.ordered_user_ids)
        ? (lockRes.ordered_user_ids as string[])
        : undefined,
      unverifiedUserIds: Array.isArray(lockRes.unverified_user_ids)
        ? (lockRes.unverified_user_ids as string[])
        : undefined,
    };
  }

  async cancelReservationAtomic(params: {
    roomId: string;
    userId: string;
    reservationId?: string;
    slotId?: string;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicCancelResult> {
    const useSlotRpc = Boolean(params.reservationId || params.slotId);
    const { data, error } = useSlotRpc
      ? await this.db().rpc("trc_ajo_cancel_slot_reservation", {
          p_room_id: params.roomId,
          p_user_id: params.userId,
          p_reservation_id: params.reservationId ?? null,
          p_slot_id: params.slotId ?? null,
          p_idempotency_key: params.idempotencyKey,
          p_now: params.nowIso ?? new Date().toISOString(),
        })
      : await this.db().rpc("trc_ajo_cancel_reservation", {
          p_room_id: params.roomId,
          p_user_id: params.userId,
          p_idempotency_key: params.idempotencyKey,
          p_now: params.nowIso ?? new Date().toISOString(),
        });
    if (error || !data) {
      return { ok: false, code: error?.message || "CANCEL_FAILED" };
    }
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      replayed: Boolean(r.replayed),
      reservationId: r.reservation_id ? String(r.reservation_id) : undefined,
      slotId: r.slot_id ? String(r.slot_id) : null,
      releasedCoins: r.released_trc ? Number(r.released_trc) : 0,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
    };
  }

  async collectObligationAtomic(params: {
    obligationId: string;
    idempotencyKey: string;
    requireConsent: boolean;
    nowIso?: string;
  }): Promise<AtomicCollectResult> {
    const { data, error } = await this.db().rpc("trc_ajo_collect_slot_obligation", {
      p_obligation_id: params.obligationId,
      p_idempotency_key: params.idempotencyKey,
      p_require_consent: params.requireConsent,
      p_now: params.nowIso ?? new Date().toISOString(),
    });
    if (error || !data) {
      return {
        ok: false,
        code: "COLLECTION_ERROR",
        reason: error?.message || "Collection failed",
      };
    }
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      replayed: Boolean(r.replayed),
      slotId: r.slot_id ? String(r.slot_id) : null,
      status: r.status ? String(r.status) : undefined,
      defaultLevel: (r.default_level as "YELLOW" | "RED" | null) ?? null,
      reason: r.reason ? String(r.reason) : undefined,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
      roundFullyFunded: Boolean(r.round_fully_funded),
    };
  }

  async releasePayoutAtomic(params: {
    cycleId: string;
    periodIndex: number;
    idempotencyKey: string;
    nowIso?: string;
  }): Promise<AtomicReleasePayoutResult> {
    const { data, error } = await this.db().rpc("trc_ajo_release_payout", {
      p_cycle_id: params.cycleId,
      p_round_number: params.periodIndex,
      p_idempotency_key: params.idempotencyKey,
      p_now: params.nowIso ?? new Date().toISOString(),
    });
    if (error || !data) {
      return { ok: false, code: error?.message || "PAYOUT_RELEASE_FAILED" };
    }
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      replayed: Boolean(r.replayed),
      grossPoolCoins: r.gross_pool_trc ? Number(r.gross_pool_trc) : undefined,
      feeCoins: r.fee_trc ? Number(r.fee_trc) : undefined,
      netPoolCoins: r.net_pool_trc ? Number(r.net_pool_trc) : undefined,
      unpaidCount: r.unpaid_count ? Number(r.unpaid_count) : undefined,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
      cycleCompleted: Boolean(r.cycle_completed),
    };
  }

  async releasePayoutEntitlementAtomic(params: {
    entitlementId: string;
    batchId?: string;
    idempotencyKey?: string;
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicReleasePayoutResult> {
    const { data, error } = await this.db().rpc("trc_ajo_release_payout_entitlement", {
      p_entitlement_id: params.entitlementId,
      p_batch_id: params.batchId ?? null,
      p_idempotency_key: params.idempotencyKey ?? null,
      p_now: params.nowIso ?? new Date().toISOString(),
      p_allow_late_recovery: params.allowLateRecovery ?? false,
      p_late_recovery_reason: params.lateRecoveryReason ?? null,
    });
    if (error || !data) {
      return { ok: false, code: error?.message || "ENTITLEMENT_RELEASE_FAILED" };
    }
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      replayed: Boolean(r.replayed),
      entitlementId: r.entitlement_id ? String(r.entitlement_id) : params.entitlementId,
      slotId: r.slot_id ? String(r.slot_id) : null,
      grossPoolCoins: r.gross_pool_trc ? Number(r.gross_pool_trc) : undefined,
      feeCoins: r.fee_trc ? Number(r.fee_trc) : undefined,
      netPoolCoins: r.net_pool_trc ? Number(r.net_pool_trc) : undefined,
      unpaidCount: r.unpaid_count ? Number(r.unpaid_count) : undefined,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
      lateRecovery: Boolean(r.late_recovery),
      cycleCompleted: Boolean(r.cycle_completed),
    };
  }

  async sweepDuePayoutsAtomic(params?: {
    nowIso?: string;
    allowLateRecovery?: boolean;
    lateRecoveryReason?: string;
  }): Promise<AtomicPayoutSweepResult> {
    const { data, error } = await this.db().rpc("trc_ajo_sweep_due_payouts", {
      p_now: params?.nowIso ?? new Date().toISOString(),
      p_allow_late_recovery: params?.allowLateRecovery ?? false,
      p_late_recovery_reason: params?.lateRecoveryReason ?? null,
    });
    if (error || !data) {
      return {
        ok: false,
        liveFinancialsEnabled: false,
        leaseBusy: false,
        batchesClaimed: 0,
        entitlementsReleased: 0,
        entitlementsReplayed: 0,
        missedWindowsDetected: 0,
        errors: [{ entitlementId: "system", reason: error?.message || "SWEEP_FAILED" }],
      };
    }
    const r = data as DbRow;
    const rawErrors = Array.isArray(r.errors) ? (r.errors as DbRow[]) : [];
    return {
      ok: Boolean(r.ok),
      liveFinancialsEnabled: Boolean(r.live_financials_enabled),
      leaseBusy: Boolean(r.lease_busy),
      batchesClaimed: Number(r.batches_claimed ?? 0),
      entitlementsReleased: Number(r.entitlements_released ?? 0),
      entitlementsReplayed: Number(r.entitlements_replayed ?? 0),
      missedWindowsDetected: Number(r.missed_windows_detected ?? 0),
      errors: rawErrors.map((e) => ({
        entitlementId: String(e.entitlementId ?? "unknown"),
        slotId: e.slotId ? String(e.slotId) : undefined,
        reason: String(e.code ?? e.reason ?? "RELEASE_FAILED"),
      })),
    };
  }

  async listTurnSwaps(cycleId: string): Promise<TurnSwapRequest[]> {
    const { data } = await this.db()
      .from("ajo_turn_swap_offers")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapSwapRow);
  }

  async insertTurnSwap(swap: Omit<TurnSwapRequest, "id">): Promise<TurnSwapRequest> {
    const { data, error } = await this.db()
      .from("ajo_turn_swap_offers")
      .insert({
        room_id: swap.roomId,
        cycle_id: swap.cycleId,
        proposer_user_id: swap.requesterUserId,
        proposer_slot_id: swap.requesterSlotId ?? null,
        target_user_id: swap.targetUserId,
        target_slot_id: swap.targetSlotId ?? null,
        proposer_round: swap.requesterOriginalPeriod,
        target_round: swap.targetOriginalPeriod,
        incentive_trc: swap.incentiveCoins ?? 0,
        note: swap.counterOfferNote ?? "",
        status: swap.status,
        agreed_by_user_ids: swap.agreedByUserIds,
        agreed_slot_ids: swap.agreedSlotIds ?? (swap.requesterSlotId ? [swap.requesterSlotId] : []),
        created_at: swap.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("SWAP_INSERT_FAILED", error?.message || "Failed", 500);
    return mapSwapRow(data as DbRow);
  }

  async updateTurnSwapStatus(
    swapId: string,
    patch: Partial<TurnSwapRequest>
  ): Promise<TurnSwapRequest | null> {
    const { data } = await this.db()
      .from("ajo_turn_swap_offers")
      .update({
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.counterOfferNote !== undefined ? { note: patch.counterOfferNote } : {}),
        ...(patch.resolvedAt !== undefined ? { resolved_at: patch.resolvedAt } : {}),
      })
      .eq("id", swapId)
      .select("*")
      .maybeSingle();
    return data ? mapSwapRow(data as DbRow) : null;
  }

  async executeTurnSwapAtomic(params: {
    offerId: string;
    actorUserId: string;
    consentSlotId?: string;
    nowIso?: string;
  }) {
    const { data: offerRow } = await this.db()
      .from("ajo_turn_swap_offers")
      .select("proposer_slot_id, target_slot_id")
      .eq("id", params.offerId)
      .maybeSingle();

    const isSlotAware = Boolean(
      (offerRow as DbRow | null)?.proposer_slot_id &&
        (offerRow as DbRow | null)?.target_slot_id
    );

    const { data, error } = isSlotAware
      ? await this.db().rpc("trc_ajo_execute_slot_swap", {
          p_offer_id: params.offerId,
          p_actor_user_id: params.actorUserId,
          p_consent_slot_id: params.consentSlotId ?? null,
          p_now: params.nowIso ?? new Date().toISOString(),
        })
      : await this.db().rpc("trc_ajo_execute_swap", {
          p_offer_id: params.offerId,
          p_actor_user_id: params.actorUserId,
          p_now: params.nowIso ?? new Date().toISOString(),
        });
    if (error || !data) return { ok: false, code: error?.message || "SWAP_EXEC_FAILED" };
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      executed: Boolean(r.executed),
      awaitingOtherParty: Boolean(r.awaiting_other_party),
    };
  }

  async listMultiWaySwaps(cycleId: string): Promise<MultiWaySwapRequest[]> {
    const { data } = await this.db()
      .from("ajo_multiway_swaps")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapMultiWaySwapRow);
  }

  async insertMultiWaySwap(
    swap: Omit<MultiWaySwapRequest, "id">
  ): Promise<MultiWaySwapRequest> {
    const requiredSlotIds = swap.legs
      .map((l) => l.slotId)
      .filter((id): id is string => Boolean(id));
    const acceptedSlotIds = swap.legs
      .filter((l) => l.accepted && l.slotId)
      .map((l) => l.slotId as string);
    const { data, error } = await this.db()
      .from("ajo_multiway_swaps")
      .insert({
        room_id: swap.roomId,
        cycle_id: swap.cycleId,
        initiator_user_id: swap.initiatorUserId,
        legs: swap.legs.map((l) => ({
          userId: l.userId,
          slotId: l.slotId ?? null,
          fromPeriod: l.fromPeriod,
          toPeriod: l.toPeriod,
          fromRound: l.fromPeriod,
          toRound: l.toPeriod,
        })),
        required_user_ids: swap.legs.map((l) => l.userId),
        accepted_user_ids: swap.legs.filter((l) => l.accepted).map((l) => l.userId),
        required_slot_ids: requiredSlotIds,
        accepted_slot_ids: acceptedSlotIds,
        status: "PENDING",
        created_at: swap.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("MULTIWAY_FAILED", error?.message || "Failed", 500);
    return mapMultiWaySwapRow(data as DbRow);
  }

  async executeMultiWaySwapAtomic(params: {
    swapId: string;
    actorUserId: string;
    consentSlotId?: string;
    nowIso?: string;
  }) {
    const { data: swapRow } = await this.db()
      .from("ajo_multiway_swaps")
      .select("required_slot_ids")
      .eq("id", params.swapId)
      .maybeSingle();

    const isSlotAware =
      Array.isArray((swapRow as DbRow | null)?.required_slot_ids) &&
      ((swapRow as DbRow).required_slot_ids as string[]).length >= 3;

    const { data, error } = isSlotAware
      ? await this.db().rpc("trc_ajo_execute_slot_multiway_swap", {
          p_swap_id: params.swapId,
          p_actor_user_id: params.actorUserId,
          p_consent_slot_id: params.consentSlotId ?? null,
          p_now: params.nowIso ?? new Date().toISOString(),
        })
      : await this.db().rpc("trc_ajo_execute_multiway_swap", {
          p_swap_id: params.swapId,
          p_actor_user_id: params.actorUserId,
          p_now: params.nowIso ?? new Date().toISOString(),
        });
    if (error || !data) return { ok: false, code: error?.message || "MULTIWAY_FAILED" };
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      executed: Boolean(r.executed),
    };
  }

  async rejectMultiWaySwap(swapId: string, nowIso: string): Promise<void> {
    await this.db()
      .from("ajo_multiway_swaps")
      .update({ status: "REJECTED", executed_at: nowIso })
      .eq("id", swapId);
  }

  async listFlexOffers(cycleId: string): Promise<PayoutSharingAgreement[]> {
    const { data } = await this.db()
      .from("ajo_payout_share_offers")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapFlexRow);
  }

  async insertFlexOffer(
    offer: Omit<PayoutSharingAgreement, "id">
  ): Promise<PayoutSharingAgreement> {
    const { data, error } = await this.db()
      .from("ajo_payout_share_offers")
      .insert({
        room_id: offer.roomId,
        cycle_id: offer.cycleId,
        proposer_user_id: offer.requesterUserId,
        proposer_slot_id: offer.requesterSlotId ?? null,
        partner_user_id: offer.targetUserId,
        partner_slot_id: offer.targetSlotId ?? null,
        proposer_round: offer.targetPeriodIndex,
        partner_round: offer.requesterPeriodIndex,
        mode:
          offer.agreementType === "RECIPROCAL"
            ? "RECIPROCAL_SWAP_SPLIT"
            : "ONE_SIDED_SHARE",
        proposer_round_share_pct: offer.requestedPercentOfTarget,
        partner_round_share_pct:
          offer.agreementType === "RECIPROCAL" && offer.reciprocalPercentOfRequester > 0
            ? offer.reciprocalPercentOfRequester
            : null,
        status: "PENDING",
        counter_history: offer.counterOfferNote
          ? [{ note: offer.counterOfferNote, at: offer.createdAt }]
          : [],
        created_at: offer.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("FLEX_FAILED", error?.message || "Failed", 500);
    return mapFlexRow(data as DbRow);
  }

  async updateFlexOffer(
    offerId: string,
    patch: Partial<PayoutSharingAgreement>
  ): Promise<PayoutSharingAgreement | null> {
    const { data } = await this.db()
      .from("ajo_payout_share_offers")
      .update({
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.requestedPercentOfTarget !== undefined
          ? { proposer_round_share_pct: patch.requestedPercentOfTarget }
          : {}),
        ...(patch.reciprocalPercentOfRequester !== undefined
          ? {
              partner_round_share_pct:
                patch.reciprocalPercentOfRequester > 0
                  ? patch.reciprocalPercentOfRequester
                  : null,
            }
          : {}),
      })
      .eq("id", offerId)
      .select("*")
      .maybeSingle();
    return data ? mapFlexRow(data as DbRow) : null;
  }

  async acceptFlexAtomic(params: {
    offerId: string;
    actorUserId: string;
    nowIso?: string;
  }) {
    const { data: offerRow } = await this.db()
      .from("ajo_payout_share_offers")
      .select("proposer_slot_id, partner_slot_id")
      .eq("id", params.offerId)
      .maybeSingle();

    const isSlotAware = Boolean(
      (offerRow as DbRow | null)?.proposer_slot_id &&
        (offerRow as DbRow | null)?.partner_slot_id
    );

    const { data, error } = await this.db().rpc(
      isSlotAware ? "trc_ajo_accept_slot_flex" : "trc_ajo_accept_flex",
      {
        p_offer_id: params.offerId,
        p_actor_user_id: params.actorUserId,
        p_now: params.nowIso ?? new Date().toISOString(),
      }
    );
    if (error || !data) return { ok: false, code: error?.message || "FLEX_FAILED" };
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      accepted: Boolean(r.accepted),
    };
  }

  async listDeferrals(cycleId: string): Promise<PayoutDeferral[]> {
    const { data } = await this.db()
      .from("ajo_deferral_requests")
      .select("*")
      .eq("cycle_id", cycleId)
      .order("created_at", { ascending: false });
    return ((data as DbRow[] | null) ?? []).map(mapDeferralRow);
  }

  async insertDeferral(
    deferral: Omit<PayoutDeferral, "id">
  ): Promise<PayoutDeferral> {
    const { data, error } = await this.db()
      .from("ajo_deferral_requests")
      .insert({
        room_id: deferral.roomId,
        cycle_id: deferral.cycleId,
        requester_user_id: deferral.deferringUserId,
        requester_slot_id: deferral.requesterSlotId ?? null,
        current_round: deferral.originalPeriodIndex,
        preferred_target_round: deferral.preferredLaterPeriodIndex,
        reason: deferral.note,
        status: "OPEN_FOR_VOLUNTEERS",
        created_at: deferral.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("DEFERRAL_FAILED", error?.message || "Failed", 500);
    return mapDeferralRow(data as DbRow);
  }

  async updateDeferralStatus(
    deferralId: string,
    patch: Partial<PayoutDeferral>
  ): Promise<void> {
    await this.db()
      .from("ajo_deferral_requests")
      .update({
        ...(patch.status === "DECLINED"
          ? { status: "RETAINED_BY_ORIGINAL" }
          : patch.status === "CANCELLED"
            ? { status: "CANCELLED" }
            : {}),
        ...(patch.resolvedAt ? { resolved_at: patch.resolvedAt } : {}),
      })
      .eq("id", deferralId);
  }

  async acceptDeferralVolunteerAtomic(params: {
    deferralId: string;
    volunteerUserId?: string;
    volunteerSlotId?: string;
    directTargetTurn?: number;
    nowIso?: string;
  }) {
    const { data: defRow } = await this.db()
      .from("ajo_deferral_requests")
      .select("requester_slot_id")
      .eq("id", params.deferralId)
      .maybeSingle();

    const isSlotAware = Boolean((defRow as DbRow | null)?.requester_slot_id);

    const { data, error } = isSlotAware
      ? await this.db().rpc("trc_ajo_accept_slot_deferral", {
          p_deferral_id: params.deferralId,
          p_volunteer_user_id: params.volunteerUserId ?? null,
          p_volunteer_slot_id: params.volunteerSlotId ?? null,
          p_direct_target_turn: params.directTargetTurn ?? null,
          p_now: params.nowIso ?? new Date().toISOString(),
        })
      : await this.db().rpc("trc_ajo_accept_deferral", {
          p_deferral_id: params.deferralId,
          p_volunteer_user_id: params.volunteerUserId,
          p_now: params.nowIso ?? new Date().toISOString(),
        });
    if (error || !data) return { ok: false, code: error?.message || "DEFERRAL_FAILED" };
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      volunteerRound: r.volunteer_round
        ? Number(r.volunteer_round)
        : r.target_turn
          ? Number(r.target_turn)
          : undefined,
    };
  }

  async listRescueListings(filter?: {
    roomId?: string;
    cycleId?: string;
    status?: string;
  }): Promise<RescueSeatTransfer[]> {
    let q = this.db()
      .from("ajo_rescue_seat_listings")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter?.roomId) q = q.eq("room_id", filter.roomId);
    if (filter?.cycleId) q = q.eq("cycle_id", filter.cycleId);
    if (filter?.status) q = q.eq("status", filter.status);
    const { data } = await q;
    return ((data as DbRow[] | null) ?? []).map(mapRescueRow);
  }

  async getRescueListing(id: string): Promise<RescueSeatTransfer | null> {
    const { data } = await this.db()
      .from("ajo_rescue_seat_listings")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    return data ? mapRescueRow(data as DbRow) : null;
  }

  async insertRescueListing(
    listing: Omit<RescueSeatTransfer, "id">
  ): Promise<RescueSeatTransfer> {
    const { data, error } = await this.db()
      .from("ajo_rescue_seat_listings")
      .insert({
        room_id: listing.roomId,
        cycle_id: listing.cycleId,
        slot_id: listing.slotId ?? null,
        outgoing_user_id: listing.outgoingUserId,
        current_turn: listing.payoutPosition,
        contributions_paid_so_far_trc: listing.paidContributionsCoins,
        future_contributions_remaining_trc: listing.remainingContributionsCoins,
        asked_settlement_trc: listing.proposedSettlementCoins,
        payout_entitlement_trc: listing.futureGrossPayoutCoins,
        outgoing_payout_received: false,
        status: "OPEN",
        outgoing_accepted: true,
        created_at: listing.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("RESCUE_FAILED", error?.message || "Failed", 500);
    return mapRescueRow(data as DbRow);
  }

  async updateRescueListing(
    id: string,
    patch: Partial<RescueSeatTransfer>
  ): Promise<RescueSeatTransfer | null> {
    const { data } = await this.db()
      .from("ajo_rescue_seat_listings")
      .update({
        ...(patch.incomingUserId !== undefined
          ? { proposed_to_user_id: patch.incomingUserId }
          : {}),
        ...(patch.proposedSettlementCoins !== undefined
          ? { asked_settlement_trc: patch.proposedSettlementCoins }
          : {}),
        ...(patch.incomingAcceptedAt
          ? { incoming_accepted: true, status: "BOTH_ACCEPTED" }
          : {}),
        ...(patch.status === "CANCELLED" ? { status: "CANCELLED" } : {}),
        ...(patch.status === "RESTRUCTURED" ? { status: "OPS_RESTRUCTURED" } : {}),
      })
      .eq("id", id)
      .select("*")
      .maybeSingle();
    return data ? mapRescueRow(data as DbRow) : null;
  }

  async executeRescueTransferAtomic(params: {
    listingId: string;
    idempotencyKey: string;
    nowIso?: string;
  }) {
    const { data: lstRow } = await this.db()
      .from("ajo_rescue_seat_listings")
      .select("slot_id")
      .eq("id", params.listingId)
      .maybeSingle();

    const isSlotAware = Boolean((lstRow as DbRow | null)?.slot_id);

    const { data, error } = await this.db().rpc(
      isSlotAware ? "trc_ajo_execute_slot_rescue_transfer" : "trc_ajo_execute_rescue_transfer",
      {
        p_listing_id: params.listingId,
        p_idempotency_key: params.idempotencyKey,
        p_now: params.nowIso ?? new Date().toISOString(),
      }
    );
    if (error || !data) {
      return { ok: false, code: error?.message || "RESCUE_TRANSFER_FAILED" };
    }
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      slotId: r.slot_id ? String(r.slot_id) : null,
      ledgerTxnId: r.ledger_txn_id ? String(r.ledger_txn_id) : null,
    };
  }

  async getRenewalState(
    roomId: string,
    fromCycleNumber: number
  ): Promise<RoomRenewalState | null> {
    const { data } = await this.db()
      .from("ajo_renewals")
      .select("*")
      .eq("room_id", roomId)
      .eq("from_cycle_number", fromCycleNumber)
      .maybeSingle();
    if (!data) return null;
    const r = data as DbRow;
    const returning = (r.returning_user_ids as string[]) ?? [];
    const optedOut = (r.opted_out_user_ids as string[]) ?? [];
    const choices = [
      ...returning.map((uid) => ({
        userId: uid,
        decision: "CONTINUE_SAME" as RoomRenewalState["memberChoices"][number]["decision"],
        decidedAt: String(r.created_at),
      })),
      ...optedOut.map((uid) => ({
        userId: uid,
        decision: "LEAVE_AFTER_CYCLE" as RoomRenewalState["memberChoices"][number]["decision"],
        decidedAt: String(r.created_at),
      })),
    ];
    const sisters = await this.listSisterRooms(roomId);
    return {
      roomId: String(r.room_id),
      completedCycleNumber: Number(r.from_cycle_number),
      proposedUpgradeAmountCoins: Number(r.proposed_contribution_trc),
      proposedByUserId: returning[0] ?? null,
      memberChoices: choices,
      agreedNextAmountCoins: Number(r.proposed_contribution_trc),
      sisterRoomIds: sisters.map((s) => s.id),
      launchedNextCycle: r.status === "LAUNCHED",
    };
  }

  async upsertRenewalDecision(params: {
    roomId: string;
    fromCycleNumber: number;
    previousCycleId: string;
    proposedAmountCoins: number;
    proposedFrequency: ContributionFrequency;
    proposedCustomIntervalDays?: number;
    proposedMemberCount: number;
    userId: string;
    decision: "CONTINUE" | "OPT_OUT";
  }): Promise<RoomRenewalState> {
    const db = this.db();
    const { data: existing } = await db
      .from("ajo_renewals")
      .select("*")
      .eq("room_id", params.roomId)
      .eq("from_cycle_number", params.fromCycleNumber)
      .maybeSingle();

    const curReturning = new Set<string>(
      ((existing as DbRow | null)?.returning_user_ids as string[]) ?? []
    );
    const curOpted = new Set<string>(
      ((existing as DbRow | null)?.opted_out_user_ids as string[]) ?? []
    );

    if (params.decision === "CONTINUE") {
      curReturning.add(params.userId);
      curOpted.delete(params.userId);
    } else {
      curOpted.add(params.userId);
      curReturning.delete(params.userId);
    }

    await db.from("ajo_renewals").upsert(
      {
        room_id: params.roomId,
        from_cycle_number: params.fromCycleNumber,
        to_cycle_number: params.fromCycleNumber + 1,
        previous_cycle_id: params.previousCycleId,
        proposed_contribution_trc: params.proposedAmountCoins,
        proposed_frequency: toDbFrequency(params.proposedFrequency),
        proposed_custom_interval_days: params.proposedCustomIntervalDays ?? null,
        proposed_member_count: params.proposedMemberCount,
        returning_user_ids: [...curReturning],
        opted_out_user_ids: [...curOpted],
        status: "OPEN_FOR_RESPONSES",
      },
      { onConflict: "room_id,from_cycle_number" }
    );

    return (await this.getRenewalState(params.roomId, params.fromCycleNumber))!;
  }

  async launchRenewalAtomic(params: {
    roomId: string;
    fromCycleNumber: number;
    nowIso?: string;
  }) {
    const { data, error } = await this.db().rpc("trc_ajo_launch_renewal", {
      p_room_id: params.roomId,
      p_from_cycle_number: params.fromCycleNumber,
      p_now: params.nowIso ?? new Date().toISOString(),
    });
    if (error || !data) return { ok: false, code: error?.message || "RENEWAL_FAILED" };
    const r = data as DbRow;
    return {
      ok: Boolean(r.ok),
      code: r.code ? String(r.code) : undefined,
      newCycleId: r.new_cycle_id ? String(r.new_cycle_id) : undefined,
      cycleNumber: r.cycle_number ? Number(r.cycle_number) : undefined,
      returningUserIds: Array.isArray(r.returning_user_ids)
        ? (r.returning_user_ids as string[])
        : undefined,
    };
  }

  async listChatMessages(
    roomId: string,
    cycleNumber: number
  ): Promise<RoomChatMessage[]> {
    const { data } = await this.db()
      .from("ajo_room_messages")
      .select("*")
      .eq("room_id", roomId)
      .eq("cycle_number", cycleNumber)
      .order("created_at", { ascending: true })
      .limit(200);
    return ((data as DbRow[] | null) ?? []).map(mapChatMessageRow);
  }

  async insertChatMessage(
    msg: Omit<RoomChatMessage, "id">
  ): Promise<RoomChatMessage> {
    const { data, error } = await this.db()
      .from("ajo_room_messages")
      .insert({
        room_id: msg.roomId,
        cycle_id: msg.cycleId,
        cycle_number: msg.cycleNumber,
        sender_user_id: msg.senderUserId,
        sender_display_name: msg.senderDisplayName ?? "TRC Member",
        message_type: msg.messageType === "USER" ? "USER_CHAT" : "SYSTEM_EVENT",
        body: msg.body,
        reactions: msg.reactions,
        created_at: msg.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("CHAT_SEND_FAILED", error?.message || "Failed", 500);
    return mapChatMessageRow(data as DbRow);
  }

  async toggleChatReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<RoomChatMessage | null> {
    const db = this.db();
    const { data: row } = await db
      .from("ajo_room_messages")
      .select("*")
      .eq("id", messageId)
      .maybeSingle();
    if (!row) return null;
    const reactions: Record<string, string[]> =
      (row as DbRow).reactions && typeof (row as DbRow).reactions === "object"
        ? { ...((row as DbRow).reactions as Record<string, string[]>) }
        : {};
    const list = new Set(reactions[emoji] ?? []);
    if (list.has(userId)) list.delete(userId);
    else list.add(userId);
    if (list.size === 0) delete reactions[emoji];
    else reactions[emoji] = [...list];

    const { data: updated } = await db
      .from("ajo_room_messages")
      .update({ reactions })
      .eq("id", messageId)
      .select("*")
      .maybeSingle();
    return updated ? mapChatMessageRow(updated as DbRow) : null;
  }

  async listRestrictions(filter?: {
    userId?: string;
    activeOnly?: boolean;
  }): Promise<AjoRestriction[]> {
    let q = this.db()
      .from("ajo_restrictions")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter?.userId) q = q.eq("user_id", filter.userId);
    if (filter?.activeOnly) q = q.in("status", ["ACTIVE", "APPEAL_PENDING"]);
    const { data } = await q;
    return ((data as DbRow[] | null) ?? []).map(mapRestrictionRow);
  }

  async createRestriction(
    restriction: Omit<AjoRestriction, "id">
  ): Promise<AjoRestriction> {
    const db = this.db();
    const { data, error } = await db
      .from("ajo_restrictions")
      .insert({
        user_id: restriction.userId,
        level: restriction.severity === "RED" ? "RED" : "YELLOW",
        reason_code: restriction.reasonCode,
        status: restriction.active ? "ACTIVE" : "RESOLVED_HISTORY_KEPT",
        room_id: UUID_RE.test(restriction.roomId) ? restriction.roomId : null,
        cycle_number: restriction.cycleNumber,
        reason: restriction.description,
        previous_commitment_trc: restriction.previousCommitmentCoins,
        max_allowed_contribution_trc: restriction.maxAllowedContributionCoins,
        amount_owed_trc: restriction.unresolvedAmountCoins,
        visible_on_trc_and_dating: restriction.visibleOnTrcAndDatingProfile,
        created_at: restriction.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("RESTRICTION_FAILED", error?.message || "Failed", 500);

    const isRed = restriction.severity === "RED";
    await db
      .from("ajo_trust_metrics")
      .upsert({ user_id: restriction.userId }, { onConflict: "user_id" });
    const { data: tm } = await db
      .from("ajo_trust_metrics")
      .select("*")
      .eq("user_id", restriction.userId)
      .single();
    if (tm) {
      const m = tm as DbRow;
      await db
        .from("ajo_trust_metrics")
        .update({
          active_red_defaults: Number(m.active_red_defaults ?? 0) + (isRed ? 1 : 0),
          active_yellow_restrictions:
            Number(m.active_yellow_restrictions ?? 0) + (isRed ? 0 : 1),
          red_defaults_history: Number(m.red_defaults_history ?? 0) + (isRed ? 1 : 0),
          yellow_defaults_history:
            Number(m.yellow_defaults_history ?? 0) + (isRed ? 0 : 1),
          trust_score: Math.max(0, Number(m.trust_score ?? 75) - (isRed ? 25 : 10)),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", restriction.userId);
    }

    return mapRestrictionRow(data as DbRow);
  }

  async updateRestriction(
    restrictionId: string,
    patch: Partial<AjoRestriction>
  ): Promise<AjoRestriction | null> {
    const db = this.db();
    const { data: prev } = await db
      .from("ajo_restrictions")
      .select("*")
      .eq("id", restrictionId)
      .maybeSingle();
    if (!prev) return null;

    const status =
      patch.active === false ? "RESOLVED_HISTORY_KEPT" : "ACTIVE";
    const { data } = await db
      .from("ajo_restrictions")
      .update({
        status,
        ...(patch.resolvedAt !== undefined ? { resolved_at: patch.resolvedAt } : {}),
        ...(patch.unresolvedAmountCoins !== undefined && (prev as DbRow).amount_owed_trc
          ? {
              amount_recovered_trc: Math.max(
                0,
                Number((prev as DbRow).amount_owed_trc) - patch.unresolvedAmountCoins
              ),
            }
          : {}),
      })
      .eq("id", restrictionId)
      .select("*")
      .maybeSingle();

    if (patch.active === false) {
      const uid = String((prev as DbRow).user_id);
      const isRed = (prev as DbRow).level === "RED";
      const { data: tm } = await db
        .from("ajo_trust_metrics")
        .select("*")
        .eq("user_id", uid)
        .maybeSingle();
      if (tm) {
        const m = tm as DbRow;
        await db
          .from("ajo_trust_metrics")
          .update({
            active_red_defaults: Math.max(
              0,
              Number(m.active_red_defaults ?? 0) - (isRed ? 1 : 0)
            ),
            active_yellow_restrictions: Math.max(
              0,
              Number(m.active_yellow_restrictions ?? 0) - (isRed ? 0 : 1)
            ),
            updated_at: new Date().toISOString(),
          })
          .eq("user_id", uid);
      }
    }

    return data ? mapRestrictionRow(data as DbRow) : null;
  }

  async listAppeals(filter?: {
    userId?: string;
    status?: string;
  }): Promise<RestrictionAppeal[]> {
    let q = this.db()
      .from("ajo_appeals")
      .select("*")
      .order("created_at", { ascending: false });
    if (filter?.userId) q = q.eq("user_id", filter.userId);
    if (filter?.status) q = q.eq("status", filter.status);
    const { data } = await q;
    return ((data as DbRow[] | null) ?? []).map(mapAppealRow);
  }

  async insertAppeal(
    appeal: Omit<RestrictionAppeal, "id">
  ): Promise<RestrictionAppeal> {
    const { data, error } = await this.db()
      .from("ajo_appeals")
      .insert({
        restriction_id: appeal.restrictionId,
        user_id: appeal.userId,
        statement: appeal.statement,
        evidence_note: appeal.evidenceSummary,
        status: appeal.status,
        created_at: appeal.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("APPEAL_FAILED", error?.message || "Failed", 500);
    return mapAppealRow(data as DbRow);
  }

  async updateAppeal(
    appealId: string,
    patch: Partial<RestrictionAppeal>
  ): Promise<RestrictionAppeal | null> {
    const { data } = await this.db()
      .from("ajo_appeals")
      .update({
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.reviewedByOpsUserId !== undefined
          ? { reviewer_user_id: patch.reviewedByOpsUserId }
          : {}),
        ...(patch.resolutionNotes !== undefined
          ? { resolution_note: patch.resolutionNotes }
          : {}),
        ...(patch.resolvedAt !== undefined ? { reviewed_at: patch.resolvedAt } : {}),
      })
      .eq("id", appealId)
      .select("*")
      .maybeSingle();
    return data ? mapAppealRow(data as DbRow) : null;
  }

  async setRoomStatusAsOps(params: {
    roomId: string;
    cycleId: string;
    roomStatus: RoomRecruitmentStatus;
    tier?: RoomMaturityLevel;
  }): Promise<void> {
    const db = this.db();
    await db
      .from("ajo_rooms")
      .update({
        status: toDbRoomStatus(params.roomStatus),
        ...(params.tier ? { tier: toDbTier(params.tier) } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.roomId);

    const cycleStatus =
      params.roomStatus === RoomRecruitmentStatus.RESTRUCTURING
        ? "PAUSED"
        : params.roomStatus === RoomRecruitmentStatus.LOCKED_ACTIVE
          ? "ACTIVE"
          : params.roomStatus === RoomRecruitmentStatus.RECRUITING
            ? "RECRUITING"
            : "COMPLETED";

    await db
      .from("ajo_cycles")
      .update({ status: cycleStatus })
      .eq("id", params.cycleId);
  }

  async insertOpsAuditLog(
    log: Omit<OpsAuditRecord, "id">
  ): Promise<OpsAuditRecord> {
    const { data, error } = await this.db()
      .from("ajo_ops_audit_logs")
      .insert({
        actor_user_id: UUID_RE.test(log.actorUserId) ? log.actorUserId : null,
        action: log.action,
        target_type: log.targetType,
        target_id: log.targetId,
        reason: log.justification,
        metadata: log.metadata,
        created_at: log.createdAt,
      })
      .select("*")
      .single();
    if (error || !data) throw new AjoDomainError("AUDIT_LOG_FAILED", error?.message || "Failed", 500);
    return mapOpsAuditRow(data as DbRow);
  }

  async listOpsAuditLogs(limit = 100): Promise<OpsAuditRecord[]> {
    const { data } = await this.db()
      .from("ajo_ops_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    return ((data as DbRow[] | null) ?? []).map(mapOpsAuditRow);
  }

  async recordWorkerRun(
    run: Omit<AjoWorkerRunSummary, "id">
  ): Promise<AjoWorkerRunSummary> {
    const { data } = await this.db()
      .from("trc_ajo_worker_runs")
      .insert({
        sweep_kind: run.sweepKind ?? "COLLECTION",
        trigger_source: run.triggerSource,
        started_at: run.startedAt,
        completed_at: run.completedAt,
        due_checked: run.dueChecked,
        collected_count: run.collectedCount,
        failed_count: run.failedCount,
        defaulted_count: run.defaultedCount,
        payouts_marked_ready: run.payoutsMarkedReady,
        batches_claimed: run.batchesClaimed ?? 0,
        entitlements_released: run.entitlementsReleased ?? 0,
        missed_windows_detected: run.missedWindowsDetected ?? 0,
        errors: run.errors,
        summary: { liveFinancialsEnabled: run.liveFinancialsEnabled },
      })
      .select("id")
      .maybeSingle();
    return {
      ...run,
      id: String((data as DbRow | null)?.id ?? `run-${Date.now()}`),
    };
  }

  async listWorkerRuns(limit = 30): Promise<AjoWorkerRunSummary[]> {
    const { data } = await this.db()
      .from("trc_ajo_worker_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(limit);
    return ((data as DbRow[] | null) ?? []).map((r) => ({
      id: String(r.id),
      sweepKind:
        r.sweep_kind === "PAYOUT_RELEASE" ? "PAYOUT_RELEASE" : "COLLECTION",
      triggerSource: String(r.trigger_source),
      startedAt: String(r.started_at),
      completedAt: String(r.completed_at ?? r.started_at),
      dueChecked: Number(r.due_checked ?? 0),
      collectedCount: Number(r.collected_count ?? 0),
      failedCount: Number(r.failed_count ?? 0),
      defaultedCount: Number(r.defaulted_count ?? 0),
      payoutsMarkedReady: Number(r.payouts_marked_ready ?? 0),
      batchesClaimed: Number(r.batches_claimed ?? 0),
      entitlementsReleased: Number(r.entitlements_released ?? 0),
      missedWindowsDetected: Number(r.missed_windows_detected ?? 0),
      liveFinancialsEnabled: Boolean(
        (r.summary as DbRow | undefined)?.liveFinancialsEnabled
      ),
      errors: Array.isArray(r.errors)
        ? (r.errors as Array<{ obligationId: string; reason: string }>)
        : [],
    }));
  }
}

export { computeRoomMaturityLevel, toDbTier };
