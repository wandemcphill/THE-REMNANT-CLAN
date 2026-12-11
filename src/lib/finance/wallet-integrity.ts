import type { TrcMemberCoinClassification } from "@/lib/finance/types";
import { DAILY_PROMOTIONAL_CLAIM_AMOUNT } from "@/lib/finance/wallet-rules";

export { DAILY_PROMOTIONAL_CLAIM_AMOUNT };

/** Daily claim and campaign rewards credit this bucket — never withdrawable prize. */
export const DAILY_CLAIM_CLASSIFICATION =
  "promotional" as const satisfies TrcMemberCoinClassification;

/** Hero label for the ordinary ledger bucket (gifts / raffle ordinary leg). */
export const ORDINARY_AVAILABLE_LABEL = "Ordinary available";

export type WalletClassificationBalances = {
  ordinary: number;
  promotional: number;
  withdrawable_prize: number;
};

/**
 * Raffle entry may spend ordinary + promotional only.
 * Withdrawable prize is never raffle-entry spendable.
 */
export function raffleSpendableTotal(
  balances: Pick<WalletClassificationBalances, "ordinary" | "promotional">
): number {
  return Math.max(0, Number(balances.ordinary) || 0) + Math.max(0, Number(balances.promotional) || 0);
}

/** Prize convert replay must bind the requested amount to the original debit. */
export function assertPrizeConvertAmountMatch(
  requestedAmount: string | number,
  originalAmount: string | number
): { ok: true; converted: string } | { ok: false; error: string } {
  const requested = String(requestedAmount).trim();
  const original = String(originalAmount).trim();
  if (!requested || !original) {
    return { ok: false, error: "idempotency key conflict: original conversion amount missing" };
  }
  if (requested !== original) {
    return { ok: false, error: "idempotency key already used with different arguments" };
  }
  return { ok: true, converted: original };
}

/** Daily claim response must stay promotional and fixed at 5 TRC. */
export function assertDailyClaimGrant(input: {
  amount: number;
  classification: string;
}): { ok: true } | { ok: false; error: string } {
  if (input.classification !== DAILY_CLAIM_CLASSIFICATION) {
    return {
      ok: false,
      error: `daily claim must credit ${DAILY_CLAIM_CLASSIFICATION}, got ${input.classification}`,
    };
  }
  if (Number(input.amount) !== DAILY_PROMOTIONAL_CLAIM_AMOUNT) {
    return {
      ok: false,
      error: `daily claim must be ${DAILY_PROMOTIONAL_CLAIM_AMOUNT} TRC, got ${input.amount}`,
    };
  }
  return { ok: true };
}

/** FUND-05: map exhausted platform pool to a member-facing empty state. */
export function isDailyClaimPoolExhausted(message: string | null | undefined): boolean {
  if (!message) return false;
  return /promotional allocation exhausted/i.test(message);
}

export const DAILY_CLAIM_POOL_EMPTY_COPY =
  "Today’s promotional pool is empty. Come back later — no TRC was credited.";

/**
 * Raffle buy idempotency treats promotional_amount as material.
 * Mirrors server check in trc_raffle_buy_tickets.
 */
export function raffleBuyArgsMatch(
  stored: { drawId: string; ticketCount: number; promotionalAmount: number },
  requested: { drawId: string; ticketCount: number; promotionalAmount: number }
): boolean {
  return (
    stored.drawId === requested.drawId &&
    stored.ticketCount === requested.ticketCount &&
    Number(stored.promotionalAmount) === Number(requested.promotionalAmount)
  );
}
