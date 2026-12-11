import { describe, expect, it } from "vitest";
import {
  buildPrizePayoutLedgerPostings,
  buildPrizeReservationLedgerPostings,
  canAdvertisePrizePool,
  reserveBacksAdvertisedPrize,
  evaluateAdTrafficValidity,
  isAdPlacementAllowed,
  type PrizeFundingRecord,
  transitionPrizeFunding,
  validateSponsorCampaignApproval,
} from "@/lib/monetization/prize-funding";

function baseFunding(): PrizeFundingRecord {
  return {
    eventId: "ev-quiz-champ-01",
    sponsorId: "sp-1",
    status: "projected",
    projectedRevenueNgn: 500_000,
    earnedRevenueNgn: 0,
    reconciledReceiptNgn: 0,
    requiredPrizePoolTrc: 100_000,
    reservedTrc: 0,
    reconciliationRef: null,
  };
}

describe("monetization/prize-funding", () => {
  it("blocks projected impressions from funding or advertising real-money prize pools, enforcing full reconciled->reserved->funded->payout ledger balance", () => {
    let rec = baseFunding();
    expect(canAdvertisePrizePool(rec)).toBe(false);

    // Cannot reserve TRC before receipt reconciliation
    expect(() =>
      transitionPrizeFunding(rec, { type: "reserve_trc", trcAmount: 100_000 })
    ).toThrow(/reconciled/);

    // 1 & 2: Earn & reconcile receipt
    rec = transitionPrizeFunding(rec, {
      type: "reconcile_receipt",
      amountNgn: 150_000,
      ref: "PAYSTACK-REC-991",
    });
    expect(canAdvertisePrizePool(rec)).toBe(false);

    // 3: Reserve permitted TRC
    rec = transitionPrizeFunding(rec, { type: "reserve_trc", trcAmount: 100_000 });
    expect(canAdvertisePrizePool(rec)).toBe(false);

    const reserveTx = buildPrizeReservationLedgerPostings({
      eventId: rec.eventId,
      sourceAccountCode: "company:sp-1:trc_coin",
      amountTrc: 100_000,
      reconciliationRef: rec.reconciliationRef!,
    });
    expect(
      reserveTx.postings.reduce((acc, p) => acc + p.amount, 0)
    ).toBe(0);
    expect(reserveTx.reason).toBe("ad_revenue_prize_reserve");
    expect(reserveTx.idempotency_key).toBe("ad-prize-reserve:ev-quiz-champ-01");

    // 4: Mark prize-funded -> NOW safe to advertise!
    rec = transitionPrizeFunding(rec, { type: "mark_prize_funded" });
    expect(canAdvertisePrizePool(rec)).toBe(true);

    // 5 & 6: Verify winners & build zero-sum withdrawable prize payout
    rec = transitionPrizeFunding(rec, { type: "verify_winners" });
    rec = transitionPrizeFunding(rec, { type: "mark_payout_posted" });
    expect(rec.status).toBe("payout_posted");

    const payoutTx = buildPrizePayoutLedgerPostings({
      eventId: rec.eventId,
      payouts: [
        { userId: "winner-1", amountTrc: 60_000 },
        { userId: "winner-2", amountTrc: 40_000 },
      ],
    });
    expect(payoutTx.postings.reduce((acc, p) => acc + p.amount, 0)).toBe(0);
    expect(payoutTx.reason).toBe("ad_prize_winner_payout");
    expect(payoutTx.idempotency_key).toBe("ad-prize-payout:ev-quiz-champ-01");
    expect(payoutTx.postings[1].account_code).toBe(
      "user:winner-1:trc_coin:withdrawable_prize"
    );
  });

  it("blocks ads on active gameplay surfaces, enforces sponsor exclusivity, and filters invalid traffic", () => {
    expect(isAdPlacementAllowed("dashboard")).toBe(true);
    expect(isAdPlacementAllowed("round_break")).toBe(true);
    expect(isAdPlacementAllowed("active_question")).toBe(false);
    expect(isAdPlacementAllowed("buzzer_dock")).toBe(false);
    expect(isAdPlacementAllowed("live_penalty_aim")).toBe(false);

    const existing = [
      {
        campaignId: "c1",
        sponsorId: "s1",
        tier: "principal" as const,
        categoryKey: "fintech",
        exclusiveCategory: true,
        startsAtMs: 1_000,
        endsAtMs: 5_000,
        approvedByAdmin: true,
      },
    ];
    expect(
      validateSponsorCampaignApproval(existing, {
        campaignId: "c2",
        sponsorId: "s2",
        tier: "principal",
        categoryKey: "telco",
        exclusiveCategory: false,
        startsAtMs: 2_000,
        endsAtMs: 4_000,
        approvedByAdmin: true,
      }).ok
    ).toBe(false);

    expect(
      validateSponsorCampaignApproval(existing, {
        campaignId: "c3",
        sponsorId: "s3",
        tier: "supporting",
        categoryKey: "telco",
        exclusiveCategory: false,
        startsAtMs: 2_000,
        endsAtMs: 4_000,
        approvedByAdmin: true,
      }).ok
    ).toBe(true);

    const history = new Map<string, number>([["impression:c1:u1", 10_000]]);
    expect(
      evaluateAdTrafficValidity(
        {
          eventType: "impression",
          campaignId: "c1",
          viewerKey: "u1",
          tabVisible: false,
          occurredAtMs: 90_000,
        },
        history
      )
    ).toEqual({ valid: false, reason: "hidden_tab" });

    expect(
      evaluateAdTrafficValidity(
        {
          eventType: "impression",
          campaignId: "c1",
          viewerKey: "u1",
          tabVisible: true,
          occurredAtMs: 20_000,
        },
        history
      )
    ).toEqual({ valid: false, reason: "duplicate_within_window" });
  });

  it("voids unsettled prize funding with cancel_refund and refuses after payout", () => {
    let rec = baseFunding();
    rec = transitionPrizeFunding(rec, {
      type: "reconcile_receipt",
      amountNgn: 150_000,
      ref: "PAYSTACK-REC-991",
    });
    rec = transitionPrizeFunding(rec, { type: "reserve_trc", trcAmount: 100_000 });
    rec = transitionPrizeFunding(rec, { type: "mark_prize_funded" });
    rec = transitionPrizeFunding(rec, { type: "cancel_refund" });
    expect(rec.status).toBe("cancelled_refunded");
    expect(transitionPrizeFunding(rec, { type: "cancel_refund" }).status).toBe(
      "cancelled_refunded"
    );

    let paid = baseFunding();
    paid = transitionPrizeFunding(paid, {
      type: "reconcile_receipt",
      amountNgn: 150_000,
      ref: "PAYSTACK-REC-992",
    });
    paid = transitionPrizeFunding(paid, { type: "reserve_trc", trcAmount: 100_000 });
    paid = transitionPrizeFunding(paid, { type: "mark_prize_funded" });
    paid = transitionPrizeFunding(paid, { type: "verify_winners" });
    paid = transitionPrizeFunding(paid, { type: "mark_payout_posted" });
    expect(() => transitionPrizeFunding(paid, { type: "cancel_refund" })).toThrow(/payout/i);
  });

  it("advertises a prize only when the reserve and the cash settlement both clear", () => {
    expect(
      reserveBacksAdvertisedPrize({
        fundingStatus: "prize_funded",
        reservedTrc: 1000,
        requiredPrizeTrc: 1000,
        settlementStatus: "received",
        reconciledNgn: 5000,
        externalReference: "PAY-1",
      })
    ).toBe(false);
    expect(
      reserveBacksAdvertisedPrize({
        fundingStatus: "prize_funded",
        reservedTrc: 1000,
        requiredPrizeTrc: 1000,
        settlementStatus: "reconciled",
        reconciledNgn: 5000,
        externalReference: "PAY-1",
      })
    ).toBe(true);
    expect(
      reserveBacksAdvertisedPrize({
        fundingStatus: "projected",
        reservedTrc: 1000,
        requiredPrizeTrc: 1000,
        settlementStatus: "reconciled",
        reconciledNgn: 5000,
        externalReference: "PAY-1",
      })
    ).toBe(false);
  });
});
