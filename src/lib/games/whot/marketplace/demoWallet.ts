/**
 * Offline demonstration wallet. TEST SUPPORT ONLY - never imported by app code, so no demo balance can reach production.
 */
import { calculatePrizePool, type PrizeDistributionFormula } from './finance';

export interface WalletReservation {
  reservationId: string;
  matchOrRoomId: string;
  userId: string;
  amount: number;
  status: 'reserved' | 'settled' | 'refunded';
  createdAtUtc: string;
}

export interface SettlementAuditRecord {
  settlementId: string;
  matchId: string;
  grossPool: number;
  houseCommission: number;
  netPrizePool: number;
  payouts: { userId: string; position: number; amount: number }[];
  settledAtUtc: string;
}

export interface DisputeRecord {
  disputeId: string;
  matchId: string;
  raisedByUserId: string;
  reason: string;
  status: 'open' | 'under_review' | 'resolved_refund' | 'resolved_upheld';
  createdAtUtc: string;
}

/**
 * Typed interface Cursor connects to the production TRC financial backend.
 * The client NEVER executes real financial settlements independently.
 */
export interface ITRCWalletService {
  readonly mode: 'production_trc_backend' | 'local_demo_sandbox';
  verifyEligibleBalance(userId: string, requiredAmount: number): { eligible: boolean; availableBalance: number; reason?: string };
  reserveBuyIn(userId: string, matchOrRoomId: string, amount: number): { ok: boolean; reservation?: WalletReservation; error?: string };
  refundMatchReservations(matchOrRoomId: string, reason: string): { ok: boolean; refundedCount: number; totalRefunded: number };
  settleCompletedMatch(params: {
    matchId: string;
    formula: PrizeDistributionFormula;
    rankedWinnerUserIds: readonly string[];
  }): { ok: boolean; record?: SettlementAuditRecord; error?: string };
  openDispute(matchId: string, raisedByUserId: string, reason: string): DisputeRecord;
}

/**
 * Local Demonstration Sandbox Wallet Adapter.
 * Strictly for offline demonstration & deterministic automated tests — never a production ledger.
 */
export class LocalDemoWalletAdapter implements ITRCWalletService {
  readonly mode = 'local_demo_sandbox' as const;
  private balances = new Map<string, number>();
  private reservations = new Map<string, WalletReservation>();
  private settledMatchIds = new Set<string>();
  private auditLog: SettlementAuditRecord[] = [];
  private disputes: DisputeRecord[] = [];
  private seq = 1;

  constructor(initialBalances: Record<string, number> = {}) {
    for (const [uid, amt] of Object.entries(initialBalances)) {
      this.balances.set(uid, Math.max(0, Math.floor(amt)));
    }
  }

  getBalance(userId: string): number {
    return this.balances.get(userId) ?? 0;
  }

  getAuditLog(): readonly SettlementAuditRecord[] {
    return this.auditLog;
  }

  verifyEligibleBalance(userId: string, requiredAmount: number) {
    const avail = this.getBalance(userId);
    if (requiredAmount <= 0) {
      return { eligible: true, availableBalance: avail };
    }
    if (avail < requiredAmount) {
      return {
        eligible: false,
        availableBalance: avail,
        reason: `Insufficient TRC Coin balance (${avail.toLocaleString()} available, ${requiredAmount.toLocaleString()} required).`,
      };
    }
    return { eligible: true, availableBalance: avail };
  }

  reserveBuyIn(userId: string, matchOrRoomId: string, amount: number) {
    const buyIn = Math.floor(amount);
    if (buyIn <= 0) {
      return { ok: false, error: 'Buy-in must be a positive integer.' };
    }
    // Prevent duplicate buy-in reservation for the same user + room
    for (const r of this.reservations.values()) {
      if (r.userId === userId && r.matchOrRoomId === matchOrRoomId && r.status === 'reserved') {
        return { ok: false, error: 'Duplicate buy-in reservation blocked for this room.' };
      }
    }
    const check = this.verifyEligibleBalance(userId, buyIn);
    if (!check.eligible) {
      return { ok: false, error: check.reason };
    }
    // Atomic deduction to prevent double-spending across concurrent rooms
    this.balances.set(userId, check.availableBalance - buyIn);
    const reservation: WalletReservation = {
      reservationId: `demo_res_${this.seq++}`,
      matchOrRoomId,
      userId,
      amount: buyIn,
      status: 'reserved',
      createdAtUtc: new Date().toISOString(),
    };
    this.reservations.set(reservation.reservationId, reservation);
    return { ok: true, reservation };
  }

  refundMatchReservations(matchOrRoomId: string, _reason: string) {
    let refundedCount = 0;
    let totalRefunded = 0;
    for (const r of this.reservations.values()) {
      if (r.matchOrRoomId === matchOrRoomId && r.status === 'reserved') {
        r.status = 'refunded';
        this.balances.set(r.userId, this.getBalance(r.userId) + r.amount);
        refundedCount += 1;
        totalRefunded += r.amount;
      }
    }
    return { ok: true, refundedCount, totalRefunded };
  }

  settleCompletedMatch(params: {
    matchId: string;
    formula: PrizeDistributionFormula;
    rankedWinnerUserIds: readonly string[];
  }) {
    if (this.settledMatchIds.has(params.matchId)) {
      return { ok: false, error: 'Duplicate payout blocked: match has already been settled.' };
    }
    const activeReservations = Array.from(this.reservations.values()).filter(
      (r) => r.matchOrRoomId === params.matchId && r.status === 'reserved'
    );
    if (activeReservations.length === 0) {
      return { ok: false, error: 'No confirmed buy-in reservations found for this match.' };
    }

    const buyInPerPlayer = activeReservations[0].amount;
    const breakdown = calculatePrizePool({
      buyInPerPlayer,
      participantCount: activeReservations.length,
      formula: params.formula,
    });

    const payouts: { userId: string; position: number; amount: number }[] = [];
    const positions = [
      { pos: 1, amount: breakdown.payouts.first },
      { pos: 2, amount: breakdown.payouts.second },
      { pos: 3, amount: breakdown.payouts.third },
    ];

    for (const slot of positions) {
      if (slot.amount > 0) {
        const winnerUid = params.rankedWinnerUserIds[slot.pos - 1];
        if (!winnerUid) {
          return { ok: false, error: `Missing winner identity for position ${slot.pos}.` };
        }
        this.balances.set(winnerUid, this.getBalance(winnerUid) + slot.amount);
        payouts.push({ userId: winnerUid, position: slot.pos, amount: slot.amount });
      }
    }

    for (const r of activeReservations) {
      r.status = 'settled';
    }
    this.settledMatchIds.add(params.matchId);

    const record: SettlementAuditRecord = {
      settlementId: `demo_stl_${this.seq++}`,
      matchId: params.matchId,
      grossPool: breakdown.grossPool,
      houseCommission: breakdown.houseCommissionAmount,
      netPrizePool: breakdown.netPrizePool,
      payouts,
      settledAtUtc: new Date().toISOString(),
    };
    this.auditLog.push(record);
    return { ok: true, record };
  }

  openDispute(matchId: string, raisedByUserId: string, reason: string): DisputeRecord {
    const rec: DisputeRecord = {
      disputeId: `disp_${this.seq++}`,
      matchId,
      raisedByUserId,
      reason,
      status: 'open',
      createdAtUtc: new Date().toISOString(),
    };
    this.disputes.push(rec);
    return rec;
  }
}
