"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Download,
  Send,
  Mail,
  MessageCircle,
  ArrowLeft,
  Radio,
  ExternalLink,
  BarChart3,
} from "lucide-react";
import type { MemberAudienceCrm, Profile } from "@/types/database";

interface CrmWithProfile extends MemberAudienceCrm {
  member?: Pick<Profile, "username" | "display_name" | "city" | "country">;
}

interface AudienceInsightsClientProps {
  rows: CrmWithProfile[];
  totalRegistered: number;
}

const AGE_BUCKETS = ["18-24", "25-34", "35-44", "45-54", "55+"] as const;

export function AudienceInsightsClient({
  rows,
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
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [headers.join(","), ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TRC-Audience-Campaign-CRM-${new Date().toISOString().slice(0, 10)}.csv`;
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
      {/* Header */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-300 hover:underline mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Command Center
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Audience Demographics &amp; Automated LIVE Campaign Engine
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-300 max-w-2xl">
            Gender split, age-range breakdown, opted-in WhatsApp &amp; Email contacts (zero SMS fees), CSV export for future campaigns, and 1-click LIVE stream URL dispatch.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs cursor-pointer"
        >
          <Download className="h-4 w-4" />
          <span>Export Opted-In CSV ({rows.length})</span>
        </button>
      </section>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="trc-card rounded-2xl p-4">
          <Users className="h-4 w-4 text-amber-300" />
          <div className="mt-2 text-2xl font-black text-white tabular-nums">
            {totalRegistered.toLocaleString()}
          </div>
          <div className="text-[11px] text-zinc-400">Total TRC Accounts</div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <div className="text-[11px] font-bold text-rose-300">Female Members</div>
          <div className="mt-1 text-2xl font-black text-white tabular-nums">
            {stats.female}{" "}
            <span className="text-xs text-rose-300">({stats.femalePct}%)</span>
          </div>
          <div className="text-[11px] text-zinc-400">Gender Breakdown</div>
        </div>
        <div className="trc-card rounded-2xl p-4">
          <div className="text-[11px] font-bold text-sky-300">Male Members</div>
          <div className="mt-1 text-2xl font-black text-white tabular-nums">
            {stats.male}{" "}
            <span className="text-xs text-sky-300">({stats.malePct}%)</span>
          </div>
          <div className="text-[11px] text-zinc-400">Gender Breakdown</div>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Age Range Distribution */}
        <section className="lg:col-span-5 trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-black text-white">
            <BarChart3 className="h-4 w-4 text-amber-300" /> Audience Age Range Distribution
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
                <Radio className="h-3.5 w-3.5 animate-pulse" /> Zero-SMS Multi-Channel Automation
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
                Message Sent to Opted-In Followers (Includes Automatic Opt-Out Link)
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
                ✓ Web Push Blasted Live · {blastResult.emailEligibleCount} Emails Prepared ({blastResult.emailMode === "live_resend_api" ? `${blastResult.emailsDispatched} sent via Resend` : "Queue ready — add RESEND_API_KEY in .env.local for instant inbox delivery"}) · {blastResult.whatsappEligibleCount} Direct WhatsApp Links Ready:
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
