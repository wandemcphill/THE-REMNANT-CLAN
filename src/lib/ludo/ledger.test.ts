import { describe, expect, it } from "vitest";
import {
  LUDO_BURN_ACCOUNT,
  LUDO_ESCROW_ACCOUNT,
  LUDO_FEE_ACCOUNT,
  LUDO_TREASURY_ACCOUNT,
  computeAllocation,
  holdHostFee,
  postThemePurchase,
  refundHeldFee,
  settleHeldFee,
} from "./ledger";
import { validateSettingsPatch, defaultLudoSettings } from "./settings";
import { FakeCoin, setup } from "./test-kit";
import { InMemoryLudoStore } from "./memory-store";

const bps = { revenueBps: 7000, treasuryBps: 2000, burnBps: 1000 };

function deps(enabled = true) {
  const store = new InMemoryLudoStore();
  const coin = new FakeCoin();
  coin.fund("11111111-1111-4111-8111-111111111111", 100);
  return { store, coin, ledger: { store, poster: coin, isEnabled: () => enabled } };
}
const HOST = "11111111-1111-4111-8111-111111111111";

describe("allocation maths", () => {
  it("splits by basis points with no dust lost", () => {
    for (const amount of [1n, 3n, 7n, 100_000n, 123_457n, 10_000_000n]) {
      const a = computeAllocation(amount, bps);
      expect(a.feeMinor + a.treasuryMinor + a.burnMinor).toBe(amount);
    }
    expect(computeAllocation(1_000_000n, bps)).toEqual({ feeMinor: 700_000n, treasuryMinor: 200_000n, burnMinor: 100_000n });
  });

  it("refuses a configuration that does not total 100%", () => {
    expect(() => computeAllocation(100n, { revenueBps: 5000, treasuryBps: 0, burnBps: 0 })).toThrow();
    expect(validateSettingsPatch(defaultLudoSettings(), { revenueBps: 5000 })).toMatch(/total 10000/);
    expect(validateSettingsPatch(defaultLudoSettings(), { revenueBps: 6000, treasuryBps: 3000, burnBps: 1000 })).toBeNull();
  });

  it("rejects out-of-range and unknown settings", () => {
    const s = defaultLudoSettings();
    expect(validateSettingsPatch(s, { turnTimerSeconds: 1 })).toMatch(/turnTimerSeconds/);
    expect(validateSettingsPatch(s, { roomFeeTrc: { "2": -1 } })).toMatch(/roomFeeTrc/);
    expect(validateSettingsPatch(s, { tournamentSizes: [8, 12] })).toMatch(/tournamentSizes/);
    expect(validateSettingsPatch(s, { classicOverrides: { diceCount: 2 } })).toMatch(/not an allowed/);
    expect(validateSettingsPatch(s, { naijaOverrides: { mustUseAllDice: false } })).toBeNull();
  });
});

