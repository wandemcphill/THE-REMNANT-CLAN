/**
 * Lagos Property Tycoon — real-value TRC ledger integration (Stage 6).
 *
 * HARD GATE: every public operation first checks `TRC_PROPERTY_TYCOON_REAL_VALUE === "1"`.
 * With the flag OFF (the default and the committed render.yaml value) each operation returns an
 * explicit `REAL_VALUE_DISABLED` failure and performs NO ledger, store or engine side effect.
 * A financial transaction is never simulated: a result with `ok: true` always carries a ledger
 * transaction id that came from `trc_coin_post_transaction`.
 *
 * Money flow (all amounts TRC Coin, numeric(24,4), integer minor units internally):
 *   entry    user:{id}:trc_coin                    -> platform:trc_coin:property_tycoon_escrow
 *   topup    user:{id}:trc_coin                    -> platform:trc_coin:property_tycoon_escrow
 *   settle   escrow -> platform:trc_coin:fee (platform fee) + winners' withdrawable_prize
 *   refund   escrow -> each contributor's user:{id}:trc_coin (cancelled / abandoned matches)
 *
 * Idempotency keys are `ptt:{matchId}:{userId|match}:{kind}[:{requestId}]` and never change, so a
 * retry after a crash or a duplicate request replays the same ledger transaction. Every
 * contribution is first recorded `pending`, then posted, then marked `posted`; settlement and
 * refunds only ever move money that is recorded as posted (after re-driving any `pending` rows,
 * which is safe because of the idempotency key).
 */

import { fromMinorUnits, toMinorUnits } from "@/lib/finance/money";
import type {
  TrcCoinPostTransactionInput,
  TrcCoinPostTransactionResult,
} from "@/lib/finance/types";
import type { TycoonConfig } from "@/lib/games/property-tycoon/types";
import { CAPITALIST_TOPUP_PACKS } from "@/lib/games/property-tycoon/catalogue";

const COIN_SCALE = 4;

export const PROPERTY_TYCOON_ESCROW_ACCOUNT = "platform:trc_coin:property_tycoon_escrow";
export const PROPERTY_TYCOON_FEE_ACCOUNT = "platform:trc_coin:fee";
/** In-game naira granted per 1 TRC contributed (Capitalist starting capital and top-up packs). */
export const GAME_CASH_PER_TRC = 1000;
export const MIN_ENTRY_TRC = 1;
export const MAX_ENTRY_TRC = 100_000;

export type TycoonLedgerKind = "entry" | "topup" | "settle" | "refund";
export type TycoonLedgerStatus = "pending" | "posted" | "failed";

export interface TycoonLedgerRef {
  matchId: string;
  /** null for match-level rows (settle). */
  userId: string | null;
  kind: TycoonLedgerKind;
  requestId: string;
  /** TRC amount as a canonical decimal string. */
  amountTrc: string;
  idempotencyKey: string;
  status: TycoonLedgerStatus;
  txnId: string | null;
  error: string | null;
}

export interface TycoonLedgerStore {
  /** Insert unless a row with the same idempotencyKey exists; return the stored row either way. */
  insertRefIfAbsent(ref: TycoonLedgerRef): Promise<{ ref: TycoonLedgerRef; inserted: boolean }>;
  markPosted(idempotencyKey: string, txnId: string): Promise<void>;
  markFailed(idempotencyKey: string, error: string): Promise<void>;
  listRefs(matchId: string): Promise<TycoonLedgerRef[]>;
}

export interface CoinPoster {
  post(input: TrcCoinPostTransactionInput): Promise<TrcCoinPostTransactionResult>;
}

export interface TycoonLedgerDeps {
  store: TycoonLedgerStore;
  poster: CoinPoster;
  /** Defaults to reading process.env; injectable for tests. */
  isEnabled?: () => boolean;
}

export type LedgerFailureCode =
  | "REAL_VALUE_DISABLED"
  | "INVALID_REQUEST"
  | "INSUFFICIENT_FUNDS_OR_REJECTED"
  | "LEDGER_ERROR"
  | "ALREADY_SETTLED"
  | "NOTHING_TO_SETTLE";

export type LedgerResult<T extends object = object> =
  | ({ ok: true; replayed: boolean; txnId: string } & T)
  | { ok: false; code: LedgerFailureCode; reason: string };

