import { describe, expect, it } from "vitest";
import {
  RAFFLE_POOL_SPEC_EXAMPLE,
  raffleFeeOnGross,
  raffleIncrementalAllocation,
  raffleNetPrize,
} from "@/lib/finance/raffle-pool-accounting";

describe("raffle combined gross fee accounting", () => {
  it("computes 10% fee on combined 200000 as 20000 not 10000", () => {
    const { ticketProceeds, sponsorship, feeBps, expectedGross, expectedFee, expectedNet } =
      RAFFLE_POOL_SPEC_EXAMPLE;
    const gross = ticketProceeds + sponsorship;
    expect(gross).toBe(expectedGross);
    expect(raffleFeeOnGross(gross, feeBps)).toBe(expectedFee);
    expect(raffleNetPrize(gross, feeBps)).toBe(expectedNet);
  });

  it("tickets then sponsorship yields same cumulative fee as sponsorship then tickets", () => {
    const bps = 1000;
    const a = raffleIncrementalAllocation({
      priorGross: 0,
      contribution: 100_000,
      priorFeePosted: 0,
      feeBps: bps,
    });
    const a2 = raffleIncrementalAllocation({
      priorGross: a.newGross,
      contribution: 100_000,
      priorFeePosted: a.targetFee,
      feeBps: bps,
    });

    const b = raffleIncrementalAllocation({
      priorGross: 0,
      contribution: 100_000,
      priorFeePosted: 0,
      feeBps: bps,
    });
    const b2 = raffleIncrementalAllocation({
      priorGross: b.newGross,
      contribution: 100_000,
      priorFeePosted: b.targetFee,
      feeBps: bps,
    });

    expect(a2.newGross).toBe(200_000);
    expect(a2.targetFee).toBe(20_000);
    expect(a2.newPrizePool).toBe(180_000);
    expect(b2.targetFee).toBe(a2.targetFee);
    expect(b2.newPrizePool).toBe(a2.newPrizePool);
    expect(a.feeDelta + a2.feeDelta).toBe(20_000);
  });

  it("draft fee edit changes provisional fee without double-counting contribution", () => {
    // After 50k sponsorship at provisional 5%, then edit to 10% before freeze
    const at5 = raffleFeeOnGross(50_000, 500);
    expect(at5).toBe(2_500);
    const at10 = raffleFeeOnGross(50_000, 1000);
    expect(at10).toBe(5_000);
    // Freeze allocation posts target fee once on full gross
    const afterTicket = raffleIncrementalAllocation({
      priorGross: 50_000,
      contribution: 50_000,
      priorFeePosted: at10, // frozen at 10% on prior gross first
      feeBps: 1000,
    });
    // If freeze posted 5k on 50k then ticket 50k:
    expect(afterTicket.targetFee).toBe(10_000);
    expect(afterTicket.feeDelta).toBe(5_000);
    expect(afterTicket.newPrizePool).toBe(90_000);
  });

  it("rejects negative contribution", () => {
    expect(() =>
      raffleIncrementalAllocation({
        priorGross: 0,
        contribution: 0,
        priorFeePosted: 0,
        feeBps: 1000,
      })
    ).toThrow(/positive/);
  });
});
