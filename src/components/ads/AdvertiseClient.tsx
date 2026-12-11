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
      <section className="trc-card-glow trc-fade-in rounded-3xl p-5 sm:p-10">
        <div className="trc-eyebrow inline-flex items-center gap-1.5">
          <Megaphone className="h-3.5 w-3.5" /> Official TRC Media Kit &amp; Brand Partnerships
        </div>
        <h1 className="mt-1.5 max-w-3xl font-display text-2xl font-bold text-white sm:text-4xl">
          Advertise to an Engaged, Action-Driven Community — With Measurable ROI
        </h1>
        <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-zinc-300 sm:text-sm">
          Corporations, SMEs, creators, and entrepreneurs partner with{" "}
          <strong className="text-amber-300">The Remnant Clan (TRC)</strong> to drive real product sales, WhatsApp inquiries, website traffic, and rapid follower growth across TikTok &amp; Instagram.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2">
          <div className="trc-row">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Members
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
              {registeredCount.toLocaleString()}
            </div>
          </div>
          <div className="trc-row">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" /> Reach
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
              {(baselineReach + totalImpressions).toLocaleString()}+
            </div>
          </div>
          <div className="trc-row">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <MousePointerClick className="h-3.5 w-3.5" /> Clicks
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
              {totalClicks.toLocaleString()}
            </div>
          </div>
          <div className="trc-row">
            <p className="trc-eyebrow inline-flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" /> Click-through
            </p>
            <div className="mt-1 font-display text-2xl font-bold text-amber-200 tabular-nums">
              {avgCtr !== null ? `${avgCtr}%` : "—"}
            </div>
            {avgCtr === null ? (
              <p className="mt-1 text-[11px] text-zinc-500">
                CTR appears after tracked impressions land.
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {/* 4 Advertising Tiers */}
      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-white">
          Sponsorship &amp; Advertising Packages
        </h2>
        <div>
          {AD_TIERS.map((t) => (
            <div key={t.badge} className="trc-row space-y-3">
              <div>
                <p className="trc-eyebrow">{t.badge}</p>
                <h3 className="mt-2 font-display text-base font-bold text-white">
                  {t.name}
                </h3>
                <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                  {t.desc}
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-zinc-200">
                  {t.perks.map((perk) => (
                    <li key={perk} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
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
        <div className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-white">
            Live Partner Analytics Preview
          </h2>
          <p className="text-xs text-zinc-400">
            Every active sponsor on TRC receives transparent impression &amp; outbound social click tracking:
          </p>
          <div className="space-y-3 pt-1">
            {campaigns.length === 0 ? (
              <EmptyState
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
                  <div key={c.id} className="trc-row">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{c.brand_name}</span>
                      <span className="text-[10px] font-bold uppercase text-amber-300">
                        {c.tier}
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[11px]">
                      <div className="rounded-lg bg-white/[0.03] py-1.5">
                        <div className="font-extrabold text-white">
                          {Number(c.impressions_count).toLocaleString()}
                        </div>
                        <div className="text-[9px] text-zinc-400">Views</div>
                      </div>
                      <div className="rounded-lg bg-white/[0.03] py-1.5">
                        <div className="font-extrabold text-emerald-300">
                          {Number(c.clicks_count).toLocaleString()}
                        </div>
                        <div className="text-[9px] text-zinc-400">Clicks</div>
                      </div>
                      <div className="rounded-lg bg-white/[0.03] py-1.5">
                        <div className="font-extrabold text-amber-300">
                          {ctr !== null ? `${ctr}%` : "—"}
                        </div>
                        <div className="text-[9px] text-zinc-400">CTR</div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Corporate / Individual Advertising Application Form */}
        <div className="lg:col-span-7 trc-card-glow rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">
            Book an Advertisement or Sponsorship with TRC
          </h2>
          <p className="text-xs text-zinc-400 mt-1 mb-4">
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