describe("hold / settle / refund", () => {
  it("charges the host exactly once however many times the hold is retried", async () => {
    const { coin, ledger, store } = deps();
    const input = { scope: "room" as const, scopeId: "room-1", userId: HOST, amountTrc: 10 };
    const r1 = await holdHostFee(ledger, input);
    const r2 = await holdHostFee(ledger, input);
    const r3 = await Promise.all([holdHostFee(ledger, input), holdHostFee(ledger, input)]);
    expect(r1.ok && r2.ok && r3.every((r) => r.ok)).toBe(true);
    expect(coin.walletBal(HOST)).toBe(90);
    expect(coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(10);
    expect(coin.txns.size).toBe(1);
    expect((await store.listRefs("room", "room-1"))[0]).toMatchObject({ kind: "fee_hold", status: "posted" });
  });

  it("settles escrow to revenue / treasury / burn as three explicit postings", async () => {
    const { coin, ledger } = deps();
    await holdHostFee(ledger, { scope: "room", scopeId: "room-2", userId: HOST, amountTrc: 10 });
    const res = await settleHeldFee(ledger, { scope: "room", scopeId: "room-2", settings: bps });
    expect(res.ok).toBe(true);
    expect(coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
    expect(coin.bal(LUDO_FEE_ACCOUNT)).toBeCloseTo(7, 6);
    expect(coin.bal(LUDO_TREASURY_ACCOUNT)).toBeCloseTo(2, 6);
    expect(coin.bal(LUDO_BURN_ACCOUNT)).toBeCloseTo(1, 6);
    // Settling again replays; nothing moves twice.
    const again = await settleHeldFee(ledger, { scope: "room", scopeId: "room-2", settings: bps });
    expect(again.ok && again.replayed).toBe(true);
    expect(coin.bal(LUDO_FEE_ACCOUNT)).toBeCloseTo(7, 6);
  });

  it("labels ordinary revenue as revenue, never as a burn", async () => {
    const { coin, ledger } = deps();
    await holdHostFee(ledger, { scope: "room", scopeId: "room-3", userId: HOST, amountTrc: 10 });
    await settleHeldFee(ledger, { scope: "room", scopeId: "room-3", settings: { revenueBps: 10_000, treasuryBps: 0, burnBps: 0 } });
    expect(coin.bal(LUDO_BURN_ACCOUNT)).toBe(0);
    expect(coin.bal(LUDO_FEE_ACCOUNT)).toBe(10);
    const settle = [...coin.txns.values()].find((t) => t.input.reason === "ludo_fee_settle")!;
    expect(settle.input.postings.map((p) => p.account_code).sort()).toEqual([LUDO_ESCROW_ACCOUNT, LUDO_FEE_ACCOUNT].sort());
  });

  it("refunds in full, and partially while settling the retained part", async () => {
    const full = deps();
    await holdHostFee(full.ledger, { scope: "room", scopeId: "room-4", userId: HOST, amountTrc: 10 });
    const r = await refundHeldFee(full.ledger, { scope: "room", scopeId: "room-4", refundBps: 10_000, settings: bps });
    expect(r.ok && r.refundedTrc).toBe("10");
    expect(full.coin.walletBal(HOST)).toBe(100);
    expect(full.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);

    const part = deps();
    await holdHostFee(part.ledger, { scope: "room", scopeId: "room-5", userId: HOST, amountTrc: 10 });
    const p = await refundHeldFee(part.ledger, { scope: "room", scopeId: "room-5", refundBps: 5000, settings: bps });
    expect(p.ok && [p.refundedTrc, p.retainedTrc]).toEqual(["5", "5"]);
    expect(part.coin.walletBal(HOST)).toBe(95);
    expect(part.coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
    expect(part.coin.bal(LUDO_FEE_ACCOUNT)).toBeCloseTo(3.5, 6);
    // Retrying the refund replays: the wallet is credited once.
    await refundHeldFee(part.ledger, { scope: "room", scopeId: "room-5", refundBps: 5000, settings: bps });
    expect(part.coin.walletBal(HOST)).toBe(95);
  });

  it("cannot settle or refund what was never held, and cannot overdraw a wallet", async () => {
    const { coin, ledger, store } = deps();
    expect(await settleHeldFee(ledger, { scope: "room", scopeId: "nope", settings: bps })).toMatchObject({ ok: false, code: "NOTHING_TO_SETTLE" });
    expect(await refundHeldFee(ledger, { scope: "room", scopeId: "nope", refundBps: 10_000, settings: bps })).toMatchObject({ ok: false, code: "NOTHING_TO_SETTLE" });
    const broke = await holdHostFee(ledger, { scope: "room", scopeId: "room-6", userId: HOST, amountTrc: 5000 });
    expect(broke).toMatchObject({ ok: false, code: "INSUFFICIENT_FUNDS_OR_REJECTED" });
    expect(coin.walletBal(HOST)).toBe(100);
    expect((await store.listRefs("room", "room-6"))[0].status).toBe("failed");
  });

  it("does nothing at all while the real-value flag is off", async () => {
    const { coin, ledger, store } = deps(false);
    expect(await holdHostFee(ledger, { scope: "room", scopeId: "room-7", userId: HOST, amountTrc: 10 })).toMatchObject({ ok: false, code: "REAL_VALUE_DISABLED" });
    expect(await settleHeldFee(ledger, { scope: "room", scopeId: "room-7", settings: bps })).toMatchObject({ code: "REAL_VALUE_DISABLED" });
    expect(await refundHeldFee(ledger, { scope: "room", scopeId: "room-7", refundBps: 10_000, settings: bps })).toMatchObject({ code: "REAL_VALUE_DISABLED" });
    expect(await postThemePurchase(ledger, { purchaseId: "p1", userId: HOST, themeId: "marble", amountTrc: 5, settings: bps })).toMatchObject({ code: "REAL_VALUE_DISABLED" });
    expect(coin.calls).toBe(0);
    expect(await store.listRecentRefs(10)).toHaveLength(0);
  });

  it("posts theme purchases wallet -> platform accounts only, idempotently", async () => {
    const { coin, ledger } = deps();
    const a = await postThemePurchase(ledger, { purchaseId: "pur-1", userId: HOST, themeId: "marble", amountTrc: 60, settings: bps });
    const b = await postThemePurchase(ledger, { purchaseId: "pur-1", userId: HOST, themeId: "marble", amountTrc: 60, settings: bps });
    expect(a.ok && b.ok && b.replayed).toBe(true);
    expect(coin.walletBal(HOST)).toBe(40);
    expect(coin.bal(LUDO_ESCROW_ACCOUNT)).toBe(0);
    expect(coin.bal(LUDO_FEE_ACCOUNT) + coin.bal(LUDO_TREASURY_ACCOUNT) + coin.bal(LUDO_BURN_ACCOUNT)).toBeCloseTo(60, 6);
    expect(coin.bal(LUDO_BURN_ACCOUNT)).toBeCloseTo(6, 6);
  });

  it("rejects malformed identifiers and non-positive amounts", async () => {
    const { ledger } = deps();
    expect(await holdHostFee(ledger, { scope: "room", scopeId: "bad id!", userId: HOST, amountTrc: 10 })).toMatchObject({ code: "INVALID_REQUEST" });
    expect(await holdHostFee(ledger, { scope: "room", scopeId: "ok", userId: HOST, amountTrc: 0 })).toMatchObject({ code: "INVALID_REQUEST" });
    expect(await holdHostFee(ledger, { scope: "room", scopeId: "ok", userId: HOST, amountTrc: -4 })).toMatchObject({ code: "INVALID_REQUEST" });
  });
});

describe("test kit sanity", () => {
  it("builds a working context", () => {
    const ctx = setup({ paid: true });
    expect(ctx.users).toHaveLength(40);
    expect(ctx.coin.walletBal(ctx.users[0].id)).toBe(1000);
  });
});
