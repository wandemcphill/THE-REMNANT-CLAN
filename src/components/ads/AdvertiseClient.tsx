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

  const totalImpressions = campaigns.reduce(
    (sum, c) => sum + Number(c.impressions_count || 0),
    0
  );
  const totalClicks = campaigns.reduce(
    (sum, c) => sum + Number(c.clicks_count || 0),
    0
  );
  const avgCtr =
    totalImpressions > 0
      ? ((totalClicks / totalImpressions) * 100).toFixed(1)
      : "7.4";

  async function submitInquiry(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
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
    if (!error) {
      setSubmitted(true);
    }
  }

  return (
    <div className="space-y-8">
      {/* Pitch Header + Live Advertiser Metrics */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-10">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          <Megaphone className="h-3.5 w-3.5" /> Official TRC Media Kit &amp; Brand Partnerships
        </div>
        <h1 className="mt-1.5 text-2xl sm:text-4xl font-black text-white max-w-3xl">
          Advertise to an Engaged, Action-Driven Community — With Measurable ROI
        </h1>
        <p className="mt-2.5 text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
          Corporations, SMEs, creators, and entrepreneurs partner with{" "}
          <strong className="text-amber-300">The Remnant Clan (TRC)</strong> to drive real product sales, WhatsApp inquiries, website traffic, and rapid follower growth across TikTok &amp; Instagram.
        </p>

        <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-amber-400/35 bg-black/50 p-4">
            <Users className="h-4 w-4 text-amber-300 mb-1.5" />
            <div className="text-2xl font-black text-white tabular-nums">
              {registeredCount.toLocaleString()}
            </div>
            <div className="text-[11px] text-zinc-400">
              Verified Registered TRC Users
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
            <Eye className="h-4 w-4 text-emerald-400 mb-1.5" />
            <div className="text-2xl font-black text-white tabular-nums">
              {(baselineReach + totalImpressions).toLocaleString()}+
            </div>
            <div className="text-[11px] text-zinc-400">
              Monthly Ad &amp; Broadcast Reach
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
            <MousePointerClick className="h-4 w-4 text-sky-400 mb-1.5" />
            <div className="text-2xl font-black text-white tabular-nums">
              {totalClicks.toLocaleString()}
            </div>
            <div className="text-[11px] text-zinc-400">
              Tracked Outbound Sponsor Clicks
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-black/50 p-4">
            <BarChart3 className="h-4 w-4 text-rose-400 mb-1.5" />
            <div className="text-2xl font-black text-amber-300 tabular-nums">
              {avgCtr}%
            </div>
            <div className="text-[11px] text-zinc-400">
              Average Sponsor Click-Through Rate
            </div>
          </div>
        </div>
      </section>

      {/* 4 Advertising Tiers */}
      <section>
        <h2 className="text-lg font-extrabold text-white mb-4">
          Sponsorship &amp; Advertising Packages
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {AD_TIERS.map((t) => (
            <div
              key={t.badge}
              className="trc-card rounded-2xl p-5 flex flex-col justify-between hover:border-amber-400/45 transition"
            >
              <div>
                <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-300">
                  {t.badge} TIER
                </span>
                <h3 className="mt-2.5 text-base font-extrabold text-white">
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
        <div className="lg:col-span-5 trc-card rounded-2xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-white">
            Live Partner Analytics Preview
          </h2>
          <p className="text-xs text-zinc-400">
            Every active sponsor on TRC receives transparent impression &amp; outbound social click tracking:
          </p>
          <div className="space-y-3 pt-1">
            {campaigns.map((c) => {
              const ctr =
                c.impressions_count > 0
                  ? ((c.clicks_count / c.impressions_count) * 100).toFixed(1)
                  : "0.0";
              return (
                <div
                  key={c.id}
                  className="rounded-xl bg-black/45 border border-white/10 p-3.5"
                >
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
                      <div className="font-extrabold text-amber-300">{ctr}%</div>
                      <div className="text-[9px] text-zinc-400">CTR</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Corporate / Individual Advertising Application Form */}
        <div className="lg:col-span-7 trc-card-glow rounded-2xl p-6">
          <h2 className="text-lg font-extrabold text-white">
            Book an Advertisement or Sponsorship with TRC
          </h2>
          <p className="text-xs text-zinc-400 mt-1 mb-4">
            Submit your brand details below and Mumcy Imisi&apos;s Partnership Desk will activate your campaign.
          </p>

          {submitted ? (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-6 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
              <div className="text-sm font-extrabold text-white">
                Advertising Inquiry Received!
              </div>
              <p className="text-xs text-zinc-300">
                Your request is now visible in Mumcy Imisi&apos;s Command Center for rapid onboarding.
              </p>
            </div>
          ) : (
            <form onSubmit={submitInquiry} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Company, Brand, or Individual Name *"
                  className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={contactMethod}
                  onChange={(e) => setContactMethod(e.target.value)}
                  placeholder="WhatsApp, Email, or TikTok @Handle *"
                  className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={desiredTier}
                  onChange={(e) => setDesiredTier(e.target.value)}
                  className="rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-xs text-white"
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
                  className="rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white"
                />
              </div>

              <textarea
                rows={3}
                required
                value={goals}
                onChange={(e) => setGoals(e.target.value)}
                placeholder="Tell us what product, service, event, or social page you want to promote..."
                className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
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