export function isRealValueEnabled(): boolean {
  return process.env.TRC_PROPERTY_TYCOON_REAL_VALUE === "1";
}

export function isLedgerEnabled(deps: TycoonLedgerDeps): boolean {
  return (deps.isEnabled ?? isRealValueEnabled)();
}

function enabled(deps: TycoonLedgerDeps): boolean {
  return (deps.isEnabled ?? isRealValueEnabled)();
}

const disabled = (): { ok: false; code: "REAL_VALUE_DISABLED"; reason: string } => ({
  ok: false,
  code: "REAL_VALUE_DISABLED",
  reason:
    "Real-value Property Tycoon modes are unavailable: TRC_PROPERTY_TYCOON_REAL_VALUE is off. No TRC Coin was moved.",
});

/* ───────────────────────────── helpers ───────────────────────────── */

const SAFE_ID = /^[A-Za-z0-9_\-:.]{1,80}$/;

function normalizeTrc(amount: string | number): bigint | null {
  try {
    const minor = toMinorUnits(amount, COIN_SCALE);
    return minor > 0n ? minor : null;
  } catch {
    return null;
  }
}

const fmt = (minor: bigint) => fromMinorUnits(minor, COIN_SCALE);

export function entryKey(matchId: string, userId: string): string {
  return `ptt:${matchId}:${userId}:entry`;
}
export function topUpKey(matchId: string, userId: string, requestId: string): string {
  return `ptt:${matchId}:${userId}:topup:${requestId}`;
}
export function settleKey(matchId: string): string {
  return `ptt:${matchId}:match:settle`;
}
export function refundKey(matchId: string): string {
  return `ptt:${matchId}:match:refund`;
}

/** Game cash a seat starts with for a given real-value stake (server-authoritative). */
export function startingCashForStake(
  mode: TycoonConfig["mode"],
  entryTrc: number,
  equalCapitalCash: number
): number {
  if (mode === "CAPITALIST") return Math.round(entryTrc * GAME_CASH_PER_TRC);
  return equalCapitalCash;
}

/** TRC price of a top-up pack (never trusted from the client). */
export function topUpPriceTrc(packId: string): string | null {
  const pack = CAPITALIST_TOPUP_PACKS.find((p) => p.pack_id === packId);
  if (!pack) return null;
  return fmt(toMinorUnits(pack.amount / GAME_CASH_PER_TRC, COIN_SCALE));
}

export function validateEntryTrc(entryTrc: number): string | null {
  if (!Number.isFinite(entryTrc) || entryTrc < MIN_ENTRY_TRC || entryTrc > MAX_ENTRY_TRC) {
    return `Entry stake must be between ${MIN_ENTRY_TRC} and ${MAX_ENTRY_TRC} TRC`;
  }
  if (!Number.isInteger(entryTrc)) return "Entry stake must be a whole number of TRC";
  return null;
}

/**
 * Pure settlement maths. Fee is taken from the pot (floor to minor unit), the remainder is split
 * by share percentage with each payout floored; the rounding dust goes to rank 1 so
 * fee + sum(payouts) === pot exactly (no coin is created or destroyed).
 */
export function computeSettlement(input: {
  potMinor: bigint;
  feePct: number;
  shares: { playerId: string; rank: number; sharePct: number }[];
}): { feeMinor: bigint; payouts: { playerId: string; rank: number; amountMinor: bigint }[] } {
  if (input.potMinor <= 0n) return { feeMinor: 0n, payouts: [] };
  if (input.shares.length === 0) throw new Error("No prize shares to settle");
  const pctBp = BigInt(Math.round(input.feePct * 100)); // basis points
  const feeMinor = (input.potMinor * pctBp) / 10_000n;
  const prizeMinor = input.potMinor - feeMinor;
  const shareSum = input.shares.reduce((a, s) => a + s.sharePct, 0);
  if (Math.abs(shareSum - 100) > 1e-9) throw new Error("Prize shares must sum to 100");
  const payouts = input.shares.map((s) => ({
    playerId: s.playerId,
    rank: s.rank,
    amountMinor: (prizeMinor * BigInt(Math.round(s.sharePct * 100))) / 10_000n,
  }));
  const paid = payouts.reduce((a, p) => a + p.amountMinor, 0n);
  const dust = prizeMinor - paid;
  const top = payouts.reduce((best, p) => (p.rank < best.rank ? p : best), payouts[0]);
  top.amountMinor += dust;
  return { feeMinor, payouts: payouts.filter((p) => p.amountMinor > 0n) };
}

