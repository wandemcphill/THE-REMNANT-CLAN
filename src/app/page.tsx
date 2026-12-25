import Link from "next/link";
import { Suspense } from "react";
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Coins,
  Compass,
  Crown,
  ExternalLink,
  Gamepad2,
  Gift,
  HeartHandshake,
  Landmark,
  Megaphone,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Swords,
  Ticket,
  Tv,
  Users,
  Wallet,
} from "lucide-react";
import { PageFrame } from "@/components/layout/PageChrome";
import { GameArtworkPlate } from "@/components/games/GameArtworkPlate";
import { FeaturedGamesRail } from "@/components/games/FeaturedGamesRail";
import { LivePlayersBadge } from "@/components/games/LiveGamePresence";
import { ConnectionsStoryPreview } from "@/components/connections/ConnectionsStoryPreview";
import { QuizExperienceStickerCover } from "@/components/quizzes/QuizExperienceStickerCover";
import { AjoAdvertPreview, RaffleWinsAdvertPreview } from "@/components/home/FeaturedFinanceAdverts";
import { DynamicAdStage } from "@/components/ads/DynamicAdStage";
import { ActiveGiveawaysSpotlight, type HomeSponsoredGiveaway } from "@/components/giveaways/ActiveGiveawaysSpotlight";
import { createClient, getServerAuthUserId } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { pageMetadata } from "@/lib/seo";
import { formatTikTokCompact, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import { formatTrcCoin } from "@/lib/finance/money";
import { listApprovedMarketplaceTraders } from "@/lib/finance/marketplace-offers";
import { filterMemberRaffleDraws } from "@/lib/finance/raffle-listing";
import { isAjoLiveFinancialsEnvEnabled } from "@/lib/ajo/config";
import { selectStageAds } from "@/lib/monetization/ad-inventory";
import {
  isOfficialPlatformHost,
  selectPublicHomePeople,
  type PublicHomeProfile,
} from "@/lib/public-home";
import { isFillerMedia } from "@/lib/presentation";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import {
  ACCENT_STYLES,
  TRC_GAMES_CATALOG,
  TRC_QUIZ_EXPERIENCES,
} from "@/lib/products/catalog";
import type {
  AdCampaign,
  AffiliateCommunity,
  ClanSettings,
  Giveaway,
} from "@/types/database";

export const metadata = pageMetadata("/");

const FEATURED_GAME_IDS = [
  "boxing",
  "japa",
  "danfo",
  "whot",
  "property-tycoon",
  "checkers",
] as const;

const WEEKDAYS = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

type PublicRaffleRow = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null;
  draw_at: string | null;
  seed_commit: string | null;
  seed_reveal: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  sponsorship_pool?: number | string | null;
  config_frozen: boolean;
  audience_scope?: "all" | "subscribers_only" | null;
};

type HomeGiveaway = Pick<
  Giveaway,
  "id" | "title" | "prize_summary" | "giveaway_type" | "status" | "entries_count" | "winner_count" | "ends_at"
>;

