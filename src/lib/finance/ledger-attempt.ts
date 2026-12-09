import { normalizeCoinAmount } from "@/lib/finance/money";

export type LedgerAttempt = {
  intentId: string;
  key: string;
};

export type AttemptStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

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

export function loadStoredLedgerAttempt(
  storageKey: string,
  storage?: AttemptStorage | null
): LedgerAttempt | null {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LedgerAttempt>;
    if (
      typeof parsed?.intentId === "string" &&
      parsed.intentId.trim().length > 0 &&
      typeof parsed?.key === "string" &&
      parsed.key.trim().length >= 8
    ) {
      return { intentId: parsed.intentId, key: parsed.key };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredLedgerAttempt(
  storageKey: string,
  attempt: LedgerAttempt,
  storage?: AttemptStorage | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return;
  try {
    store.setItem(storageKey, JSON.stringify(attempt));
  } catch {
    // Ignore storage quota / private-mode errors; in-memory ref still guards same-tab retries.
  }
}

export function clearStoredLedgerAttempt(
  storageKey: string,
  storage?: AttemptStorage | null
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return;
  try {
    store.removeItem(storageKey);
  } catch {
    // Ignore storage errors.
  }
}
