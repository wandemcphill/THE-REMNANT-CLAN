/**
 * TRC Ludo 3D — real-value TRC ledger integration.
 *
 * HARD GATE: every public operation first checks `TRC_LUDO_REAL_VALUE === "1"`. With the flag OFF (the
 * default and the committed render.yaml value) each operation returns `REAL_VALUE_DISABLED` and performs
 * NO ledger or store side effect. A result with `ok: true` always carries a ledger transaction id that
 * came from `trc_coin_post_transaction` (through the escrow-scoped `trc_ludo_post` wrapper).
 *
 * Money flow (TRC Coin, numeric(24,4), integer minor units internally):
 *   hold    user wallet            -> platform:trc_coin:ludo_escrow     (host pays once: room or tournament)
 *   settle  escrow                 -> fee (revenue) / treasury / burned  (admin-configured basis points)
 *   refund  escrow                 -> host wallet                        (cancel / expiry, per refund policy)
 *   theme   user wallet            -> fee (revenue) / treasury / burned  (cosmetic purchase, no escrow)
 *
 * Revenue, authorised-treasury and burn are three explicit, separate postings. Ordinary revenue is never
 * labelled a burn. Idempotency keys are deterministic, so a retry after a crash or a duplicate request
 * replays the same ledger transaction and can never charge twice.
 */

import { fromMinorUnits, toMinorUnits } from "@/lib/finance/money";
import type { TrcCoinPostTransactionInput, TrcCoinPostTransactionResult } from "@/lib/finance/types";
import type { LedgerRef, LudoSettings, LudoStore } from "./types";

const COIN_SCALE = 4;

export const LUDO_ESCROW_ACCOUNT = "platform:trc_coin:ludo_escrow";
export const LUDO_FEE_ACCOUNT = "platform:trc_coin:fee";
export const LUDO_TREASURY_ACCOUNT = "platform:trc_coin:treasury";
export const LUDO_BURN_ACCOUNT = "platform:trc_coin:burned";

export interface CoinPoster {
  post(input: TrcCoinPostTransactionInput): Promise<TrcCoinPostTransactionResult>;
}

export interface LudoLedgerDeps {
  store: Pick<
    LudoStore,
    "insertRefIfAbsent" | "markRefPosted" | "markRefFailed" | "listRefs"
  >;
  poster: CoinPoster;
  /** Defaults to process.env; injectable for tests. */
  isEnabled?: () => boolean;
}

export type LedgerFailureCode =
  | "REAL_VALUE_DISABLED"
  | "INVALID_REQUEST"
  | "INSUFFICIENT_FUNDS_OR_REJECTED"
  | "LEDGER_ERROR"
  | "NOTHING_TO_SETTLE";

export type LedgerResult<T extends object = object> =
  | ({ ok: true; replayed: boolean; txnId: string } & T)
  | { ok: false; code: LedgerFailureCode; reason: string };

export function isRealValueEnabled(): boolean {
  return process.env.TRC_LUDO_REAL_VALUE === "1";
}

function enabled(deps: LudoLedgerDeps): boolean {
  return (deps.isEnabled ?? isRealValueEnabled)();
}

export function isLedgerEnabled(deps: LudoLedgerDeps | null | undefined): boolean {
  return Boolean(deps && enabled(deps));
}

const disabled = (): { ok: false; code: "REAL_VALUE_DISABLED"; reason: string } => ({
  ok: false,
  code: "REAL_VALUE_DISABLED",
  reason: "Paid Ludo features are unavailable: TRC_LUDO_REAL_VALUE is off. No TRC Coin was moved.",
});

const SAFE_ID = /^[A-Za-z0-9_\-:.]{1,80}$/;
const fmt = (minor: bigint) => fromMinorUnits(minor, COIN_SCALE);

export function normalizeTrc(amount: string | number): bigint | null {
  try {
    const minor = toMinorUnits(amount, COIN_SCALE);
    return minor > 0n ? minor : null;
  } catch {
    return null;
  }
}

export type LedgerScope = "room" | "tournament";

export const holdKey = (scope: LedgerScope, id: string) => `ludo:${scope}:${id}:host_fee`;
export const settleKey = (scope: LedgerScope, id: string) => `ludo:${scope}:${id}:settle`;
export const refundKey = (scope: LedgerScope, id: string) => `ludo:${scope}:${id}:refund`;
export const themeKey = (purchaseId: string) => `ludo:theme:${purchaseId}`;

