"use client";

import { useEffect } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { buildSponsorLabel, isRenderableAdCreative } from "@/lib/monetization/ad-inventory";
import type { AdCampaign } from "@/types/database";

export function SponsoredBannerCard({ campaign }: { campaign: AdCampaign }) {
  const renderable = isRenderableAdCreative(campaign);
  const label = buildSponsorLabel({
    brandName: campaign.brand_name,
    tier: campaign.tier,
  });

  useEffect(() => {
    if (!renderable) return;
    const supabase = createClient();
    supabase
      .rpc("track_ad_interaction", {
        p_campaign_id: campaign.id,
        p_event_type: "impression",
      })
      .then(() => {});
  }, [campaign.id, renderable]);

  if (!renderable) return null;

  function handleAdClick() {
    const supabase = createClient();
    // postgrest-js builders are lazy thenables — must subscribe or the RPC never sends.
    void supabase
      .rpc("track_ad_interaction", {
        p_campaign_id: campaign.id,
        p_event_type: "click",
      })
      .then(() => {});
  }

  return (
    <div className="trc-card-glow rounded-2xl overflow-hidden border border-[var(--trc-blue)]/30">
      <div className="grid grid-cols-1 md:grid-cols-12 items-center">
        {campaign.media_url && (
          <div className="md:col-span-5 h-44 md:h-full relative bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={campaign.media_url}
              alt={campaign.brand_name}
              loading="lazy"
              className="h-full w-full object-cover opacity-90"
            />
          </div>
        )}
        <div className={`${campaign.media_url ? "md:col-span-7" : "md:col-span-12"} p-4 sm:p-5`}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--trc-blue-soft)] border border-[var(--trc-blue)]/35 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--trc-blue)]">
              <Megaphone className="h-3 w-3" /> {label.badge}
            </span>
            <span className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
              {label.brand}
            </span>
          </div>

          <h3 className="text-base sm:text-lg font-extrabold text-[var(--trc-ink)] leading-snug">
            {campaign.headline}
          </h3>
          <p className="mt-1.5 text-xs text-[var(--trc-ink-soft)] leading-relaxed">
            {campaign.body}
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <a
              href={campaign.target_url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleAdClick}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              <span>{campaign.cta_label}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <span className="text-[10px] text-[var(--trc-ink-muted)] uppercase tracking-wider">
              Verified TRC Marketing Partner
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
