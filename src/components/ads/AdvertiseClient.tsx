"use client";

import { useState } from "react";
import {
  Megaphone,
  Users,
  MousePointerClick,
  Eye,
  CheckCircle2,
  Send,
  BarChart3,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatCtrPercent } from "@/lib/monetization/ad-inventory";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import type { AdCampaign, Profile } from "@/types/database";

const AD_TIERS = [
  {
    name: "Bronze · Feed Banner",
    badge: "BRONZE",
    desc: "Native sponsored card inside the TRC Clan Feed with direct click-through to your TikTok, Instagram, or WhatsApp.",
    perks: ["Feed banner placement", "Tracked outbound clicks", "Social handle tag"],
  },
  {
    name: "Silver · Business Spotlight",
    badge: "SILVER",
    desc: "Verified Partner Page on TRC showcasing your location, products/services, promo media & feed feature.",
    perks: [
      "Permanent Partner Profile",
      "Product & price catalog",
      "2-Min promo video posts",
    ],
  },
  {
    name: "Gold · Arena Event Sponsor",
    badge: "GOLD",
    desc: "Official sponsorship of State, Church (C&S, CAC, CCC), Beauty, Football, or Akewi Box Battles + Sponsored Mission.",
    perks: [
      "Battle banner & title credit",
      "Sponsored Mission (+ Followers)",
      "LIVE Dashboard shoutout",
    ],
  },
  {
    name: "Platinum · Headline Takeover",
    badge: "PLATINUM",
    desc: "First-Page Hero placement, Sponsored Recharge Card / Cash Giveaways, Broadcast feature & priority TikTok mentions.",
    perks: [
      "Homepage Hero Banner",
      "Branded Giveaway Engine",
      "Full Impression & CTR Analytics",
    ],
  },
];