export interface Allocation {
  feeMinor: bigint;
  treasuryMinor: bigint;
  burnMinor: bigint;
}

/**
 * Splits an amount by the admin-configured basis points. Treasury and burn are floored; any rounding dust
 * stays with revenue, so fee + treasury + burn === amount exactly (no coin is created or destroyed).
 */
export function computeAllocation(
  amountMinor: bigint,
  bps: Pick<LudoSettings, "revenueBps" | "treasuryBps" | "burnBps">
): Allocation {
  if (bps.revenueBps + bps.treasuryBps + bps.burnBps !== 10_000) {
    throw new Error("Ludo allocation basis points must total 10000");
  }
  const treasuryMinor = (amountMinor * BigInt(bps.treasuryBps)) / 10_000n;
  const burnMinor = (amountMinor * BigInt(bps.burnBps)) / 10_000n;
  return { feeMinor: amountMinor - treasuryMinor - burnMinor, treasuryMinor, burnMinor };
}

function allocationPostings(a: Allocation): Array<{ account_code: string; amount: string; reason: string }> {
  const out: Array<{ account_code: string; amount: string; reason: string }> = [];
  if (a.feeMinor > 0n) out.push({ account_code: LUDO_FEE_ACCOUNT, amount: fmt(a.feeMinor), reason: "ludo_revenue" });
  if (a.treasuryMinor > 0n) out.push({ account_code: LUDO_TREASURY_ACCOUNT, amount: fmt(a.treasuryMinor), reason: "ludo_treasury" });
  if (a.burnMinor > 0n) out.push({ account_code: LUDO_BURN_ACCOUNT, amount: fmt(a.burnMinor), reason: "ludo_burn" });
  return out;
}

const allocationRecord = (a: Allocation): Record<string, string> => ({
  revenue: fmt(a.feeMinor),
  treasury: fmt(a.treasuryMinor),
  burn: fmt(a.burnMinor),
});

const REJECTION_RE = /insufficient|balance|negative|not allowed|forbidden|denied/i;

async function postAndRecord(
  deps: LudoLedgerDeps,
  ref: LedgerRef,
  build: () => TrcCoinPostTransactionInput
): Promise<LedgerResult> {
  const { ref: stored } = await deps.store.insertRefIfAbsent(ref);
  if (stored.status === "posted" && stored.txnId) return { ok: true, replayed: true, txnId: stored.txnId };
  try {
    const res = await deps.poster.post(build());
    if (!res || res.ok !== true || !res.transaction_id) {
      // Outcome unknown: leave the row pending so a retry re-drives it by idempotency key.
      return { ok: false, code: "LEDGER_ERROR", reason: "Ledger did not confirm the transaction" };
    }
    await deps.store.markRefPosted(ref.idempotencyKey, res.transaction_id);
    return { ok: true, replayed: Boolean(res.replayed), txnId: res.transaction_id };
  } catch (err) {
    const message = err instanceof Error ? err.message : "ledger error";
    const rejected = REJECTION_RE.test(message);
    // Only a definitive rejection is terminal; anything else may have committed and stays pending.
    if (rejected) await deps.store.markRefFailed(ref.idempotencyKey, message);
    return {
      ok: false,
      code: rejected ? "INSUFFICIENT_FUNDS_OR_REJECTED" : "LEDGER_ERROR",
      reason: rejected ? "Wallet could not cover this amount" : "Ledger error; no confirmation",
    };
  }
}

