import { createHash } from "node:crypto";
import {
  calculateIntegerPrizePool,
  evaluatePaidEntryCompliance,
  evaluatePayoutCompliance,
} from "./compliance";
import type {
  CoinPostCall,
  QuizArenaStore,
  TournamentRecord,
} from "./store-types";
import type { TournamentStandingRow } from "@/games/trc-quiz-arena/tournaments/types";

const ESCROW_ACCOUNT = "platform:trc_coin:quiz_arena_escrow";
const FEE_ACCOUNT = "platform:trc_coin:fee";

export const qaHoldKey = (entryId: string) => `quiz_arena:entry:${entryId}:hold`;
export const qaRefundKey = (entryId: string) => `quiz_arena:entry:${entryId}:refund`;
export const qaPayoutKey = (tournamentId: string, userId: string) =>
  `quiz_arena:tournament:${tournamentId}:payout:${userId}`;
export const qaCommissionKey = (tournamentId: string) =>
  `quiz_arena:tournament:${tournamentId}:commission`;

function allocateIntegerAmount(totalAmount: number, weights: number[]): number[] {
  const safeTotal = Math.max(0, Math.floor(totalAmount));
  const safeWeights = weights.map((weight) => Math.max(0, Math.floor(weight)));
  const weightTotal = safeWeights.reduce((sum, weight) => sum + weight, 0);
  if (safeTotal === 0 || weightTotal === 0) return safeWeights.map(() => 0);
  const rows = safeWeights.map((weight, index) => {
    const exact = (safeTotal * weight) / weightTotal;
    const base = Math.floor(exact);
    return { index, base, remainder: exact - base };
  });
  let left = safeTotal - rows.reduce((sum, row) => sum + row.base, 0);
  const order = rows.slice().sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let i = 0; left > 0 && order.length > 0; i = (i + 1) % order.length) {
    rows[order[i].index].base += 1;
    left -= 1;
  }
  return rows.map((row) => row.base);
}

function makeRef(key: string, kind: string): string {
  return `QA-${kind}-${createHash("sha1").update(key).digest("hex").slice(0, 20).toUpperCase()}`;
}

export class QuizArenaLedgerService {
  constructor(
    private readonly store: QuizArenaStore,
    private readonly envOverride?: Record<string, string | undefined>
  ) {}

