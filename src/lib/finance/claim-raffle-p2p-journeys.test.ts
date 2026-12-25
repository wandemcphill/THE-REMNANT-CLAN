import { describe, expect, it } from "vitest";
import {
  filterMemberRaffleDraws,
  hasCompleteRaffleSchedule,
} from "@/lib/finance/raffle-listing";
import {
  customerCanDispute,
  customerOrderAction,
  traderOrderAction,
  exactOfferPaymentMethod,
} from "@/lib/finance/p2p-party";
import {
  assertDailyClaimGrant,
  DAILY_CLAIM_CLASSIFICATION,
  DAILY_BONUS_CLAIM_AMOUNT,
  raffleSpendableTotal,
} from "@/lib/finance/wallet-integrity";
import { canEnterRaffle } from "@/lib/finance/wallet-rules";

/**
 * TQ-10 unit contracts for claim / raffle board / P2P party rules.
 * RPC happy+denial paths live in scripts/db/claim-raffle-p2p-journeys.test.mjs.
 */
describe("TQ-10 claim journey contracts", () => {
  it("pins the daily grant to 20 non-withdrawable Daily Bonus TRC", () => {
    expect(DAILY_BONUS_CLAIM_AMOUNT).toBe(20);
    expect(DAILY_CLAIM_CLASSIFICATION).toBe("daily_bonus");
    expect(
      assertDailyClaimGrant({ amount: 20, classification: "daily_bonus" })
    ).toEqual({ ok: true });
  });

  it("rejects a claim response that would credit prize or a different amount", () => {
    expect(
      assertDailyClaimGrant({ amount: 20, classification: "withdrawable_prize" }).ok
    ).toBe(false);
    expect(assertDailyClaimGrant({ amount: 10, classification: "daily_bonus" }).ok).toBe(
      false
    );
  });

  it("treats an idempotent same-day replay as the same 20 TRC Daily Bonus grant (no double credit)", () => {
    const first = { amount: 20, classification: "daily_bonus", idempotent: false };
    const replay = { amount: 20, classification: "daily_bonus", idempotent: true };
    expect(assertDailyClaimGrant(first).ok).toBe(true);
    expect(assertDailyClaimGrant(replay).ok).toBe(true);
    expect(replay.amount).toBe(first.amount);
    expect(replay.classification).toBe(first.classification);
  });
});

describe("TQ-10 raffle member listing hygiene", () => {
  const now = new Date("2026-12-11T12:00:00+01:00");

  it("drops incomplete orphan open/scheduled seeds from the member board", () => {
    const rows = [
      {
        id: "orphan-open",
        status: "open",
        draw_at: null,
        sales_close_at: null,
      },
      {
        id: "orphan-scheduled",
        status: "scheduled",
        draw_at: null,
        sales_close_at: "2026-12-11T18:00:00.000Z",
      },
      {
        id: "live",
        status: "open",
        draw_at: "2026-12-11T19:00:00.000Z",
        sales_close_at: "2026-12-11T18:00:00.000Z",
      },
    ];
    expect(hasCompleteRaffleSchedule(rows[0])).toBe(false);
    expect(filterMemberRaffleDraws(rows, { now }).map((d) => d.id)).toEqual(["live"]);
  });

  it("allows raffle spend from ordinary and promotional only", () => {
    expect(canEnterRaffle("ordinary")).toBe(true);
    expect(canEnterRaffle("promotional")).toBe(true);
    expect(canEnterRaffle("withdrawable_prize")).toBe(false);
    expect(canEnterRaffle("referral")).toBe(false);
    expect(canEnterRaffle("daily_bonus")).toBe(false);
    expect(raffleSpendableTotal({ ordinary: 0, promotional: 0 })).toBe(0);
    expect(raffleSpendableTotal({ ordinary: 40, promotional: 5 })).toBe(45);
  });
});

describe("TQ-10 P2P marketplace party contracts", () => {
  it("requires both parties to confirm TRC Coin payments before escrow release", () => {
    expect(customerOrderAction("user_buys", "payment_pending")).toBe("confirm_payment");
    expect(customerOrderAction("user_buys", "payment_confirming")).toBe("confirm_payment");
    expect(customerOrderAction("user_sells", "payment_pending")).toBe("confirm_payment");
    expect(customerOrderAction("user_sells", "payment_confirming")).toBe("confirm_payment");
    expect(traderOrderAction("user_buys", "payment_pending")).toBe("confirm_payment");
    expect(traderOrderAction("user_sells", "payment_confirming")).toBe("confirm_payment");
    expect(customerCanDispute("payment_pending")).toBe(true);
    expect(customerCanDispute("payment_confirming")).toBe(true);
    expect(customerCanDispute("released")).toBe(false);
  });

  it("rejects payment-method filter substrings that are not exact offer methods", () => {
    expect(exactOfferPaymentMethod(["Bank transfer", "OPay"], "bank")).toBeNull();
    expect(exactOfferPaymentMethod(["Bank transfer", "OPay"], "OPay")).toBe("OPay");
  });
});