/** Host pays once: wallet -> escrow. Idempotent per scope. */
export async function holdHostFee(
  deps: LudoLedgerDeps,
  input: { scope: LedgerScope; scopeId: string; userId: string; amountTrc: number }
): Promise<LedgerResult<{ amountTrc: string }>> {
  if (!enabled(deps)) return disabled();
  const minor = normalizeTrc(input.amountTrc);
  if (!minor || !SAFE_ID.test(input.scopeId) || !SAFE_ID.test(input.userId)) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Invalid fee request" };
  }
  const amount = fmt(minor);
  const key = holdKey(input.scope, input.scopeId);
  const res = await postAndRecord(
    deps,
    {
      scopeType: input.scope,
      scopeId: input.scopeId,
      userId: input.userId,
      kind: "fee_hold",
      amountTrc: amount,
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      allocation: null,
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `LUDO-HOLD-${input.scope.toUpperCase()}-${input.scopeId.slice(0, 12)}`,
      reason: "ludo_fee_hold",
      source_tag: "ludo_fee_hold",
      actor_user_id: input.userId,
      external_reference: input.scopeId,
      metadata: { scope: input.scope, scope_id: input.scopeId, kind: "fee_hold" },
      postings: [
        { account_code: `user:${input.userId}:trc_coin`, amount: `-${amount}`, reason: "ludo_fee_debit" },
        { account_code: LUDO_ESCROW_ACCOUNT, amount, reason: "ludo_fee_escrow" },
      ],
    })
  );
  return res.ok ? { ...res, amountTrc: amount } : res;
}

async function postedHold(deps: LudoLedgerDeps, scope: LedgerScope, id: string): Promise<LedgerRef | null> {
  const refs = await deps.store.listRefs(scope, id);
  return refs.find((r) => r.kind === "fee_hold" && r.status === "posted") ?? null;
}

/**
 * Settles a held fee: escrow -> revenue / treasury / burn. Used when a hosted event is delivered. If a
 * refund was already posted for this scope the settle only moves the retained part (never more than escrow).
 */
export async function settleHeldFee(
  deps: LudoLedgerDeps,
  input: { scope: LedgerScope; scopeId: string; settings: Pick<LudoSettings, "revenueBps" | "treasuryBps" | "burnBps"> }
): Promise<LedgerResult<{ amountTrc: string; allocation: Record<string, string> }>> {
  if (!enabled(deps)) return disabled();
  const hold = await postedHold(deps, input.scope, input.scopeId);
  if (!hold) return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted hold to settle" };
  const refs = await deps.store.listRefs(input.scope, input.scopeId);
  const refunded = refs
    .filter((r) => r.kind === "fee_refund" && r.status === "posted")
    .reduce((acc, r) => acc + (normalizeTrc(r.amountTrc) ?? 0n), 0n);
  const heldMinor = normalizeTrc(hold.amountTrc) ?? 0n;
  const retainMinor = heldMinor - refunded;
  if (retainMinor <= 0n) return { ok: false, code: "NOTHING_TO_SETTLE", reason: "Nothing left in escrow" };
  const alloc = computeAllocation(retainMinor, input.settings);
  const key = settleKey(input.scope, input.scopeId);
  const res = await postAndRecord(
    deps,
    {
      scopeType: input.scope,
      scopeId: input.scopeId,
      userId: null,
      kind: "fee_settle",
      amountTrc: fmt(retainMinor),
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      allocation: allocationRecord(alloc),
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `LUDO-SETTLE-${input.scope.toUpperCase()}-${input.scopeId.slice(0, 12)}`,
      reason: "ludo_fee_settle",
      source_tag: "ludo_fee_settle",
      external_reference: input.scopeId,
      metadata: { scope: input.scope, scope_id: input.scopeId, kind: "fee_settle", allocation: allocationRecord(alloc) },
      postings: [
        { account_code: LUDO_ESCROW_ACCOUNT, amount: `-${fmt(retainMinor)}`, reason: "ludo_escrow_release" },
        ...allocationPostings(alloc),
      ],
    })
  );
  return res.ok ? { ...res, amountTrc: fmt(retainMinor), allocation: allocationRecord(alloc) } : res;
}

/**
 * Refunds `refundBps` of a held fee to the host (cancel/expiry policy). The retained remainder, if any, is
 * settled to revenue/treasury/burn so escrow always returns to zero for the scope.
 */