export default async function HomePage() {
  const userId = await getServerAuthUserId();
  const homeFeaturedGames = FEATURED_GAME_IDS
    .map((id) => TRC_GAMES_CATALOG.find((game) => game?.id === id))
    .filter((game): game is NonNullable<typeof game> =>
      Boolean(game && ACCENT_STYLES[game.accent])
    );

  return (
    <PageFrame width="wide">
      <div className="space-y-12 sm:space-y-16">
        {!userId ? (
          <section
            aria-labelledby="homepage-new-member-heading"
            className="relative isolate overflow-hidden rounded-3xl border border-[#2E6BFF]/40 bg-gradient-to-br from-[#101B3C] via-[#10162E] to-[#080E23] p-5 shadow-[0_20px_55px_-34px_rgba(46,107,255,0.6)] sm:p-7"
          >
            <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#2E6BFF]/15 blur-3xl" />
            <div className="relative grid gap-5 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#91B8FF]">
                  New to The Remnant Clan?
                </p>
                <h2 id="homepage-new-member-heading" className="font-display text-2xl font-black leading-tight text-white sm:text-3xl">
                  Join TRC for free.
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-[#D5E0F5]">
                  Create your account with just a username and password. No email or phone number. Play, meet the community and save your progress; you can complete your profile later.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row lg:min-w-[15rem] lg:flex-col">
                <Link
                  href="/auth?mode=register"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#2E6BFF] px-5 py-3 text-sm font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(46,107,255,0.85)] transition hover:brightness-110"
                >
                  Create free account <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/auth?mode=login"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-bold text-[#D5E0F5] transition hover:bg-white/10"
                >
                  Already a member? Sign in
                </Link>
              </div>
            </div>
            <div className="relative mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 pt-3 text-[10px] font-bold text-[#B9C9E8]">
              <span>1. Choose a username</span>
              <span>2. Create a password</span>
              <span>3. Add profile details later</span>
            </div>
          </section>
        ) : null}
        <FeaturedGamesRail games={homeFeaturedGames} />
        <section
          aria-labelledby="homepage-trc-quiz-arena-heading"
          className="relative isolate overflow-hidden rounded-3xl border border-[#F5C542]/35 bg-gradient-to-br from-[#211A0B] via-[#17152B] to-[#080E23] shadow-[0_22px_60px_-34px_rgba(245,197,66,0.45)]"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="relative min-h-[230px] overflow-hidden lg:col-span-5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg"
                alt="TRC Quiz Arena host on the studio game-show stage"
                className="absolute inset-0 h-full w-full object-cover object-center"
                fetchPriority="high"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#080D1C] via-[#080D1C]/20 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-[#080D1C]/10 lg:to-[#17152B]" />
              <div className="absolute bottom-4 left-4 flex flex-wrap gap-2">
                <span className="rounded-full border border-[#F5C542]/50 bg-[#17120A]/85 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-[#FDE68A]">TRC Originals</span>
                <span className="rounded-full border border-white/20 bg-black/55 px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-white">3 game-show modes</span>
              </div>
            </div>
            <div className="space-y-5 p-6 sm:p-8 lg:col-span-7 lg:p-9">
              <div className="space-y-2">
                <p className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#F5C542]">
                  <Brain className="h-4 w-4" /> Step into the spotlight
                </p>
                <h2 id="homepage-trc-quiz-arena-heading" className="font-display text-2xl font-black leading-tight text-white sm:text-3xl">
                  TRC Quiz Arena <span className="text-[#F5C542]">Game Show</span>
                </h2>
                <p className="max-w-2xl text-sm leading-relaxed text-[#D5E0F5]">
                  Take the host&apos;s stage, trust your knowledge and choose your risk. Jump into a quick round as a guest, then sign in to save your results and compete in multiplayer elimination tournaments.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <p className="text-xs font-extrabold text-[#FDE68A]">Speed Challenge</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Race the clock, answer fast and build your score.</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <p className="text-xs font-extrabold text-[#FDE68A]">Risk &amp; Reward</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Choose your risk and decide when to play it safe.</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                  <p className="text-xs font-extrabold text-[#FDE68A]">Elada Ladder</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Climb through the ladder and keep your run alive.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/quizzes/trc-quiz-arena" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#F5C542] px-5 py-2.5 text-xs font-black text-[#090D19] transition hover:brightness-110">
                  Enter TRC Quiz Arena <ArrowRight className="h-4 w-4" />
                </Link>
                <LivePlayersBadge activityId="trc-quiz-arena" compact />
                <span className="text-[11px] font-semibold text-[#AEBBD3]">Guest quick play · Sign in for history &amp; tournaments</span>
              </div>
            </div>
          </div>
        </section>
        <section
          aria-labelledby="homepage-ielts-prep-quiz-heading"
          className="relative isolate overflow-hidden rounded-3xl border border-violet-300/30 bg-gradient-to-br from-[#171236] via-[#101A3A] to-[#071024] shadow-[0_22px_60px_-34px_rgba(167,139,250,0.4)]"
        >
          <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 lg:grid-cols-12 lg:items-center lg:p-9">
            <div className="space-y-3 lg:col-span-7">
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-violet-300">
                English learning meets the TRC game-show stage
              </p>
              <h2 id="homepage-ielts-prep-quiz-heading" className="font-display text-2xl font-black leading-tight text-white sm:text-3xl">
                IELTS Prep Quiz
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-[#D5E0F5]">
                Build confidence for IELTS and everyday communication with thousands of original English practice questions. Train your listening, reading, writing and speaking, strengthen grammar and vocabulary, and learn from every answer.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {["Listening", "Reading", "Writing", "Speaking", "Grammar", "Vocabulary", "Pronunciation"].map((skill) => (
                  <span key={skill} className="rounded-full border border-violet-200/20 bg-violet-300/10 px-3 py-1.5 text-[11px] font-bold text-violet-100">
                    {skill}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link href="/quizzes/ielts-prep-quiz" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-300 px-5 py-2.5 text-xs font-black text-[#100C29] transition hover:brightness-110">
                  Start IELTS Prep Quiz <ArrowRight className="h-4 w-4" />
                </Link>
                <LivePlayersBadge activityId="practice-studio" compact />
                <span className="text-[11px] font-semibold text-[#AEBBD3]">Three Arena modes · Computer opponents · Tournaments · Spectators</span>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                <p className="text-xs font-extrabold text-violet-100">Speed Challenge</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Think quickly, answer accurately and protect your score.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                <p className="text-xs font-extrabold text-violet-100">Risk &amp; Reward</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Wrong answers carry consequences, so choose when to risk your progress.</p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
                <p className="text-xs font-extrabold text-violet-100">Elada Ladder</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#B8C5DD]">Climb the English ladder against computer challengers and keep your run alive.</p>
              </div>
            </div>
          </div>
        </section>
        <Suspense fallback={<GiveawaysSpotlightFallback />}>
          <HomeGiveawaysSection userId={userId} />
        </Suspense>
      </div>
    </PageFrame>
  );
}

function GiveawaysSpotlightFallback() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading open raffles and giveaways"
      className="min-h-[172px] rounded-3xl border border-[#FF5A36]/25 bg-gradient-to-br from-[#171226] to-[#0C142B] p-6"
    >
      <div className="h-3 w-32 animate-pulse rounded bg-white/10" />
      <div className="mt-4 h-7 w-64 max-w-full animate-pulse rounded-lg bg-white/10" />
      <div className="mt-3 h-3 w-full max-w-xl animate-pulse rounded bg-white/10" />
      <div className="mt-2 h-3 w-3/4 max-w-lg animate-pulse rounded bg-white/10" />
    </div>
  );
}

function HomePageContentFallback() {
  return (
    <div
      aria-busy="true"
      className="min-h-[240px] rounded-3xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-6 text-sm text-[var(--trc-ink-muted)]"
    >
      Loading the rest of TRC…
    </div>
  );
}

async function HomeGiveawaysSection({ userId }: { userId: string | null }) {
  const supabase = await createClient();
  const [standardGiveaways, sponsoredGiveaways] = await Promise.all([
    Promise.resolve(
      supabase
        .from("giveaways")
        .select("id, title, prize_summary, giveaway_type, status, entries_count, winner_count, ends_at")
        .eq("status", "active")
        .order("ends_at", { ascending: true })
        .limit(3)
        .abortSignal(AbortSignal.timeout(1800))
    )
      .then(({ data }) => (data ?? []) as HomeGiveaway[])
      .catch(() => [] as HomeGiveaway[]),
    Promise.resolve(
      (supabase as any)
        .from("trc_sponsored_giveaway_public")
        .select("id, slug, title, sponsor_name, prize_pool, winner_count, status, draw_at, entries_count, is_anonymous")
        .in("status", ["open", "drawing"])
        .order("draw_at", { ascending: true, nullsFirst: false })
        .limit(3)
        .abortSignal(AbortSignal.timeout(1800))
    )
      .then(({ data }) => (data ?? []) as HomeSponsoredGiveaway[])
      .catch(() => [] as HomeSponsoredGiveaway[]),
  ]);

  return (
    <>
      <ActiveGiveawaysSpotlight
        standardGiveaways={standardGiveaways}
        sponsoredGiveaways={sponsoredGiveaways}
        isAuthenticated={Boolean(userId)}
      />
      <Suspense fallback={<HomePageContentFallback />}>
        <HomePageContent giveaways={standardGiveaways} userId={userId} />
      </Suspense>
    </>
  );
}

async function HomePageContent({
  giveaways,
  userId,
}: {
  giveaways: HomeGiveaway[];
  userId: string | null;
}) {
  const supabase = await createClient();
  const serviceSupabase = createServiceRoleClient();
  const ajoSettingsPromise = serviceSupabase
    ? serviceSupabase
        .from("trc_ajo_settings")
        .select("enabled, live_financials_enabled")
        .eq("id", 1)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [
    { data: settingsRow },
    { count: registeredMemberCount },
    { data: publicProfiles },
    { data: rawRaffleDraws },
    { count: activeOffersCount },
    approvedTraders,
    { data: ajoSettingsRow },
    { count: publicAjoRoomCount },
    { count: publishedStickerPacksCount },
    { data: adCampaigns },
    { data: affiliatesRows },
    tiktokStats,
  ] = await Promise.all([
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase
      .from("profiles")
      .select(
        "id, username, display_name, tiktok_handle, role, avatar_url, bio, top_gifter_rank, gifter_coins_manual"
      )
      .in("role", ["mumcy_imisi", "chief_moderator", "moderator", "gifter"])
      .order("created_at", { ascending: true }),
    supabase
      .from("trc_raffle_draws")
      .select(
        "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, gross_pool, prize_pool, sponsorship_pool, config_frozen, audience_scope"
      )
      .not("draw_at", "is", null)
      .not("sales_close_at", "is", null)
      .order("draw_at", { ascending: true })
      .limit(6),
    supabase
      .from("trc_trader_offers")
      .select("id", { count: "exact", head: true })
      .eq("status", "active"),
    listApprovedMarketplaceTraders(supabase).catch(() => []),
    ajoSettingsPromise,
    supabase
      .from("trc_ajo_rooms")
      .select("id", { count: "exact", head: true })
      .in("status", ["recruiting", "ready", "active"]),
    supabase
      .from("trc_sticker_packs")
      .select("id", { count: "exact", head: true })
      .eq("status", "published"),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("is_active", true)
      .in("placement", ["homepage_hero", "top_banner"])
      .order("impressions_count", { ascending: false })
      .limit(6),
    supabase
      .from("affiliate_communities")
      .select("id, slug, community_name, host_name, is_live_now, community_member_count")
      .order("is_live_now", { ascending: false })
      .order("community_member_count", { ascending: false })
      .limit(4),
    getMumcyTikTokStats(),
  ]);

  const clan: ClanSettings = (settingsRow as ClanSettings | null) ?? {
    id: "trc",
    clan_name: "The Remnant Clan",
    short_code: "TRC",
    founder_name: "Mumcy Imisi",
    founder_tiktok_handle: "@mumcyimisiioluwa",
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
    is_live_now: false,
    live_title: "Mumcy Imisi LIVE — Community Box Games Arena",
    live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
    baseline_community_reach: 64200,
    updated_at: new Date().toISOString(),
  };

  const visibleRaffleDraws = filterMemberRaffleDraws(
    ((rawRaffleDraws as PublicRaffleRow[] | null) ?? []),
    { heldTicketDrawIds: new Set(), now: new Date() }
  ).slice(0, 3);


  const ajoLiveEnabled =
    isAjoLiveFinancialsEnvEnabled() &&
    Boolean(
      (ajoSettingsRow as { live_financials_enabled?: boolean } | null)
        ?.live_financials_enabled
    );

  const stageCampaigns = selectStageAds(
    ((adCampaigns || []) as AdCampaign[])
  ) as AdCampaign[];

  const people = selectPublicHomePeople(
    ((publicProfiles || []) as PublicHomeProfile[])
  );
  const hostProfile =
    people.host ??
    ((publicProfiles || []) as PublicHomeProfile[]).find((p) =>
      isOfficialPlatformHost(p)
    ) ??
    null;
  const hostAvatar =
    hostProfile?.avatar_url ||
    (tiktokStats.avatarUrl && !isFillerMedia(tiktokStats.avatarUrl)
      ? tiktokStats.avatarUrl
      : null);

  // Defensive filtering protects public SSR from malformed/partially deployed
  // catalogue rows. Never dereference .accent before validating the row.
  const quizExperiences = TRC_QUIZ_EXPERIENCES.filter(
    (item) => Boolean(item && ACCENT_STYLES[item.accent])
  );
  const affiliates = (affiliatesRows || []) as Pick<
    AffiliateCommunity,
    | "id"
    | "slug"
    | "community_name"
    | "host_name"
    | "is_live_now"
    | "community_member_count"
  >[];

  return (
    <div className="space-y-12 sm:space-y-16">


        {/* ================================================================
            SECTION 1: PRODUCT HERO & PRIMARY CALLS TO ACTION
           ================================================================ */}
        <section className="trc-hero-mesh relative overflow-hidden rounded-3xl border border-[var(--trc-border-strong)] p-6 sm:p-10 lg:p-12 shadow-2xl">
          <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[#2E6BFF]/22 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-[#FF5A36]/18 blur-3xl" />

          <div className="relative z-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E6BFF]/45 bg-[#2E6BFF]/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#99BDFF]">
                  <Sparkles className="h-3.5 w-3.5" />
                  TRC Gaming & Community Platform
                </span>
                {clan.is_live_now ? (
                  <Link
                    href="/live"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/50 bg-[#FF5A36]/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-[#FFB09D] hover:bg-[#FF5A36]/30 transition"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#FF5A36] animate-pulse" />
                    LIVE Now
                  </Link>
                ) : null}
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-black tracking-tight text-white leading-[1.03]">
                PLAY.{" "}
                <span className="text-[#5C8EFF]">COMPETE.</span>{" "}
                <span className="text-[#FF7857]">CONNECT.</span>{" "}
                <span className="text-[#2CEAA3]">BUILD.</span>
              </h1>

              <p className="max-w-2xl text-sm sm:text-base lg:text-lg leading-relaxed text-[#C9D6EE]">
                Play a game, join a live show, connect with the clan, or manage your TRC Coins.
                Start with the area you need. Specialist features are grouped under Explore More.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/games"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#2E6BFF] px-6 py-3 text-sm font-extrabold text-white shadow-[0_14px_30px_-10px_rgba(46,107,255,0.85)] hover:brightness-110 transition"
                >
                  <Gamepad2 className="h-4 w-4" />
                  <span>Explore Games</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#discover-trc"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface)]/90 px-5 py-3 text-sm font-extrabold text-white hover:border-[#2CEAA3] hover:bg-[var(--trc-surface-2)] transition"
                >
                  <Compass className="h-4 w-4 text-[#2CEAA3]" />
                  <span>Discover TRC</span>
                </a>
                {userId ? (
                  <Link
                    href="/dashboard"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-bold text-[#D5E0F5] hover:bg-white/10 transition"
                  >
                    My Dashboard
                  </Link>
                ) : (
                  <Link
                    href="/auth?mode=register"
                    className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#F5C542]/45 bg-[#F5C542]/14 px-5 py-3 text-sm font-extrabold text-[#FDE68A] hover:bg-[#F5C542]/24 transition"
                  >
                    Create Free Account
                  </Link>
                )}
              </div>

              {/* Verified Real Platform Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                <div className="rounded-2xl border border-white/10 bg-[#070E24]/75 px-3.5 py-2.5">
                  <p className="font-mono text-lg sm:text-xl font-black text-[#6BA0FF] tabular-nums">
                    {TRC_GAMES_CATALOG.length}
                  </p>
                  <p className="text-[11px] font-semibold text-[#93A7CC]">
                    Playable Games
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#070E24]/75 px-3.5 py-2.5">
                  <p className="font-mono text-lg sm:text-xl font-black text-[#FF8568] tabular-nums">
                    {QUIZ_PACK_CATALOG.length} Fields
                  </p>
                  <p className="text-[11px] font-semibold text-[#93A7CC]">
                    {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString()} Quiz Qs
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#070E24]/75 px-3.5 py-2.5">
                  <p className="font-mono text-lg sm:text-xl font-black text-[#2CEAA3] tabular-nums">
                    4
                  </p>
                  <p className="text-[11px] font-semibold text-[#93A7CC]">
                    Main Ways to Start
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#070E24]/75 px-3.5 py-2.5">
                  <p className="font-mono text-lg sm:text-xl font-black text-[#F5C542] tabular-nums">
                    {registeredMemberCount != null
                      ? registeredMemberCount.toLocaleString()
                      : formatTikTokCompact(tiktokStats.followerCount)}
                  </p>
                  <p className="text-[11px] font-semibold text-[#93A7CC]">
                    {registeredMemberCount != null
                      ? "Registered Members"
                      : "Community Reach"}
                  </p>
                </div>
              </div>
            </div>

            {/* Right: Visual Product Showcase Mosaic (Real TRC Art & Previews) */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <Link
                href="/games"
                className="group relative col-span-2 overflow-hidden rounded-2xl border border-[#2E6BFF]/40 bg-[#0A132C] transition hover:border-[#2E6BFF]"
              >
                <GameArtworkPlate gameId="ludo" compact />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060B1A] via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                  <div>
                    <span className="inline-block rounded-full bg-[#2E6BFF] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                      Games Hub
                    </span>
                    <p className="mt-1 font-display text-base font-bold text-white">
                      Ludo 3D, WHOT, Tycoon &amp; 6 More
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-[#99BDFF] group-hover:translate-x-1 transition" />
                </div>
              </Link>

              <Link
                href="/quizzes"
                className="group relative overflow-hidden rounded-2xl border border-[#FF5A36]/35 bg-[#0A132C] h-36 transition hover:border-[#FF5A36]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/quiz-show/studio_backdrop.webp"
                  alt="TRC Quiz Studio Stage"
                  className="h-full w-full object-cover opacity-80 group-hover:scale-105 transition duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060B1A] via-[#060B1A]/35 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#FF8568]">
                    Quiz &amp; CHASE
                  </span>
                  <p className="font-display text-sm font-bold text-white leading-tight">
                    Free 18-Field Practice
                  </p>
                </div>
              </Link>

              <Link
                href="/live"
                className="group relative overflow-hidden rounded-2xl border border-[#2CEAA3]/35 bg-[#0A132C] h-36 transition hover:border-[#2CEAA3]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/broadcast-wheel/studio_stage.webp"
                  alt="TRC Live Broadcast Studio Stage"
                  className="h-full w-full object-cover opacity-80 group-hover:scale-105 transition duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#060B1A] via-[#060B1A]/35 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#2CEAA3]">
                    LIVE Shows
                  </span>
                  <p className="font-display text-sm font-bold text-white leading-tight">
                    Join a LIVE show
                  </p>
                </div>
              </Link>
            </div>
          </div>

          {/* Four next steps, not a ten-product menu on the homepage. */}
          <div
            id="discover-trc"
            className="relative z-10 mt-8 border-t border-white/10 pt-6"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#93A7CC]">
                  Choose your next step
                </p>
                <p className="mt-1 text-xs text-[#93A7CC]">
                  The five main areas stay simple; specialist tools live in Explore More.
                </p>
              </div>
              <a
                href="#explore-more"
                className="text-xs font-extrabold text-[#99BDFF] hover:underline"
              >
                Explore more features
              </a>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Link href="/games" className="group rounded-2xl border border-[#2E6BFF]/35 bg-[#081026]/85 p-3 transition hover:border-[#2E6BFF] hover:bg-[#101C3E]">
                <Gamepad2 className="h-5 w-5 text-[#6BA0FF]" />
                <span className="mt-2 block text-sm font-extrabold text-white">Play</span>
                <span className="mt-0.5 block text-[11px] text-[#93A7CC]">Games &amp; competition</span>
              </Link>
              <Link href="/live" className="group rounded-2xl border border-[#FF5A36]/35 bg-[#081026]/85 p-3 transition hover:border-[#FF5A36] hover:bg-[#101C3E]">
                <Radio className="h-5 w-5 text-[#FF8568]" />
                <span className="mt-2 block text-sm font-extrabold text-white">LIVE</span>
                <span className="mt-0.5 block text-[11px] text-[#93A7CC]">Shows &amp; participation</span>
              </Link>
              <Link href="/community" className="group rounded-2xl border border-[#2CEAA3]/35 bg-[#081026]/85 p-3 transition hover:border-[#2CEAA3] hover:bg-[#101C3E]">
                <Users className="h-5 w-5 text-[#2CEAA3]" />
                <span className="mt-2 block text-sm font-extrabold text-white">Community</span>
                <span className="mt-0.5 block text-[11px] text-[#93A7CC]">People &amp; connection</span>
              </Link>
              <Link href={userId ? "/wallet" : "/marketplace/buy"} className="group rounded-2xl border border-[#F5C542]/35 bg-[#081026]/85 p-3 transition hover:border-[#F5C542] hover:bg-[#101C3E]">
                <Wallet className="h-5 w-5 text-[#F5C542]" />
                <span className="mt-2 block text-sm font-extrabold text-white">Wallet</span>
                <span className="mt-0.5 block text-[11px] text-[#93A7CC]">Coins &amp; savings</span>
              </Link>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-[var(--trc-border)] bg-[var(--trc-surface)]/90 p-5 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#6BA0FF]">
                Game library
              </p>
              <h2 className="font-display text-lg font-black text-white">
                Looking for a different game?
              </h2>
              <p className="text-sm text-[var(--trc-ink-muted)]">
                Browse all {TRC_GAMES_CATALOG.length} games, compare modes and check device requirements in the Play hub.
              </p>
            </div>
            <Link
              href="/games"
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2E6BFF] px-4 py-2.5 text-xs font-extrabold text-white transition hover:brightness-110"
            >
              Browse all games <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        <section className="relative overflow-hidden rounded-3xl border border-[#A78BFA]/35 bg-gradient-to-br from-[#1B1439] via-[#101630] to-[#080E23] p-5 sm:p-7 lg:p-8">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#8B5CF6]/16 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-[#2E6BFF]/12 blur-3xl" />
          <div className="relative z-10 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-center">
            <div className="space-y-4 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/45 bg-[#8B5CF6]/15 px-3 py-1 text-[10px] font-black uppercase tracking-[0.17em] text-[#DDD6FE]">
                  <HeartHandshake className="h-3.5 w-3.5" /> TRC Connections
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#F5C542]/40 bg-[#F5C542]/12 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">
                  18+ · Privacy-first
                </span>
              </div>
              <div className="space-y-2">
                <h2 className="font-display text-3xl font-black leading-[1.05] tracking-tight text-white sm:text-4xl">
                  More than finding love.
                  <span className="block text-[#C4B5FD]">Find your people.</span>
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-[#D5E0F5] sm:text-base">
                  Connections is where adult members can build friendships, discover activities and events,
                  make thoughtful introductions, explore relationships on their own terms, and plan for
                  marriage with optional family support.
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5" aria-label="Connections features">
                {["Friends", "Events", "Requests", "Introductions", "Love", "Nikah", "Blueprint"].map((item) => (
                  <span key={item} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[10px] font-bold text-[#E8E2FF]">
                    {item}
                  </span>
                ))}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/15 p-3">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#C4B5FD]" />
                  <span className="text-xs leading-relaxed text-[#D5E0F5]">Meet friends and make plans around shared interests.</span>
                </div>
                <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/15 p-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2CEAA3]" />
                  <span className="text-xs leading-relaxed text-[#D5E0F5]">Consent-led introductions and visibility you control.</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  href="/connections"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_12px_28px_-12px_rgba(139,92,246,0.9)] transition hover:brightness-110"
                >
                  Explore Connections <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link href="/connections/events" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2.5 text-xs font-bold text-[#E8E2FF] transition hover:bg-white/10">
                  Browse events
                </Link>
              </div>
              <p className="max-w-xl text-[10px] leading-relaxed text-[#AFA8C9]">
                Participation is for adults 18+. Public previews show only listings chosen for public discovery;
                private profiles stay private. Exact event venues are shared only after approval.
              </p>
            </div>
            <div className="lg:col-span-6">
              <ConnectionsStoryPreview />
            </div>
          </div>
        </section>

        <details id="explore-more" className="overflow-hidden rounded-3xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface)]/70">
          <summary className="flex cursor-pointer list-none flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <span>
              <span className="block text-[11px] font-black uppercase tracking-[0.18em] text-[#6BA0FF]">Specialist destinations</span>
              <span className="mt-1 block font-display text-xl font-black text-white">Explore more from TRC</span>
              <span className="mt-1 block text-xs text-[var(--trc-ink-muted)]">
                Raffles, Ajo, quizzes, Connections, coin trading, creator tools, gifts and community programmes.
              </span>
            </span>
            <span className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-[var(--trc-border)] bg-[var(--trc-bg)] px-4 text-xs font-extrabold text-[#99BDFF]">
              Open feature directory
            </span>
          </summary>
          <div className="space-y-12 border-t border-[var(--trc-border)] p-5 sm:p-8">
        {/* ================================================================
            SECTION 4: RAFFLE & PRIZES
           ================================================================ */}
        <section className="rounded-3xl border border-[#FF5A36]/30 bg-gradient-to-br from-[#1D1227] via-[#121633] to-[#080E23] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
                <Ticket className="h-3.5 w-3.5" /> Raffle &amp; Prizes · 18+
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-black text-white">
                Weekday TRC Coin Raffle Draws
              </h2>
              <p className="mt-1.5 text-sm text-[#D5E0F5]">
                Paid weekday TRC Coin draws with published pre-draw cryptographic seed
                commitments, clear ticket caps (max 10 per draw), and Ordinary or Promotional
                TRC Coin balance rules.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/raffle"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_10px_24px_-8px_rgba(255,90,54,0.8)] hover:brightness-110 transition"
              >
                <span>Open Weekly Raffle</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/giveaways" className="trc-btn-quiet text-xs">
                Separate: Free Giveaways
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {visibleRaffleDraws.length > 0 ? (
                visibleRaffleDraws.map((draw) => (
                  <Link
                    key={draw.id}
                    href="/raffle"
                    className="rounded-2xl border border-white/12 bg-[#080F25]/90 p-4 hover:border-[#FF5A36]/60 transition flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#FF8568]">
                          {WEEKDAYS[draw.weekday] || "Weekday"} Draw
                        </span>
                        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase text-zinc-200">
                          {draw.status}
                        </span>
                      </div>
                      <p className="mt-2 font-mono text-xl font-black text-[#F5C542] tabular-nums">
                        {formatTrcCoin(Number(draw.prize_pool || 0))}
                      </p>
                      <p className="text-[11px] text-[#93A7CC]">
                        Ticket: {formatTrcCoin(Number(draw.ticket_price || 0))} ·{" "}
                        {draw.winner_count} winner{draw.winner_count === 1 ? "" : "s"}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-[#FF8568]">
                      View draw rules &amp; seed →
                    </span>
                  </Link>
                ))
              ) : (
                <div className="sm:col-span-3 rounded-2xl border border-white/10 bg-[#080F25]/90 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-black uppercase tracking-wider text-[#FF8568]">
                      Commit-Reveal Verified Draws
                    </p>
                    <p className="text-sm font-bold text-white">
                      Inspect upcoming weekday draw schedules, prize splits, and settled winners.
                    </p>
                    <p className="text-xs text-[#93A7CC]">
                      18+ attestation required to purchase tickets. Ordinary and Promotional TRC
                      Coins are supported according to published draw rules.
                    </p>
                  </div>
                  <Link href="/raffle" className="trc-btn-quiet shrink-0 text-xs">
                    See Raffle Board →
                  </Link>
                </div>
              )}
            </div>

            {/* Explicitly Separated Community Giveaways Callout */}
            <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#080F25]/90 p-5 flex flex-col justify-between gap-3">
              <RaffleWinsAdvertPreview />
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#2CEAA3]">
                  <Gift className="h-3.5 w-3.5" /> Separate Product · /giveaways
                </span>
                <h3 className="font-display text-base font-bold text-white">
                  Recharge Card PINs &amp; Lucky Draws
                </h3>
                <p className="text-xs leading-relaxed text-[#93A7CC]">
                  {giveaways.length > 0
                    ? `${giveaways.length} active community drop${giveaways.length === 1 ? "" : "s"} open now (e.g. ${giveaways[0].title}).`
                    : "Airtime PIN drops, loyalty-ticket lucky draws, and subscriber appreciation grants — strictly separate from paid TRC Coin raffles."}
                </p>
              </div>
              <Link
                href="/giveaways"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#2CEAA3] hover:underline"
              >
                <span>Open Giveaways Board</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 5: AJO / ISUSU
           ================================================================ */}
        <section className="rounded-3xl border border-[#2CEAA3]/30 bg-gradient-to-br from-[#07211F] via-[#0B1830] to-[#060B1A] p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2CEAA3]/40 bg-[#10B981]/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#6EE7B7]">
                  <Landmark className="h-3.5 w-3.5" /> Native Rotational Savings
                </span>
                {!ajoLiveEnabled ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C542]/45 bg-[#F5C542]/15 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">
                    Preview &amp; Readiness Mode · Real Value Off
                  </span>
                ) : null}
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                TRC Ajo / Isusu Savings Circles
              </h2>
              <p className="text-sm leading-relaxed text-[#C9D6EE]">
                Structured group rotational savings built natively for TRC: precommitted
                verifiable payout schedules, Ajo Flex payout sharing, Rescue Seat continuity
                protections, trust scores, and Didit identity verification.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="rounded-2xl border border-white/10 bg-[#071124]/85 p-3.5">
                  <p className="text-xs font-extrabold text-[#2CEAA3]">
                    Precommitted Rotation
                  </p>
                  <p className="mt-1 text-[11px] text-[#93A7CC]">
                    Transparent payout order hashes and clear contribution schedules.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#071124]/85 p-3.5">
                  <p className="text-xs font-extrabold text-[#F5C542]">
                    Ajo Flex &amp; Rescue Seat
                  </p>
                  <p className="mt-1 text-[11px] text-[#93A7CC]">
                    Structured seat swaps, co-sharing, and audited rescue seat transfers.
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#071124]/85 p-3.5">
                  <p className="text-xs font-extrabold text-[#6BA0FF]">
                    Compliance-First Gate
                  </p>
                  <p className="mt-1 text-[11px] text-[#93A7CC]">
                    Explore rooms &amp; plan calculator publicly while live coin execution stays
                    off pending approval.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/ajo"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-xs font-black text-[#04130D] shadow-[0_10px_24px_-8px_rgba(16,185,129,0.75)] hover:brightness-110 transition"
                >
                  <span>Explore Ajo / Isusu</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {publicAjoRoomCount != null && publicAjoRoomCount > 0 ? (
                  <span className="text-xs font-semibold text-[#6EE7B7]">
                    {publicAjoRoomCount} public circle{publicAjoRoomCount === 1 ? "" : "s"} visible in preview
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[#93A7CC]">
                    Compare weekly, bi-weekly &amp; monthly plans free
                  </span>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-[#2CEAA3]/25 bg-[#070D19] p-5 space-y-4">
              <AjoAdvertPreview liveFinancialsEnabled={ajoLiveEnabled} />
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-black uppercase tracking-wider text-[#F5C542]">
                  Circle Safeguards
                </span>
                <span className="rounded-full bg-[#10B981]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#6EE7B7]">
                  RLS &amp; Ledger Audited
                </span>
              </div>
              <ul className="space-y-2.5 text-xs text-[#D5E0F5]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2CEAA3] mt-0.5" />
                  <span>Public preview &amp; interactive plan calculator open before sign-in.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2CEAA3] mt-0.5" />
                  <span>Green Ajo Stars &amp; non-financial trust summaries protect circle integrity.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#F5C542] mt-0.5" />
                  <span>
                    Real-value coin holds &amp; payouts remain disabled (preview readiness mode) until final financial sign-off.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 6: QUIZ (LIVE COMPANION, 18-FIELD STUDIO, CHASE & ARENA)
           ================================================================ */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
                <Brain className="h-3.5 w-3.5" /> Quiz &amp; Trivia Competitions
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-black text-white">
                Practice Free, Play Live, or Chase the Hot Seat
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-[var(--trc-ink-muted)]">
                {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString()} addressable questions across{" "}
                {QUIZ_PACK_CATALOG.length} knowledge fields — from Bible Scripture and Naija
                Culture to STEM, Law, Business, and Sports.
              </p>
            </div>
            <Link
              href="/quizzes"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
            >
              <span>Open Quiz Hub</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {quizExperiences.map((item) => {
              const style = ACCENT_STYLES[item.accent];
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  className="trc-product-card group relative overflow-hidden rounded-3xl flex flex-col justify-between"
                >
                  <QuizExperienceStickerCover experience={item} />

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <span
                        className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${style.badge}`}
                      >
                        {item.badge}
                      </span>
                      <h3 className="font-display text-lg font-black text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[var(--trc-ink-soft)]">
                        {item.description}
                      </p>
                      <div className="space-y-1.5 border-t border-white/10 pt-2">
                        <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[#99BDFF]">What you can do</p>
                        <ul className="space-y-1">
                          {item.highlights.map((highlight) => (
                            <li key={highlight} className="flex items-start gap-2 text-[10px] leading-relaxed text-[#D5E0F5]">
                              <span aria-hidden="true" className="mt-0.5 text-[#2CEAA3]">✦</span>
                              <span>{highlight}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs">
                      <span className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
                        {item.accessLabel}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-extrabold ${style.text}`}>
                        {item.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* ================================================================
            SECTION 8: BUY & SELL COIN
           ================================================================ */}
        <section className="rounded-3xl border border-[#F5C542]/35 bg-gradient-to-br from-[#231B0B] via-[#131932] to-[#060B1A] p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C542]/45 bg-[#F5C542]/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#FDE68A]">
                <Coins className="h-3.5 w-3.5" /> TRC Coin P2P Marketplace
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Buy &amp; Sell Coin With KYC-Verified Traders
              </h2>
              <p className="text-sm leading-relaxed text-[#D5E0F5]">
                TRC operates a trader-powered P2P marketplace protected by ledger escrow.
                Buy TRC Coins from manually KYC-approved merchants, or sell eligible
                Withdrawable Prize TRC with bilateral confirmation and dispute protection.
              </p>

              <div className="flex flex-wrap gap-3 pt-1">
                <Link
                  href="/marketplace/buy"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#F5C542] px-5 py-2.5 text-xs font-black text-[#070D1F] shadow-[0_10px_24px_-8px_rgba(245,197,66,0.75)] hover:brightness-105 transition"
                >
                  <span>Buy Coins</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link href="/marketplace/sell" className="trc-btn-quiet text-xs">
                  Sell Withdrawable Prize TRC
                </Link>
                <Link href="/marketplace/orders" className="trc-btn-quiet text-xs">
                  My Escrow Orders
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-[#080F24]/90 p-4">
                <p className="font-mono text-2xl font-black text-[#F5C542] tabular-nums">
                  {activeOffersCount ?? 0}
                </p>
                <p className="mt-0.5 text-xs font-bold text-white">Live Trader Offers</p>
                <p className="mt-1 text-[11px] text-[#93A7CC]">
                  Browse rates &amp; payment rails publicly before signing in.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#080F24]/90 p-4">
                <p className="font-mono text-2xl font-black text-[#2CEAA3] tabular-nums">
                  {approvedTraders.length}
                </p>
                <p className="mt-0.5 text-xs font-bold text-white">Verified Merchants</p>
                <p className="mt-1 text-[11px] text-[#93A7CC]">
                  KYC-approved traders locked by platform ledger escrow.
                </p>
              </div>
              <Link
                href="/traders/apply"
                className="col-span-2 flex items-center justify-between rounded-2xl border border-[#F5C542]/30 bg-[#F5C542]/10 px-4 py-3 text-xs font-extrabold text-[#FDE68A] hover:bg-[#F5C542]/18 transition"
              >
                <span className="inline-flex items-center gap-2">
                  <Wallet className="h-4 w-4" />
                  Apply as a Verified TRC Coin Trader (KYC)
                </span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 9: PLATFORM HOST
           ================================================================ */}
        <section className="rounded-3xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface)] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="relative min-h-[220px] lg:col-span-5 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/broadcast-wheel/studio_stage.webp"
                alt="TRC Live Broadcast & Host Studio"
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#0C152E] via-[#0C152E]/50 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5 space-y-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A36] px-2.5 py-0.5 text-[10px] font-black uppercase text-white">
                  <Tv className="h-3 w-3" /> Real Broadcast Tooling
                </span>
                <p className="font-display text-lg font-black text-white">
                  TV Stage, Box Battles, Quizzes &amp; Gift Overlays
                </p>
              </div>
            </div>

            <div className="p-6 sm:p-8 lg:col-span-7 space-y-4">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
                <Radio className="h-3.5 w-3.5" /> Platform Host &amp; Creator Studio
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Host Live Shows, Box Games &amp; Affiliate Communities
              </h2>
              <p className="text-sm leading-relaxed text-[var(--trc-ink-soft)]">
                Explore TRC&apos;s genuine hosting stack: LIVE chat &amp; moderation desks,
                interactive Box Tools, full-screen TV Stage wheel &amp; scoreboard, CHASE &amp;
                live quiz hosting, verified Gift-Stage overlays, 1-on-1 TikTok Creator Clinic
                training, and approved Affiliate Creator Hubs.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <Link href="/live" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#FF5A36] transition">
                  LIVE Lounge
                </Link>
                <Link href="/live/stage" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#FF5A36] transition">
                  TV Stage Mode
                </Link>
                <Link href="/battles" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#FF5A36] transition">
                  Box Battles
                </Link>
                <Link href="/clinic" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#2CEAA3] transition">
                  Host Clinic
                </Link>
                <Link href="/affiliates" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#2E6BFF] transition">
                  Affiliate Hubs ({affiliates.length})
                </Link>
                <Link href="/tutorials" className="rounded-xl border border-white/10 bg-[#081026] px-3 py-2.5 font-bold text-white hover:border-[#F5C542] transition">
                  Host Academy
                </Link>
              </div>

              <div className="pt-1">
                <Link
                  href="/host"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF5A36] px-5 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
                >
                  <span>Open Platform Host Hub</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            SECTION 10: SHOP (STICKERS & VIRTUAL GIFTS)
           ================================================================ */}
        <section className="rounded-3xl border border-[#A78BFA]/30 bg-[var(--trc-surface)] p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#C4B5FD]">
                <ShoppingBag className="h-3.5 w-3.5" /> TRC Digital Shop
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl font-black text-white">
                Nigerian Slang Sticker Packs &amp; Stage Gifts
              </h2>
              <p className="mt-1.5 text-sm text-[var(--trc-ink-muted)]">
                Unlock permanent TRC slang sticker packs (including free starter packs and
                animated reactions) and send real-time animated gifts in LIVE shows, games, and
                DMs using Ordinary TRC Coins.
              </p>
            </div>
            <Link
              href="/stickers"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
            >
              <span>Browse TRC Shop</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                src: "/stickers/studio/packs/trc-banter-shock_thumb.webp",
                label: "Banter & Shock Pack",
                tag: "Stickers",
              },
              {
                src: "/stickers/studio/packs/trc-hype-praise_thumb.webp",
                label: "Hype & Praise Pack",
                tag: "Stickers",
              },
              {
                src: "/stickers/studio/packs/trc-football-gaming_thumb.webp",
                label: "Football & Gaming",
                tag: "Stickers",
              },
              {
                src: "/gift-engine/gifts/royal-crown.webp",
                label: "Royal Crown",
                tag: "Stage Gift",
              },
              {
                src: "/gift-engine/gifts/talking-drum.webp",
                label: "Talking Drum",
                tag: "Stage Gift",
              },
              {
                src: "/gift-engine/gifts/champion-trophy.webp",
                label: "Champion Trophy",
                tag: "Stage Gift",
              },
            ].map((item) => (
              <Link
                key={item.label}
                href="/stickers"
                className="group rounded-2xl border border-white/10 bg-[#081026] p-3 text-center hover:border-[#A78BFA]/55 transition"
              >
                <div className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl bg-[#0F1B3D] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.src}
                    alt={item.label}
                    loading="lazy"
                    className="h-full w-full object-contain group-hover:scale-110 transition duration-300"
                  />
                </div>
                <p className="mt-2.5 text-xs font-extrabold text-white truncate">
                  {item.label}
                </p>
                <p className="text-[10px] font-bold uppercase text-[#C4B5FD]">
                  {item.tag}
                </p>
              </Link>
            ))}
          </div>
          {publishedStickerPacksCount != null && publishedStickerPacksCount > 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">
              {publishedStickerPacksCount} published sticker pack
              {publishedStickerPacksCount === 1 ? "" : "s"} currently live in the catalog.
            </p>
          ) : null}
        </section>

        {/* ================================================================
            SECTION 11: ADVERTISE & SPONSORSHIP
           ================================================================ */}
        <section className="space-y-4">
          <div className="rounded-3xl border border-[#F5C542]/30 bg-gradient-to-r from-[#1A1622] via-[#111936] to-[#0A1128] p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#F5C542]">
                <Megaphone className="h-3.5 w-3.5" /> Advertise &amp; Brand Sponsorships
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Partner With TRC Across Games, Live Shows &amp; Community
              </h2>
              <p className="text-sm text-[#C9D6EE]">
                Sponsor Box Games, featured banners, giveaway drops, or dedicated business
                partner pages with transparent impressions and click analytics across{" "}
                {formatTikTokCompact(
                  tiktokStats.followerCount || clan.baseline_community_reach
                )}{" "}
                social reach.
              </p>
              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold text-[#FDE68A]">
                <span className="rounded-full border border-[#F5C542]/35 bg-[#F5C542]/10 px-2.5 py-0.5">
                  Bronze · Feed Banner
                </span>
                <span className="rounded-full border border-[#F5C542]/35 bg-[#F5C542]/10 px-2.5 py-0.5">
                  Silver · Business Spotlight
                </span>
                <span className="rounded-full border border-[#F5C542]/35 bg-[#F5C542]/10 px-2.5 py-0.5">
                  Gold · Arena Event Sponsor
                </span>
                <span className="rounded-full border border-[#F5C542]/35 bg-[#F5C542]/10 px-2.5 py-0.5">
                  Platinum · Headline Takeover
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                href="/advertise"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#F5C542] px-5 py-2.5 text-xs font-black text-[#070D1F] hover:brightness-105 transition"
              >
                <span>Open Media Kit &amp; Inquire</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/partners" className="trc-btn-quiet text-xs">
                Verified Sponsors
              </Link>
            </div>
          </div>

          {stageCampaigns.length > 0 ? (
            <DynamicAdStage campaigns={stageCampaigns} />
          ) : null}
        </section>

        {/* ================================================================
            SECTION 12: COMMUNITY, CREATORS & MUMCY IMISI
           ================================================================ */}
        <section className="rounded-3xl border border-[#2CEAA3]/30 bg-[var(--trc-surface)] p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-[#2CEAA3]">
                <Users className="h-3.5 w-3.5" /> Community, Creators &amp; Founder
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
                Powered by {clan.founder_name} &amp; The Remnant Clan
              </h2>
              <p className="text-sm leading-relaxed text-[var(--trc-ink-soft)]">
                TRC started as a living community — and our full community home now thrives
                at <strong className="text-white">/community</strong> with daily 2:00 PM &amp;
                8:00 PM WAT shows, clan updates, top gifters, birthdays, trailers, affiliate
                creators, and member directories.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Link
                  href="/community"
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#10B981] px-5 py-2.5 text-xs font-black text-[#04130D] hover:brightness-110 transition"
                >
                  <span>Enter Community HQ</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link href="/feed" className="trc-btn-quiet text-xs">
                  Activity Feed
                </Link>
                <Link href="/gifters" className="trc-btn-quiet text-xs">
                  <Crown className="h-3.5 w-3.5 text-[#F5C542]" /> Top Gifters
                </Link>
                <Link href="/directory" className="trc-btn-quiet text-xs">
                  Directory
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-white/12 bg-[#081026] p-5 flex flex-col sm:flex-row items-center gap-4">
              <div className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl border-2 border-[#2CEAA3]/45 bg-[#121F44]">
                {hostAvatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={hostAvatar}
                    alt={clan.founder_name}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-2xl font-black text-[#2CEAA3]">
                    {clan.founder_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 text-center sm:text-left space-y-1.5">
                <div className="flex items-center justify-center sm:justify-start gap-1.5">
                  <h3 className="font-display text-lg font-black text-white truncate">
                    {hostProfile?.display_name || clan.founder_name}
                  </h3>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2CEAA3]" />
                </div>
                <p className="text-xs font-semibold text-[#93A7CC]">
                  Official Founder &amp; Platform Host · {clan.founder_tiktok_handle}
                </p>
                <p className="text-xs text-[#D5E0F5]">
                  {formatTikTokCompact(tiktokStats.followerCount)} TikTok followers ·{" "}
                  {people.moderators.length} moderators · {people.topGifters.length} featured
                  top gifters
                </p>
                <div className="flex flex-wrap justify-center sm:justify-start gap-3 pt-1 text-xs font-bold">
                  {hostProfile ? (
                    <Link
                      href={`/profile/${hostProfile.username}`}
                      className="text-[#2CEAA3] hover:underline"
                    >
                      Host Profile →
                    </Link>
                  ) : null}
                  <a
                    href={clan.founder_tiktok_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#FF8568] hover:underline"
                  >
                    TikTok LIVE <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

          </div>
        </details>

        {/* ================================================================
            SECTION 13: REGISTRATION CALL TO ACTION (FOLLOWED BY GLOBAL FOOTER)
           ================================================================ */}
        <section className="trc-hero-mesh rounded-3xl border border-[#2E6BFF]/40 p-7 sm:p-10 text-center space-y-5">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-[#2E6BFF]/40 bg-[#2E6BFF]/16 px-3.5 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[#99BDFF]">
            <Swords className="h-3.5 w-3.5" /> Ready to Jump In?
          </p>
          <h2 className="mx-auto max-w-2xl font-display text-3xl sm:text-4xl font-black text-white leading-tight">
            One Username. Zero Email Clutter. Everything TRC.
          </h2>
          <p className="mx-auto max-w-xl text-sm sm:text-base text-[#C9D6EE]">
            Browse TRC freely right now, or create a privacy-first account with just a
            username and password to save game stats, claim daily promotional coins, join live
            quizzes, and enter member spaces.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {userId ? (
              <>
                <Link
                  href="/games"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#2E6BFF] px-6 py-3 text-sm font-extrabold text-white shadow-[0_14px_30px_-10px_rgba(46,107,255,0.85)] hover:brightness-110 transition"
                >
                  <Gamepad2 className="h-4 w-4" />
                  <span>Play TRC Games</span>
                </Link>
                <Link
                  href="/dashboard"
                  className="trc-btn-quiet px-6 py-3 text-sm"
                >
                  Open My Workspace
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/auth?mode=register"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#2E6BFF] px-6 py-3 text-sm font-extrabold text-white shadow-[0_14px_30px_-10px_rgba(46,107,255,0.85)] hover:brightness-110 transition"
                >
                  <span>Create Free Account</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/auth?mode=login"
                  className="trc-btn-quiet px-6 py-3 text-sm"
                >
                  Member Sign In
                </Link>
                <Link
                  href="/games"
                  className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-bold text-[#D5E0F5] hover:bg-white/10 transition"
                >
                  Explore Games First
                </Link>
              </>
            )}
          </div>
        </section>

    </div>
  );
}
