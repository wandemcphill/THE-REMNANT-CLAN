import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isRenderableAdCreative, surfacesForPlacement, buildSponsorLabel, type AdCreativeCandidate } from "@/lib/monetization/ad-inventory";
import { readLimited, whotEnabled } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Surfaces where the Whot lounge billboard may run. Never during a live hand (policy: no gameplay-surface ads). */
const WHOT_SURFACES = ["waiting_room", "round_break", "results", "podium", "leaderboard"] as const;

interface CampaignRow extends AdCreativeCandidate {
  starts_at?: string | null;
  ends_at?: string | null;
}

/**
 * The authorised billboard playlist from TRC's ad inventory. Only active `arena_sponsor` creatives with an approved,
 * in-window sponsorship entitlement are returned, so the client never invents or guesses sponsors. Empty = the client
 * shows the TRC house creative (clearly not an advertiser).
 */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  if (!whotEnabled()) return NextResponse.json({ ok: true, surfaces: WHOT_SURFACES, campaigns: [] });
  const db = createServiceRoleClient();
  if (!db) return NextResponse.json({ ok: true, surfaces: WHOT_SURFACES, campaigns: [] });
  const nowMs = Date.now();
  try {
    const { data, error } = await db
      .from("ad_campaigns")
      .select("id, brand_name, headline, body, target_url, cta_label, media_url, placement, tier, is_active")
      .eq("placement", "arena_sponsor")
      .eq("is_active", true)
      .limit(24);
    if (error) throw error;
    const rows = ((data ?? []) as unknown as CampaignRow[]).filter(isRenderableAdCreative);
    if (rows.length === 0) return NextResponse.json({ ok: true, surfaces: WHOT_SURFACES, campaigns: [] });
    const { data: ents } = await db
      .from("trc_sponsorship_entitlements")
      .select("ad_campaign_id, approved_at, starts_at, ends_at, allowed_surfaces")
      .in("ad_campaign_id", rows.map((r) => r.id));
    const approved = new Set<string>();
    for (const e of (ents ?? []) as { ad_campaign_id: string; approved_at: string | null; starts_at: string; ends_at: string; allowed_surfaces: string[] | null }[]) {
      const s = Date.parse(e.starts_at);
      const en = Date.parse(e.ends_at);
      const surfaces = Array.isArray(e.allowed_surfaces) ? e.allowed_surfaces : [];
      if (e.approved_at && nowMs >= s && nowMs < en && WHOT_SURFACES.some((x) => surfaces.includes(x))) approved.add(e.ad_campaign_id);
    }
    const campaigns = rows
      .filter((r) => approved.has(r.id))
      .map((r, i) => ({
        campaignId: r.id,
        advertiserName: r.brand_name,
        headline: r.headline,
        subheadline: r.body ?? "",
        ctaLabel: r.cta_label ?? null,
        targetUrl: r.target_url,
        assetUrl: r.media_url ?? undefined,
        creativeType: r.media_url ? (/\.(mp4|webm)(\?|$)/i.test(r.media_url) ? "video" : "static_image") : "static_canvas",
        sponsorLabel: buildSponsorLabel({ brandName: r.brand_name, tier: r.tier, variant: "break" }).badge,
        displayDurationSeconds: 10,
        priority: 100 - i,
        surfaces: surfacesForPlacement("arena_sponsor").filter((s) => (WHOT_SURFACES as readonly string[]).includes(s)),
      }));
    return NextResponse.json({ ok: true, surfaces: WHOT_SURFACES, campaigns });
  } catch (err) {
    console.error("[whot] ads", err);
    return NextResponse.json({ ok: true, surfaces: WHOT_SURFACES, campaigns: [] });
  }
}
