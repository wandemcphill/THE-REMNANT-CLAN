/**
 * TRC Whot Arena money handling. The ONLY way coins move is the escrow-scoped wrapper trc_whot_post
 * (-> trc_coin_post_transaction), so the TRC ledger stays the single source of truth.
 *
 *   entry hold   user wallet -> platform:trc_coin:whot_escrow
 *   refund       escrow      -> user wallet
 *   payout       escrow      -> winner wallet   (one posting per winner)
 *   commission   escrow      -> platform:trc_coin:fee   (fixed 10%, MANDATORY_HOUSE_COMMISSION_BPS)
 *
 * Every posting has a deterministic idempotency key and a ledger-ref row, so a retry (double click, crash,
 * sweeper) replays the same transaction and can never charge or pay twice. Nothing here mints coins: the sum of
 * escrow debits for a pot always equals the sum of its holds (checked before any settlement posting).
 */
import { createHash, randomUUID } from "node:crypto";
import { allocateProportionally } from "@/lib/finance/restricted-source-allocation";
import { MANDATORY_HOUSE_COMMISSION_BPS, type PrizePoolBreakdown } from "@/lib/games/whot/marketplace/finance";
import {
  ESCROW_ACCOUNT,
  FEE_ACCOUNT,
  StoreConflictError,
  fail,
  type CoinPostInput,
  type EntryRow,
  type LedgerRefKind,
  type LedgerRefRow,
  type ServiceResult,
  type WhotStore,
} from "./types";
import { whotRealValueEnv } from "./settings";

export interface LedgerDeps {
  store: WhotStore;
  /** Defaults to the TRC_WHOT_REAL_VALUE env flag; injectable for tests. */
  isEnabled?: () => boolean;
  now?: () => number;
}

const enabled = (d: LedgerDeps) => Boolean(d.store.poster) && (d.isEnabled ?? whotRealValueEnv)();
const nowOf = (d: LedgerDeps) => (d.now ?? Date.now)();

export const holdKey = (entryId: string) => `whot:entry:${entryId}:hold`;
export const refundKey = (entryId: string) => `whot:entry:${entryId}:refund`;
export const payoutKey = (scope: "match" | "tournament", id: string, userId: string) => `whot:${scope}:${id}:payout:${userId}`;
export const commissionKey = (scope: "match" | "tournament", id: string) => `whot:${scope}:${id}:commission`;

const ref = (key: string, kind: string) => `WHOT-${kind}-${createHash("sha1").update(key).digest("hex").slice(0, 20).toUpperCase()}`;
const REJECTION_RE = /insufficient|balance|negative|not allowed|forbidden|denied/i;

type PostOutcome = { ok: true; txnId: string; replayed: boolean } | { ok: false; definitive: boolean; reason: string };

async function postAndRecord(
  deps: LedgerDeps,
  base: Pick<LedgerRefRow, "scopeType" | "scopeId" | "userId" | "kind" | "amountTrc" | "idempotencyKey"> & { meta?: Record<string, unknown> },
  build: () => CoinPostInput
): Promise<PostOutcome> {
  const { store } = deps;
  let stored: LedgerRefRow | null = null;
  try {
    stored = await store.insert("ledgerRefs", {
      scopeType: base.scopeType,
      scopeId: base.scopeId,
      userId: base.userId,
      kind: base.kind,
      amountTrc: base.amountTrc,
      idempotencyKey: base.idempotencyKey,
      status: "pending",
      txnId: null,
      meta: base.meta ?? null,
      error: null,
    });
  } catch (err) {
    if (!(err instanceof StoreConflictError)) throw err;
    stored = await store.one("ledgerRefs", { idempotencyKey: base.idempotencyKey });
  }
  if (stored?.status === "posted" && stored.txnId) return { ok: true, txnId: stored.txnId, replayed: true };
  if (stored?.status === "failed") return { ok: false, definitive: true, reason: stored.error ?? "previously rejected" };
  try {
    const res = await store.poster!.post(build());
    if (!res || res.ok !== true || !res.transaction_id) {
      return { ok: false, definitive: false, reason: "Ledger did not confirm the transaction" };
    }
    await store.update("ledgerRefs", { idempotencyKey: base.idempotencyKey }, { status: "posted", txnId: res.transaction_id, updatedAt: nowOf(deps) });
    return { ok: true, txnId: res.transaction_id, replayed: Boolean(res.replayed) };
  } catch (err) {
    const message = err instanceof Error ? err.message : "ledger error";
    const definitive = REJECTION_RE.test(message);
    // Only a definitive rejection is terminal; anything else may have committed and stays pending for a retry.
    if (definitive) await store.update("ledgerRefs", { idempotencyKey: base.idempotencyKey }, { status: "failed", error: message, updatedAt: nowOf(deps) });
    return { ok: false, definitive, reason: message };
  }
}