export async function refundHeldFee(
  deps: LudoLedgerDeps,
  input: {
    scope: LedgerScope;
    scopeId: string;
    refundBps: number;
    settings: Pick<LudoSettings, "revenueBps" | "treasuryBps" | "burnBps">;
  }
): Promise<LedgerResult<{ refundedTrc: string; retainedTrc: string }>> {
  if (!enabled(deps)) return disabled();
  if (!Number.isInteger(input.refundBps) || input.refundBps < 0 || input.refundBps > 10_000) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Invalid refund basis points" };
  }
  const hold = await postedHold(deps, input.scope, input.scopeId);
  if (!hold || !hold.userId) return { ok: false, code: "NOTHING_TO_SETTLE", reason: "No posted hold to refund" };
  const heldMinor = normalizeTrc(hold.amountTrc) ?? 0n;
  const refundMinor = (heldMinor * BigInt(input.refundBps)) / 10_000n;
  const retainMinor = heldMinor - refundMinor;
  let txnId = "";
  let replayed = true;
  if (refundMinor > 0n) {
    const key = refundKey(input.scope, input.scopeId);
    const userId = hold.userId;
    const res = await postAndRecord(
      deps,
      {
        scopeType: input.scope,
        scopeId: input.scopeId,
        userId,
        kind: "fee_refund",
        amountTrc: fmt(refundMinor),
        idempotencyKey: key,
        status: "pending",
        txnId: null,
        allocation: null,
        error: null,
      },
      () => ({
        idempotency_key: key,
        reference: `LUDO-REFUND-${input.scope.toUpperCase()}-${input.scopeId.slice(0, 12)}`,
        reason: "ludo_fee_refund",
        source_tag: "ludo_fee_refund",
        actor_user_id: userId,
        external_reference: input.scopeId,
        metadata: { scope: input.scope, scope_id: input.scopeId, kind: "fee_refund" },
        postings: [
          { account_code: LUDO_ESCROW_ACCOUNT, amount: `-${fmt(refundMinor)}`, reason: "ludo_escrow_release" },
          { account_code: `user:${userId}:trc_coin`, amount: fmt(refundMinor), reason: "ludo_fee_refund_credit" },
        ],
      })
    );
    if (!res.ok) return res;
    txnId = res.txnId;
    replayed = res.replayed;
  }
  if (retainMinor > 0n) {
    const settled = await settleHeldFee(deps, { scope: input.scope, scopeId: input.scopeId, settings: input.settings });
    if (!settled.ok) return settled;
    txnId ||= settled.txnId;
    replayed = replayed && settled.replayed;
  }
  return { ok: true, replayed, txnId, refundedTrc: fmt(refundMinor), retainedTrc: fmt(retainMinor) };
}

/** Cosmetic purchase: wallet -> revenue/treasury/burn directly. Keyed by purchase id. */
export async function postThemePurchase(
  deps: LudoLedgerDeps,
  input: {
    purchaseId: string;
    userId: string;
    themeId: string;
    amountTrc: number;
    settings: Pick<LudoSettings, "revenueBps" | "treasuryBps" | "burnBps">;
  }
): Promise<LedgerResult<{ amountTrc: string; allocation: Record<string, string> }>> {
  if (!enabled(deps)) return disabled();
  const minor = normalizeTrc(input.amountTrc);
  if (!minor || !SAFE_ID.test(input.purchaseId) || !SAFE_ID.test(input.userId)) {
    return { ok: false, code: "INVALID_REQUEST", reason: "Invalid purchase" };
  }
  const alloc = computeAllocation(minor, input.settings);
  const amount = fmt(minor);
  const key = themeKey(input.purchaseId);
  const res = await postAndRecord(
    deps,
    {
      scopeType: "theme",
      scopeId: input.purchaseId,
      userId: input.userId,
      kind: "theme_purchase",
      amountTrc: amount,
      idempotencyKey: key,
      status: "pending",
      txnId: null,
      allocation: allocationRecord(alloc),
      error: null,
    },
    () => ({
      idempotency_key: key,
      reference: `LUDO-THEME-${input.purchaseId.slice(0, 16)}`,
      reason: "ludo_theme_purchase",
      source_tag: "ludo_theme_purchase",
      actor_user_id: input.userId,
      external_reference: input.purchaseId,
      metadata: { theme_id: input.themeId, purchase_id: input.purchaseId, allocation: allocationRecord(alloc) },
      postings: [
        { account_code: `user:${input.userId}:trc_coin`, amount: `-${amount}`, reason: "ludo_theme_debit" },
        ...allocationPostings(alloc),
      ],
    })
  );
  return res.ok ? { ...res, amountTrc: amount, allocation: allocationRecord(alloc) } : res;
}
