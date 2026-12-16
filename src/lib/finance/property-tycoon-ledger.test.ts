import { describe, expect, it } from "vitest";
import {
  computeSettlement,
  postEntryContribution,
  postTopUpContribution,
  refundTopUp,
  refundTycoonMatch,
  settleTycoonMatch,
  startingCashForStake,
  topUpPriceTrc,
  PROPERTY_TYCOON_ESCROW_ACCOUNT,
  type TycoonLedgerDeps,
} from "@/lib/finance/property-tycoon-ledger";
import { toMinorUnits } from "@/lib/finance/money";
import { FakeLedger, FakeStore } from "@/lib/finance/property-tycoon-ledger.testkit";

function setup(enabled = true) {
  const ledger = new FakeLedger();
  const store = new FakeStore();
  const deps: TycoonLedgerDeps = { store, poster: ledger, isEnabled: () => enabled };
  return { ledger, store, deps };
}

const M = "match-1";
const wallet = (u: string) => `user:${u}:trc_coin`;
const prize = (u: string) => `user:${u}:trc_coin:withdrawable_prize`;

describe("flag OFF: real-value operations are explicitly unavailable", () => {
  it("every operation refuses and touches nothing", async () => {
    const { ledger, store, deps } = setup(false);
    ledger.credit(wallet("u1"), "100");
    const results = await Promise.all([
      postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 }),
      postTopUpContribution(deps, { matchId: M, userId: "u1", packId: "topup_small", requestId: "r1" }),
      refundTopUp(deps, { matchId: M, userId: "u1", requestId: "r1" }),
      settleTycoonMatch(deps, { matchId: M, status: "COMPLETED", feePct: 5, prizeShares: [{ playerId: "u1", rank: 1, sharePct: 100 }] }),
      refundTycoonMatch(deps, { matchId: M }),
    ]);
    for (const r of results) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe("REAL_VALUE_DISABLED");
    }
    expect(ledger.calls).toBe(0);
    expect(store.rows.size).toBe(0);
    expect(ledger.bal(wallet("u1"))).toBe("100");
  });

  it("defaults to disabled when the env flag is unset", async () => {
    const prev = process.env.TRC_PROPERTY_TYCOON_REAL_VALUE;
    delete process.env.TRC_PROPERTY_TYCOON_REAL_VALUE;
    try {
      const ledger = new FakeLedger();
      const r = await postEntryContribution({ store: new FakeStore(), poster: ledger }, { matchId: M, userId: "u1", entryTrc: 10 });
      expect(r.ok).toBe(false);
      expect(ledger.calls).toBe(0);
    } finally {
      if (prev !== undefined) process.env.TRC_PROPERTY_TYCOON_REAL_VALUE = prev;
    }
  });
});

