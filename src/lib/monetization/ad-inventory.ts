/**
 * Ad inventory selection, sponsor labelling, placement mapping, and billing draft hooks.
 * Keeps empty/incomplete creatives out of public slots and never invents delivery metrics.
 */

import {
  ALLOWED_AD_PLACEMENTS,
  type AllowedAdPlacement,
  validateSponsorCampaignApproval,
  type SponsorCampaignWindow,
  type SponsorTier,
} from "@/lib/monetization/prize-funding";

/** Database `ad_campaigns.placement` values. */
export const AD_CAMPAIGN_PLACEMENTS = [
  "homepage_hero",
  "top_banner",
  "feed_card",
  "arena_sponsor",
  "giveaway_sponsor",
] as const;

export type AdCampaignPlacement = (typeof AD_CAMPAIGN_PLACEMENTS)[number];

export const AD_INQUIRY_STATUSES = ["new", "reviewing", "approved", "archived"] as const;
export type AdInquiryStatus = (typeof AD_INQUIRY_STATUSES)[number];

/** Maps a stored campaign placement onto Section 6.G allowed UI surfaces. */
export const PLACEMENT_TO_ALLOWED_SURFACES: Record<
  AdCampaignPlacement,
  readonly AllowedAdPlacement[]
> = {
  homepage_hero: ["dashboard"],
  top_banner: ["dashboard"],
  feed_card: ["dashboard", "competition_page"],
  arena_sponsor: [
    "waiting_room",
    "round_break",
    "results",
    "podium",
    "leaderboard",
    "boxing_ring_led",
    "boxing_arena_billboard",
    "boxing_arena_tv",
    "boxing_entrance_screen",
    "boxing_break_screen",
  ],
  giveaway_sponsor: ["competition_page", "results", "leaderboard"],
};

export interface AdCreativeCandidate {
  id: string;
  brand_name: string;
  headline: string;
  body?: string | null;
  target_url: string;
  cta_label?: string | null;
  media_url?: string | null;
  placement: string;
  tier?: string | null;
  is_active: boolean;
  impressions_count?: number | null;
  clicks_count?: number | null;
}

export interface SponsorLabel {
  /** Always starts with "Sponsored" for disclosure. */
  badge: string;
  brand: string;
  tierLabel: string | null;
}

export function isAdCampaignPlacement(value: string): value is AdCampaignPlacement {
  return (AD_CAMPAIGN_PLACEMENTS as readonly string[]).includes(value);
}

export function isAdInquiryStatus(value: string): value is AdInquiryStatus {
  return (AD_INQUIRY_STATUSES as readonly string[]).includes(value);
}