const REJECTION_RE = /insufficient|balance|negative|not allowed|forbidden|denied/i;

async function postAndRecord(
  deps: TycoonLedgerDeps,
  ref: TycoonLedgerRef,
  build: () => TrcCoinPostTransactionInput
): Promise<LedgerResult> {
  const { ref: stored } = await deps.store.insertRefIfAbsent(ref);
  if (stored.status === "posted" && stored.txnId) {
    return { ok: true, replayed: true, txnId: stored.txnId };
  }
  try {
    const res = await deps.poster.post(build());
    if (!res || res.ok !== true || !res.transaction_id) {
      // Outcome unknown: leave the row pending so reconcile re-drives it by idempotency key.
      return { ok: false, code: "LEDGER_ERROR", reason: "Ledger did not confirm the transaction" };
    }
    await deps.store.markPosted(ref.idempotencyKey, res.transaction_id);
    return { ok: true, replayed: Boolean(res.replayed), txnId: res.transaction_id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "ledger error";
    const rejected = REJECTION_RE.test(message);
    // Only a definitive rejection is terminal. Anything else may have committed, so it stays
    // pending and is resolved (idempotently) by reconcilePending before settlement/refund.
    if (rejected) await deps.store.markFailed(ref.idempotencyKey, message);
    return {
      ok: false,
      code: rejected ? "INSUFFICIENT_FUNDS_OR_REJECTED" : "LEDGER_ERROR",
      reason: rejected ? "Wallet could not cover this amount" : "Ledger error; no confirmation",
    };
  }
}

/* ───────────────────────────── entry & top-up ───────────────────────────── */

export async function postEntryContribution(
  deps: TycoonLedgerDeps,
  input: { matchId: string; userId: string; entryTrc: number }
): Promise<LedgerResult<{ amountTrc: string }>> {
  if (!enabled(deps)) return disabled();
  const bad = validateEntryTrc(input.entryTrc);
  if (bad || !SAFE_ID.test(input.matchId) || !SAFE_ID.test(input.userId)) {
    return { ok: false, code: "INVALID_REQUEST", reason: bad ?? "Invalid identifiers" };
  }
  const minor = normalizeTrc(input.entryTrc)!;
  const amount = fmt(minor);
  const key = entryKey(input.matchId, input.userId);
  const res = await postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: input.userId,
      kind: "entry",
      requestId: "entry",
      amountTrc: amount,
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `PTT-ENTRY-${input.matchId.slice(0, 12)}-${input.userId.slice(0, 8)}`,
      reason: "property_tycoon_entry",
      source_tag: "property_tycoon_entry",
      actor_user_id: input.userId,
      external_reference: input.matchId,
      metadata: { match_id: input.matchId, kind: "entry" },
      postings: [
        { account_code: `user:${input.userId}:trc_coin`, amount: `-${amount}`, reason: "ptt_entry_debit" },
        { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount, reason: "ptt_entry_escrow" },
      ],
    })
  );
  return res.ok ? { ...res, amountTrc: amount } : res;
}

/**
 * Debit the wallet for a Capitalist top-up. The CALLER must only credit the engine
 * (`applyAuthorisedTopUp`) when this returns ok, and must call `refundTopUp` if the engine then
 * rejects it. The price comes from the server catalogue, never from the request.
 */
export async function postTopUpContribution(
  deps: TycoonLedgerDeps,
  input: { matchId: string; userId: string; packId: string; requestId: string }
): Promise<LedgerResult<{ amountTrc: string; key: string }>> {
  if (!enabled(deps)) return disabled();
  const price = topUpPriceTrc(input.packId);
  if (
    !price ||
    !SAFE_ID.test(input.matchId) ||
    !SAFE_ID.test(input.userId) ||
    !SAFE_ID.test(input.requestId)
  ) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Unknown top-up pack or invalid request" };
  }
  const key = topUpKey(input.matchId, input.userId, input.requestId);
  const res = await postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: input.userId,
      kind: "topup",
      requestId: input.requestId,
      amountTrc: price,
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `PTT-TOPUP-${input.matchId.slice(0, 12)}-${input.requestId.slice(0, 12)}`,
      reason: "property_tycoon_topup",
      source_tag: "property_tycoon_topup",
      actor_user_id: input.userId,
      external_reference: input.matchId,
      metadata: { match_id: input.matchId, kind: "topup", pack_id: input.packId },
      postings: [
        { account_code: `user:${input.userId}:trc_coin`, amount: `-${price}`, reason: "ptt_topup_debit" },
        { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: price, reason: "ptt_topup_escrow" },
      ],
    })
  );
  return res.ok ? { ...res, amountTrc: price, key } : res;
}

