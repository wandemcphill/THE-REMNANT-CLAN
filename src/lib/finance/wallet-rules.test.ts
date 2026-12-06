import { describe, expect, it } from "vitest";
import {
  canConvertPrizeToOrdinary,
  canEnterRaffle,
  canGiftFrom,
  canSellToTrader,
  computeGiftSplit,
  HOSTED_GIFT_SPLIT,
  STANDARD_GIFT_SPLIT,
  DAILY_PROMOTIONAL_CLAIM_AMOUNT,
} from "@/lib/finance/wallet-rules";

describe("Phase 4–5 wallet and gift rules", () => {
  it("restricts gift funding to Ordinary only", () => {
    expect(canGiftFrom("ordinary")).toBe(true);
    expect(canGiftFrom("promotional")).toBe(false);
    expect(canGiftFrom("withdrawable_prize")).toBe(false);
  });

  it("allows raffle funding from Ordinary and Promotional", () => {
    expect(canEnterRaffle("ordinary")).toBe(true);
    expect(canEnterRaffle("promotional")).toBe(true);
    expect(canEnterRaffle("withdrawable_prize")).toBe(false);
  });

  it("allows trader sale only from Withdrawable Prize", () => {
    expect(canSellToTrader("withdrawable_prize")).toBe(true);
    expect(canSellToTrader("ordinary")).toBe(false);
  });

  it("allows only one-way prize → ordinary conversion", () => {
    expect(canConvertPrizeToOrdinary("withdrawable_prize", "ordinary")).toBe(true);
    expect(canConvertPrizeToOrdinary("ordinary", "withdrawable_prize")).toBe(false);
  });

  it("computes standard 30/70 and hosted 30/30/40 splits", () => {
    expect(
      computeGiftSplit(
        1000,
        STANDARD_GIFT_SPLIT.platformBps,
        STANDARD_GIFT_SPLIT.hostBps,
        STANDARD_GIFT_SPLIT.beneficiaryBps
      )
    ).toEqual({ platform: 300, host: 0, beneficiary: 700 });

    expect(
      computeGiftSplit(
        1000,
        HOSTED_GIFT_SPLIT.platformBps,
        HOSTED_GIFT_SPLIT.hostBps,
        HOSTED_GIFT_SPLIT.beneficiaryBps
      )
    ).toEqual({ platform: 300, host: 300, beneficiary: 400 });
  });

  it("uses 5 Promotional TRC daily claim", () => {
    expect(DAILY_PROMOTIONAL_CLAIM_AMOUNT).toBe(5);
  });
});
