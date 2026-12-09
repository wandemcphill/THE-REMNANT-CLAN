import { describe, expect, it } from "vitest";
import {
  canonicalPositiveCoin,
  clearStoredLedgerAttempt,
  loadStoredLedgerAttempt,
  resolveLedgerAttempt,
  saveStoredLedgerAttempt,
  type AttemptStorage,
} from "@/lib/finance/ledger-attempt";

function makeMemoryStorage(): AttemptStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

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

  it("persists and reloads a pending attempt across remounts after a lost response", () => {
    const storage = makeMemoryStorage();
    const storageKey = "trc:prize-convert:member";
    const first = resolveLedgerAttempt(null, intent, "rand-12345678");
    saveStoredLedgerAttempt(storageKey, first, storage);

    // Simulated remount / reload: in-memory ref is gone, storage still holds the key.
    const reloaded = loadStoredLedgerAttempt(storageKey, storage);
    expect(reloaded).toEqual(first);
    const retry = resolveLedgerAttempt(reloaded, intent, "rand-99999999");
    expect(retry.key).toBe(first.key);

    // Once accepted by server, clearing allows a fresh posting for the same amount later.
    clearStoredLedgerAttempt(storageKey, storage);
    expect(loadStoredLedgerAttempt(storageKey, storage)).toBeNull();
    const next = resolveLedgerAttempt(null, intent, "rand-aaaaaaaa");
    expect(next.key).not.toBe(first.key);
  });

  it("ignores malformed stored payloads safely", () => {
    const storage = makeMemoryStorage();
    storage.setItem("bad-json", "{not-json");
    storage.setItem("short-key", JSON.stringify({ intentId: intent, key: "short" }));
    expect(loadStoredLedgerAttempt("bad-json", storage)).toBeNull();
    expect(loadStoredLedgerAttempt("short-key", storage)).toBeNull();
  });
});