/** Reverse one posted top-up (engine rejected it after the wallet was debited). */
export async function refundTopUp(
  deps: TycoonLedgerDeps,
  input: { matchId: string; userId: string; requestId: string }
): Promise<LedgerResult> {
  if (!enabled(deps)) return disabled();
  const key = topUpKey(input.matchId, input.userId, input.requestId);
  const refs = await deps.store.listRefs(input.matchId);
  const original = refs.find((r) => r.idempotencyKey === key && r.status === "posted");
  if (!original) {
    return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted top-up to reverse" };
  }
  const revKey = `${key}:reverse`;
  return postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: input.userId,
      kind: "refund",
      requestId: `reverse:${input.requestId}`,
      amountTrc: original.amountTrc,
      idempotencyKey: revKey,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: revKey,
      reference: `PTT-TOPUPREV-${input.matchId.slice(0, 12)}-${input.requestId.slice(0, 10)}`,
      reason: "property_tycoon_topup_reversal",
      source_tag: "property_tycoon_topup_reversal",
      actor_user_id: input.userId,
      external_reference: input.matchId,
      metadata: { match_id: input.matchId, kind: "topup_reversal", original_key: key },
      postings: [
        { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: `-${original.amountTrc}` },
        { account_code: `user:${input.userId}:trc_coin`, amount: original.amountTrc },
      ],
    })
  );
}

/**
 * Reverse a single posted entry (player leaves a lobby before the match starts). Same
 * `:reverse` idempotency pattern as top-ups, so the pot arithmetic stays consistent.
 */
export async function refundEntry(
  deps: TycoonLedgerDeps,
  input: { matchId: string; userId: string }
): Promise<LedgerResult> {
  if (!enabled(deps)) return disabled();
  const key = entryKey(input.matchId, input.userId);
  const refs = await deps.store.listRefs(input.matchId);
  const original = refs.find((r) => r.idempotencyKey === key && r.status === "posted");
  if (!original) {
    return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted entry to reverse" };
  }
  const revKey = `${key}:reverse`;
  return postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: input.userId,
      kind: "refund",
      requestId: "reverse:entry",
      amountTrc: original.amountTrc,
      idempotencyKey: revKey,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: revKey,
      reference: `PTT-ENTRYREV-${input.matchId.slice(0, 12)}-${input.userId.slice(0, 8)}`,
      reason: "property_tycoon_refund",
      source_tag: "property_tycoon_refund",
      actor_user_id: input.userId,
      external_reference: input.matchId,
      metadata: { match_id: input.matchId, kind: "entry_reversal", original_key: key },
      postings: [
        { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: `-${original.amountTrc}` },
        { account_code: `user:${input.userId}:trc_coin`, amount: original.amountTrc },
      ],
    })
  );
}

/* ───────────────────────────── settlement & refunds ───────────────────────────── */