describe("entry and top-up contributions", () => {
  it("moves the stake into escrow once, and a duplicate request replays instead of double-charging", async () => {
    const { ledger, deps } = setup();
    ledger.credit(wallet("u1"), "100");
    const a = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 25 });
    const b = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 25 });
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) {
      expect(a.txnId).toBe(b.txnId);
      expect(b.replayed).toBe(true);
    }
    expect(ledger.bal(wallet("u1"))).toBe("75");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("25");
    expect(ledger.byKey.size).toBe(1);
  });

  it("a rejected (insufficient funds) entry fails explicitly and records failure, not success", async () => {
    const { ledger, store, deps } = setup();
    ledger.credit(wallet("u1"), "5");
    const r = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 25 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("INSUFFICIENT_FUNDS_OR_REJECTED");
    expect([...store.rows.values()][0].status).toBe("failed");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
  });

  it("an unknown ledger outage leaves the row pending (never reported as success) and a retry settles it once", async () => {
    const { ledger, store, deps } = setup();
    ledger.credit(wallet("u1"), "100");
    ledger.failNext = new Error("connection reset");
    const first = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 });
    expect(first.ok).toBe(false);
    expect([...store.rows.values()][0].status).toBe("pending");
    const retry = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 });
    expect(retry.ok).toBe(true);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("10");
  });

  it("commit-then-lost-response does not double charge on retry", async () => {
    const { ledger, deps } = setup();
    ledger.credit(wallet("u1"), "100");
    ledger.failAfterCommit = new Error("socket hang up");
    const first = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 });
    expect(first.ok).toBe(false);
    const retry = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 });
    expect(retry.ok && retry.replayed).toBe(true);
    expect(ledger.bal(wallet("u1"))).toBe("90");
  });

  it("rejects invalid stakes and identifiers", async () => {
    const { deps } = setup();
    for (const entryTrc of [0, -5, 1.5, Number.NaN, 1_000_000]) {
      const r = await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc });
      expect(r.ok).toBe(false);
    }
    const bad = await postEntryContribution(deps, { matchId: M, userId: "u1;drop", entryTrc: 5 });
    expect(bad.ok).toBe(false);
  });

  it("prices top-ups from the server catalogue and can reverse one the engine rejected", async () => {
    const { ledger, deps } = setup();
    ledger.credit(wallet("u1"), "1000");
    expect(topUpPriceTrc("topup_small")).toBe("300");
    expect(topUpPriceTrc("hacked_pack")).toBeNull();
    const bad = await postTopUpContribution(deps, { matchId: M, userId: "u1", packId: "hacked_pack", requestId: "r0" });
    expect(bad.ok).toBe(false);
    const ok = await postTopUpContribution(deps, { matchId: M, userId: "u1", packId: "topup_small", requestId: "r1" });
    expect(ok.ok).toBe(true);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("300");
    const rev = await refundTopUp(deps, { matchId: M, userId: "u1", requestId: "r1" });
    expect(rev.ok).toBe(true);
    const rev2 = await refundTopUp(deps, { matchId: M, userId: "u1", requestId: "r1" });
    expect(rev2.ok && rev2.replayed).toBe(true);
    expect(ledger.bal(wallet("u1"))).toBe("1000");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
  });

  it("maps stake to starting cash per mode", () => {
    expect(startingCashForStake("CAPITALIST", 500, 1_500_000)).toBe(500_000);
    expect(startingCashForStake("EQUAL_CAPITAL", 500, 1_500_000)).toBe(1_500_000);
  });
});

describe("settlement maths", () => {
  it("conserves every minor unit: fee + payouts === pot, dust to rank 1", () => {
    const pot = toMinorUnits("333.3333", 4);
    const plan = computeSettlement({
      potMinor: pot,
      feePct: 5,
      shares: [
        { playerId: "a", rank: 1, sharePct: 55 },
        { playerId: "b", rank: 2, sharePct: 30 },
        { playerId: "c", rank: 3, sharePct: 15 },
      ],
    });
    const total = plan.feeMinor + plan.payouts.reduce((s, p) => s + p.amountMinor, 0n);
    expect(total).toBe(pot);
    expect(plan.feeMinor).toBe((pot * 500n) / 10_000n);
  });

  it("rejects shares that do not sum to 100", () => {
    expect(() =>
      computeSettlement({ potMinor: 1000n, feePct: 0, shares: [{ playerId: "a", rank: 1, sharePct: 90 }] })
    ).toThrow();
  });
});

