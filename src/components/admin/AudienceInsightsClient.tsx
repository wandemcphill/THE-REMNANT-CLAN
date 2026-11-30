"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Compass,
  Download,
  ExternalLink,
  Globe2,
  Mail,
  MapPin,
  MessageCircle,
  Radio,
  Send,
  Users,
} from "lucide-react";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import type { MemberAudienceCrm, Profile } from "@/types/database";
import { getCountryFlag, normalizeCountryLabel } from "@/lib/geography";

interface CrmWithProfile extends MemberAudienceCrm {
  member?: Pick<
    Profile,
    "username" | "display_name" | "city" | "country" | "state_of_origin"
  >;
}

interface AudienceInsightsClientProps {
  rows: CrmWithProfile[];
  allProfiles: Pick<
    Profile,
    | "id"
    | "username"
    | "display_name"
    | "city"
    | "country"
    | "state_of_origin"
    | "role"
  >[];
  affiliateMemberships: {
    affiliate_id: string;
    user_id: string;
    affiliate: { id: string; slug: string; community_name: string } | null;
  }[];
  totalRegistered: number;
}

const AGE_BUCKETS = ["18-24", "25-34", "35-44", "45-54", "55+"] as const;

export function AudienceInsightsClient({
  rows,
  allProfiles,
  affiliateMemberships,
  totalRegistered,
}: AudienceInsightsClientProps) {
  const [headline, setHeadline] = useState(
    "MUMCY IMISI IS LIVE NOW — TAP TO JOIN THE STREAM!"
  );
  const [message, setMessage] = useState(
    "We are LIVE right now on @mumcyimisiioluwa for State & Church Box Battles, Bible Quiz & Giveaways! Click the URL below to join immediately:"
  );
  const [liveUrl, setLiveUrl] = useState(
    "https://www.tiktok.com/@mumcyimisiioluwa/live"
  );
  const [sending, setSending] = useState(false);
  const [blastResult, setBlastResult] = useState<{
    emailEligibleCount: number;
    emailsDispatched: number;
    emailMode: string;
    whatsappEligibleCount: number;
    whatsappDirectLinks: { phone: string | null; waUrl: string }[];
  } | null>(null);

  const stats = useMemo(() => {
    let male = 0;
    let female = 0;
    let optEmail = 0;
    let optWhatsapp = 0;
    const ages: Record<string, number> = {
      "18-24": 0,
      "25-34": 0,
      "35-44": 0,
      "45-54": 0,
      "55+": 0,
    };

    for (const r of rows) {
      if (r.gender === "male") male += 1;
      if (r.gender === "female") female += 1;
      if (r.opt_in_email && r.email) optEmail += 1;
      if (r.opt_in_whatsapp && r.whatsapp_phone) optWhatsapp += 1;
      if (r.age_range && ages[r.age_range] !== undefined) {
        ages[r.age_range] += 1;
      }
    }

    const genderKnown = Math.max(1, male + female);
    return {
      male,
      female,
      malePct: Math.round((male / genderKnown) * 100),
      femalePct: Math.round((female / genderKnown) * 100),
      optEmail,
      optWhatsapp,
      ages,
    };
  }, [rows]);

  // Global Nationality, Diaspora & Regional Assessment Metrics across ALL platform accounts
  const geoStats = useMemo(() => {
    const byCountry = new Map<string, number>();
    const byCity = new Map<string, number>();
    const byOrigin = new Map<string, number>();
    let nigeriaBased = 0;
    let diasporaBased = 0;
    let lagosBased = 0;

    for (const p of allProfiles) {
      const normCountry = normalizeCountryLabel(p.country);
      if (normCountry !== "Unspecified") {
        byCountry.set(normCountry, (byCountry.get(normCountry) || 0) + 1);
        if (normCountry === "Nigeria") {
          nigeriaBased += 1;
        } else {
          diasporaBased += 1;
        }
      }

      if (p.city && p.city.trim()) {
        const cityClean = p.city.trim();
        const label =
          normCountry !== "Unspecified"
            ? `${cityClean}, ${normCountry}`
            : cityClean;
        byCity.set(label, (byCity.get(label) || 0) + 1);
        if (cityClean.toLowerCase().includes("lagos")) {
          lagosBased += 1;
        }
      }

      if (p.state_of_origin && p.state_of_origin.trim()) {
        const orig = p.state_of_origin.trim();
        byOrigin.set(orig, (byOrigin.get(orig) || 0) + 1);
      }
    }

    const uniqueCommunityMembers = new Set(
      affiliateMemberships.map((m) => m.user_id)
    ).size;

    const byAffiliate = new Map<
      string,
      { slug: string; name: string; count: number }
    >();
    for (const m of affiliateMemberships) {
      if (!m.affiliate) continue;
      const cur = byAffiliate.get(m.affiliate.id) || {
        slug: m.affiliate.slug,
        name: m.affiliate.community_name,
        count: 0,
      };
      cur.count += 1;
      byAffiliate.set(m.affiliate.id, cur);
    }

    const locatedTotal = Math.max(1, nigeriaBased + diasporaBased);

    return {
      countries: [...byCountry.entries()].sort((a, b) => b[1] - a[1]),
      cities: [...byCity.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      origins: [...byOrigin.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      affiliates: [...byAffiliate.values()].sort((a, b) => b.count - a.count),
      nigeriaBased,
      diasporaBased,
      diasporaPct: Math.round((diasporaBased / locatedTotal) * 100),
      lagosBased,
      uniqueCommunityMembers,
      locatedTotal,
    };
  }, [allProfiles, affiliateMemberships]);

  function handleExportCsv() {
    const headers = [
      "username",
      "display_name",
      "gender",
      "age_range",
      "whatsapp_phone",
      "opt_in_whatsapp",
      "email",
      "opt_in_email",
      "city",
      "country",
      "state_of_origin",
    ];
    const lines = rows.map((r) =>
      [
        r.member?.username || "",
        r.member?.display_name || "",
        r.gender || "",
        r.age_range || "",
        r.whatsapp_phone || "",
        String(r.opt_in_whatsapp),
        r.email || "",
        String(r.opt_in_email),
        r.member?.city || "",
        r.member?.country || "",
        r.member?.state_of_origin || "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TRC-Audience-Diaspora-CRM-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAutomatedLiveBlast(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      const res = await fetch("/api/automation/go-live-blast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ headline, message, liveUrl }),
      });
      const data = await res.json();
      if (data.ok) {
        setBlastResult(data);
      }
    } finally {
      setSending(false);
    }
  }

  const channelWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `🔴 *${headline}*\n\n${message}\n\n👉 ${liveUrl}`
  )}`;

  return (
    <div className="space-y-7">
      <AdminSubNav />

      {/* Header */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Audience Demographics, Diaspora Assessment &amp; LIVE Campaign Engine
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-300 max-w-2xl">
            Total TRC &amp; Affiliate network headcount, where members are based
            (UK, Canada, USA, Nigeria, Lagos &amp; States of Origin), gender/age
            split, and automated WhatsApp + Email LIVE stream dispatch.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs cursor-pointer"
        >
          <Download className="h-4 w-4" />
          <span>Export Audience &amp; Location CSV ({rows.length})</span>
        </button>
      </section>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        <div className="trc-card rounded-2xl p-4">
          <Users className="h-4 w-4 text-amber-300" />
          <div className="mt-2 text-2xl font-black text-white tabular-nums">
            {totalRegistered.toLocaleString()}
          </div>
          <div className="text-[11px] text-zinc-400">
            Total TRC Accounts (Incl. Affiliates)
          </div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <Globe2 className="h-4 w-4 text-indigo-300" />
          <div className="mt-2 text-2xl font-black text-indigo-200 tabular-nums">
            {geoStats.diasporaBased}{" "}
            <span className="text-xs text-indigo-300">
              ({geoStats.diasporaPct}%)
            </span>
          </div>
          <div className="text-[11px] text-zinc-400">
            Based Abroad (UK/CA/US/EU)
          </div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <MapPin className="h-4 w-4 text-emerald-400" />
          <div className="mt-2 text-2xl font-black text-emerald-200 tabular-nums">
            {geoStats.nigeriaBased}{" "}
            <span className="text-xs text-emerald-300">
              ({geoStats.lagosBased} Lagos)
            </span>
          </div>
          <div className="text-[11px] text-zinc-400">Based in Nigeria</div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <div className="text-[11px] font-bold text-rose-300">
            Female / Male
          </div>
          <div className="mt-1 text-xl font-black text-white tabular-nums">
            {stats.femalePct}% / {stats.malePct}%
          </div>
          <div className="text-[11px] text-zinc-400">
            {stats.female}F · {stats.male}M
          </div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <MessageCircle className="h-4 w-4 text-emerald-400" />
          <div className="mt-2 text-2xl font-black text-emerald-300 tabular-nums">
            {stats.optWhatsapp}
          </div>
          <div className="text-[11px] text-zinc-400">Opted-In WhatsApp</div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <Mail className="h-4 w-4 text-amber-300" />
          <div className="mt-2 text-2xl font-black text-amber-300 tabular-nums">
            {stats.optEmail}
          </div>
          <div className="text-[11px] text-zinc-400">Opted-In Email</div>
        </div>
      </section>

      {/* Denomination of Nationalities / Where Members Are Based */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-amber-300" /> Where Members Are
              Based (Country / Diaspora)
            </h2>
            <span className="text-[11px] text-zinc-400">
              {geoStats.countries.length} countries
            </span>
          </div>

          <div className="space-y-3">
            {geoStats.countries.length === 0 ? (
              <p className="text-xs text-zinc-400">
                Location metrics populate automatically as members complete
                their profiles.
              </p>
            ) : (
              geoStats.countries.map(([country, count]) => {
                const pct = Math.round(
                  (count / Math.max(1, geoStats.locatedTotal)) * 100
                );
                return (
                  <div key={country} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">
                        {getCountryFlag(country)} {country}
                      </span>
                      <span className="font-extrabold text-amber-300 tabular-nums">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-black/60 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-amber-300 to-emerald-400"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-4 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-black text-white flex items-center gap-2">
            <MapPin className="h-4 w-4 text-emerald-400" /> Top Cities &amp;
            States of Origin
          </h2>

          <div className="space-y-2">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
              Cities / Regional Hubs (Lagos, London, Toronto...)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {geoStats.cities.map(([city, cnt]) => (
                <span
                  key={city}
                  className="rounded-xl border border-white/10 bg-black/45 px-2.5 py-1 text-xs text-zinc-200"
                >
                  <strong>{city}</strong> ·{" "}
                  <span className="text-amber-300 font-bold">{cnt}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400 flex items-center gap-1">
              <Compass className="h-3 w-3 text-emerald-400" /> States of Origin
              Represented
            </div>
            <div className="flex flex-wrap gap-1.5">
              {geoStats.origins.map(([orig, cnt]) => (
                <span
                  key={orig}
                  className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-100"
                >
                  {orig} · <strong>{cnt}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 trc-card rounded-3xl p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-black text-white">
            Affiliate Community Rollup
          </h2>
          <p className="text-xs text-zinc-400">
            <strong>{geoStats.uniqueCommunityMembers}</strong> distinct TRC
            members subscribed across{" "}
            <strong>{geoStats.affiliates.length}</strong> Affiliate Hubs (all
            counted in Total TRC Accounts).
          </p>
          <div className="space-y-2 pt-1">
            {geoStats.affiliates.map((a) => (
              <Link
                key={a.slug}
                href={`/affiliates/${a.slug}?tab=members`}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-black/45 hover:border-amber-400/40 px-3 py-2 text-xs transition"
              >
                <span className="font-bold text-white truncate">{a.name}</span>
                <span className="font-extrabold text-amber-300 shrink-0 ml-2">
                  {a.count}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Age Range Distribution */}
        <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <BarChart3 className="h-4 w-4 text-amber-300" /> Audience Age Range
            Distribution
          </div>
          <div className="space-y-3">
            {AGE_BUCKETS.map((bucket) => {
              const count = stats.ages[bucket] || 0;
              const pct =
                rows.length > 0 ? Math.round((count / rows.length) * 100) : 0;
              return (
                <div key={bucket} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">{bucket} years</span>
                    <span className="font-extrabold text-amber-300 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-black/60 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Automated Go-LIVE Email + WhatsApp Stream Link Sender */}
        <section className="lg:col-span-7 trc-card-glow rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 animate-pulse" /> Zero-SMS
                Multi-Channel Automation
              </span>
              <h2 className="text-lg font-black text-white">
                Send Automated LIVE Stream URL (WhatsApp + Email + Push)
              </h2>
            </div>
            <a
              href={channelWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-200"
            >
              <span>Share to WhatsApp Channel</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <form onSubmit={handleAutomatedLiveBlast} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Alert Subject / Headline
                </label>
                <input
                  type="text"
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                  Clickable LIVE Stream URL *
                </label>
                <input
                  type="url"
                  required
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
                Message Sent to Opted-In Followers (Includes Automatic Opt-Out
                Link)
              </label>
              <textarea
                rows={2}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-black cursor-pointer disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>
                {sending
                  ? "Dispatching Push, Email & WhatsApp Queue..."
                  : `Blast LIVE Stream URL to ${stats.optWhatsapp} WhatsApp + ${stats.optEmail} Email Followers`}
              </span>
            </button>
          </form>

          {blastResult && (
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 space-y-2.5 text-xs">
              <div className="font-extrabold text-emerald-300">
                ✓ Web Push Blasted Live · {blastResult.emailEligibleCount}{" "}
                Emails Prepared (
                {blastResult.emailMode === "live_resend_api"
                  ? `${blastResult.emailsDispatched} sent via Resend`
                  : "Queue ready — add RESEND_API_KEY in .env.local for instant inbox delivery"}
                ) · {blastResult.whatsappEligibleCount} Direct WhatsApp Links
                Ready:
              </div>
              {blastResult.whatsappDirectLinks.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {blastResult.whatsappDirectLinks.map((w, idx) => (
                    <a
                      key={idx}
                      href={w.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-black/50 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/20"
                    >
                      <span>Ping {w.phone} on WhatsApp</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