/** Re-drive `pending` contribution rows (crash between post and mark). Idempotent by key. */
async function reconcilePending(deps: TycoonLedgerDeps, matchId: string): Promise<TycoonLedgerRef[]> {
  const refs = await deps.store.listRefs(matchId);
  for (const ref of refs) {
    if (ref.status !== "pending" || !ref.userId) continue;
    const isReversal = ref.kind === "refund" && ref.requestId.startsWith("reverse:");
    if (ref.kind !== "entry" && ref.kind !== "topup" && !isReversal) continue;
    if (isReversal) {
      try {
        const res = await deps.poster.post({
          idempotency_key: ref.idempotencyKey,
          reference: `PTT-RECON-REV-${matchId.slice(0, 12)}-${ref.requestId.slice(-10)}`,
          reason: "property_tycoon_topup_reversal",
          source_tag: "property_tycoon_topup_reversal",
          actor_user_id: ref.userId,
          external_reference: matchId,
          metadata: { match_id: matchId, kind: "topup_reversal", reconciled: true },
          postings: [
            { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: `-${ref.amountTrc}` },
            { account_code: `user:${ref.userId}:trc_coin`, amount: ref.amountTrc },
          ],
        });
        if (res?.ok && res.transaction_id) await deps.store.markPosted(ref.idempotencyKey, res.transaction_id);

      } catch (err) {
        const msg = err instanceof Error ? err.message : "ledger error";
        if (REJECTION_RE.test(msg)) await deps.store.markFailed(ref.idempotencyKey, `reconcile: ${msg}`);
      }
      continue;
    }
    try {
      const res = await deps.poster.post({
        idempotency_key: ref.idempotencyKey,
        reference: `PTT-RECON-${matchId.slice(0, 12)}-${ref.requestId.slice(0, 12)}`,
        reason: ref.kind === "entry" ? "property_tycoon_entry" : "property_tycoon_topup",
        source_tag: ref.kind === "entry" ? "property_tycoon_entry" : "property_tycoon_topup",
        actor_user_id: ref.userId,
        external_reference: matchId,
        metadata: { match_id: matchId, kind: ref.kind, reconciled: true },
        postings: [
          { account_code: `user:${ref.userId}:trc_coin`, amount: `-${ref.amountTrc}` },
          { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: ref.amountTrc },
        ],
      });
      if (res?.ok && res.transaction_id) {
        await deps.store.markPosted(ref.idempotencyKey, res.transaction_id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ledger error";
      if (REJECTION_RE.test(msg)) await deps.store.markFailed(ref.idempotencyKey, `reconcile: ${msg}`);
    }
  }
  return deps.store.listRefs(matchId);
}

function potFromRefs(refs: TycoonLedgerRef[]): bigint {
  let pot = 0n;
  for (const r of refs) {
    if (r.status !== "posted") continue;
    if (r.kind === "entry" || r.kind === "topup") pot += toMinorUnits(r.amountTrc, COIN_SCALE);
  }
  // Top-up reversals / refunds are recorded as kind "refund" and release funds from escrow.
  for (const r of refs) {
    if (r.status === "posted" && r.kind === "refund" && r.requestId.startsWith("reverse:")) {
      pot -= toMinorUnits(r.amountTrc, COIN_SCALE);
    }
  }
  return pot;
}

/**
 * Pay out a COMPLETED match from the closed pot. One atomic ledger transaction
 * (escrow -> fee + winners) with a fixed idempotency key: running it twice can never pay twice.
 */
export async function settleTycoonMatch(
  deps: TycoonLedgerDeps,
  input: {
    matchId: string;
    status: "COMPLETED" | string;
    feePct: number;
    prizeShares: { playerId: string; rank: number; sharePct: number }[];
  }
): Promise<LedgerResult<{ feeTrc: string; payouts: { userId: string; amountTrc: string }[] }>> {
  if (!enabled(deps)) return disabled();
  if (input.status !== "COMPLETED" || !SAFE_ID.test(input.matchId)) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Only completed matches can be settled" };
  }
  const key = settleKey(input.matchId);
  const existing = (await deps.store.listRefs(input.matchId)).find((r) => r.idempotencyKey === key);
  if (existing?.status === "posted" && existing.txnId) {
    return { ok: true, replayed: true, txnId: existing.txnId, feeTrc: "0", payouts: [] };
  }
  if ((await deps.store.listRefs(input.matchId)).some((r) => r.idempotencyKey === refundKey(input.matchId) && r.status === "posted")) {
    return { ok: false, code: "ALREADY_SETTLED", reason: "Match was already refunded" };
  }
  const refs = await reconcilePending(deps, input.matchId);
  if (refs.some((r) => r.status === "pending" && r.kind !== "settle" && r.kind !== "refund")) {
    return { ok: false, code: "LEDGER_ERROR", reason: "Unresolved pending contributions; retry settlement shortly" };
  }
  const pot = potFromRefs(refs);
  if (pot <= 0n) {
    return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted contributions to settle" };
  }
  let plan;
  try {
    plan = computeSettlement({ potMinor: pot, feePct: input.feePct, shares: input.prizeShares });
  } catch (err) {
    return { ok: false, code: "INVALID_REQUEST", reason: err instanceof Error ? err.message : "bad shares" };
  }
  const payouts = plan.payouts.map((p) => ({ userId: p.playerId, amountTrc: fmt(p.amountMinor) }));
  const feeTrc = fmt(plan.feeMinor);
  const postings: TrcCoinPostTransactionInput["postings"] = [
    { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: `-${fmt(pot)}`, reason: "ptt_settle_release" },
  ];
  if (plan.feeMinor > 0n) {
    postings.push({ account_code: PROPERTY_TYCOON_FEE_ACCOUNT, amount: feeTrc, reason: "ptt_platform_fee" });
  }
  for (const p of payouts) {
    postings.push({
      account_code: `user:${p.userId}:trc_coin:withdrawable_prize`,
      amount: p.amountTrc,
      reason: "ptt_prize",
    });
  }
  const res = await postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: null,
      kind: "settle",
      requestId: "settle",
      amountTrc: fmt(pot),
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `PTT-SETTLE-${input.matchId.slice(0, 12)}`,
      reason: "property_tycoon_settlement",
      source_tag: "property_tycoon_settlement",
      external_reference: input.matchId,
      actor_user_id: payouts[0]?.userId ?? null,
      metadata: {
        match_id: input.matchId,
        pot_trc: fmt(pot),
        fee_trc: feeTrc,
        payout_count: payouts.length,
      },
      postings,
    })
  );
  return res.ok ? { ...res, feeTrc, payouts } : res;
}

