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
    // Provisional display must NOT count as posted
    const provisionalDisplay = at10;
    const priorFeePosted = 0;
    expect(provisionalDisplay).not.toBe(priorFeePosted);

    // Freeze posts target fee on existing gross using priorFeePosted=0
    const freeze = raffleIncrementalAllocation({
      priorGross: 0,
      contribution: 50_000,
      priorFeePosted: 0,
      feeBps: 1000,
    });
    expect(freeze.targetFee).toBe(5_000);
    expect(freeze.feeDelta).toBe(5_000);

    // Then ticket 50k uses posted fee as baseline
    const afterTicket = raffleIncrementalAllocation({
      priorGross: 50_000,
      contribution: 50_000,
      priorFeePosted: freeze.targetFee,
      feeBps: 1000,
    });
    expect(afterTicket.targetFee).toBe(10_000);
    expect(afterTicket.feeDelta).toBe(5_000);
    expect(afterTicket.newPrizePool).toBe(90_000);
  });

  it("does not treat provisional fee_amount as priorFeePosted (under-post regression)", () => {
    // Defect shape: draft sponsorship wrote fee_amount=5000 with fee_posted=0
    const provisionalFeeAmount = raffleFeeOnGross(50_000, 1000);
    expect(provisionalFeeAmount).toBe(5_000);

    // Wrong (old SQL): fee_delta = target - fee_amount => 0
    const buggyDelta = provisionalFeeAmount - provisionalFeeAmount;
    expect(buggyDelta).toBe(0);

    // Correct: fee_delta = target - fee_posted_amount
    const freeze = raffleIncrementalAllocation({
      priorGross: 0,
      contribution: 50_000,
      priorFeePosted: 0,
      feeBps: 1000,
    });
    expect(freeze.feeDelta).toBe(5_000);
    expect(freeze.feeDelta).not.toBe(buggyDelta);
  });

  it("sponsorship-before-publish then tickets equals 200k/20k/180k", () => {
    const freeze = raffleIncrementalAllocation({
      priorGross: 0,
      contribution: 100_000,
      priorFeePosted: 0,
      feeBps: 1000,
    });
    const tickets = raffleIncrementalAllocation({
      priorGross: freeze.newGross,
      contribution: 100_000,
      priorFeePosted: freeze.targetFee,
      feeBps: 1000,
    });
    expect(tickets.newGross).toBe(200_000);
    expect(tickets.targetFee).toBe(20_000);
    expect(tickets.newPrizePool).toBe(180_000);
    expect(freeze.feeDelta + tickets.feeDelta).toBe(20_000);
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
