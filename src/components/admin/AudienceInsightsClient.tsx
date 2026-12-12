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
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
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
  viewerRole?: Profile["role"] | null;
}

const AGE_BUCKETS = ["18-24", "25-34", "35-44", "45-54", "55+"] as const;

export function AudienceInsightsClient({
  rows,
  allProfiles,
  affiliateMemberships,
  totalRegistered,
  viewerRole = null,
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
  const [blastNotice, setBlastNotice] = useState<{ ok: boolean; text: string } | null>(null);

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
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        setBlastNotice({ ok: true, text: "LIVE alert queued." });
      } else if (data.reason === "test_mode") {
        setBlastNotice({
          ok: false,
          text: "LIVE alerts were not queued. Communications test mode blocked the fanout.",
        });
      } else {
        setBlastNotice({
          ok: false,
          text: data.error || data.reason || "LIVE alert was not queued.",
        });
      }
    } finally {
      setSending(false);
    }
  }

  const channelWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `🔴 *${headline}*\n\n${message}\n\n👉 ${liveUrl}`
  )}`;

  return (
    <div className="space-y-6">
      <AdminSubNav viewerRole={viewerRole} />

      <header className="trc-fade-in flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <p className="trc-eyebrow">Audience</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-[var(--trc-ink)] sm:text-4xl">
            Audience Demographics, Diaspora Assessment &amp; LIVE Campaign Engine
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--trc-ink-muted)]">
            Total TRC &amp; Affiliate network headcount, where members are based
            (UK, Canada, USA, Nigeria, Lagos &amp; States of Origin), gender/age
            split, and automated WhatsApp + Email LIVE stream dispatch.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="trc-btn-quiet cursor-pointer"
        >
          <Download className="h-4 w-4" />
          <span>Export Audience &amp; Location CSV ({rows.length})</span>
        </button>
      </header>

        {/* Automated Go-LIVE Email + WhatsApp Stream Link Sender */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="trc-eyebrow flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 animate-pulse" /> Zero-SMS
                Multi-Channel Automation
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
                Send Automated LIVE Stream URL (WhatsApp + Email + Push)
              </h2>
            </div>
            <a
              href={channelWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="trc-btn-quiet !min-h-0 shrink-0"
            >
              <span>Share to WhatsApp Channel</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <form onSubmit={handleAutomatedLiveBlast} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                  Alert Subject / Headline
                </label>
                <input
                  type="text"
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="trc-field"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                  Clickable LIVE Stream URL *
                </label>
                <input
                  type="url"
                  required
                  value={liveUrl}
                  onChange={(e) => setLiveUrl(e.target.value)}
                  className="trc-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
                Message Sent to Opted-In Followers (Includes Automatic Opt-Out
                Link)
              </label>
              <textarea
                rows={2}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="trc-field"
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

          {blastNotice ? (
            <StatusBanner
              tone={blastNotice.ok ? "success" : "error"}
              message={blastNotice.text}
            />
          ) : null}
      </section>

      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Headcount</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Network snapshot</h2>
        </div>
        <ul>
          <li className="trc-row flex items-baseline justify-between gap-3">
            <p className="inline-flex items-center gap-2 text-[var(--trc-ink-soft)]">
              <Users className="h-4 w-4 text-[var(--trc-blue)]" />
              Total TRC Accounts (Incl. Affiliates)
            </p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">
              {totalRegistered.toLocaleString()}
            </p>
          </li>
          <li className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
            <p className="inline-flex items-center gap-2 text-[var(--trc-ink-muted)]">
              <Globe2 className="h-4 w-4 text-[var(--trc-blue)]" />
              Based Abroad (UK/CA/US/EU)
            </p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-blue)]">
              {geoStats.diasporaBased}{" "}
              <span className="text-sm text-[var(--trc-blue)]">({geoStats.diasporaPct}%)</span>
            </p>
          </li>
          <li className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
            <p className="inline-flex items-center gap-2 text-[var(--trc-ink-muted)]">
              <MapPin className="h-4 w-4 text-[var(--trc-mint)]" />
              Based in Nigeria
            </p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-mint)]">
              {geoStats.nigeriaBased}{" "}
              <span className="text-sm text-[var(--trc-mint)]">({geoStats.lagosBased} Lagos)</span>
            </p>
          </li>
          <li className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
            <p className="text-[var(--trc-ink-muted)]">Female / Male</p>
            <p className="text-right">
              <span className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">
                {stats.femalePct}% / {stats.malePct}%
              </span>
              <span className="mt-0.5 block text-xs text-[var(--trc-ink-muted)]">
                {stats.female}F · {stats.male}M
              </span>
            </p>
          </li>
          <li className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
            <p className="inline-flex items-center gap-2 text-[var(--trc-ink-muted)]">
              <MessageCircle className="h-4 w-4 text-[var(--trc-mint)]" />
              Opted-In WhatsApp
            </p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-mint)]">
              {stats.optWhatsapp}
            </p>
          </li>
          <li className="trc-hairline-item flex items-baseline justify-between gap-3 px-1">
            <p className="inline-flex items-center gap-2 text-[var(--trc-ink-muted)]">
              <Mail className="h-4 w-4 text-[var(--trc-blue)]" />
              Opted-In Email
            </p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-blue)]">
              {stats.optEmail}
            </p>
          </li>
        </ul>
      </section>

      {/* Denomination of Nationalities / Where Members Are Based */}
      <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[var(--trc-ink)] flex items-center gap-2">
              <Globe2 className="h-4 w-4 text-[var(--trc-blue)]" /> Where Members Are
              Based (Country / Diaspora)
            </h2>
            <span className="text-[11px] text-[var(--trc-ink-muted)]">
              {geoStats.countries.length} countries
            </span>
          </div>

          <div className="trc-hairline-list">
            {geoStats.countries.length === 0 ? (
              <EmptyState
                variant="inline"
                title="No location data yet"
                description="Location metrics populate automatically as members complete their profiles."
              />
            ) : (
              geoStats.countries.map(([country, count]) => {
                const pct = Math.round(
                  (count / Math.max(1, geoStats.locatedTotal)) * 100
                );
                return (
                  <div key={country} className="trc-hairline-item space-y-1.5 px-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[var(--trc-ink)]">
                        {getCountryFlag(country)} {country}
                      </span>
                      <span className="font-extrabold text-[var(--trc-blue)] tabular-nums">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--trc-surface-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)]"
                        style={{ width: `${Math.max(5, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="space-y-4">
          <h2 className="font-display text-sm font-bold text-[var(--trc-ink)] flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[var(--trc-mint)]" /> Top Cities &amp;
            States of Origin
          </h2>

          <div className="space-y-2">
            <p className="trc-eyebrow">Cities / Regional Hubs</p>
            <div className="trc-chip-row">
              {geoStats.cities.map(([city, cnt]) => (
                <span
                  key={city}
                  className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-xs text-[var(--trc-ink)]"
                >
                  <strong>{city}</strong> ·{" "}
                  <span className="text-[var(--trc-blue)] font-bold">{cnt}</span>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="trc-eyebrow flex items-center gap-1">
              <Compass className="h-3 w-3 text-[var(--trc-mint)]" /> States of Origin
              Represented
            </p>
            <div className="trc-chip-row">
              {geoStats.origins.map(([orig, cnt]) => (
                <span
                  key={orig}
                  className="rounded-xl border border-[var(--trc-mint)]/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-[var(--trc-mint)]"
                >
                  {orig} · <strong>{cnt}</strong>
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="font-display text-sm font-bold text-[var(--trc-ink)]">
            Affiliate Community Rollup
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            <strong className="text-[var(--trc-ink)]">{geoStats.uniqueCommunityMembers}</strong> distinct TRC
            members subscribed across{" "}
            <strong className="text-[var(--trc-ink)]">{geoStats.affiliates.length}</strong> Affiliate Hubs (all
            counted in Total TRC Accounts).
          </p>
          <div className="trc-hairline-list pt-1">
            {geoStats.affiliates.map((a) => (
              <Link
                key={a.slug}
                href={`/affiliates/${a.slug}?tab=members`}
                className="trc-hairline-item flex items-center justify-between px-1 text-xs transition hover:text-[var(--trc-blue)]"
              >
                <span className="font-bold text-[var(--trc-ink)] truncate">{a.name}</span>
                <span className="font-extrabold text-[var(--trc-blue)] shrink-0 ml-2 tabular-nums">
                  {a.count}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[var(--trc-ink)]">
            <BarChart3 className="h-4 w-4 text-[var(--trc-blue)]" /> Audience Age Range
            Distribution
          </div>
          <div className="trc-hairline-list">
            {AGE_BUCKETS.map((bucket) => {
              const count = stats.ages[bucket] || 0;
              const pct =
                rows.length > 0 ? Math.round((count / rows.length) * 100) : 0;
              return (
                <div key={bucket} className="trc-hairline-item space-y-1.5 px-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[var(--trc-ink)]">{bucket} years</span>
                    <span className="font-extrabold text-[var(--trc-blue)] tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[var(--trc-surface-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--trc-blue)] to-[var(--trc-mint)]"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

    </div>
  );
}