/** Cancelled / abandoned / never-started match: return every posted contribution. */
export async function refundTycoonMatch(
  deps: TycoonLedgerDeps,
  input: { matchId: string }
): Promise<LedgerResult<{ refunds: { userId: string; amountTrc: string }[] }>> {
  if (!enabled(deps)) return disabled();
  if (!SAFE_ID.test(input.matchId)) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Invalid match id" };
  }
  const key = refundKey(input.matchId);
  const before = await deps.store.listRefs(input.matchId);
  const done = before.find((r) => r.idempotencyKey === key && r.status === "posted" && r.txnId);
  if (done) return { ok: true, replayed: true, txnId: done.txnId!, refunds: [] };
  if (before.some((r) => r.idempotencyKey === settleKey(input.matchId) && r.status === "posted")) {
    return { ok: false, code: "ALREADY_SETTLED", reason: "Prizes were already paid; refund refused" };
  }
  const refs = await reconcilePending(deps, input.matchId);
  if (refs.some((r) => r.status === "pending" && (r.kind === "entry" || r.kind === "topup" || r.requestId.startsWith("reverse:")))) {
    return { ok: false, code: "LEDGER_ERROR", reason: "Unresolved pending contributions; retry refund shortly" };
  }
  const byUser = new Map<string, bigint>();
  for (const r of refs) {
    if (r.status !== "posted" || !r.userId) continue;
    const amt = toMinorUnits(r.amountTrc, COIN_SCALE);
    if (r.kind === "entry" || r.kind === "topup") byUser.set(r.userId, (byUser.get(r.userId) ?? 0n) + amt);
    else if (r.kind === "refund" && r.requestId.startsWith("reverse:")) {
      byUser.set(r.userId, (byUser.get(r.userId) ?? 0n) - amt);
    }
  }
  const refunds = [...byUser.entries()]
    .filter(([, v]) => v > 0n)
    .map(([userId, v]) => ({ userId, amountTrc: fmt(v), minor: v }));
  if (refunds.length === 0) {
    return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted contributions to refund" };
  }
  const total = refunds.reduce((a, r) => a + r.minor, 0n);
  const res = await postAndRecord(
    deps,
    {
      matchId: input.matchId,
      userId: null,
      kind: "refund",
      requestId: "refund",
      amountTrc: fmt(total),
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `PTT-REFUND-${input.matchId.slice(0, 12)}`,
      reason: "property_tycoon_refund",
      source_tag: "property_tycoon_refund",
      external_reference: input.matchId,
      metadata: { match_id: input.matchId, refund_count: refunds.length },
      postings: [
        { account_code: PROPERTY_TYCOON_ESCROW_ACCOUNT, amount: `-${fmt(total)}`, reason: "ptt_refund_release" },
        ...refunds.map((r) => ({
          account_code: `user:${r.userId}:trc_coin`,
          amount: r.amountTrc,
          reason: "ptt_refund_credit",
        })),
      ],
    })
  );
  return res.ok
    ? { ...res, refunds: refunds.map(({ userId, amountTrc }) => ({ userId, amountTrc })) }
    : res;
}