describe("settlement and refunds", () => {
  async function fundedMatch() {
    const s = setup();
    for (const u of ["u1", "u2", "u3"]) s.ledger.credit(wallet(u), "1000");
    for (const u of ["u1", "u2", "u3"]) {
      const r = await postEntryContribution(s.deps, { matchId: M, userId: u, entryTrc: 100 });
      expect(r.ok).toBe(true);
    }
    return s;
  }
  const shares = [
    { playerId: "u2", rank: 1, sharePct: 55 },
    { playerId: "u1", rank: 2, sharePct: 30 },
    { playerId: "u3", rank: 3, sharePct: 15 },
  ];

  it("settles a completed match once: fee to platform, prizes to withdrawable_prize, escrow drained", async () => {
    const { ledger, deps } = await fundedMatch();
    const a = await settleTycoonMatch(deps, { matchId: M, status: "COMPLETED", feePct: 5, prizeShares: shares });
    expect(a.ok).toBe(true);
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
    expect(ledger.bal("platform:trc_coin:fee")).toBe("15");
    expect(ledger.bal(prize("u2"))).toBe("156.75");
    expect(ledger.bal(prize("u1"))).toBe("85.5");
    expect(ledger.bal(prize("u3"))).toBe("42.75");
    const paidBefore = ledger.byKey.size;
    const b = await settleTycoonMatch(deps, { matchId: M, status: "COMPLETED", feePct: 5, prizeShares: shares });
    expect(b.ok && b.replayed).toBe(true);
    expect(ledger.byKey.size).toBe(paidBefore);
    expect(ledger.bal(prize("u2"))).toBe("156.75");
  });

  it("refuses to settle a match that is not COMPLETED, and refuses to refund after settlement", async () => {
    const { deps } = await fundedMatch();
    const live = await settleTycoonMatch(deps, { matchId: M, status: "ACTIVE", feePct: 5, prizeShares: shares });
    expect(live.ok).toBe(false);
    await settleTycoonMatch(deps, { matchId: M, status: "COMPLETED", feePct: 5, prizeShares: shares });
    const refund = await refundTycoonMatch(deps, { matchId: M });
    expect(refund.ok).toBe(false);
    if (!refund.ok) expect(refund.code).toBe("ALREADY_SETTLED");
  });

  it("refunds every contributor in full on cancel, idempotently, and then refuses to settle", async () => {
    const { ledger, deps } = await fundedMatch();
    const a = await refundTycoonMatch(deps, { matchId: M });
    expect(a.ok).toBe(true);
    for (const u of ["u1", "u2", "u3"]) expect(ledger.bal(wallet(u))).toBe("1000");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
    const b = await refundTycoonMatch(deps, { matchId: M });
    expect(b.ok && b.replayed).toBe(true);
    const s = await settleTycoonMatch(deps, { matchId: M, status: "COMPLETED", feePct: 5, prizeShares: shares });
    expect(s.ok).toBe(false);
  });

  it("includes posted top-ups in the pot and returns them on refund", async () => {
    const { ledger, deps } = await fundedMatch();
    ledger.credit(wallet("u1"), "1000");
    await postTopUpContribution(deps, { matchId: M, userId: "u1", packId: "topup_small", requestId: "r1" });
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("600");
    await refundTycoonMatch(deps, { matchId: M });
    expect(ledger.bal(wallet("u1"))).toBe("2000");
  });

  it("ignores failed contributions and refuses to settle while an outcome is unresolved", async () => {
    const { ledger, store, deps } = setup();
    ledger.credit(wallet("u1"), "100");
    ledger.credit(wallet("u2"), "1");
    await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 10 });
    const failed = await postEntryContribution(deps, { matchId: M, userId: "u2", entryTrc: 10 });
    expect(failed.ok).toBe(false);
    const ok = await settleTycoonMatch(deps, {
      matchId: M,
      status: "COMPLETED",
      feePct: 0,
      prizeShares: [{ playerId: "u1", rank: 1, sharePct: 100 }],
    });
    expect(ok.ok).toBe(true);
    expect(ledger.bal(prize("u1"))).toBe("10");

    // Unresolved: a pending row whose re-drive hits an outage must block settlement.
    const m2 = "match-2";
    store.rows.set("ptt:match-2:u1:entry", {
      matchId: m2, userId: "u1", kind: "entry", requestId: "entry", amountTrc: "10",
      idempotencyKey: "ptt:match-2:u1:entry", status: "pending", txnId: null, error: null,
    });
    ledger.failNext = new Error("connection reset");
    const blocked = await settleTycoonMatch(deps, {
      matchId: m2, status: "COMPLETED", feePct: 0, prizeShares: [{ playerId: "u1", rank: 1, sharePct: 100 }],
    });
    expect(blocked.ok).toBe(false);
    expect(ledger.bal(prize("u1"))).toBe("10");
  });

  it("recovers a posted-but-unmarked (crashed) contribution during settlement", async () => {
    const { ledger, store, deps } = setup();
    ledger.credit(wallet("u1"), "100");
    ledger.failAfterCommit = new Error("process crashed after commit");
    await postEntryContribution(deps, { matchId: M, userId: "u1", entryTrc: 40 });
    expect([...store.rows.values()][0].status).toBe("pending");
    const res = await settleTycoonMatch(deps, {
      matchId: M, status: "COMPLETED", feePct: 5, prizeShares: [{ playerId: "u1", rank: 1, sharePct: 100 }],
    });
    expect(res.ok).toBe(true);
    expect(ledger.bal(prize("u1"))).toBe("38");
    expect(ledger.bal("platform:trc_coin:fee")).toBe("2");
    expect(ledger.bal(PROPERTY_TYCOON_ESCROW_ACCOUNT)).toBe("0");
    expect(ledger.bal(wallet("u1"))).toBe("60");
  });
});