/** Incomplete creatives must not render as empty/broken public slots. */
export function isRenderableAdCreative(campaign: AdCreativeCandidate): boolean {
  if (!campaign.is_active) return false;
  if (!isAdCampaignPlacement(campaign.placement)) return false;
  const brand = campaign.brand_name?.trim() ?? "";
  const headline = campaign.headline?.trim() ?? "";
  const target = campaign.target_url?.trim() ?? "";
  if (brand.length < 2 || headline.length < 2) return false;
  if (!/^https?:\/\//i.test(target)) return false;
  return true;
}

export function selectAdsForPlacement(
  campaigns: readonly AdCreativeCandidate[],
  placement: AdCampaignPlacement,
  limit = 8
): AdCreativeCandidate[] {
  return campaigns
    .filter((c) => c.placement === placement && isRenderableAdCreative(c))
    .slice(0, Math.max(0, limit));
}

export function selectStageAds(
  campaigns: readonly AdCreativeCandidate[],
  limit = 8
): AdCreativeCandidate[] {
  return campaigns
    .filter(
      (c) =>
        (c.placement === "homepage_hero" || c.placement === "top_banner") &&
        isRenderableAdCreative(c)
    )
    .slice(0, Math.max(0, limit));
}

export function buildSponsorLabel(input: {
  brandName: string;
  tier?: string | null;
  variant?: "partner" | "flash" | "break";
}): SponsorLabel {
  const brand = input.brandName.trim() || "Partner";
  const tier = (input.tier || "").trim().toLowerCase();
  const tierLabel = tier ? tier.toUpperCase() : null;
  if (input.variant === "flash") {
    return {
      badge: `Sponsored Flash · ${brand}`,
      brand,
      tierLabel,
    };
  }
  if (input.variant === "break") {
    return {
      badge: tierLabel
        ? `Sponsored · ${tierLabel} · ${brand}`
        : `Sponsored · ${brand}`,
      brand,
      tierLabel,
    };
  }
  return {
    badge: tierLabel
      ? `Sponsored · ${tierLabel} PARTNER`
      : "Sponsored · TRC PARTNER",
    brand,
    tierLabel,
  };
}

export function surfacesForPlacement(placement: AdCampaignPlacement): readonly AllowedAdPlacement[] {
  return PLACEMENT_TO_ALLOWED_SURFACES[placement];
}

export function computeDeliveryCtrBps(impressions: number, clicks: number): number | null {
  if (!Number.isFinite(impressions) || impressions <= 0) return null;
  if (!Number.isFinite(clicks) || clicks < 0) return null;
  return Math.round((clicks / impressions) * 10_000);
}

export function formatCtrPercent(impressions: number, clicks: number): string | null {
  const bps = computeDeliveryCtrBps(impressions, clicks);
  if (bps === null) return null;
  return (bps / 100).toFixed(1);
}

/** Valid inquiry desk transitions (no live ad network required). */
export function canTransitionAdInquiryStatus(
  from: AdInquiryStatus,
  to: AdInquiryStatus
): boolean {
  if (from === to) return true;
  switch (from) {
    case "new":
      return to === "reviewing" || to === "archived";
    case "reviewing":
      return to === "approved" || to === "archived" || to === "new";
    case "approved":
      return to === "archived" || to === "reviewing";
    case "archived":
      return to === "reviewing";
    default:
      return false;
  }
}

export interface AdBillingSettlementDraft {
  sponsorId: string | null;
  adCampaignId: string | null;
  externalReference: string;
  currency: "NGN";
  projectedNgn: number;
  status: "projected" | "invoiced";
  notes: string | null;
}

/**
 * Billing hook: builds a draft settlement row payload.
 * Does not mark reconciled — that still requires a verified cash receipt.
 */
export function buildAdBillingSettlementDraft(input: {
  sponsorId?: string | null;
  adCampaignId?: string | null;
  externalReference: string;
  projectedNgn: number;
  status?: "projected" | "invoiced";
  notes?: string | null;
}): AdBillingSettlementDraft {
  const ref = input.externalReference.trim();
  if (ref.length < 4) {
    throw new Error("externalReference is required for a billing draft");
  }
  if (!Number.isFinite(input.projectedNgn) || input.projectedNgn < 0) {
    throw new Error("projectedNgn must be a non-negative number");
  }
  return {
    sponsorId: input.sponsorId ?? null,
    adCampaignId: input.adCampaignId ?? null,
    externalReference: ref,
    currency: "NGN",
    projectedNgn: input.projectedNgn,
    status: input.status ?? "projected",
    notes: input.notes?.trim() || null,
  };
}

export interface SponsorshipEntitlementDraft {
  sponsorId: string;
  adCampaignId: string | null;
  tier: SponsorTier;
  categoryKey: string;
  exclusiveCategory: boolean;
  allowedSurfaces: readonly AllowedAdPlacement[];
  startsAtMs: number;
  endsAtMs: number;
  approveNow: boolean;
}

export function buildSponsorshipEntitlementDraft(input: {
  sponsorId: string;
  adCampaignId?: string | null;
  tier: SponsorTier;
  categoryKey: string;
  exclusiveCategory?: boolean;
  placement?: AdCampaignPlacement | null;
  allowedSurfaces?: readonly AllowedAdPlacement[];
  startsAtMs: number;
  endsAtMs: number;
  approveNow?: boolean;
  existingWindows?: readonly SponsorCampaignWindow[];
}): SponsorshipEntitlementDraft {
  if (!input.sponsorId.trim()) {
    throw new Error("sponsorId is required");
  }
  if (input.endsAtMs <= input.startsAtMs) {
    throw new Error("Entitlement end must be after start");
  }
  const surfaces =
    input.allowedSurfaces ??
    (input.placement
      ? surfacesForPlacement(input.placement)
      : ALLOWED_AD_PLACEMENTS);
  if (surfaces.length === 0) {
    throw new Error("At least one allowed surface is required");
  }
  for (const surface of surfaces) {
    if (!(ALLOWED_AD_PLACEMENTS as readonly string[]).includes(surface)) {
      throw new Error(`Invalid surface: ${surface}`);
    }
  }

  const window: SponsorCampaignWindow = {
    campaignId: input.adCampaignId || `draft:${input.sponsorId}:${input.startsAtMs}`,
    sponsorId: input.sponsorId,
    tier: input.tier,
    categoryKey: input.categoryKey.trim() || "general",
    exclusiveCategory: Boolean(input.exclusiveCategory),
    startsAtMs: input.startsAtMs,
    endsAtMs: input.endsAtMs,
    approvedByAdmin: Boolean(input.approveNow),
  };
  if (input.approveNow) {
    const check = validateSponsorCampaignApproval(input.existingWindows ?? [], window);
    if (!check.ok) throw new Error(check.reason);
  }

  return {
    sponsorId: input.sponsorId,
    adCampaignId: input.adCampaignId ?? null,
    tier: input.tier,
    categoryKey: window.categoryKey,
    exclusiveCategory: window.exclusiveCategory,
    allowedSurfaces: surfaces,
    startsAtMs: input.startsAtMs,
    endsAtMs: input.endsAtMs,
    approveNow: Boolean(input.approveNow),
  };
}
