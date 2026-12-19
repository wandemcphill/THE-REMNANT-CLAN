import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Gift,
  Globe2,
  GraduationCap,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Swords,
  Tv,
  Users,
} from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import { isClanAdmin, isClanStaff, ROLE_META } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { VerificationRequestTrigger } from "@/components/auth/VerificationRequestModal";
import { formatTikTokCompact, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type { AffiliateCommunity, ClanSettings, Profile } from "@/types/database";

export const metadata = pageMetadata("/host");

export const dynamic = "force-dynamic";

interface HostCapabilityCard {
  id: string;
  title: string;
  href: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  permissionLabel: string;
  accentClass: string;
  icon: "radio" | "tv" | "swords" | "book" | "gift" | "clinic";
  summary: string;
  realCapabilities: readonly string[];
  ctaLabel: string;
  image?: string;
}

const HOST_CAPABILITIES: readonly HostCapabilityCard[] = [
  {
    id: "live-hosting",
    title: "LIVE Lounge & Moderation Desk",
    href: "/live",
    permissionLabel: "Public Watch · Clan Staff & Affiliate Hosts Moderate",
    accentClass: "border-[#FF5A36]/35 bg-[#FF5A36]/14 text-[#FFB09D]",
    icon: "radio",
    summary:
      "Companion room synced with daily 2:00 PM & 8:00 PM WAT TikTok LIVE broadcasts, real-time arena chat, pinned announcements, Follow-for-Follow trains, and interactive box sessions.",
    realCapabilities: [
      "ModeratorDesk chat pin, delete, and persisted database mutes",
      "Interactive Box Tools: Pop the Balloon, Hot-Seat Debate, Talent Showcase, King of the Box",
      "Live contestant battle voting and Follow Train moderation",
    ],
    ctaLabel: "Open LIVE Lounge",
  },
  {
    id: "tv-stage",
    title: "TV Stage Mode & Prize Wheel",
    href: "/live/stage",
    permissionLabel: "Public TV View · Official Giveaway Draws: Clan Admin Only",
    accentClass: "border-[#F5C542]/35 bg-[#F5C542]/14 text-[#FDE68A]",
    icon: "tv",
    summary:
      "Full-screen broadcast canvas with an interactive entertainment spin wheel, live Box Battle scoreboard, and host soundboard built for on-stream presentation.",
    realCapabilities: [
      "Entertainment wheel for subscribers or custom show lists (never client RNG prize authority)",
      "Official server-side giveaway winner reveal restricted strictly to Clan Admin",
      "Live battle scoreboard & soundboard synced to active events",
    ],
    ctaLabel: "Open TV Stage",
    image: "/broadcast-wheel/studio_stage.webp",
  },
  {
    id: "box-battles",
    title: "Box Games & Stage Voting",
    href: "/battles",
    permissionLabel: "Schedule & Decide: Clan Admin, Sponsor Operators & Affiliate Staff",
    accentClass: "border-[#2E6BFF]/35 bg-[#2E6BFF]/14 text-[#99BDFF]",
    icon: "swords",
    summary:
      "Run structured State, Church (C&S, CAC, CCC), Country, Beauty, Football, Akewi, and Bible Quiz box competitions with verified video entries, flyers, and live audience voting.",
    realCapabilities: [
      "Roster moderation for staff, approved sponsor operators, and affiliate hubs",
      "Server-enforced voting open/close and champion crowning rules",
      "Scoped event hosting for main TRC, company sponsors, and Affiliate Hubs",
    ],
    ctaLabel: "Open Box Games",
  },
  {
    id: "quiz-chase-studio",
    title: "CHASE & Quiz-Show Studio Hosting",
    href: "/quizzes",
    secondaryHref: "/arena",
    secondaryLabel: "Arena Stage",
    permissionLabel: "Launch Stages: Clan Staff & Affiliate Staff",
    accentClass: "border-[#2CEAA3]/35 bg-[#10B981]/16 text-[#6EE7B7]",
    icon: "book",
    summary:
      "Launch auto-generated live quiz packs from 18 knowledge fields, add custom live questions, manually score oral TikTok box guests, or launch broadcast CHASE & Quiz Game Show rooms.",
    realCapabilities: [
      "1-click Quiz Pack generator & live reveal controls on /quizzes",
      "Staff Live Arena Stage Launcher on /arena (Quiz Game Show, Drop Zone, Dice Race, Roll & Drop)",
      "Zero-leak contestant vs. spectator stages with server-authoritative scoring",
    ],
    ctaLabel: "Open Quiz Hosting",
    image: "/quiz-show/studio_backdrop.webp",
  },
  {
    id: "gift-stage",
    title: "Gift-Stage & Audience Interaction",
    href: "/stickers",
    secondaryHref: "/live",
    secondaryLabel: "See on LIVE",
    permissionLabel: "Real-Time Verified Overlays · Ordinary TRC Coins Only",
    accentClass: "border-[#A78BFA]/35 bg-[#8B5CF6]/16 text-[#DDD6FE]",
    icon: "gift",
    summary:
      "Verified real-time Gift-Stage animations run natively across LIVE broadcasts, CHASE & Arena matches, Scrabble, Checkers, Ludo 3D, Property Tycoon, WHOT, and DMs.",
    realCapabilities: [
      "Server-verified gift broadcasts emitted only after ledger RPC succeeds",
      "Transparent ledger split: 70% beneficiary / 30% platform (or 40% beneficiary / 30% host / 30% platform on hosted stages)",
      "Paired with approved Nigerian slang sticker reactions and low-data toggles",
    ],
    ctaLabel: "Explore Shop & Gifts",
  },
  {
    id: "clinic-affiliates",
    title: "Host Training Clinic & Affiliate Hubs",
    href: "/clinic",
    secondaryHref: "/affiliates",
    secondaryLabel: "Affiliate Hubs",
    permissionLabel: "Open to All Members · Affiliate Approval Required for Dedicated Hub",
    accentClass: "border-[#2CEAA3]/35 bg-[#10B981]/16 text-[#6EE7B7]",
    icon: "clinic",
    summary:
      "Book structured creator mentorship at the TikTok Creator Clinic (including GO LIVE Readiness and Box Battle Host Mastery) or apply for your own dedicated TRC Affiliate Creator Hub.",
    realCapabilities: [
      "5 Creator Clinic tracks + TikTok Academy video tutorials (/tutorials)",
      "Approved Affiliates receive a dedicated /affiliates/[slug] hub with scoped Box Games, Quizzes & Moderators",
      "1-Tap Go-Live push blasts remain strictly restricted to Clan Admin",
    ],
    ctaLabel: "Open Creator Clinic",
  },
];

function CapabilityIcon({ name }: { name: HostCapabilityCard["icon"] }) {
  switch (name) {
    case "radio":
      return <Radio className="h-4 w-4 text-[#FF8568]" />;
    case "tv":
      return <Tv className="h-4 w-4 text-[#F5C542]" />;
    case "swords":
      return <Swords className="h-4 w-4 text-[#6BA0FF]" />;
    case "book":
      return <BookOpen className="h-4 w-4 text-[#2CEAA3]" />;
    case "gift":
      return <Gift className="h-4 w-4 text-[#C4B5FD]" />;
    case "clinic":
      return <Stethoscope className="h-4 w-4 text-[#2CEAA3]" />;
  }
}

export default async function PlatformHostPage() {
  const supabase = await createClient();
  const user = await getServerAuthUser();

  const [
    { data: settingsRow },
    { data: affiliatesRaw },
    tiktokStats,
  ] = await Promise.all([
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("affiliate_communities")
      .select(
        "id, slug, owner_id, community_name, host_name, tiktok_handle, is_live_now, community_member_count, avatar_url, what_they_do"
      )
      .order("is_live_now", { ascending: false })
      .order("community_member_count", { ascending: false })
      .limit(6),
    getMumcyTikTokStats(),
  ]);

  let currentUser: Profile | null = null;
  let sponsorOperatorCount = 0;

  if (user) {
    const [{ data: me }, { count: sponsorOps }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("trc_sponsor_operators")
        .select("sponsor_id", { count: "exact", head: true })
        .eq("user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    sponsorOperatorCount = sponsorOps ?? 0;
  }

  const clan = (settingsRow as ClanSettings | null) ?? {
    founder_name: "Mumcy Imisi",
    founder_tiktok_handle: "@mumcyimisiioluwa",
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
    is_live_now: false,
    live_title: "Mumcy Imisi LIVE — Community Box Games Arena",
    live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
  };

  const affiliates = (affiliatesRaw || []) as Pick<
    AffiliateCommunity,
    | "id"
    | "slug"
    | "owner_id"
    | "community_name"
    | "host_name"
    | "tiktok_handle"
    | "is_live_now"
    | "community_member_count"
    | "avatar_url"
    | "what_they_do"
  >[];

  const myAffiliate = currentUser
    ? affiliates.find((a) => a.owner_id === currentUser!.id) ?? null
    : null;

  const isOwner = isPlatformOwnerRole(currentUser?.role);
  const isAdmin = isClanAdmin(currentUser?.role);
  const isStaff = isClanStaff(currentUser?.role);
  const roleLabel = currentUser
    ? ROLE_META[currentUser.role]?.label ?? currentUser.role
    : "Guest Visitor";

  return (
    <PageFrame width="wide">
      <div className="space-y-10">
        {/* Platform Host Hero */}
        <section className="trc-hero-mesh relative overflow-hidden rounded-3xl border border-[#FF5A36]/35 p-6 sm:p-10">
          <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#FF5A36]/20 blur-3xl" />
          <div className="relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/45 bg-[#FF5A36]/18 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[#FFB09D]">
                  <Radio className="h-3.5 w-3.5" /> TRC Platform Host
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-[#D5E0F5]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2CEAA3]" />
                  Your Status: {roleLabel}
                </span>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.06]">
                Run Live Shows, Box Games &amp; Creator Communities on TRC
              </h1>

              <p className="text-sm sm:text-base leading-relaxed text-[#C9D6EE]">
                One central destination connecting TRC&apos;s real hosting tools: LIVE
                companion moderation, full-screen TV Stage Wheel, Box Games, CHASE &amp;
                live quiz hosting, verified Gift-Stage animations, Host Clinic coaching, and
                approved Affiliate Creator Hubs.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {myAffiliate ? (
                  <Link
                    href={`/affiliates/${myAffiliate.slug}?tab=studio`}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Open My Affiliate Studio</span>
                  </Link>
                ) : null}

                {isStaff ? (
                  <Link
                    href="/live"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2E6BFF] px-5 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
                  >
                    <Radio className="h-4 w-4" />
                    <span>Open Staff LIVE Desk</span>
                  </Link>
                ) : null}

                <Link
                  href="/clinic"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-xs font-black text-[#04130D] hover:brightness-110 transition"
                >
                  <Stethoscope className="h-4 w-4" />
                  <span>Book Host Training Clinic</span>
                </Link>

                <VerificationRequestTrigger
                  currentUser={currentUser}
                  requestType="affiliate"
                  buttonLabel="Apply as Affiliate Host"
                />
              </div>
            </div>

            {/* Real Viewer Permissions Snapshot (Zero Fabricated Dashboards) */}
            <div className="lg:col-span-5 rounded-2xl border border-white/15 bg-[#070E24]/90 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-black uppercase tracking-wider text-[#F5C542]">
                  Verified Host Permissions
                </span>
                <span className="text-[11px] font-bold text-[#93A7CC]">
                  Server-Enforced Roles
                </span>
              </div>

              <ul className="space-y-2.5 text-xs text-[#D5E0F5]">
                <li className="flex items-center justify-between gap-2">
                  <span>LIVE Chat Moderation &amp; Box Tools</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                      isStaff || myAffiliate
                        ? "bg-[#10B981]/20 text-[#6EE7B7]"
                        : "bg-white/10 text-[#93A7CC]"
                    }`}
                  >
                    {isStaff || myAffiliate ? "Enabled" : "Staff / Affiliate"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Box Games Scheduling &amp; Decisions</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                      isAdmin || myAffiliate || sponsorOperatorCount > 0
                        ? "bg-[#10B981]/20 text-[#6EE7B7]"
                        : "bg-white/10 text-[#93A7CC]"
                    }`}
                  >
                    {isAdmin || myAffiliate || sponsorOperatorCount > 0
                      ? "Enabled"
                      : "Admin / Sponsor / Affiliate"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Live Quiz &amp; Arena Stage Launch</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                      isStaff || myAffiliate
                        ? "bg-[#10B981]/20 text-[#6EE7B7]"
                        : "bg-white/10 text-[#93A7CC]"
                    }`}
                  >
                    {isStaff || myAffiliate ? "Enabled" : "Staff / Affiliate"}
                  </span>
                </li>
                <li className="flex items-center justify-between gap-2">
                  <span>Official Giveaway Draws &amp; Go-Live Blasts</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                      isAdmin || isOwner
                        ? "bg-[#10B981]/20 text-[#6EE7B7]"
                        : "bg-white/10 text-[#93A7CC]"
                    }`}
                  >
                    {isAdmin || isOwner ? "Enabled" : "Clan Admin Only"}
                  </span>
                </li>
              </ul>

              {!currentUser ? (
                <Link
                  href="/auth?mode=login&next=/host"
                  className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[#2E6BFF]/45 bg-[#2E6BFF]/16 px-4 py-2 text-xs font-extrabold text-[#99BDFF] hover:bg-[#2E6BFF] hover:text-white transition"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>Sign in to check your host eligibility</span>
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        {/* 6 Real Hosting Capabilities */}
        <section className="space-y-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
              Genuine TRC Hosting Stack
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-black text-white">
              Every Live, Stage, Quiz &amp; Creator Tool in One Place
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {HOST_CAPABILITIES.map((cap) => (
              <article
                key={cap.id}
                className="trc-product-card flex flex-col overflow-hidden rounded-3xl"
              >
                {cap.image ? (
                  <div className="relative h-36 w-full overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={cap.image}
                      alt={cap.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A1229] via-[#0A1229]/30 to-transparent" />
                  </div>
                ) : null}

                <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-[#070E24]">
                        <CapabilityIcon name={cap.icon} />
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${cap.accentClass}`}
                      >
                        {cap.permissionLabel}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-black text-white">
                      {cap.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#C9D6EE]">
                      {cap.summary}
                    </p>

                    <ul className="space-y-1.5 text-xs text-[#93A7CC]">
                      {cap.realCapabilities.map((point) => (
                        <li key={point} className="flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#2CEAA3] mt-0.5" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap gap-2">
                    <Link
                      href={cap.href}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2E6BFF] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 transition"
                    >
                      <span>{cap.ctaLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    {cap.secondaryHref && cap.secondaryLabel ? (
                      <Link
                        href={cap.secondaryHref}
                        className="trc-btn-quiet !min-h-10 px-3 text-xs"
                      >
                        {cap.secondaryLabel}
                      </Link>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* How to Become an Eligible Host */}
        <section className="rounded-3xl border border-[#2CEAA3]/30 bg-[var(--trc-surface)] p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl">
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#2CEAA3]">
              Eligibility Pathways
            </p>
            <h2 className="mt-1 font-display text-2xl sm:text-3xl font-black text-white">
              How to Become an Eligible TRC Host
            </h2>
            <p className="mt-1.5 text-sm text-[var(--trc-ink-muted)]">
              Hosting permissions on TRC are earned and verified — never self-assigned.
              Follow one of these three supported paths:
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-[#081026] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#2CEAA3]/15 text-xs font-black text-[#2CEAA3]">
                  01
                </span>
                <h3 className="font-display text-base font-black text-white">
                  Complete Creator Clinic &amp; Academy
                </h3>
                <p className="text-xs leading-relaxed text-[#93A7CC]">
                  Book a GO LIVE Readiness or Box Battle Host Mastery coaching session on{" "}
                  <strong className="text-white">/clinic</strong> and study the practical
                  guides on <strong className="text-white">/tutorials</strong>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/clinic" className="trc-btn-quiet text-xs">
                  <Stethoscope className="h-3.5 w-3.5 text-[#2CEAA3]" /> Creator Clinic
                </Link>
                <Link href="/tutorials" className="trc-btn-quiet text-xs">
                  <GraduationCap className="h-3.5 w-3.5 text-[#F5C542]" /> Tutorials
                </Link>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081026] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#2E6BFF]/20 text-xs font-black text-[#99BDFF]">
                  02
                </span>
                <h3 className="font-display text-base font-black text-white">
                  Apply for an Affiliate Creator Hub
                </h3>
                <p className="text-xs leading-relaxed text-[#93A7CC]">
                  Submit your Affiliate Host verification request. Once approved by platform
                  leadership, you receive a shareable <strong className="text-white">/affiliates/[slug]</strong>{" "}
                  studio with your own Box Games, Quizzes, Follow Trains, and moderators.
                </p>
              </div>
              <div>
                <VerificationRequestTrigger
                  currentUser={currentUser}
                  requestType="affiliate"
                  buttonLabel="Submit Affiliate Application"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#081026] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F5C542]/18 text-xs font-black text-[#F5C542]">
                  03
                </span>
                <h3 className="font-display text-base font-black text-white">
                  Host Branded Events as a Sponsor
                </h3>
                <p className="text-xs leading-relaxed text-[#93A7CC]">
                  Approved company sponsors with authorised operators can schedule and decide
                  branded Box Games and contribute transparently to raffle prize pools.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/advertise" className="trc-btn-quiet text-xs">
                  Apply to Sponsor →
                </Link>
                <Link href="/partners" className="trc-btn-quiet text-xs">
                  View Partners
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Official Flagship Host + Active Affiliate Hubs */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#6BA0FF]">
                Active Hosts on TRC
              </p>
              <h2 className="mt-1 font-display text-2xl font-black text-white">
                Flagship Stage &amp; Affiliate Creator Network
              </h2>
            </div>
            <Link
              href="/affiliates"
              className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6BA0FF] hover:underline"
            >
              <span>Browse All Affiliate Hubs</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5 rounded-3xl border border-[#FF5A36]/35 bg-[#0B142E] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A36]/18 px-3 py-1 text-[10px] font-black uppercase text-[#FFB09D]">
                  <Radio className="h-3 w-3" /> Official Flagship Host
                </span>
                <h3 className="font-display text-xl font-black text-white">
                  {clan.founder_name}
                </h3>
                <p className="text-xs text-[#93A7CC]">
                  {clan.founder_tiktok_handle} ·{" "}
                  {formatTikTokCompact(tiktokStats.followerCount)} TikTok followers · Daily
                  2:00 PM &amp; 8:00 PM WAT
                </p>
                <p className="text-xs leading-relaxed text-[#D5E0F5]">
                  {clan.live_title}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/live"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#FF5A36] px-4 py-2 text-xs font-extrabold text-white"
                >
                  Open Live Room
                </Link>
                <a
                  href={clan.founder_tiktok_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trc-btn-quiet !min-h-10 text-xs"
                >
                  TikTok <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {affiliates.length === 0 ? (
                <div className="sm:col-span-2 rounded-3xl border border-white/10 bg-[#0B142E] p-6 flex flex-col justify-center gap-2">
                  <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#6BA0FF]">
                    <Globe2 className="h-4 w-4" /> Affiliate Creator Hubs
                  </div>
                  <p className="text-sm font-bold text-white">
                    Approved Affiliate Creator Hubs appear here as hosts go live.
                  </p>
                  <p className="text-xs text-[#93A7CC]">
                    Apply above or explore <Link href="/affiliates" className="underline text-[#6BA0FF]">/affiliates</Link> to learn more.
                  </p>
                </div>
              ) : (
                affiliates.slice(0, 4).map((aff) => (
                  <Link
                    key={aff.id}
                    href={`/affiliates/${aff.slug}`}
                    className="rounded-2xl border border-white/10 bg-[#0B142E] p-4 hover:border-[#2E6BFF]/55 transition flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-sm font-black text-white truncate">
                          {aff.community_name}
                        </span>
                        {aff.is_live_now ? (
                          <span className="rounded-full bg-[#FF5A36] px-2 py-0.5 text-[9px] font-black uppercase text-white">
                            LIVE
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs font-semibold text-[#6BA0FF] truncate">
                        Host: {aff.host_name}
                      </p>
                      {aff.what_they_do ? (
                        <p className="text-xs text-[#93A7CC] line-clamp-2">
                          {aff.what_they_do}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#93A7CC] pt-2 border-t border-white/10">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users className="h-3 w-3" />{" "}
                        {Number(aff.community_member_count || 0).toLocaleString()}
                      </span>
                      <span className="font-bold text-[#6BA0FF]">Open Hub →</span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