async function driveHold(deps: LedgerDeps, entry: EntryRow): Promise<ServiceResult<{ entry: EntryRow }>> {
  const key = entry.holdKey ?? holdKey(entry.id);
  const amount = String(entry.stakeTrc);
  const dailyBonusAmount = Math.max(0, Math.min(entry.stakeTrc, entry.dailyBonusStakeTrc ?? 0));
  const referralAmount = Math.max(0, Math.min(entry.stakeTrc - dailyBonusAmount, entry.referralStakeTrc ?? 0));
  const ordinaryAmount = entry.stakeTrc - dailyBonusAmount - referralAmount;
  const out = await postAndRecord(
    deps,
    { scopeType: "entry", scopeId: entry.id, userId: entry.userId, kind: "entry_hold", amountTrc: entry.stakeTrc, idempotencyKey: key },
    () => ({
      idempotency_key: key,
      reference: ref(key, "HOLD"),
      reason: "whot_entry_hold",
      source_tag: "whot_entry_hold",
      actor_user_id: entry.userId,
      external_reference: entry.id,
      metadata: { entry_id: entry.id, source_type: entry.sourceType, source_id: entry.sourceId, daily_bonus_amount: dailyBonusAmount, referral_amount: referralAmount, ordinary_amount: ordinaryAmount },
      postings: [
        ...(dailyBonusAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:daily_bonus`, amount: String(-dailyBonusAmount), reason: "whot_daily_bonus_entry_debit" }] : []),
        ...(referralAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin:referral`, amount: String(-referralAmount), reason: "whot_referral_entry_debit" }] : []),
        ...(ordinaryAmount > 0 ? [{ account_code: `user:${entry.userId}:trc_coin`, amount: String(-ordinaryAmount), reason: "whot_entry_debit" }] : []),
        { account_code: ESCROW_ACCOUNT, amount, reason: "whot_entry_escrow" },
      ],
    })
  );
  if (out.ok) {
    const [row] = await deps.store.update("entries", { id: entry.id, status: "pending" }, { status: "held", updatedAt: nowOf(deps) });
    return { ok: true, entry: row ?? (await deps.store.one("entries", { id: entry.id }))! };
  }
  if (out.definitive) {
    await deps.store.update("entries", { id: entry.id, status: "pending" }, { status: "failed", updatedAt: nowOf(deps) });
    return fail(402, "INSUFFICIENT_FUNDS", "Your wallet could not cover this stake. No TRC Coin was moved.");
  }
  return fail(503, "LEDGER_ERROR", "The wallet did not confirm the stake yet. You have not been charged twice; try again shortly.");
}

/**
 * Admits `userId` into a source (queue ticket / room / tournament). Free sources create a free entry; paid sources
 * hold the stake in escrow first. Idempotent: calling again for the same source returns the existing entry.
 */
