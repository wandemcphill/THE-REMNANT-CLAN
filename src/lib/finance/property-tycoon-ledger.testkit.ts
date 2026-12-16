import {
  PROPERTY_TYCOON_ESCROW_ACCOUNT,
  type CoinPoster,
  type TycoonLedgerRef,
  type TycoonLedgerStore,
} from "@/lib/finance/property-tycoon-ledger";
import type { TrcCoinPostTransactionInput } from "@/lib/finance/types";
import { fromMinorUnits, toMinorUnits } from "@/lib/finance/money";

/** In-memory double of the ledger RPC: balanced postings, no overdraft on user wallets, idempotent keys. */
export class FakeLedger implements CoinPoster {
  balances = new Map<string, bigint>();
  byKey = new Map<string, { id: string }>();
  calls = 0;
  failNext: Error | null = null;
  failAfterCommit: Error | null = null;

  credit(code: string, amount: string) {
    this.balances.set(code, (this.balances.get(code) ?? 0n) + toMinorUnits(amount, 4));
  }
  bal(code: string): string {
    return fromMinorUnits(this.balances.get(code) ?? 0n, 4);
  }
  async post(input: TrcCoinPostTransactionInput) {
    this.calls += 1;
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    const seen = this.byKey.get(input.idempotency_key);
    if (seen) return { ok: true, replayed: true, transaction_id: seen.id, reference: input.reference, status: "committed" as const };
    const sum = input.postings.reduce((a, p) => a + toMinorUnits(p.amount, 4), 0n);
    if (sum !== 0n) throw new Error("postings do not balance");
    for (const p of input.postings) {
      const code = p.account_code!;
      const next = (this.balances.get(code) ?? 0n) + toMinorUnits(p.amount, 4);
      if (next < 0n && code.startsWith("user:")) throw new Error(`insufficient balance on ${code}`);
      if (next < 0n && code === PROPERTY_TYCOON_ESCROW_ACCOUNT) throw new Error("escrow negative not allowed");
    }
    for (const p of input.postings) {
      this.balances.set(p.account_code!, (this.balances.get(p.account_code!) ?? 0n) + toMinorUnits(p.amount, 4));
    }
    const id = `txn-${this.byKey.size + 1}`;
    this.byKey.set(input.idempotency_key, { id });
    if (this.failAfterCommit) {
      const e = this.failAfterCommit;
      this.failAfterCommit = null;
      throw e; // committed but the caller never saw the response
    }
    return { ok: true, replayed: false, transaction_id: id, reference: input.reference, status: "committed" as const };
  }
}
export class FakeStore implements TycoonLedgerStore {
  rows = new Map<string, TycoonLedgerRef>();
  async insertRefIfAbsent(ref: TycoonLedgerRef) {
    const existing = this.rows.get(ref.idempotencyKey);
    if (existing) return { ref: { ...existing }, inserted: false };
    this.rows.set(ref.idempotencyKey, { ...ref });
    return { ref: { ...ref }, inserted: true };
  }
  async markPosted(key: string, txnId: string) {
    const r = this.rows.get(key)!;
    r.status = "posted";
    r.txnId = txnId;
  }
  async markFailed(key: string, error: string) {
    const r = this.rows.get(key)!;
    if (r.status !== "posted") {
      r.status = "failed";
      r.error = error;
    }
  }
  async listRefs(matchId: string) {
    return [...this.rows.values()].filter((r) => r.matchId === matchId).map((r) => ({ ...r }));
  }
}

