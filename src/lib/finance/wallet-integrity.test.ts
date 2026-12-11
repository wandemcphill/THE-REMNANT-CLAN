import { describe, expect, it } from "vitest";
import {
  DAILY_CLAIM_CLASSIFICATION,
  DAILY_PROMOTIONAL_CLAIM_AMOUNT,
  ORDINARY_AVAILABLE_LABEL,
  assertDailyClaimGrant,
  assertPrizeConvertAmountMatch,
  raffleBuyArgsMatch,
  raffleSpendableTotal,
} from "./wallet-integrity";

describe("wallet integrity invariants", () => {
  it("pins daily claim to 5 promotional TRC (not prize)", () => {
    expect(DAILY_PROMOTIONAL_CLAIM_AMOUNT).toBe(5);
    expect(DAILY_CLAIM_CLASSIFICATION).toBe("promotional");
    expect(assertDailyClaimGrant({ amount: 5, classification: "promotional" })).toEqual({
      ok: true,
    });
    expect(assertDailyClaimGrant({ amount: 5, classification: "withdrawable_prize" }).ok).toBe(
      false
    );
    expect(assertDailyClaimGrant({ amount: 10, classification: "promotional" }).ok).toBe(false);
  });

  it("keeps ordinary hero label distinct from prize/promo buckets", () => {
    expect(ORDINARY_AVAILABLE_LABEL).toBe("Ordinary available");
  });

  it("computes raffle spendable as ordinary + promotional only", () => {
    expect(
      raffleSpendableTotal({ ordinary: 12.5, promotional: 5 })
    ).toBe(17.5);
    expect(
      raffleSpendableTotal({ ordinary: 0, promotional: 5 })
    ).toBe(5);
  });

  it("rejects prize-convert idempotency replay when amount differs", () => {
    expect(assertPrizeConvertAmountMatch("10", "10")).toEqual({
      ok: true,
      converted: "10",
    });
    expect(assertPrizeConvertAmountMatch("100", "10")).toEqual({
      ok: false,
      error: "idempotency key already used with different arguments",
    });
  });

  it("treats raffle promotional_amount as a material buy argument", () => {
    const stored = { drawId: "draw-1", ticketCount: 2, promotionalAmount: 0 };
    expect(
      raffleBuyArgsMatch(stored, { drawId: "draw-1", ticketCount: 2, promotionalAmount: 0 })
    ).toBe(true);
    expect(
      raffleBuyArgsMatch(stored, { drawId: "draw-1", ticketCount: 2, promotionalAmount: 40 })
    ).toBe(false);
    expect(
      raffleBuyArgsMatch(stored, { drawId: "draw-1", ticketCount: 3, promotionalAmount: 0 })
    ).toBe(false);
  });
});
