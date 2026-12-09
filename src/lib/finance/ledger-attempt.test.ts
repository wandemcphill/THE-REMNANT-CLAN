import { describe, expect, it } from "vitest";
import {
  canonicalPositiveCoin,
  resolveLedgerAttempt,
} from "@/lib/finance/ledger-attempt";

describe("ledger attempt keys", () => {
  const intent = "prize-convert:member:10";

  it("reuses one key until the attempt is cleared", () => {
    const first = resolveLedgerAttempt(null, intent, "rand-12345678");
    const retry = resolveLedgerAttempt(first, intent, "rand-87654321");
    expect(retry.key).toBe(first.key);
    expect(retry.key.length).toBeGreaterThanOrEqual(8);
    const again = resolveLedgerAttempt(null, intent, "rand-99999999");
    expect(again.key).not.toBe(first.key);
  });

  it("treats a changed amount or sponsor as a new posting", () => {
    const first = resolveLedgerAttempt(null, intent, "rand-12345678");
    const next = resolveLedgerAttempt(first, "prize-convert:member:20", "rand-22222222");
    expect(next.key).not.toBe(first.key);
    expect(canonicalPositiveCoin("10.0000")).toBe("10");
    expect(canonicalPositiveCoin("0")).toBeNull();
    expect(canonicalPositiveCoin("abc")).toBeNull();
  });
});