export function AdvertiseClient({
  currentUser,
  registeredCount,
  baselineReach,
  campaigns,
}: {
  currentUser: Profile | null;
  registeredCount: number;
  baselineReach: number;
  campaigns: AdCampaign[];
}) {
  const [companyName, setCompanyName] = useState("");
  const [contactMethod, setContactMethod] = useState("");
  const [desiredTier, setDesiredTier] = useState("gold");
  const [socialOrWeb, setSocialOrWeb] = useState("");
  const [goals, setGoals] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const totalImpressions = campaigns.reduce(
    (sum, c) => sum + Number(c.impressions_count || 0),
    0
  );
  const totalClicks = campaigns.reduce(
    (sum, c) => sum + Number(c.clicks_count || 0),
    0
  );
  const avgCtr = formatCtrPercent(totalImpressions, totalClicks);

  async function submitInquiry(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    const supabase = createClient();
    const { error } = await supabase.from("ad_inquiries").insert({
      submitted_by: currentUser?.id ?? null,
      company_or_name: companyName.trim(),
      contact_method: contactMethod.trim(),
      desired_tier: desiredTier,
      social_or_website: socialOrWeb.trim() || null,
      campaign_goals: goals.trim(),
    });
    setSubmitting(false);
    if (error) {
      setSubmitError(error.message);
      return;
    }
    setSubmitted(true);
  }

  return (
    <div className="space-y-8">
      {/* Pitch Header + Live Advertiser Metrics */}
      <section className="trc-sheet trc-texture-adire trc-fade-in rounded-2xl p-5 sm:p-10">
        <div className="trc-eyebrow inline-flex items-center gap-1.5">
          <Megaphone className="h-3.5 w-3.5" /> Official TRC Media Kit &amp; Brand Partnerships
        </div>
        <h1 className="trc-editorial-title mt-1.5 max-w-3xl font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-4xl">
          Advertise Across TRC Games, Live Shows &amp; Community — With Measurable ROI
        </h1>
        <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-[var(--trc-ink-muted)] sm:text-sm">
          Corporations, SMEs, creators, and entrepreneurs partner with{" "}
          <strong className="text-[#F5C542]">The Remnant Clan (TRC)</strong> to sponsor Box
          Games, Arena events, featured homepage placements, and branded giveaway drops with
          tracked impressions and clicks.
        </p>

        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--trc-border)] rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]">
          <div className="p-4">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Members
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] tabular-nums">
              {registeredCount.toLocaleString()}
            </div>
          </div>
          <div className="p-4">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" /> Reach
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] tabular-nums">
              {(baselineReach + totalImpressions).toLocaleString()}+
            </div>
          </div>
          <div className="p-4">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <MousePointerClick className="h-3.5 w-3.5" /> Clicks
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--trc-mint)] tabular-nums">
              {totalClicks.toLocaleString()}
            </div>
          </div>
          <div className="p-4">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" /> Click-through
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-[var(--trc-blue)] tabular-nums">
              {avgCtr !== null ? `${avgCtr}%` : "—"}
            </div>
            {avgCtr === null ? (
              <p className="mt-1 text-[11px] text-[var(--trc-ink-muted)]">
                CTR appears after tracked impressions land.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* 4 Advertising Tiers */}
      <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
          Sponsorship &amp; Advertising Packages
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {AD_TIERS.map((t) => (
            <div key={t.badge} className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4 space-y-3">
              <div>
                <p className="trc-eyebrow">{t.badge}</p>
                <h3 className="mt-2 font-display text-base font-bold text-[var(--trc-ink)]">
                  {t.name}
                </h3>
                <p className="mt-1.5 text-xs text-[var(--trc-ink-muted)] leading-relaxed">
                  {t.desc}
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-[var(--trc-ink)]">
                  {t.perks.map((perk) => (
                    <li key={perk} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--trc-mint)] shrink-0" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Live Sponsor Performance Proof + Inquiry Form */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
            Live Partner Analytics Preview
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Every active sponsor on TRC receives transparent impression &amp; outbound social click tracking:
          </p>
          <div className="trc-hairline-list pt-1">
            {campaigns.length === 0 ? (
              <EmptyState
                variant="inline"
                title="No live partner flights yet"
                description="When staff publish an approved campaign, real impression and click totals appear here."
              />
            ) : (
              campaigns.map((c) => {
                const ctr = formatCtrPercent(
                  Number(c.impressions_count || 0),
                  Number(c.clicks_count || 0)
                );
                return (
                  <div key={c.id} className="trc-hairline-item px-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--trc-ink)]">{c.brand_name}</span>
                      <span className="text-[10px] font-bold uppercase text-[var(--trc-blue)]">
                        {c.tier}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                        <div className="font-extrabold text-[var(--trc-ink)] tabular-nums">
                          {Number(c.impressions_count).toLocaleString()}
                        </div>
                        <div className="text-[9px] text-[var(--trc-ink-muted)]">Views</div>
                      </div>
                      <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                        <div className="font-extrabold text-[var(--trc-mint)] tabular-nums">
                          {Number(c.clicks_count).toLocaleString()}
                        </div>
                        <div className="text-[9px] text-[var(--trc-ink-muted)]">Clicks</div>
                      </div>
                      <div className="rounded-lg bg-[var(--trc-surface-elevated)] py-1.5">
                        <div className="font-extrabold text-[var(--trc-blue)] tabular-nums">
                          {ctr !== null ? `${ctr}%` : "—"}
                        </div>
                        <div className="text-[9px] text-[var(--trc-ink-muted)]">CTR</div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Corporate / Individual Advertising Application Form */}
        <div className="lg:col-span-7 trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
            Book an Advertisement or Sponsorship with TRC
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)] mt-1 mb-4">
            Submit your brand details below and Mumcy Imisi&apos;s Partnership Desk will activate your campaign.
          </p>

          {submitted ? (
            <StatusBanner
              tone="success"
              title="Advertising inquiry received"
              message="Your request is now visible in Mumcy Imisi’s Command Center for rapid onboarding."
            />
          ) : (
            <form onSubmit={submitInquiry} className="space-y-3.5">
              {submitError ? (
                <StatusBanner
                  tone="error"
                  title="Could not send inquiry"
                  message={submitError}
                />
              ) : null}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Company, Brand, or Individual Name *"
                  className="trc-field"
                />
                <input
                  type="text"
                  required
                  value={contactMethod}
                  onChange={(e) => setContactMethod(e.target.value)}
                  placeholder="WhatsApp, Email, or TikTok @Handle *"
                  className="trc-field"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={desiredTier}
                  onChange={(e) => setDesiredTier(e.target.value)}
                  className="trc-field"
                >
                  <option value="platinum">Platinum · Headline Takeover</option>
                  <option value="gold">Gold · Box Battle / Event Sponsor</option>
                  <option value="silver">Silver · Business Profile + Promo</option>
                  <option value="bronze">Bronze · Feed Banner</option>
                </select>

                <input
                  type="text"
                  value={socialOrWeb}
                  onChange={(e) => setSocialOrWeb(e.target.value)}
                  placeholder="Destination Website, TikTok, or Instagram URL"
                  className="trc-field"
                />
              </div>

              <textarea
                rows={3}
                required
                value={goals}
                onChange={(e) => setGoals(e.target.value)}
                placeholder="Tell us what product, service, event, or social page you want to promote..."
                className="trc-field w-full"
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {submitting ? "Sending..." : "Submit Advertising Proposal"}
                </span>
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
