import { randomUUID } from "node:crypto";
import type { TrcCoinPostTransactionInput } from "@/lib/finance/types";
import { allocatePayouts, calculatePrizePool, type PrizePool } from "./finance";
import type { BoardStore, CoinPoster } from "./memory-store";
import type { EntryRow, GameId } from "./model";

export const BOARD_ESCROW = "platform:trc_coin:board_escrow";
export const BOARD_FEE = "platform:trc_coin:fee";

export interface LedgerDeps {
  store: BoardStore;
  poster: CoinPoster | null;
  realValue: () => boolean;
  now: () => number;
}

export type StepResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; message: string };

const fail = (status: number, code: string, message: string): StepResult<never> => ({ ok: false, status, code, message });

function enabled(deps: LedgerDeps): boolean {
  return Boolean(deps.poster) && deps.realValue();
}

async function postOnce(
  deps: LedgerDeps,
  input: TrcCoinPostTransactionInput,
  ref: {
    scopeType: "entry" | "match";
    scopeId: string;
    userId: string | null;
    kind: "entry_hold" | "entry_refund" | "prize_payout" | "commission";
    amount: number;
  },
): Promise<{ ok: true; replayed: boolean } | { ok: false; definitive: boolean; message: string }> {
  const placed = await deps.store.putLedger({
    idempotencyKey: input.idempotency_key,
    scopeType: ref.scopeType,
    scopeId: ref.scopeId,
    userId: ref.userId,
    kind: ref.kind,
    amount: ref.amount,
    status: "pending",
    txnId: null,
    createdAt: deps.now(),
  });
  if (!placed.inserted && placed.row.status === "posted") return { ok: true, replayed: true };
  if (!deps.poster) return { ok: false, definitive: false, message: "no poster" };
  let out: Awaited<ReturnType<CoinPoster["post"]>>;
  try {
    out = await deps.poster.post(input);
  } catch (err) {
    return {
      ok: false,
      definitive: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }
  if (!out.ok) {
    // Only mark definitively rejected ledger refs as failed; ambiguous errors stay pending for safe sweeper retry.
    if (out.definitive) {
      await deps.store.putLedger({ ...placed.row, status: "failed" });
    }
    return out;
  }
  await deps.store.putLedger({ ...placed.row, status: "posted", txnId: out.id });
  return { ok: true, replayed: out.replayed };
}

export async function openEntry(
  deps: LedgerDeps,
  input: { userId: string; sourceType: EntryRow["sourceType"]; sourceId: string; stake: number },
): Promise<StepResult<{ entry: EntryRow }>> {
  if (input.stake > 0 && !enabled(deps)) {
    return fail(403, "REAL_VALUE_DISABLED", "Paid play is not enabled on this deployment. No TRC Coin was moved.");
  }
  const now = deps.now();
  const dailyBonusStake = input.stake > 0
    ? Math.min(input.stake, Math.max(0, await deps.store.dailyBonusWalletBalance(input.userId)))
    : 0;
  const afterDailyBonus = input.stake - dailyBonusStake;
  const referralStake = afterDailyBonus > 0
    ? Math.min(afterDailyBonus, Math.max(0, await deps.store.referralWalletBalance(input.userId)))
    : 0;
  const ordinaryStake = input.stake - dailyBonusStake - referralStake;
  const row: EntryRow = {
    id: randomUUID(),
    userId: input.userId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    stake: input.stake,
    dailyBonusStake,
    referralStake,
    status: input.stake === 0 ? "free" : "pending",
    matchId: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await deps.store.insertEntry(row);
  } catch {
    const existing = await deps.store.openEntry(input.userId, input.sourceType, input.sourceId);
    if (!existing) return fail(409, "ENTRY_CONFLICT", "Could not open an entry.");
    return { ok: true, entry: existing };
  }
  if (row.stake === 0) return { ok: true, entry: row };
  const key = `board:entry:${row.id}:hold`;
  const amount = String(row.stake);
  const posted = await postOnce(
    deps,
    {
      idempotency_key: key,
      reference: `BOARD-HOLD-${row.id}`,
      reason: "board_entry_hold",
      source_tag: "board_entry_hold",
      actor_user_id: row.userId,
      external_reference: row.id,
      metadata: { entry_id: row.id, game_scope: input.sourceType, daily_bonus_amount: dailyBonusStake, referral_amount: referralStake, ordinary_amount: ordinaryStake },
      postings: [
        ...(dailyBonusStake > 0 ? [{ account_code: `user:${row.userId}:trc_coin:daily_bonus`, amount: String(-dailyBonusStake), reason: "board_daily_bonus_entry_debit" }] : []),
        ...(referralStake > 0 ? [{ account_code: `user:${row.userId}:trc_coin:referral`, amount: String(-referralStake), reason: "board_referral_entry_debit" }] : []),
        ...(ordinaryStake > 0 ? [{ account_code: `user:${row.userId}:trc_coin`, amount: String(-ordinaryStake), reason: "board_entry_debit" }] : []),
        { account_code: BOARD_ESCROW, amount, reason: "board_entry_escrow" },
      ],
    },
    { scopeType: "entry", scopeId: row.id, userId: row.userId, kind: "entry_hold", amount: row.stake },
  );
  if (!posted.ok) {
    if (posted.definitive) {
      row.status = "failed";
      row.updatedAt = deps.now();
      await deps.store.saveEntry(row);
      return fail(402, "INSUFFICIENT_FUNDS", "Your wallet could not cover this stake. No seat was taken.");
    }
    return fail(503, "LEDGER_UNAVAILABLE", "Wallet reservation could not be confirmed. Try again shortly.");
  }
  row.status = "held";
  row.updatedAt = deps.now();
  await deps.store.saveEntry(row);
  return { ok: true, entry: row };
}

export async function refundEntry(deps: LedgerDeps, entryId: string): Promise<StepResult<{ entry: EntryRow }>> {
  const entry = await deps.store.entryById(entryId);
  if (!entry) return fail(404, "ENTRY_NOT_FOUND", "Entry not found");
  if (entry.status === "refunded" || entry.status === "failed") return { ok: true, entry };
  if (entry.status === "settled") return fail(409, "ENTRY_NOT_REFUNDABLE", "Entry is already settled");
  if (entry.stake === 0) {
    entry.status = "refunded";
    entry.updatedAt = deps.now();
    await deps.store.saveEntry(entry);
    return { ok: true, entry };
  }
  if (!enabled(deps)) return fail(403, "REAL_VALUE_DISABLED", "Ledger unavailable; the refund will be retried");
  const key = `board:entry:${entry.id}:refund`;
  const amount = String(entry.stake);
  const dailyBonusAmount = Math.max(0, Math.min(entry.stake, entry.dailyBonusStake ?? 0));
  const referralAmount = Math.max(0, Math.min(entry.stake - dailyBonusAmount, entry.referralStake ?? 0));
  const ordinaryAmount = entry.stake - dailyBonusAmount - referralAmount;
  const posted = await postOnce(
    deps,
    {
      idempotency_key: key,
      reference: `BOARD-REFUND-${entry.id}`,
      reason: "board_entry_refund",
      source_tag: "board_entry_refund",
      actor_user_id: entry.userId,
      external_reference: entry.id,
      metadata: { daily_bonus_amount: dailyBonusAmount, referral_amount: referralAmount, ordinary_amount: ordinaryAmount },
      postings: [
        { account_code: BOARD_ESCROW, amount: `-${amount}`, reason: "board_escrow_release" },
        ...(dailyBonusAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:daily_bonus`, amount: String(dailyBonusAmount), reason: "board_daily_bonus_refund_credit" }] : []),
        ...(referralAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:referral`, amount: String(referralAmount), reason: "board_referral_refund_credit" }] : []),
        ...(ordinaryAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin`, amount: String(ordinaryAmount), reason: "board_entry_refund_credit" }] : []),
      ],
    },
    { scopeType: "entry", scopeId: entry.id, userId: entry.userId, kind: "entry_refund", amount: entry.stake },
  );
  if (!posted.ok) return fail(503, "REFUND_PENDING", "Refund not confirmed yet");
  entry.status = "refunded";
  entry.updatedAt = deps.now();
  await deps.store.saveEntry(entry);
  return { ok: true, entry };
}

export async function settleMatch(
  deps: LedgerDeps,
  input: {
    matchId: string;
    game: GameId;
    prize: PrizePool;
    ranking: Array<{ userId: string; position: number; forfeited?: boolean }>;
    entries: EntryRow[];
    explicitPayouts?: Map<string, number>;
  },
): Promise<StepResult<{ payouts: Record<string, number>; commission: number }>> {
  const held = input.entries.reduce((sum, entry) => sum + entry.stake, 0);
  const payouts = input.explicitPayouts ?? allocatePayouts(input.prize, input.ranking);
  const paid = [...payouts.values()].reduce((sum, amount) => sum + amount, 0);
  const commission = input.prize.houseCommissionAmount;
  if (held !== input.prize.grossPool || paid + commission !== held) {
    return fail(500, "SETTLEMENT_MISMATCH", "Prize math does not match the escrowed stakes. Nothing was posted.");
  }
  if (input.entries.some((entry) => entry.status !== "in_match" && entry.status !== "settled")) {
    return fail(409, "ENTRY_STATE", "Not every entry is in escrow for this match");
  }
  if (!enabled(deps)) return fail(403, "REAL_VALUE_DISABLED", "Ledger unavailable; settlement will be retried");
  const dailyBonusHeld = input.entries.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.stake, entry.dailyBonusStake ?? 0)), 0);
  const referralHeld = input.entries.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.stake - Number(entry.dailyBonusStake ?? 0), entry.referralStake ?? 0)), 0);
  const dailyBonusCommission = held > 0 ? Math.floor((commission * dailyBonusHeld) / held) : 0;
  const referralCommission = held > 0 ? Math.floor((commission * referralHeld) / held) : 0;
  const dailyBonusPrizePool = dailyBonusHeld - dailyBonusCommission;
  const referralPrizePool = referralHeld - referralCommission;
  const payoutRows = [...payouts.entries()].filter(([, amount]) => amount > 0);
  const totalPayout = payoutRows.reduce((sum, [, amount]) => sum + amount, 0);
  let dailyBonusAllocated = 0;
  let referralAllocated = 0;
  for (const [index, [userId, amount]] of payoutRows.entries()) {
    const dailyBonusPayout = index === payoutRows.length - 1 ? dailyBonusPrizePool - dailyBonusAllocated : totalPayout > 0 ? Math.floor((dailyBonusPrizePool * amount) / totalPayout) : 0;
    dailyBonusAllocated += dailyBonusPayout;
    const referralPayout = index === payoutRows.length - 1 ? referralPrizePool - referralAllocated : totalPayout > 0 ? Math.floor((referralPrizePool * amount) / totalPayout) : 0;
    referralAllocated += referralPayout;
    const withdrawablePrizePayout = amount - dailyBonusPayout - referralPayout;
    const key = `board:match:${input.matchId}:payout:${userId}`;
    const posted = await postOnce(
      deps,
      {
        idempotency_key: key,
        reference: `BOARD-PRIZE-${input.matchId}-${userId}`,
        reason: "board_prize_payout",
        source_tag: "board_prize_payout",
        actor_user_id: userId,
        external_reference: input.matchId,
        metadata: { game: input.game, match_id: input.matchId, daily_bonus_payout: dailyBonusPayout, referral_payout: referralPayout, withdrawable_prize_payout: withdrawablePrizePayout },
        postings: [
          { account_code: BOARD_ESCROW, amount: `-${amount}`, reason: "board_escrow_release" },
          ...(dailyBonusPayout > 0 ? [{ account_code: `user:${userId}:trc_coin:daily_bonus`, amount: String(dailyBonusPayout), reason: "board_daily_bonus_prize_credit" }] : []),
          ...(referralPayout > 0 ? [{ account_code: `user:${userId}:trc_coin:referral`, amount: String(referralPayout), reason: "board_referral_prize_credit" }] : []),
          ...(withdrawablePrizePayout > 0 ? [{ account_code: `user:${userId}:trc_coin:withdrawable_prize`, amount: String(withdrawablePrizePayout), reason: "board_prize_credit" }] : []),
        ],
      },
      { scopeType: "match", scopeId: input.matchId, userId, kind: "prize_payout", amount },
    );
    if (!posted.ok) return fail(503, "PAYOUT_PENDING", "A payout is not confirmed yet");
  }
  if (commission > 0) {
    const key = `board:match:${input.matchId}:commission`;
    const posted = await postOnce(
      deps,
      {
        idempotency_key: key,
        reference: `BOARD-FEE-${input.matchId}`,
        reason: "board_commission",
        source_tag: "board_commission",
        external_reference: input.matchId,
        metadata: { game: input.game, bps: input.prize.commissionBps },
        postings: [
          { account_code: BOARD_ESCROW, amount: `-${commission}`, reason: "board_escrow_release" },
          { account_code: BOARD_FEE, amount: String(commission), reason: "board_platform_commission" },
        ],
      },
      { scopeType: "match", scopeId: input.matchId, userId: null, kind: "commission", amount: commission },
    );
    if (!posted.ok) return fail(503, "COMMISSION_PENDING", "Commission posting is not confirmed yet");
  }
  for (const entry of input.entries) {
    entry.status = "settled";
    entry.updatedAt = deps.now();
    await deps.store.saveEntry(entry);
  }
  return { ok: true, payouts: Object.fromEntries(payouts), commission };
}

export { calculatePrizePool };