export async function openEntry(
  deps: LedgerDeps,
  input: { userId: string; sourceType: EntryRow["sourceType"]; sourceId: string; stakeTrc: number }
): Promise<ServiceResult<{ entry: EntryRow }>> {
  const { store } = deps;
  const now = nowOf(deps);
  if (input.stakeTrc > 0 && !enabled(deps)) {
    return fail(403, "REAL_VALUE_DISABLED", "Paid play is not enabled on this deployment. No TRC Coin was moved.");
  }
  const id = randomUUID();
  const free = input.stakeTrc === 0;
  const dailyBonusStakeTrc = free ? 0 : Math.min(input.stakeTrc, await store.dailyBonusWalletBalance(input.userId));
  const afterDailyBonus = input.stakeTrc - dailyBonusStakeTrc;
  const referralStakeTrc = free ? 0 : Math.min(afterDailyBonus, await store.referralWalletBalance(input.userId));
  let entry: EntryRow;
  try {
    entry = await store.insert("entries", {
      id,
      userId: input.userId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      stakeTrc: input.stakeTrc,
      dailyBonusStakeTrc,
      referralStakeTrc,
      status: free ? "free" : "pending",
      holdKey: free ? null : holdKey(id),
      matchId: null,
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    if (!(err instanceof StoreConflictError)) throw err;
    const existing = await store.one("entries", { sourceType: input.sourceType, sourceId: input.sourceId, userId: input.userId, status: { in: ["pending", "held", "free", "in_match"] } });
    if (!existing) return fail(409, "ENTRY_CONFLICT", "Could not create your entry; please retry");
    if (existing.status === "pending") return driveHold(deps, existing);
    return { ok: true, entry: existing };
  }
  if (free) return { ok: true, entry };
  return driveHold(deps, entry);
}

/** Re-drives a stuck `pending` hold (idempotent by key) to held or failed. */
export async function reconcilePendingEntry(deps: LedgerDeps, entry: EntryRow): Promise<ServiceResult<{ entry: EntryRow }>> {
  if (entry.status !== "pending") return { ok: true, entry };
  if (!enabled(deps)) return fail(403, "REAL_VALUE_DISABLED", "Paid play is not enabled");
  return driveHold(deps, entry);
}

export interface RefundOutcome {
  entry: EntryRow;
  refunded: boolean;
}

/** Returns an entry's stake to the player's wallet (cancel / queue timeout / abandoned match). Idempotent. */
export async function refundEntry(deps: LedgerDeps, entryId: string): Promise<ServiceResult<RefundOutcome>> {
  const { store } = deps;
  let entry = await store.one("entries", { id: entryId });
  if (!entry) return fail(404, "ENTRY_NOT_FOUND", "Entry not found");
  if (entry.status === "refunded") return { ok: true, entry, refunded: false };
  if (entry.status === "settled" || entry.status === "failed") return fail(409, "ENTRY_NOT_REFUNDABLE", `Entry is already ${entry.status}`);
  const now = nowOf(deps);
  if (entry.stakeTrc === 0) {
    const [row] = await store.update("entries", { id: entryId, status: { in: ["free", "in_match", "held", "pending"] } }, { status: "refunded", updatedAt: now });
    return { ok: true, entry: row ?? entry, refunded: false };
  }
  if (!enabled(deps)) return fail(403, "REAL_VALUE_DISABLED", "Ledger unavailable; the refund will be retried");
  if (entry.status === "pending") {
    const driven = await driveHold(deps, entry);
    if (!driven.ok) {
      // A hold that definitively failed never moved coins: nothing to return.
      if (driven.code === "INSUFFICIENT_FUNDS") return { ok: true, entry: (await store.one("entries", { id: entryId }))!, refunded: false };
      return driven;
    }
    entry = driven.entry;
  }
  const key = refundKey(entry.id);
  const amount = String(entry.stakeTrc);
  const dailyBonusAmount = Math.max(0, Math.min(entry.stakeTrc, entry.dailyBonusStakeTrc ?? 0));
  const referralAmount = Math.max(0, Math.min(entry.stakeTrc - dailyBonusAmount, entry.referralStakeTrc ?? 0));
  const ordinaryAmount = entry.stakeTrc - dailyBonusAmount - referralAmount;
  const userId = entry.userId;
  const out = await postAndRecord(
    deps,
    { scopeType: "entry", scopeId: entry.id, userId, kind: "entry_refund", amountTrc: entry.stakeTrc, idempotencyKey: key },
    () => ({
      idempotency_key: key,
      reference: ref(key, "REFUND"),
      reason: "whot_entry_refund",
      source_tag: "whot_entry_refund",
      actor_user_id: userId,
      external_reference: entry!.id,
      metadata: { entry_id: entry!.id, daily_bonus_amount: dailyBonusAmount, referral_amount: referralAmount, ordinary_amount: ordinaryAmount },
      postings: [
        { account_code: ESCROW_ACCOUNT, amount: `-${amount}`, reason: "whot_escrow_release" },
        ...(dailyBonusAmount > 0 ? [{ account_code: `user:${userId}:trc_coin:daily_bonus`, amount: String(dailyBonusAmount), reason: "whot_daily_bonus_entry_refund" }] : []),
        ...(referralAmount > 0 ? [{ account_code: `user:${userId}:trc_coin:referral`, amount: String(referralAmount), reason: "whot_referral_entry_refund" }] : []),
        ...(ordinaryAmount > 0 ? [{ account_code: `user:${userId}:trc_coin`, amount: String(ordinaryAmount), reason: "whot_entry_refund_credit" }] : []),
      ],
    })
  );
  if (!out.ok) return fail(out.definitive ? 409 : 503, "REFUND_PENDING", "Refund not confirmed yet; it will be retried automatically");
  const [row] = await store.update("entries", { id: entry.id, status: { in: ["held", "in_match"] } }, { status: "refunded", updatedAt: now });
  return { ok: true, entry: row ?? (await store.one("entries", { id: entry.id }))!, refunded: !out.replayed };
}

export interface RankedPlayer {
  userId: string;
  position: number;
  forfeited: boolean;
}

/**
 * Splits a pot by the (already fixed) prize snapshot. Prize slots held by a forfeiter roll up to first place, so a
 * player who walks away can never collect. Pure function: used for the settlement AND the preview in tests.
 */
export function allocatePayouts(prize: PrizePoolBreakdown, ranking: readonly RankedPlayer[]): Map<string, number> {
  const ordered = ranking.slice().sort((a, b) => a.position - b.position);
  const slots = [prize.payouts.first, prize.payouts.second, prize.payouts.third];
  const out = new Map<string, number>();
  let rolled = 0;
  ordered.forEach((p, i) => {
    const amount = slots[i] ?? 0;
    if (amount <= 0) return;
    if (i > 0 && p.forfeited) rolled += amount;
    else out.set(p.userId, (out.get(p.userId) ?? 0) + amount);
  });
  const first = ordered[0];
  if (first && rolled > 0) out.set(first.userId, (out.get(first.userId) ?? 0) + rolled);
  return out;
}

export interface SettleInput {
  scope: "match" | "tournament";
  scopeId: string;
  prize: PrizePoolBreakdown;
  ranking: RankedPlayer[];
  entries: EntryRow[];
}

/**
 * Pays winners and takes the fixed 10% commission out of escrow. Verifies the books first: escrow debits
 * (payouts + commission) must equal the sum of the held stakes, otherwise NOTHING is posted.
 */
export async function settlePot(deps: LedgerDeps, input: SettleInput): Promise<ServiceResult<{ payouts: Record<string, number>; commission: number }>> {
  const { store } = deps;
  if (!enabled(deps)) return fail(403, "REAL_VALUE_DISABLED", "Ledger unavailable; settlement will be retried");
  const held = input.entries.reduce((a, e) => a + e.stakeTrc, 0);
  const payouts = allocatePayouts(input.prize, input.ranking);
  const paid = [...payouts.values()].reduce((a, b) => a + b, 0);
  const commission = input.prize.houseCommissionAmount;
  const expectedCommission = Math.floor((held * MANDATORY_HOUSE_COMMISSION_BPS) / 10_000);
  if (held !== input.prize.grossPool || paid + commission !== held || commission !== expectedCommission) {
    return fail(500, "SETTLEMENT_MISMATCH", "Prize snapshot does not match the escrowed stakes; nothing was posted");
  }
  if (input.entries.some((e) => e.status !== "in_match" && e.status !== "settled")) {
    return fail(409, "ENTRY_STATE", "Not every entry is in escrow for this pot");
  }
  const dailyBonusHeld = input.entries.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.stakeTrc, entry.dailyBonusStakeTrc ?? 0)), 0);
  const referralHeld = input.entries.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.stakeTrc - Number(entry.dailyBonusStakeTrc ?? 0), entry.referralStakeTrc ?? 0)), 0);
  const ordinaryHeld = Math.max(0, held - dailyBonusHeld - referralHeld);
  const [dailyBonusCommission, referralCommission] = allocateProportionally(
    commission,
    [dailyBonusHeld, referralHeld, ordinaryHeld],
    10_000
  );
  const dailyBonusPrizePool = Math.max(0, dailyBonusHeld - dailyBonusCommission);
  const referralPrizePool = Math.max(0, referralHeld - referralCommission);
  const payoutRows = [...payouts.entries()].filter(([, amount]) => amount > 0);
  const restrictedByWinner = allocateProportionally(
    dailyBonusPrizePool + referralPrizePool,
    payoutRows.map(([, amount]) => amount),
    10_000
  );
  const dailyBonusByWinner = allocateProportionally(
    dailyBonusPrizePool,
    restrictedByWinner,
    10_000
  );
  for (const [index, [userId, amount]] of payoutRows.entries()) {
    const restrictedPayout = restrictedByWinner[index] ?? 0;
    const dailyBonusPayout = dailyBonusByWinner[index] ?? 0;
    const referralPayout = restrictedPayout - dailyBonusPayout;
    const ordinaryPayout = Math.round((amount - restrictedPayout) * 10_000) / 10_000;
    const key = payoutKey(input.scope, input.scopeId, userId);
    const out = await postAndRecord(
      deps,
      { scopeType: input.scope, scopeId: input.scopeId, userId, kind: "prize_payout", amountTrc: amount, idempotencyKey: key },
      () => ({
        idempotency_key: key,
        reference: ref(key, "PRIZE"),
        reason: "whot_prize_payout",
        source_tag: "whot_prize_payout",
        actor_user_id: userId,
        external_reference: input.scopeId,
        metadata: { scope: input.scope, scope_id: input.scopeId, daily_bonus_payout: dailyBonusPayout, referral_payout: referralPayout, ordinary_payout: ordinaryPayout },
        postings: [
          { account_code: ESCROW_ACCOUNT, amount: `-${amount}`, reason: "whot_escrow_release" },
          ...(dailyBonusPayout > 0 ? [{ account_code: `user:${userId}:trc_coin:daily_bonus`, amount: String(dailyBonusPayout), reason: "whot_daily_bonus_prize_credit" }] : []),
          ...(referralPayout > 0 ? [{ account_code: `user:${userId}:trc_coin:referral`, amount: String(referralPayout), reason: "whot_referral_prize_credit" }] : []),
          ...(ordinaryPayout > 0 ? [{ account_code: `user:${userId}:trc_coin`, amount: String(ordinaryPayout), reason: "whot_prize_credit" }] : []),
        ],
      })
    );
    if (!out.ok) return fail(503, "PAYOUT_PENDING", "A payout is not confirmed yet; settlement will be retried");
  }
  if (commission > 0) {
    const key = commissionKey(input.scope, input.scopeId);
    const out = await postAndRecord(
      deps,
      { scopeType: input.scope, scopeId: input.scopeId, userId: null, kind: "commission", amountTrc: commission, idempotencyKey: key },
      () => ({
        idempotency_key: key,
        reference: ref(key, "FEE"),
        reason: "whot_commission",
        source_tag: "whot_commission",
        external_reference: input.scopeId,
        metadata: { scope: input.scope, scope_id: input.scopeId, bps: MANDATORY_HOUSE_COMMISSION_BPS },
        postings: [
          { account_code: ESCROW_ACCOUNT, amount: `-${commission}`, reason: "whot_escrow_release" },
          { account_code: FEE_ACCOUNT, amount: String(commission), reason: "whot_platform_commission" },
        ],
      })
    );
    if (!out.ok) return fail(503, "COMMISSION_PENDING", "Commission posting is not confirmed yet; settlement will be retried");
  }
  for (const e of input.entries) {
    await store.update("entries", { id: e.id, status: "in_match" }, { status: "settled", updatedAt: nowOf(deps) });
  }
  return { ok: true, payouts: Object.fromEntries(payouts), commission };
}

export type { LedgerRefKind };
