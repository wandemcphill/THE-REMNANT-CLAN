import Link from "next/link";
import {
  Radio,
  Swords,
  Gift,
  HeartHandshake,
  Shield,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  Users,
  Globe2,
  Megaphone,
  Sparkles,
  Coins,
  GraduationCap,
  PlayCircle,
  ShieldCheck,
  Lock,
  Heart,
  BookOpen,
  Banknote,
  Crown,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatTikTokCompact, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import type {
  AdCampaign,
  BirthdayWish,
  BoxEvent,
  Broadcast,
  ClanSettings,
  CoinListing,
  Giveaway,
  MovieTrailer,
  Post,
  PostComment,
  Profile,
  TikTokTutorial,
} from "@/types/database";
import { ROLE_META, isClanStaff } from "@/lib/clan-config";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { MediaComposer } from "@/components/feed/MediaComposer";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { DynamicAdStage } from "@/components/ads/DynamicAdStage";
import { GiftersSponsorsSwiper } from "@/components/home/GiftersSponsorsSwiper";
import { BirthdayCelebrationSection } from "@/components/birthdays/BirthdayCelebrationSection";
import { HomeTrailerSpotlight } from "@/components/trailers/HomeTrailerSpotlight";
import { splitTodayAndUpcomingBirthdays } from "@/lib/birthdays";

export default async function HomePage() {
  const supabase = await createClient();

  await supabase.rpc("sweep_expired_coin_subscriptions");

  const [
    {
      data: { user },
    },
    { data: settings },
    { data: leadership },
    { data: giftersAndPartners },
    { data: broadcasts },
    { data: upcomingBattles },
    { data: activeGiveaways },
    { data: rawPosts },
    { data: campaigns },
    { data: birthdayProfiles },
    { data: birthdayWishes },
    { data: topCoinListings },
    { data: featuredTutorials },
    { count: subscribersCount },
    { count: affiliatesCount },
    { data: featuredTrailersRaw },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("profiles")
      .select("*")
      .in("role", ["mumcy_imisi", "chief_moderator", "moderator"]),
    supabase
      .from("profiles")
      .select("*")
      .in("role", ["gifter", "partner"])
      .order("top_gifter_rank", { ascending: true, nullsFirst: false })
      .order("gifter_coins_manual", { ascending: false }),
    supabase
      .from("broadcasts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*)")
      .is("affiliate_id", null)
      .in("status", ["open", "live", "voting"])
      .order("starts_at", { ascending: true })
      .limit(4),
    supabase
      .from("giveaways")
      .select("*")
      .eq("status", "active")
      .order("ends_at", { ascending: true })
      .limit(3),
    supabase
      .from("posts")
      .select(
        "*, author:profiles!posts_author_id_fkey(*), media:post_media(*), album:albums(id, title)"
      )
      .is("affiliate_id", null)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(12),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("is_active", true)
      .order("impressions_count", { ascending: false }),
    supabase
      .from("profiles")
      .select("*")
      .not("birth_day", "is", null)
      .not("birth_month", "is", null),
    supabase
      .from("birthday_wishes")
      .select(
        "*, sender:profiles!birthday_wishes_sender_id_fkey(username, display_name, avatar_url, role), celebrant:profiles!birthday_wishes_celebrant_id_fkey(username, display_name, tiktok_handle)"
      )
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("coin_listings")
      .select("*")
      .eq("status", "active")
      .order("is_verified_vendor", { ascending: false })
      .order("rate_per_1000", { ascending: true })
      .limit(4),
    supabase
      .from("tiktok_tutorials")
      .select("*")
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("is_subscriber", true),
    supabase
      .from("affiliate_communities")
      .select("id", { count: "exact", head: true }),
    supabase
      .from("movie_trailers")
      .select("*")
      .order("is_featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(4),
    getMumcyTikTokStats(),
  ]);

  let currentUser: Profile | null = null;
  let likedPostIds = new Set<string>();
  if (user) {
    const [{ data: me }, { data: myLikes }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("post_likes").select("post_id").eq("user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    likedPostIds = new Set((myLikes || []).map((l) => l.post_id));
  }

  const posts = (rawPosts || []) as Post[];
  const postIds = posts.map((p) => p.id);
  const commentsByPost = new Map<string, PostComment[]>();

  if (postIds.length > 0) {
    const { data: allComments } = await supabase
      .from("post_comments")
      .select(
        "*, author:profiles!post_comments_author_id_fkey(username, display_name, avatar_url, role, is_verified)"
      )
      .in("post_id", postIds)
      .order("created_at", { ascending: true });

    for (const c of (allComments || []) as PostComment[]) {
      const arr = commentsByPost.get(c.post_id) || [];
      arr.push(c);
      commentsByPost.set(c.post_id, arr);
    }
  }

  const roleOrder: Record<string, number> = {
    mumcy_imisi: 1,
    chief_moderator: 2,
    moderator: 3,
  };
  const sortedLeadership = ((leadership || []) as Profile[]).sort(
    (a, b) => (roleOrder[a.role] || 9) - (roleOrder[b.role] || 9)
  );

  const clan = (settings as ClanSettings | null) ?? {
    founder_name: "Mumcy Imisi",
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
    is_live_now: true,
    live_title: "State & Church Box Games Arena — LIVE NOW",
    live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
  };

  const { todaysCelebrants, upcomingCelebrants } = splitTodayAndUpcomingBirthdays(
    (birthdayProfiles || []) as Profile[]
  );

  return (
    <div className="space-y-8">
      {/* 1. HERO STAGE */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-400/35 bg-[#09090d] shadow-2xl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/trc-hero.jpg"
          alt="The Remnant Clan Digital Headquarters"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#070709] via-[#070709]/85 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070709] via-transparent to-black/30" />

        <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-rose-500/50 bg-rose-600/20 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-200">
              <span className="relative h-2 w-2 rounded-full bg-rose-500 live-dot-ring" />
              {clan.is_live_now ? "MUMCY IMISI LIVE ON TIKTOK" : "OFFICIAL CLAN HQ"}
            </span>
            <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-bold text-amber-200">
              TRC · THE REMNANT CLAN
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight">
            Official Digital Headquarters of{" "}
            <span className="trc-gold-text">{clan.founder_name}</span>
          </h1>
          <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            {clan.live_title}. Register in seconds, apply for State, Church (C&amp;S, CAC, CCC), Akewi &amp; Bible Quiz Box Battles, claim Recharge Card drops, celebrate Clan birthdays, and connect with Official Gifters, Sponsors &amp; Affiliates.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a
              href={clan.live_stream_url}
              target="_blank"
              rel="noopener noreferrer"
              className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs sm:text-sm"
            >
              <Radio className="h-4 w-4" />
              <span>Join TikTok LIVE</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>

            <Link
              href="/live"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/40 bg-black/60 px-4 py-3 text-xs sm:text-sm font-bold text-amber-200 hover:bg-amber-400/15 transition"
            >
              <span>Open LIVE Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <InstallAppTrigger />
          </div>

          <MumcyTikTokStatsBanner stats={tiktokStats} compact />
        </div>
      </section>

      {/* 1B. MOVIE TRAILER CINEMA SPOTLIGHT (NATIVE VIDEO PLAYBACK + YOUTUBE FULL MOVIE CTA) */}
      <HomeTrailerSpotlight
        trailers={(featuredTrailersRaw || []) as MovieTrailer[]}
        canUpload={isClanStaff(currentUser?.role)}
      />

      {/* 1C. SCANNABLE 4-PILLAR QUICK-ENTRY HUB */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            href: "/battles",
            title: "Box Battles & Q&As",
            sub: "Read candidate profiles & vote",
            icon: Swords,
            accent: "text-amber-300 bg-amber-400/15 border-amber-400/30",
          },
          {
            href: "/quizzes",
            title: "Bible & Fun Quizzes",
            sub: "Play live & climb scoreboard",
            icon: BookOpen,
            accent: "text-emerald-300 bg-emerald-500/15 border-emerald-400/30",
          },
          {
            href: "/cashout",
            title: "Coins & Cash-Out",
            sub: "Buy cheap or convert to cash",
            icon: Banknote,
            accent: "text-sky-300 bg-sky-500/15 border-sky-400/30",
          },
          {
            href: "/gifters",
            title: "Gifters & Destiny Helpers",
            sub: "Weekly, Monthly & All-Time",
            icon: Crown,
            accent: "text-rose-300 bg-rose-500/15 border-rose-400/30",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.href}
              href={card.href}
              className="trc-card rounded-2xl p-4 flex items-start gap-3 hover:border-amber-400/50 hover:-translate-y-0.5 transition"
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${card.accent}`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                  {card.title}
                </div>
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                  {card.sub}
                </div>
              </div>
            </Link>
          );
        })}
      </section>

      {/* 2. MODERN SELF-APPEARING & SELF-DISMISSING CONTINUOUS ADVERT DISPLAY */}
      <DynamicAdStage campaigns={(campaigns || []) as AdCampaign[]} />

      {/* 3. BOLD CONTINUOUS PAGE-TO-PAGE AUTO-SWIPING GIFTERS & PROGRAM SPONSORS */}
      <GiftersSponsorsSwiper pillars={(giftersAndPartners || []) as Profile[]} />

      {/* 4. CLAN LEADERSHIP SHOWCASE: MUMCY IMISI, CHIEF MODERATORS & MODERATORS */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5" /> Clan Leadership Directory
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white">
              Mumcy Imisi, Chief Moderators &amp; Moderators
            </h2>
          </div>
          <span className="text-xs text-zinc-400 hidden sm:inline">
            Click any profile to open their official TRC page
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {sortedLeadership.map((leader) => {
            const isFounder = leader.role === "mumcy_imisi";
            return (
              <Link
                key={leader.id}
                href={`/profile/${leader.username}`}
                className={`group rounded-2xl p-4 transition hover:-translate-y-0.5 ${
                  isFounder
                    ? "trc-card-glow border-amber-400/50"
                    : "trc-card hover:border-amber-400/35"
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div
                    className={`h-14 w-14 shrink-0 rounded-2xl overflow-hidden border-2 ${
                      isFounder ? "border-amber-400" : "border-amber-400/40"
                    } bg-zinc-900`}
                  >
                    {leader.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={leader.avatar_url}
                        alt={leader.display_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center font-bold text-amber-300">
                        {leader.display_name.slice(0, 2)}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-extrabold text-sm text-white group-hover:text-amber-300 truncate">
                        {leader.display_name}
                      </span>
                      <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {leader.tiktok_handle || `@${leader.username}`}
                    </div>
                    <span
                      className={`mt-1.5 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                        ROLE_META[leader.role].badgeClass
                      }`}
                    >
                      {ROLE_META[leader.role].label}
                    </span>
                  </div>
                </div>
                {leader.bio && (
                  <p className="mt-3 text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                    {leader.bio}
                  </p>
                )}
                {isFounder ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 font-extrabold text-amber-200 tabular-nums">
                      <Users className="h-3 w-3 text-amber-300" />
                      {formatTikTokCompact(tiktokStats.followerCount)} ({tiktokStats.followerCount.toLocaleString()}) Followers
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 font-extrabold text-rose-200 tabular-nums">
                      <Heart className="h-3 w-3 text-rose-400 fill-rose-500/30" />
                      {formatTikTokCompact(tiktokStats.heartCount)} ({tiktokStats.heartCount.toLocaleString()}) Likes
                    </span>
                  </div>
                ) : (leader.tiktok_followers ?? 0) > 0 ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10 text-[10px]">
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/5 border border-white/10 px-2 py-0.5 font-bold text-zinc-200 tabular-nums">
                      <Users className="h-3 w-3 text-amber-300" />
                      {formatTikTokCompact(leader.tiktok_followers || 0)} TikTok Followers
                    </span>
                    {(leader.tiktok_likes ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 font-bold text-rose-200 tabular-nums">
                        <Heart className="h-3 w-3 text-rose-400" />
                        {formatTikTokCompact(leader.tiktok_likes || 0)} Likes
                      </span>
                    )}
                  </div>
                ) : null}
              </Link>
            );
          })}
        </div>
      </section>

      {/* 5. CLAN BIRTHDAY CELEBRATION & LIVE WISHES STAGE */}
      <BirthdayCelebrationSection
        currentUser={currentUser}
        todaysCelebrants={todaysCelebrants}
        upcomingCelebrants={upcomingCelebrants}
        initialWishes={(birthdayWishes || []) as BirthdayWish[]}
        compact
      />

      {/* 5B. TIKTOK COIN MARKETPLACE & MUMCY IMISI TIKTOK ACADEMY SHOWCASE */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Cheap TikTok Coins & Active Buyers Preview */}
        <div className="lg:col-span-6 trc-card-glow rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                <Coins className="h-4 w-4" /> TikTok Coin Marketplace
              </span>
              <span className="rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                Save ~28% vs App Store
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Buy TikTok Coins Cheaply or Sell to Ready Buyers
            </h2>
            <p className="mt-1 text-xs text-zinc-300">
              Connect with TRC Verified Coin Vendors or browse active Clan buyers looking for coins right now.
            </p>

            <div className="mt-4 space-y-2.5">
              {((topCoinListings || []) as CoinListing[]).map((c) => (
                <Link
                  key={c.id}
                  href="/coins"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/45 px-3.5 py-2.5 text-xs hover:border-amber-400/45 transition"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                          c.listing_type === "sell_coins"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-sky-500/20 text-sky-300"
                        }`}
                      >
                        {c.listing_type === "sell_coins" ? "SELLING" : "BUYING"}
                      </span>
                      {c.is_verified_vendor && (
                        <ShieldCheck className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      )}
                      <span className="font-bold text-white truncate">
                        {c.title}
                      </span>
                    </div>
                  </div>
                  <span className="shrink-0 font-black text-amber-300">
                    ₦{Number(c.rate_per_1000).toLocaleString()}/1k
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Link
              href="/coins"
              className="trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs"
            >
              {!currentUser && <Lock className="h-3.5 w-3.5" />}
              <span>Buy / Sell Coins</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/cashout"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-400/45 bg-emerald-500/15 py-2.5 px-3 text-xs font-extrabold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              <span>Withdraw Coins to Cash ₦/$</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Mumcy Imisi "How to Operate on TikTok" Video Academy Preview */}
        <div className="lg:col-span-6 trc-card-glow rounded-3xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                <GraduationCap className="h-4 w-4" /> Mumcy Imisi Creator Academy
              </span>
              <span className="text-[10px] font-bold text-zinc-400">
                @mumcyimisiioluwa
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-white">
              Learn How to Operate on TikTok (Withdrawals, LIVE &amp; More)
            </h2>
            <p className="mt-1 text-xs text-zinc-300">
              Step-by-step video guides by Mumcy Imisi. Visitors get a free preview — register free in 10 seconds to watch full lessons!
            </p>

            <div className="mt-4 space-y-2.5">
              {((featuredTutorials || []) as TikTokTutorial[]).map((t) => (
                <Link
                  key={t.id}
                  href="/tutorials"
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/45 p-2.5 hover:border-amber-400/45 transition"
                >
                  <div className="relative h-12 w-20 shrink-0 rounded-lg overflow-hidden bg-black border border-white/10">
                    {t.thumbnail_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={t.thumbnail_url}
                        alt={t.title}
                        className="h-full w-full object-cover opacity-80"
                      />
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                      <PlayCircle className="h-5 w-5 text-amber-300" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold text-amber-300">
                      {t.category} · {t.duration_label}
                    </div>
                    <div className="text-xs font-extrabold text-white truncate">
                      {t.title}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>

          <Link
            href="/tutorials"
            className="mt-4 w-full trc-gold-btn inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs"
          >
            {!currentUser && <Lock className="h-3.5 w-3.5" />}
            <span>
              {currentUser
                ? "Watch All TikTok How-To Videos"
                : "Preview Lessons · Register to Watch Full Videos"}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {/* 6. OFFICIAL BROADCASTS TICKER */}
      {broadcasts && broadcasts.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {((broadcasts || []) as Broadcast[]).map((b) => (
            <div
              key={b.id}
              className="trc-card rounded-2xl p-4 flex flex-col justify-between border-l-4 border-l-amber-400"
            >
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Clan Broadcast · {b.category}
                </span>
                <h3 className="mt-1 text-sm font-bold text-white">{b.title}</h3>
                <p className="mt-1 text-xs text-zinc-400 line-clamp-2">{b.body}</p>
              </div>
              {b.action_url && (
                <Link
                  href={b.action_url}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
                >
                  <span>{b.action_label || "Open"}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          ))}
        </section>
      )}

      {/* 7. UPCOMING BOX BATTLES & DAILY RETENTION HUB */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
                <Swords className="h-3.5 w-3.5" /> Box Battles Arena
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Apply or Vote in Upcoming Box Games
              </h2>
            </div>
            <Link
              href="/battles"
              className="text-xs font-bold text-amber-300 hover:underline flex items-center gap-1"
            >
              All 8+ Games <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {((upcomingBattles || []) as BoxEvent[]).map((ev) => (
              <Link
                key={ev.id}
                href="/battles"
                className="trc-card rounded-2xl p-4 hover:border-amber-400/40 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-amber-400/15 border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                      {ev.category?.name || "Box Battle"}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-emerald-300">
                      {ev.status === "voting" ? "Live Voting" : "Open to Apply"}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-extrabold text-white">
                    {ev.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                    {ev.description}
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-amber-300">
                    {ev.prize_pool || "Clan Trophy"}
                  </span>
                  <span className="font-semibold text-white">Apply / Vote →</span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-rose-300 flex items-center gap-1.5">
                <Gift className="h-3.5 w-3.5" /> Daily Clan Rewards &amp; Impact
              </div>
              <h2 className="text-lg font-extrabold text-white">
                Giveaways, Help Queue &amp; Hubs
              </h2>
            </div>
            <Link
              href="/giveaways"
              className="text-xs font-bold text-amber-300 hover:underline"
            >
              Enter All →
            </Link>
          </div>

          <div className="space-y-2.5">
            {((activeGiveaways || []) as Giveaway[]).map((ga) => (
              <Link
                key={ga.id}
                href="/giveaways"
                className="block trc-card rounded-2xl p-3.5 hover:border-amber-400/40 transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white truncate">
                    {ga.title}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                      ga.audience_scope === "subscribers_only"
                        ? "bg-rose-500/20 text-rose-200 border border-rose-400/40"
                        : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40"
                    }`}
                  >
                    {ga.audience_scope === "subscribers_only"
                      ? "Subscribers Only"
                      : "All Registered"}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="text-amber-300 font-semibold">
                    {ga.prize_summary}
                  </span>
                  <span>{ga.entries_count} entered</span>
                </div>
              </Link>
            ))}

            <div className="grid grid-cols-3 gap-2 pt-1">
              <Link
                href="/help"
                className="trc-card rounded-xl p-3 text-center hover:border-rose-400/40 transition"
              >
                <HeartHandshake className="h-4 w-4 text-rose-400 mx-auto" />
                <div className="mt-1 text-[11px] font-bold text-white">Help Queue</div>
                <div className="text-[10px] text-zinc-400">Request Support</div>
              </Link>
              <Link
                href="/subscribers"
                className="trc-card rounded-xl p-3 text-center hover:border-amber-400/40 transition"
              >
                <Users className="h-4 w-4 text-amber-300 mx-auto" />
                <div className="mt-1 text-[11px] font-bold text-white">
                  {subscribersCount ?? 0} Subs
                </div>
                <div className="text-[10px] text-zinc-400">Subscribers List</div>
              </Link>
              <Link
                href="/affiliates"
                className="trc-card rounded-xl p-3 text-center hover:border-sky-400/40 transition"
              >
                <Globe2 className="h-4 w-4 text-sky-400 mx-auto" />
                <div className="mt-1 text-[11px] font-bold text-white">
                  {affiliatesCount ?? 0} Hosts
                </div>
                <div className="text-[10px] text-zinc-400">Affiliates Hub</div>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 8. CONTROLLED MEDIA FEED (PHOTOS, ALBUMS & 2-MINUTE VIDEOS) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Clan Media Feed
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                Updates from Mumcy Imisi, Gifters &amp; Sponsors
              </h2>
            </div>
          </div>

          <MediaComposer currentUser={currentUser} />

          <div className="space-y-5">
            {posts.map((post) => (
              <FeedPostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                initiallyLiked={likedPostIds.has(post.id)}
                initialComments={commentsByPost.get(post.id) || []}
              />
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4 sticky top-16">
          <div className="trc-card-glow rounded-2xl p-5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Megaphone className="h-3.5 w-3.5" /> Reach Real Markets
            </div>
            <h3 className="mt-1 text-base font-extrabold text-white">
              Advertise Your Business on The Remnant Clan
            </h3>
            <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
              Put your brand, product launch, or social handles directly into our continuous Front-Page Billboard &amp; Sponsor Spotlight with measurable analytics.
            </p>
            <Link
              href="/advertise"
              className="mt-4 w-full trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
            >
              <span>Explore Ad Packages</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="trc-card rounded-2xl p-5">
            <h3 className="text-sm font-extrabold text-white mb-2">
              Clan Engagement Policy
            </h3>
            <ul className="space-y-2 text-xs text-zinc-400 leading-relaxed">
              <li>
                • <strong className="text-zinc-200">Public Engagement:</strong> Every registered member can like, comment, and send Birthday Wishes.
              </li>
              <li>
                • <strong className="text-zinc-200">No Live Video Hosting:</strong> Livestreams happen on TikTok — tap any LIVE button to jump directly to TikTok.
              </li>
              <li>
                • <strong className="text-zinc-200">Protected Messaging:</strong> Private DMs connect Leadership, Gifters, Sponsors &amp; Affiliates directly with Mumcy Imisi.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
