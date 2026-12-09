import { normalizeCoinAmount } from "@/lib/finance/money";

export type LedgerAttempt = {
  intentId: string;
  key: string;
};

export function canonicalPositiveCoin(amount: string | number): string | null {
  try {
    const normalized = normalizeCoinAmount(amount);
    if (normalized === "0" || normalized.startsWith("-")) return null;
    return normalized;
  } catch {
    return null;
  }
}

/** One ledger attempt keeps one idempotency key until the server accepts it. */
export function resolveLedgerAttempt(
  current: LedgerAttempt | null,
  intentId: string,
  random: string
): LedgerAttempt {
  const intent = intentId.trim();
  const suffix = random.trim();
  if (!intent) throw new Error("Enter a valid amount");
  if (suffix.length < 8) throw new Error("idempotency key is too short");
  if (current?.intentId === intent) return current;
  return { intentId: intent, key: `${intent}:${suffix}` };
}