  private async postIdempotent(params: {
    tournamentId: string;
    userId: string | null;
    kind: "entry_hold" | "entry_refund" | "prize_payout" | "commission";
    amountTrc: number;
    idempotencyKey: string;
    build: () => CoinPostCall;
  }): Promise<{ ok: true; txnId: string; replayed: boolean } | { ok: false; reason: string }> {
    if (!this.store.coinPoster) {
      return { ok: false, reason: "Ledger gateway is unavailable." };
    }

    const inserted = await this.store.insertLedgerRef({
      tournamentId: params.tournamentId,
      userId: params.userId,
      kind: params.kind,
      amountTrc: params.amountTrc,
      idempotencyKey: params.idempotencyKey,
      status: "pending",
      txnId: null,
      meta: null,
      error: null,
    });

    const existing = inserted.ok ? null : inserted.existing;
    if (existing?.status === "posted" && existing.txnId) {
      return { ok: true, txnId: existing.txnId, replayed: true };
    }
    if (existing?.status === "failed") {
      return { ok: false, reason: existing.error ?? "Previously rejected by ledger." };
    }

    try {
      const res = await this.store.coinPoster.post(params.build());
      if (!res?.ok || !res.transaction_id) {
        return { ok: false, reason: "Ledger did not confirm transaction." };
      }
      await this.store.updateLedgerRef(params.idempotencyKey, {
        status: "posted",
        txnId: res.transaction_id,
      });
      return { ok: true, txnId: res.transaction_id, replayed: Boolean(res.replayed) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ledger transaction rejected.";
      if (/insufficient|balance|negative|denied|forbidden|not allowed/i.test(msg)) {
        await this.store.updateLedgerRef(params.idempotencyKey, {
          status: "failed",
          error: msg,
        });
      }
      return { ok: false, reason: msg };
    }
  }

  /**
   * Executes paid entry escrow hold ONLY after passing all compliance gates.
   */
  async holdEntryFee(params: {
    tournament: TournamentRecord;
    userId: string;
    entryId: string;
    jurisdiction?: string | null;
  }) {
    const settings = await this.store.getSettings();
    const elig = await this.store.getPaidEligibility(params.userId);
    const gate = evaluatePaidEntryCompliance({
      settings,
      eligibility: elig,
      jurisdiction: params.jurisdiction,
      env: this.envOverride,
    });
    if (!gate.allowed) {
      return { ok: false as const, code: gate.code ?? "PAID_ENTRY_DISABLED", reason: gate.reason! };
    }
    if (!this.store.coinPoster) {
      return { ok: false as const, code: "LEDGER_UNAVAILABLE", reason: "Coin ledger unavailable." };
    }

    const amount = params.tournament.entryFeeCoins;
    const existingEntry = (await this.store.listEntries(params.tournament.id)).find((entry) => entry.id === params.entryId);
    if (!existingEntry) {
      return { ok: false as const, code: "ENTRY_NOT_FOUND", reason: "Paid tournament entry was not found." };
    }
    const splitLocked = Boolean(existingEntry.walletSplitLocked);
    const dailyBonusAmount = splitLocked
      ? Math.max(0, Math.min(amount, Number(existingEntry.dailyBonusEntryFeeCoins ?? 0)))
      : Math.min(amount, await this.store.getDailyBonusBalance(params.userId));
    const afterDailyBonus = amount - dailyBonusAmount;
    const referralAmount = splitLocked
      ? Math.max(0, Math.min(afterDailyBonus, Number(existingEntry.referralEntryFeeCoins ?? 0)))
      : Math.min(afterDailyBonus, await this.store.getReferralBalance(params.userId));
    const ordinaryAmount = afterDailyBonus - referralAmount;
    if (!splitLocked) {
      await this.store.updateEntry(existingEntry.id, {
        dailyBonusEntryFeeCoins: dailyBonusAmount,
        referralEntryFeeCoins: referralAmount,
        walletSplitLocked: true,
      });
    }
    const key = qaHoldKey(params.entryId);
    return this.postIdempotent({
      tournamentId: params.tournament.id,
      userId: params.userId,
      kind: "entry_hold",
      amountTrc: amount,
      idempotencyKey: key,
      build: () => ({
        idempotency_key: key,
        reference: makeRef(key, "HOLD"),
        reason: "quiz_arena_entry_hold",
        source_tag: "quiz_arena",
        actor_user_id: params.userId,
        metadata: {
          tournament_id: params.tournament.id,
          entry_id: params.entryId,
          daily_bonus_amount: dailyBonusAmount,
          referral_amount: referralAmount,
          ordinary_amount: ordinaryAmount,
        },
        postings: [
          ...(dailyBonusAmount > 0 ? [{ account_code: `user:${params.userId}:trc_coin:daily_bonus`, amount: String(-dailyBonusAmount) }] : []),
          ...(referralAmount > 0 ? [{ account_code: `user:${params.userId}:trc_coin:referral`, amount: String(-referralAmount) }] : []),
          ...(ordinaryAmount > 0 ? [{ account_code: `user:${params.userId}:trc_coin`, amount: String(-ordinaryAmount) }] : []),
          { account_code: ESCROW_ACCOUNT, amount: `${amount}` },
        ],
      }),
    });
  }

  /**
   * Refunds confirmed paid entries on cancellation, minimum failure, or admin void.
   */
  async refundTournamentEntries(tournament: TournamentRecord) {
    const settings = await this.store.getSettings();
    const gate = evaluatePayoutCompliance({ settings, env: this.envOverride });
    if (!gate.allowed) {
      return { ok: false as const, skipped: true, reason: gate.reason };
    }
    const entries = await this.store.listEntries(tournament.id);
    const paidHeld = entries.filter(
      (e) => e.entryFeeCoins > 0 && (e.status === "held" || e.status === "in_tournament")
    );
    const refundedIds: string[] = [];
    for (const entry of paidHeld) {
      const key = qaRefundKey(entry.id);
      const res = await this.postIdempotent({
        tournamentId: tournament.id,
        userId: entry.userId,
        kind: "entry_refund",
        amountTrc: entry.entryFeeCoins,
        idempotencyKey: key,
        build: () => ({
          idempotency_key: key,
          reference: makeRef(key, "REFUND"),
          reason: "quiz_arena_entry_refund",
          source_tag: "quiz_arena",
          counterparty_user_id: entry.userId,
          metadata: {
            tournament_id: tournament.id,
            entry_id: entry.id,
            daily_bonus_amount: Number(entry.dailyBonusEntryFeeCoins ?? 0),
            referral_amount: Number(entry.referralEntryFeeCoins ?? 0),
          },
          postings: [
            { account_code: ESCROW_ACCOUNT, amount: `-${entry.entryFeeCoins}` },
            ...(Number(entry.dailyBonusEntryFeeCoins ?? 0) > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:daily_bonus`, amount: String(entry.dailyBonusEntryFeeCoins) }] : []),
            ...(Number(entry.referralEntryFeeCoins ?? 0) > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:referral`, amount: String(entry.referralEntryFeeCoins) }] : []),
            ...(entry.entryFeeCoins - Number(entry.dailyBonusEntryFeeCoins ?? 0) - Number(entry.referralEntryFeeCoins ?? 0) > 0 ? [{ account_code: `user:${entry.userId}:trc_coin`, amount: String(entry.entryFeeCoins - Number(entry.dailyBonusEntryFeeCoins ?? 0) - Number(entry.referralEntryFeeCoins ?? 0)) }] : []),
          ],
        }),
      });
      if (res.ok) refundedIds.push(entry.userId);
    }
    await this.store.updateTournament(tournament.id, { settlementStatus: "refunded" });
    return { ok: true as const, refundedUserIds: refundedIds };
  }

  /**
   * Settles completed paid tournament:
   * - Halts immediately if any unresolved dispute exists!
   * - Fails closed if compliance/payout gates are OFF
   * - Deducts fixed platform commission to platform:trc_coin:fee
   * - Pays winners idempotently using snapshotted commission bps & distribution tiers
   */
  async settleCompletedTournament(tournament: TournamentRecord) {
    if (tournament.entryType !== "COIN_ENTRY" || tournament.entryFeeCoins <= 0) {
      return { ok: true as const, settled: false, reason: "Free tournament requires no coin settlement." };
    }

    const disputes = await this.store.listDisputes(tournament.id);
    const unresolved = disputes.some((d) => d.status === "open" || d.status === "investigating");
    if (unresolved) {
      await this.store.updateTournament(tournament.id, { settlementStatus: "held_dispute" });
      return {
        ok: false as const,
        code: "DISPUTE_HOLD",
        reason: "Settlement placed on hold due to unresolved tournament dispute.",
      };
    }

    const settings = await this.store.getSettings();
    const gate = evaluatePayoutCompliance({ settings, env: this.envOverride });
    if (!gate.allowed) {
      return { ok: false as const, code: gate.code ?? "PAYOUTS_DISABLED", reason: gate.reason! };
    }
    if (!tournament.resultState || tournament.status !== "COMPLETED") {
      return { ok: false as const, code: "NOT_COMPLETED", reason: "Tournament has not completed." };
    }

    const entries = await this.store.listEntries(tournament.id);
    const confirmed = entries.filter((e) => e.status === "held" || e.status === "in_tournament");
    if (confirmed.length === 0) {
      return { ok: true as const, settled: false, reason: "No held coin entries to settle." };
    }

    const pool = calculateIntegerPrizePool({
      entryFeeCoins: tournament.entryFeeCoins,
      confirmedEntries: confirmed.length,
      platformFeeBps: tournament.platformFeeBpsSnapshot,
      distribution: tournament.prizeDistribution,
    });

    // 1. Platform commission transfer (only after completion & verification)
    if (pool.platformFeeCoins > 0) {
      const commKey = qaCommissionKey(tournament.id);
      const commRes = await this.postIdempotent({
        tournamentId: tournament.id,
        userId: null,
        kind: "commission",
        amountTrc: pool.platformFeeCoins,
        idempotencyKey: commKey,
        build: () => ({
          idempotency_key: commKey,
          reference: makeRef(commKey, "FEE"),
          reason: "quiz_arena_commission",
          source_tag: "quiz_arena",
          metadata: {
            tournament_id: tournament.id,
            platform_fee_bps: tournament.platformFeeBpsSnapshot,
          },
          postings: [
            { account_code: ESCROW_ACCOUNT, amount: `-${pool.platformFeeCoins}` },
            { account_code: FEE_ACCOUNT, amount: `${pool.platformFeeCoins}` },
          ],
        }),
      });
      if (!commRes.ok) {
        return { ok: false as const, code: "COMMISSION_FAILED", reason: commRes.reason };
      }
    }

    // Split the net winnings by the funding sources recorded on each paid entry.
    const totalEntryFees = tournament.entryFeeCoins * confirmed.length;
    const dailyBonusHeld = confirmed.reduce((sum, entry) => sum + Math.max(0, Number(entry.dailyBonusEntryFeeCoins ?? 0)), 0);
    const referralHeld = confirmed.reduce((sum, entry) => sum + Math.max(0, Number(entry.referralEntryFeeCoins ?? 0)), 0);
    const ordinaryHeld = Math.max(0, totalEntryFees - dailyBonusHeld - referralHeld);
    const [dailyBonusCommission, referralCommission] = allocateIntegerAmount(
      pool.platformFeeCoins,
      [dailyBonusHeld, referralHeld, ordinaryHeld]
    );
    const dailyBonusPrizePool = dailyBonusHeld - dailyBonusCommission;
    const referralPrizePool = referralHeld - referralCommission;
    const winnerRows = pool.payoutsByRank
      .filter((payout) => payout.coins > 0)
      .map((payout) => ({
        payout,
        standing: tournament.resultState!.standings.find((s: TournamentStandingRow) => s.rank === payout.rank),
      }))
      .filter((row): row is { payout: typeof pool.payoutsByRank[number]; standing: TournamentStandingRow } => Boolean(row.standing));
    const restrictedPrizePool = dailyBonusPrizePool + referralPrizePool;
    const restrictedByWinner = allocateIntegerAmount(
      restrictedPrizePool,
      winnerRows.map((row) => row.payout.coins)
    );
    const dailyBonusByWinner = allocateIntegerAmount(
      dailyBonusPrizePool,
      restrictedByWinner
    );

    // 2. Winner prize disbursements (idempotent per tournament + user)
    for (const [index, row] of winnerRows.entries()) {
      const { payout, standing } = row;
      const restrictedPayout = restrictedByWinner[index] ?? 0;
      const dailyBonusPayout = dailyBonusByWinner[index] ?? 0;
      const referralPayout = restrictedPayout - dailyBonusPayout;
      const ordinaryPayout = payout.coins - restrictedPayout;
      const payoutKey = qaPayoutKey(tournament.id, standing.contestantId);
      const payoutRes = await this.postIdempotent({
        tournamentId: tournament.id,
        userId: standing.contestantId,
        kind: "prize_payout",
        amountTrc: payout.coins,
        idempotencyKey: payoutKey,
        build: () => ({
          idempotency_key: payoutKey,
          reference: makeRef(payoutKey, "PAYOUT"),
          reason: "quiz_arena_prize_payout",
          source_tag: "quiz_arena",
          counterparty_user_id: standing.contestantId,
          metadata: {
            tournament_id: tournament.id,
            rank: payout.rank,
            daily_bonus_payout: dailyBonusPayout,
            referral_payout: referralPayout,
            ordinary_payout: ordinaryPayout,
          },
          postings: [
            { account_code: ESCROW_ACCOUNT, amount: `-${payout.coins}` },
            ...(dailyBonusPayout > 0 ? [{ account_code: `user:${standing.contestantId}:trc_coin:daily_bonus`, amount: String(dailyBonusPayout) }] : []),
            ...(referralPayout > 0 ? [{ account_code: `user:${standing.contestantId}:trc_coin:referral`, amount: String(referralPayout) }] : []),
            ...(ordinaryPayout > 0 ? [{ account_code: `user:${standing.contestantId}:trc_coin`, amount: String(ordinaryPayout) }] : []),
          ],
        }),
      });
      if (!payoutRes.ok) {
        return { ok: false as const, code: "PAYOUT_FAILED", reason: payoutRes.reason };
      }
    }

    await this.store.updateTournament(tournament.id, { settlementStatus: "settled" });
    return { ok: true as const, settled: true, pool };
  }
}
