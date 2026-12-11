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
import { PUBLIC_PROFILE_COLUMNS } from "@/lib/public-profile";
import { formatWat, isFillerMedia } from "@/lib/presentation";
import type { PublicHomeProfile } from "@/lib/public-home";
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
        "id, username, display_name, tiktok_handle, role, avatar_url, bio, top_gifter_rank, gifter_coins_manual"
      )
      .in("role", [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
      ]),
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
        `*, author:profiles!posts_author_id_fkey(${PUBLIC_PROFILE_COLUMNS}), media:post_media(*), album:albums(id, title)`
      )
      .is("affiliate_id", null)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(8),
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
  const swiperPillars = ((publicProfiles || []) as Profile[]).filter((p) =>
    p.role === "gifter" || p.role === "partner"
  );

  return (
    <PageFrame width="wide">
    <div className="space-y-6 sm:space-y-8">
      <section className="trc-card-glow trc-fade-in relative overflow-hidden rounded-3xl p-5 sm:p-8">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,var(--trc-glow-a),transparent_42%)]" />
        <div className="relative z-10 max-w-2xl">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-rose-200">
            <span className="relative h-2 w-2 rounded-full bg-rose-500 live-dot-ring" />
            {clan.is_live_now
              ? `${clan.founder_name} is live on TikTok`
              : `${clan.founder_name} hosts tonight on TikTok`}
          </p>
          <h1 className="mt-3 text-3xl sm:text-5xl font-display font-bold tracking-tight text-white leading-tight">
            Tonight at <span className="trc-gold-text">2:00 PM</span> and{" "}
            <span className="trc-gold-text">8:00 PM WAT</span>
          </h1>
          <p className="mt-3 text-sm sm:text-base text-zinc-200 leading-relaxed">
            {clan.live_title}. The clan meets every day at those two hours. Join the
            TikTok live, then come back here to vote.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <a
              href={clan.live_stream_url}
              target="_blank"
              rel="noopener noreferrer"
              className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm"
            >
              <Radio className="h-4 w-4" />
              <span>Join TikTok Live</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/live"
              className="trc-btn-quiet"
            >
              Open the live dashboard
            </Link>
          </div>
        </div>
      </section>

      <LiveShowReminder />

      <DynamicAdStage campaigns={stageCampaigns} />

      <HomeTrailerSpotlight
        trailers={trailers}
        canUpload={canUploadTrailers}
        isRegistered={!!currentUser}
      />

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

      {currentUser && (
        <MemberNextStep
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

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="trc-eyebrow">On the arena</p>
            <h2 className="text-xl font-display font-bold text-white">What is happening</h2>
          </div>
          <Link href="/battles" className="text-sm font-semibold text-amber-200">
            All battles
          </Link>
        </div>

        {battles.length === 0 || !featuredBattle ? (
          <EmptyState
            eyebrow="Box Battles"
            title="No battle is posted yet"
            description="The live still opens daily at 2:00 PM and 8:00 PM WAT."
            actionLabel="Open LIVE Dashboard"
            actionHref="/live"
          />
        ) : (
          <div className="space-y-3">
            <Link
              href="/battles"
              className="trc-card block rounded-3xl p-6 transition hover:border-amber-400/50 sm:p-8"
            >
              <p className="trc-eyebrow">{featuredBattle.category?.name || "Box battle"}</p>
              <h3 className="mt-2 font-display text-2xl font-bold text-white sm:text-3xl">
                {featuredBattle.title}
              </h3>
              <p className="mt-2 text-sm text-zinc-300">
                {formatWat(featuredBattle.starts_at) || "Time to be announced"}
              </p>
            </Link>
            {otherBattles.length > 0 && (
              <div className="trc-card rounded-3xl p-4 sm:p-5">
                {otherBattles.map((ev) => (
                  <Link
                    key={ev.id}
                    href="/battles"
                    className="trc-row flex items-center justify-between gap-3 transition hover:border-amber-400/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{ev.title}</p>
                      <p className="text-xs text-zinc-400">
                        {ev.category?.name || "Box battle"}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-zinc-300">
                      {formatWat(ev.starts_at) || "Time to be announced"}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {(homeBroadcasts.length > 0 || homeGiveaways.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="trc-eyebrow">Around the live</p>
              <h2 className="font-display text-xl font-bold text-white">
                Broadcasts and giveaways
              </h2>
            </div>
            {homeGiveaways.length > 0 && (
              <Link href="/giveaways" className="text-sm font-semibold text-amber-200">
                Enter
              </Link>
            )}
          </div>
          <div className="trc-card rounded-3xl p-4 sm:p-5">
            {homeBroadcasts.map((b) => (
              <div key={b.id} className="trc-row">
                <p className="trc-eyebrow">{b.category}</p>
                <h3 className="mt-1 font-display text-sm font-bold text-white">{b.title}</h3>
                <p className="mt-1 text-sm text-zinc-300">{b.body}</p>
              </div>
            ))}
            {homeGiveaways.map((ga) => (
              <Link
                key={ga.id}
                href="/giveaways"
                className="trc-row flex items-center justify-between gap-3 transition hover:border-amber-400/40"
              >
                <div className="min-w-0">
                  <p className="trc-eyebrow">Giveaway</p>
                  <h3 className="mt-0.5 font-display font-bold text-white">{ga.title}</h3>
                  <p className="text-sm text-amber-200">{ga.prize_summary}</p>
                </div>
                <Gift className="h-4 w-4 shrink-0 text-rose-300" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <BirthdayCelebrationSection
        currentUser={currentUser}
        todaysCelebrants={todaysCelebrants}
        upcomingCelebrants={upcomingCelebrants}
        initialWishes={(birthdayWishes || []) as BirthdayWish[]}
        compact
      />

      <section>
        <div className="mb-3">
          <p className="trc-eyebrow flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" /> From the clan
          </p>
          <h2 className="text-xl font-display font-bold text-white">Updates</h2>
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

      <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-300">
        <span className="text-zinc-500">Also in the clan</span>
        <Link href="/marketplace/buy" className="hover:text-amber-200">Coin market</Link>
        <Link href="/clinic" className="hover:text-amber-200">Coach clinic</Link>
        <Link href="/albums" className="hover:text-amber-200">Albums</Link>
        <Link href="/partners" className="hover:text-amber-200">Sponsors</Link>
        <Link href="/trailers" className="hover:text-amber-200">Trailers</Link>
        <Link href="/recap" className="hover:text-amber-200">Nightly recap</Link>
        <Link href="/download" className="hover:text-amber-200 inline-flex items-center gap-1">
          Download <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </nav>
    </div>
    </PageFrame>
  );
}
