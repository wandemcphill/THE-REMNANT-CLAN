import { loadPostComments } from "@/lib/feed/post-comments";
import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
import {
  Radio,
  Gift,
  ExternalLink,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Users,
} from "lucide-react";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";
import { formatTikTokCompact, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type {
  AdCampaign,
  BirthdayWish,
  BoxEvent,
  Broadcast,
  ClanSettings,
  Giveaway,
  MovieTrailer,
  Post,
  PostComment,
  Profile,
} from "@/types/database";
import { MediaComposer } from "@/components/feed/MediaComposer";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { BirthdayCelebrationSection } from "@/components/birthdays/BirthdayCelebrationSection";
import { PublicClanPeople } from "@/components/home/PublicClanPeople";
import { GiftersSponsorsSwiper } from "@/components/home/GiftersSponsorsSwiper";
import { MemberNextStep } from "@/components/home/MemberNextStep";
import { LiveShowReminder } from "@/components/live/LiveShowReminder";
import { DynamicAdStage } from "@/components/ads/DynamicAdStage";
import { SponsoredBannerCard } from "@/components/ads/SponsoredBannerCard";
import { HomeTrailerSpotlight } from "@/components/trailers/HomeTrailerSpotlight";
import { nextClanStep } from "@/lib/clan-desk";
import { splitTodayAndUpcomingBirthdays } from "@/lib/birthdays";
import { PUBLIC_PROFILE_COLUMNS, withPublicProfileColumns } from "@/lib/public-profile";
import { formatWat, isFillerMedia } from "@/lib/presentation";
import {
  isOfficialPlatformHost,
  type PublicHomeProfile,
} from "@/lib/public-home";
import {
  selectAdsForPlacement,
  selectStageAds,
} from "@/lib/monetization/ad-inventory";

export const metadata = pageMetadata("/");

export default async function HomePage() {
  const supabase = await createClient();
  const user = await getServerAuthUser();

  const [
    { data: settings },
    { data: publicProfiles },
    { data: broadcasts },
    { data: upcomingBattles },
    { data: activeGiveaways },
    { data: rawPosts },
    { data: birthdayProfiles },
    { data: birthdayWishes },
    { data: adCampaigns },
    { data: homeTrailers },
    tiktokStats,
  ] = await Promise.all([
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "id, username, display_name, tiktok_handle, role, avatar_url, bio, top_gifter_rank, gifter_coins_manual, seal_serial_code, business_name, business_category, business_description, city, country"
      )
      .in("role", [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
      ])
      .order("created_at", { ascending: true }),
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
    withPublicProfileColumns((cols) =>
      supabase
        .from("posts")
        .select(
          `*, author:profiles!posts_author_id_fkey(${cols}), media:post_media(*), album:albums(id, title)`
        )
        .is("affiliate_id", null)
        .order("is_pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(8)
    ),
    // Birthdays (day and month) are hidden from anon, so the celebrant list is for signed-in users only.
    user
      ? supabase
          .from("profiles")
          .select("*")
          .not("birth_day", "is", null)
          .not("birth_month", "is", null)
      : Promise.resolve({ data: [] }),
    supabase
      .from("birthday_wishes")
      .select(
        "*, sender:profiles!birthday_wishes_sender_id_fkey(username, display_name, avatar_url, role), celebrant:profiles!birthday_wishes_celebrant_id_fkey(username, display_name, tiktok_handle)"
      )
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("ad_campaigns")
      .select("*")
      .eq("is_active", true)
      .in("placement", ["homepage_hero", "top_banner", "feed_card"])
      .order("impressions_count", { ascending: false })
      .limit(8),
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

  const clan = (settings as ClanSettings | null) ?? {
    founder_name: "Mumcy Imisi",
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
    is_live_now: true,
    live_title: "State & Church Box Games Arena",
    live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
  };

  const { todaysCelebrants, upcomingCelebrants } = splitTodayAndUpcomingBirthdays(
    (birthdayProfiles || []) as Profile[]
  );

  const battles = (upcomingBattles || []) as BoxEvent[];
  const homeBroadcasts = (broadcasts || []) as Broadcast[];
  const homeGiveaways = (activeGiveaways || []) as Giveaway[];
  const featuredBattle = battles[0];
  const otherBattles = battles.slice(1);
  const campaigns = (adCampaigns || []) as AdCampaign[];
  const stageCampaigns = selectStageAds(campaigns) as AdCampaign[];
  const feedCampaigns = selectAdsForPlacement(campaigns, "feed_card", 2) as AdCampaign[];
  const trailers = (homeTrailers || []) as MovieTrailer[];
  const canUploadTrailers =
    !!currentUser &&
    ["mumcy_imisi", "chief_moderator", "moderator"].includes(currentUser.role);
  const clanPeople = (publicProfiles || []) as PublicHomeProfile[];
  const heroHostProfile =
    clanPeople.find((p) => isOfficialPlatformHost(p)) ??
    clanPeople.find((p) => p.role === "mumcy_imisi") ??
    null;
  const heroHostAvatar =
    heroHostProfile?.avatar_url ||
    (tiktokStats.avatarUrl && !isFillerMedia(tiktokStats.avatarUrl)
      ? tiktokStats.avatarUrl
      : null);
  const heroFollowers = formatTikTokCompact(tiktokStats.followerCount);
  const swiperPillars = ((publicProfiles || []) as Profile[]).filter((p) =>
    p.role === "gifter" || p.role === "partner"
  );

  return (
    <PageFrame width="wide">
    <div className="space-y-6 sm:space-y-8">
      {/* LAGOS EDITORIAL BENTO ROW 1: Editorial Hero with Framed Host Plate (8 cols) + Embedded Dark Stage Now Portal (4 cols) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="trc-sheet trc-texture-adire trc-fade-in relative overflow-hidden rounded-2xl p-5 sm:p-7 lg:col-span-8 flex flex-col justify-between gap-5">
          <div className="relative z-10 grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="max-w-xl min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em]">
                <span className="inline-flex items-center gap-2 text-[var(--trc-flame)]">
                  <span className="relative h-2 w-2 rounded-full bg-[var(--trc-flame)] live-dot-ring" />
                  {clan.is_live_now
                    ? `${clan.founder_name} is live on TikTok`
                    : `${clan.founder_name} hosts tonight`}
                </span>
                <span className="text-[var(--trc-ink-muted)]">· Lagos &amp; Diaspora</span>
              </div>

              <h1 className="trc-editorial-title mt-3 text-3xl sm:text-5xl font-bold tracking-tight text-[var(--trc-ink)] leading-[1.08]">
                Tonight at <span className="text-[var(--trc-flame)]">2:00 PM</span> and{" "}
                <span className="text-[var(--trc-blue)]">8:00 PM WAT</span>
              </h1>
              <p className="mt-3 text-sm sm:text-base text-[var(--trc-ink-muted)] leading-relaxed">
                {clan.live_title}. The clan meets every day at those two hours. Join the
                TikTok live, then come back here to vote.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <a
                  href={clan.live_stream_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
                >
                  <Radio className="h-4 w-4" />
                  <span>Join TikTok Live</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <Link
                  href="/live"
                  className="trc-btn-quiet"
                >
                  Open Live &amp; Games
                </Link>
                <Link
                  href="/directory"
                  className="trc-btn-quiet"
                >
                  Browse Members
                </Link>
              </div>
            </div>

            {/* Framed Host Editorial Portrait Card */}
            <Link
              href={heroHostProfile ? `/profile/${heroHostProfile.username}` : "/directory"}
              className="group flex sm:flex-col items-center sm:items-center gap-3.5 sm:gap-2.5 rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface)]/95 p-3.5 sm:p-4 sm:w-44 shadow-sm hover:border-[var(--trc-blue)] transition shrink-0"
            >
              <div className="relative h-16 w-16 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl border-2 border-[var(--trc-blue)]/30 bg-[var(--trc-surface-elevated)]">
                {heroHostAvatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={heroHostAvatar}
                    alt={clan.founder_name}
                    className="h-full w-full object-cover object-top group-hover:scale-105 transition duration-500"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xl font-black text-[var(--trc-blue)]">
                    {clan.founder_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              <div className="min-w-0 sm:text-center">
                <div className="flex items-center sm:justify-center gap-1">
                  <span className="text-xs font-extrabold text-[var(--trc-ink)] truncate">
                    {clan.founder_name}
                  </span>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--trc-blue)]" />
                </div>
                <p className="text-[11px] font-medium text-[var(--trc-ink-muted)] truncate">
                  Official Clan Host
                </p>
                <div className="mt-1 inline-flex items-center gap-1 rounded-md bg-[var(--trc-blue-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--trc-blue)] tabular-nums">
                  <Users className="h-3 w-3" /> {heroFollowers} reach
                </div>
              </div>
            </Link>
          </div>

          {currentUser && (
            <MemberNextStep
              compact
              points={currentUser.loyalty_points || 0}
              tickets={currentUser.raffle_tickets || 0}
              nextLabel={
                nextClanStep({
                  hasOpenBattle: battles.length > 0,
                  hasGiveaway: homeGiveaways.length > 0,
                }).label
              }
              nextHref={
                nextClanStep({
                  hasOpenBattle: battles.length > 0,
                  hasGiveaway: homeGiveaways.length > 0,
                }).href
              }
            />
          )}
        </div>

        {/* Embedded Dark Stage Portal Card */}
        <aside
          data-surface="dark"
          className="rounded-2xl bg-[#121417] trc-texture-studio text-[#F4F6F8] p-5 sm:p-6 lg:col-span-4 border border-white/10 shadow-2xl flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#FF4D2E]">
                Stage Now · Live Arena
              </span>
              <Link
                href="/battles"
                className="text-xs font-bold text-[#2CEAA3] hover:underline"
              >
                All battles →
              </Link>
            </div>

            {battles.length === 0 || !featuredBattle ? (
              <div className="border-t border-white/10 pt-3 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#2CEAA3]">
                  Box Battles
                </p>
                <p className="font-display text-base font-bold text-white">
                  Daily Stage Opens 2:00 PM &amp; 8:00 PM WAT
                </p>
                <p className="text-xs text-zinc-400">
                  No battle is posted yet. Enter LIVE Lounge or queue for 1v1 Quiz Arena.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 border-t border-white/10">
                <Link
                  href="/battles"
                  className="block py-3 transition hover:bg-white/5 rounded-lg px-1"
                >
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#2CEAA3]">
                    {featuredBattle.category?.name || "Box battle"}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold text-white leading-snug line-clamp-2">
                    {featuredBattle.title}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    {formatWat(featuredBattle.starts_at) || "Time to be announced"}
                  </p>
                </Link>

                {otherBattles.slice(0, 2).map((ev) => (
                  <Link
                    key={ev.id}
                    href="/battles"
                    className="flex items-start justify-between gap-3 py-2.5 px-1 text-xs hover:bg-white/5 rounded-lg transition"
                  >
                    <span className="font-bold text-white line-clamp-2 leading-snug">{ev.title}</span>
                    <span className="shrink-0 text-[11px] text-zinc-400 tabular-nums">
                      {formatWat(ev.starts_at) || "TBA"}
                    </span>
                  </Link>
                ))}
              </div>
            )}

            {homeGiveaways[0] && (
              <Link
                href="/giveaways"
                className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs hover:text-[#FF4D2E] transition"
              >
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase text-[#FF4D2E]">
                    Active Giveaway
                  </span>
                  <p className="line-clamp-2 font-bold text-white leading-snug">
                    {homeGiveaways[0].title}
                  </p>
                </div>
                <Gift className="h-4 w-4 shrink-0 text-[#FF4D2E]" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/live"
              className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[#FF4D2E] px-3 py-2 text-xs font-extrabold text-white transition hover:brightness-110"
            >
              Open Live Chat
            </Link>
            <Link
              href="/arena"
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-white/10"
            >
              Game Arena
            </Link>
          </div>
        </aside>
      </section>

      <DynamicAdStage campaigns={stageCampaigns} />

      {/* BENTO ROW 2: Trailers Spotlight + Live Reminder */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        {(trailers.length > 0 || canUploadTrailers) ? (
          <>
            <div className="lg:col-span-7">
              <HomeTrailerSpotlight
                trailers={trailers}
                canUpload={canUploadTrailers}
                isRegistered={!!currentUser}
              />
            </div>
            <div className="lg:col-span-5 flex">
              <div className="w-full flex [&>section]:w-full">
                <LiveShowReminder />
              </div>
            </div>
          </>
        ) : (
          <div className="lg:col-span-12">
            <LiveShowReminder />
          </div>
        )}
      </section>

      <PublicClanPeople
        profiles={clanPeople}
        founderName={clan.founder_name}
        founderHandle={
          (settings as ClanSettings | null)?.founder_tiktok_handle || "@mumcyimisiioluwa"
        }
        founderFollowers={formatTikTokCompact(tiktokStats.followerCount)}
        founderLikes={formatTikTokCompact(tiktokStats.heartCount)}
        founderAvatarUrl={
          tiktokStats.avatarUrl && !isFillerMedia(tiktokStats.avatarUrl)
            ? tiktokStats.avatarUrl
            : null
        }
      />

      {swiperPillars.length > 0 && (
        <GiftersSponsorsSwiper pillars={swiperPillars} />
      )}

      {/* BENTO ROW 3: Around the Live + Birthdays side-by-side */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {(homeBroadcasts.length > 0 || homeGiveaways.length > 0) && (
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="trc-eyebrow">Around the live</p>
                <h2 className="trc-editorial-title font-display text-xl font-bold text-[var(--trc-ink)]">
                  Broadcasts and giveaways
                </h2>
              </div>
              {homeGiveaways.length > 0 && (
                <Link href="/giveaways" className="text-sm font-bold text-[var(--trc-blue)] hover:underline">
                  Enter
                </Link>
              )}
            </div>
            <div className="trc-sheet rounded-2xl px-4 sm:px-5 py-1">
              <div className="trc-hairline-list">
                {homeBroadcasts.map((b) => (
                  <div key={b.id} className="py-3">
                    <p className="trc-eyebrow">{b.category}</p>
                    <h3 className="mt-1 font-display text-sm font-bold text-[var(--trc-ink)]">{b.title}</h3>
                    <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">{b.body}</p>
                  </div>
                ))}
                {homeGiveaways.map((ga) => (
                  <Link
                    key={ga.id}
                    href="/giveaways"
                    className="trc-hairline-item transition"
                  >
                    <div className="min-w-0">
                      <p className="trc-eyebrow">Giveaway</p>
                      <h3 className="mt-0.5 font-display font-bold text-[var(--trc-ink)]">{ga.title}</h3>
                      <p className="text-sm font-semibold text-[var(--trc-flame)]">{ga.prize_summary}</p>
                    </div>
                    <Gift className="h-4 w-4 shrink-0 text-[var(--trc-flame)]" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className={homeBroadcasts.length > 0 || homeGiveaways.length > 0 ? "lg:col-span-6" : "lg:col-span-12"}>
          <BirthdayCelebrationSection
            currentUser={currentUser}
            todaysCelebrants={todaysCelebrants}
            upcomingCelebrants={upcomingCelebrants}
            initialWishes={(birthdayWishes || []) as BirthdayWish[]}
            compact
          />
        </div>
      </section>

      <section>
        <div className="mb-3">
          <p className="trc-eyebrow flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" /> From the clan
          </p>
          <h2 className="trc-editorial-title text-xl font-display font-bold text-[var(--trc-ink)]">Updates</h2>
        </div>
        <MediaComposer currentUser={currentUser} />
        <div className="space-y-5">
          {feedCampaigns.map((campaign) => (
            <SponsoredBannerCard key={campaign.id} campaign={campaign} />
          ))}
          {posts.length === 0 ? (
            <EmptyState title="Highlights will appear here when the clan posts them." />
          ) : (
            posts.map((post) => (
              <FeedPostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                initiallyLiked={likedPostIds.has(post.id)}
                initialComments={commentsByPost.get(post.id) || []}
              />
            ))
          )}
        </div>
      </section>

      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[var(--trc-ink-muted)]">
        <span className="font-semibold">Also in the clan</span>
        <Link href="/marketplace/buy" className="hover:text-[var(--trc-blue)]">Coin market</Link>
        <Link href="/clinic" className="hover:text-[var(--trc-blue)]">Coach clinic</Link>
        <Link href="/albums" className="hover:text-[var(--trc-blue)]">Albums</Link>
        <Link href="/partners" className="hover:text-[var(--trc-blue)]">Sponsors</Link>
        <Link href="/trailers" className="hover:text-[var(--trc-blue)]">Trailers</Link>
        <Link href="/recap" className="hover:text-[var(--trc-blue)]">Nightly recap</Link>
        <Link href="/download" className="hover:text-[var(--trc-blue)] inline-flex items-center gap-1">
          Download <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </nav>
    </div>
    </PageFrame>
  );
}


