import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import {
  Radio,
  Gift,
  ExternalLink,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatTikTokCompact, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import type {
  BirthdayWish,
  BoxEvent,
  Broadcast,
  ClanSettings,
  Giveaway,
  Post,
  PostComment,
  Profile,
} from "@/types/database";
import { MediaComposer } from "@/components/feed/MediaComposer";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { BirthdayCelebrationSection } from "@/components/birthdays/BirthdayCelebrationSection";
import { PublicClanPeople } from "@/components/home/PublicClanPeople";
import { MemberNextStep } from "@/components/home/MemberNextStep";
import { LiveShowReminder } from "@/components/live/LiveShowReminder";
import { nextClanStep } from "@/lib/clan-desk";
import { splitTodayAndUpcomingBirthdays } from "@/lib/birthdays";
import { formatWat, isFillerMedia } from "@/lib/presentation";
import type { PublicHomeProfile } from "@/lib/public-home";

export default async function HomePage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: settings },
    { data: publicProfiles },
    { data: broadcasts },
    { data: upcomingBattles },
    { data: activeGiveaways },
    { data: rawPosts },
    { data: birthdayProfiles },
    { data: birthdayWishes },
    tiktokStats,
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("profiles")
      .select(
        "id, username, display_name, tiktok_handle, role, avatar_url, bio, top_gifter_rank, gifter_coins_manual"
      )
      .in("role", ["mumcy_imisi", "chief_moderator", "moderator", "gifter"]),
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
      .limit(8),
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

  return (
    
    <PageFrame width="wide">
    <div className="space-y-8">
      <section className="trc-card-glow relative overflow-hidden rounded-3xl">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,var(--trc-glow-a),transparent_42%)]" />
        <div className="relative z-10 p-6 sm:p-10 max-w-2xl">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-rose-200">
            <span className="relative h-2 w-2 rounded-full bg-rose-500 live-dot-ring" />
            {clan.is_live_now
              ? `${clan.founder_name} is live on TikTok`
              : `${clan.founder_name} hosts tonight on TikTok`}
          </p>
          <h1 className="mt-3 text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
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
              className="text-sm font-semibold text-amber-200 hover:text-amber-100"
            >
              Open the live dashboard
            </Link>
          </div>
        </div>
      </section>

      <LiveShowReminder />

      <PublicClanPeople
        profiles={(publicProfiles || []) as PublicHomeProfile[]}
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

      {currentUser && (
        <MemberNextStep
          points={currentUser.loyalty_points || 0}
          tickets={currentUser.raffle_tickets || 0}
          nextLabel={
            nextClanStep({
              hasOpenBattle: battles.length > 0,
              hasGiveaway: ((activeGiveaways || []) as Giveaway[]).length > 0,
            }).label
          }
          nextHref={
            nextClanStep({
              hasOpenBattle: battles.length > 0,
              hasGiveaway: ((activeGiveaways || []) as Giveaway[]).length > 0,
            }).href
          }
        />
      )}

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-200">On the arena</p>
            <h2 className="text-xl font-extrabold text-white">What is happening</h2>
          </div>
          <Link href="/battles" className="text-sm font-semibold text-amber-200">
            All battles
          </Link>
        </div>

        {battles.length === 0 ? (
          <div className="trc-card rounded-2xl p-6">
            <p className="text-sm text-zinc-200">
              No battle is posted yet. The live still opens at 2:00 PM and 8:00 PM WAT.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {battles.map((ev) => (
              <Link
                key={ev.id}
                href="/battles"
                className="trc-card rounded-2xl p-5 hover:border-amber-400/40 transition"
              >
                <p className="text-sm text-amber-200">{ev.category?.name || "Box battle"}</p>
                <h3 className="mt-1 text-lg font-extrabold text-white">{ev.title}</h3>
                <p className="mt-2 text-sm text-zinc-300">
                  {formatWat(ev.starts_at) || "Time to be announced"}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      {broadcasts && broadcasts.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {((broadcasts || []) as Broadcast[]).map((b) => (
            <div key={b.id} className="trc-card rounded-2xl p-4 border-l-4 border-l-amber-400">
              <p className="text-sm font-semibold text-amber-200">{b.category}</p>
              <h3 className="mt-1 text-base font-bold text-white">{b.title}</h3>
              <p className="mt-1 text-sm text-zinc-300">{b.body}</p>
            </div>
          ))}
        </section>
      )}

      <BirthdayCelebrationSection
        currentUser={currentUser}
        todaysCelebrants={todaysCelebrants}
        upcomingCelebrants={upcomingCelebrants}
        initialWishes={(birthdayWishes || []) as BirthdayWish[]}
        compact
      />

      {((activeGiveaways || []) as Giveaway[]).length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold text-white flex items-center gap-2">
              <Gift className="h-4 w-4 text-rose-300" /> Giveaways
            </h2>
            <Link href="/giveaways" className="text-sm font-semibold text-amber-200">
              Enter
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {((activeGiveaways || []) as Giveaway[]).map((ga) => (
              <Link key={ga.id} href="/giveaways" className="trc-card rounded-2xl p-4">
                <h3 className="font-extrabold text-white">{ga.title}</h3>
                <p className="mt-1 text-sm text-amber-200">{ga.prize_summary}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3">
          <p className="text-sm font-semibold text-amber-200 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4" /> From the clan
          </p>
          <h2 className="text-xl font-extrabold text-white">Updates</h2>
        </div>
        <MediaComposer currentUser={currentUser} />
        <div className="space-y-5">
          {posts.length === 0 ? (
            <div className="trc-card rounded-2xl p-8 text-center">
              <p className="text-sm text-zinc-200">
                Highlights will appear here when the clan posts them.
              </p>
            </div>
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
        <Link href="/coins" className="hover:text-amber-200">Coin market</Link>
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
