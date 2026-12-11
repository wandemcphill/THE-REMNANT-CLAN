import { describe, expect, it } from "vitest";
import {
  buildAdBillingSettlementDraft,
  buildSponsorLabel,
  buildSponsorshipEntitlementDraft,
  canTransitionAdInquiryStatus,
  formatCtrPercent,
  isRenderableAdCreative,
  selectAdsForPlacement,
  selectStageAds,
  surfacesForPlacement,
} from "@/lib/monetization/ad-inventory";

const base = {
  id: "a1",
  brand_name: "Local QA Billboard",
  headline: "Try the clan offer",
  target_url: "https://example.com/offer",
  placement: "homepage_hero",
  is_active: true,
};

describe("ad inventory selection", () => {
  it("drops inactive, incomplete, or non-http creatives so empty slots stay empty", () => {
    expect(isRenderableAdCreative({ ...base, is_active: false })).toBe(false);
    expect(isRenderableAdCreative({ ...base, headline: " " })).toBe(false);
    expect(
      isRenderableAdCreative({ ...base, target_url: "javascript:alert(1)" })
    ).toBe(false);
    expect(isRenderableAdCreative(base)).toBe(true);

    const picked = selectAdsForPlacement(
      [
        base,
        { ...base, id: "a2", placement: "feed_card" },
        { ...base, id: "a3", headline: "" },
      ],
      "homepage_hero"
    );
    expect(picked.map((c) => c.id)).toEqual(["a1"]);
    expect(selectStageAds([{ ...base, placement: "feed_card" }])).toEqual([]);
  });

  it("maps arena placement to legal break surfaces only", () => {
    expect(surfacesForPlacement("arena_sponsor")).toContain("round_break");
    expect(surfacesForPlacement("arena_sponsor")).not.toContain("dashboard");
  });
});

describe("sponsor labelling and CTR honesty", () => {
  it("always discloses Sponsored in the badge", () => {
    expect(buildSponsorLabel({ brandName: "Acme", tier: "gold" }).badge).toMatch(
      /^Sponsored/
    );
    expect(buildSponsorLabel({ brandName: "Acme", variant: "flash" }).badge).toMatch(
      /Sponsored Flash/
    );
  });

  it("never invents a CTR when impressions are zero", () => {
    expect(formatCtrPercent(0, 0)).toBeNull();
    expect(formatCtrPercent(100, 7)).toBe("7.0");
  });
});

describe("admin inquiry + billing hooks", () => {
  it("allows new → reviewing → approved → archived", () => {
    expect(canTransitionAdInquiryStatus("new", "reviewing")).toBe(true);
    expect(canTransitionAdInquiryStatus("reviewing", "approved")).toBe(true);
    expect(canTransitionAdInquiryStatus("approved", "archived")).toBe(true);
    expect(canTransitionAdInquiryStatus("new", "approved")).toBe(false);
  });

  it("builds projected settlements without reconciliation claims", () => {
    const draft = buildAdBillingSettlementDraft({
      sponsorId: "sp-1",
      adCampaignId: "ad-1",
      externalReference: "INV-TRC-100",
      projectedNgn: 250_000,
      status: "invoiced",
    });
    expect(draft.status).toBe("invoiced");
    expect(draft.currency).toBe("NGN");
    expect(() =>
      buildAdBillingSettlementDraft({
        externalReference: "x",
        projectedNgn: 1,
      })
    ).toThrow(/externalReference/i);
  });

  it("builds entitlement drafts with placement surfaces and exclusivity checks", () => {
    const draft = buildSponsorshipEntitlementDraft({
      sponsorId: "sp-1",
      adCampaignId: "ad-1",
      tier: "supporting",
      categoryKey: "beauty",
      placement: "arena_sponsor",
      startsAtMs: 1_000,
      endsAtMs: 2_000,
      approveNow: true,
    });
    expect(draft.allowedSurfaces).toContain("waiting_room");
    expect(draft.approveNow).toBe(true);

    expect(() =>
      buildSponsorshipEntitlementDraft({
        sponsorId: "sp-2",
        tier: "principal",
        categoryKey: "beauty",
        exclusiveCategory: true,
        startsAtMs: 1_500,
        endsAtMs: 2_500,
        approveNow: true,
        existingWindows: [
          {
            campaignId: "other",
            sponsorId: "sp-1",
            tier: "supporting",
            categoryKey: "beauty",
            exclusiveCategory: true,
            startsAtMs: 1_000,
            endsAtMs: 3_000,
            approvedByAdmin: true,
          },
        ],
      })
    ).toThrow(/Conflicts with active sponsor campaign/);
  });
});
