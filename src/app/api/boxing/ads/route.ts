import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  buildSponsorLabel,
  isRenderableAdCreative,
  type AdCreativeCandidate,
} from "@/lib/monetization/ad-inventory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BOXING_SURFACES = [
  "boxing_ring_led",
  "boxing_arena_billboard",
  "boxing_arena_tv",
  "boxing_entrance_screen",
  "boxing_break_screen",
] as const;

export async function GET() {
  const db = createServiceRoleClient();
  if (!db) {
    return NextResponse.json({ ok: true, surfaces: BOXING_SURFACES, campaigns: [] });
  }
  const nowMs = Date.now();
  try {
    const { data, error } = await db
      .from("ad_campaigns")
      .select("id, brand_name, headline, body, target_url, cta_label, media_url, placement, tier, is_active")
      .eq("placement", "arena_sponsor")
      .eq("is_active", true)
      .limit(24);
    if (error) throw error;
    const rows = ((data ?? []) as unknown as AdCreativeCandidate[]).filter(isRenderableAdCreative);
    if (rows.length === 0) {
      return NextResponse.json({ ok: true, surfaces: BOXING_SURFACES, campaigns: [] });
    }
    const { data: ents } = await db
      .from("trc_sponsorship_entitlements")
      .select("ad_campaign_id, approved_at, starts_at, ends_at, allowed_surfaces")
      .in("ad_campaign_id", rows.map((r) => r.id));

    const surfaceMap = new Map<string, string[]>();
    for (const e of (ents ?? []) as Array<{
      ad_campaign_id: string;
      approved_at: string | null;
      starts_at: string;
      ends_at: string;
      allowed_surfaces: string[] | null;
    }>) {
      const s = Date.parse(e.starts_at);
      const en = Date.parse(e.ends_at);
      const allowed = Array.isArray(e.allowed_surfaces) ? e.allowed_surfaces : [];
      const matching = BOXING_SURFACES.filter((x) => allowed.includes(x));
      if (e.approved_at && nowMs >= s && nowMs < en && matching.length > 0) {
        surfaceMap.set(e.ad_campaign_id, matching);
      }
    }

    const campaigns = rows
      .filter((r) => surfaceMap.has(r.id))
      .map((r, idx) => ({
        campaignId: r.id,
        advertiserName: r.brand_name,
        headline: r.headline,
        subheadline: r.body ?? "",
        targetUrl: r.target_url,
        assetUrl: r.media_url ?? undefined,
        creativeType: r.media_url
          ? /\.(mp4|webm)(\?|$)/i.test(r.media_url)
            ? "video"
            : "static_image"
          : "static_canvas",
        sponsorLabel: buildSponsorLabel({ brandName: r.brand_name, tier: r.tier, variant: "break" }).badge,
        displayDurationSeconds: 12,
        priority: 100 - idx,
        surfaces: surfaceMap.get(r.id)!,
      }));

    return NextResponse.json({ ok: true, surfaces: BOXING_SURFACES, campaigns });
  } catch {
    return NextResponse.json({ ok: true, surfaces: BOXING_SURFACES, campaigns: [] });
  }
}
