import Link from "next/link";
import {
  Radio,
  Swords,
  Gift,
  HeartHandshake,
  Crown,
  Shield,
  CheckCircle2,
  ExternalLink,
  ArrowRight,
  Users,
  Globe2,
  Megaphone,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type {
  AdCampaign,
  BoxEvent,
  Broadcast,
  ClanSettings,
  Giveaway,
  Post,
  PostComment,
  Profile,
} from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";
import { InstallAppTrigger } from "@/components/pwa/InstallAppModal";
import { MediaComposer } from "@/components/feed/MediaComposer";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { SponsoredBannerCard } from "@/components/ads/SponsoredBannerCard";

export default async function HomePage() {
  const supabase = await createClient();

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
    { count: subscribersCount },
    { count: affiliatesCount },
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
      .limit(6),
    supabase
      .from("broadcasts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(3),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*)")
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
      .select("id", { count: "exact", head: true })
      .eq("is_subscriber", true),
    supabase
      .from("affiliate_communities")
      .select("id", { count: "exact", head: true }),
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
        "*, author:profiles(username, display_name, avatar_url, role, is_verified)"
      )
      .in("post_id", postIds)
      .order("created_at", { ascending: true });

    for (const c of (allComments || []) as PostComment[]) {
      const arr = commentsByPost.get(c.post_id) || [];
      arr.push(c);
      commentsByPost.set(c.post_id, arr);
    }
  }

  // Sort Leadership cleanly: Mumcy Imisi #1 -> Chief Moderators -> Moderators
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
    founder_tiktok_url: "https://www.tiktok.com/@mumcyimisi",
    is_live_now: true,
    live_title: "State & Church Box Games Arena — LIVE NOW",
    live_stream_url: "https://www.tiktok.com/@mumcyimisi/live",
  };

  const heroAd = ((campaigns || []) as AdCampaign[]).find(
    (c) => c.placement === "homepage_hero"
  );
  const feedAd = ((campaigns || []) as AdCampaign[]).find(
    (c) => c.placement !== "homepage_hero"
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
            {clan.live_title}. Register in seconds, apply for State, Church (C&amp;S, CAC, CCC), Akewi &amp; Bible Quiz Box Battles, claim Recharge Card drops, and connect with Official Gifters, Partners &amp; Affiliates.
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
        </div>
      </section>

      {/* 2. FIRST-PAGE LEADERSHIP SHOWCASE: MUMCY IMISI, CHIEF MODERATORS & MODERATORS */}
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
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. HEADLINE SPONSORED CAMPAIGN */}
      {heroAd && <SponsoredBannerCard campaign={heroAd} />}

      {/* 4. OFFICIAL BROADCASTS TICKER */}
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

      {/* 5. UPCOMING BOX BATTLES & DAILY RETENTION HUB */}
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

        {/* Daily Retention: Giveaways + Help Queue + Subscribers + Affiliates */}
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

      {/* 6. OFFICIAL GIFTERS & CORPORATE PARTNERS SHOWCASE */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
              <Crown className="h-3.5 w-3.5" /> Pillars of the Clan
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white">
              Official Gifters &amp; Business Sponsors
            </h2>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold">
            <Link href="/gifters" className="text-amber-300 hover:underline">
              Gifters Hall →
            </Link>
            <Link href="/partners" className="text-sky-300 hover:underline">
              Partners Directory →
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {((giftersAndPartners || []) as Profile[]).map((gp) => (
            <Link
              key={gp.id}
              href={`/profile/${gp.username}`}
              className="trc-card rounded-2xl p-4 hover:border-amber-400/45 transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center gap-3">
                  <div className="h-12 w-12 shrink-0 rounded-full overflow-hidden border border-amber-400/50 bg-zinc-900">
                    {gp.avatar_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={gp.avatar_url}
                        alt={gp.display_name}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-white truncate">
                      {gp.display_name}
                    </div>
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                        ROLE_META[gp.role].badgeClass
                      }`}
                    >
                      {gp.top_gifter_rank
                        ? `#${gp.top_gifter_rank} TOP GIFTER`
                        : ROLE_META[gp.role].shortBadge}
                    </span>
                  </div>
                </div>
                {gp.business_name && (
                  <div className="mt-3 rounded-lg bg-amber-400/10 border border-amber-400/20 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200 truncate">
                    {gp.business_name}
                  </div>
                )}
                <p className="mt-2 text-xs text-zinc-400 line-clamp-2">
                  {gp.business_description || gp.bio}
                </p>
              </div>
              <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-zinc-400">
                <span>
                  {gp.city ? `${gp.city}, ${gp.country}` : gp.country || "Global"}
                </span>
                <span className="text-amber-300 font-semibold">Open Page →</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 7. CONTROLLED MEDIA FEED (PHOTOS, ALBUMS & 2-MINUTE VIDEOS) */}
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
            {posts.map((post, idx) => (
              <div key={post.id} className="space-y-5">
                <FeedPostCard
                  post={post}
                  currentUser={currentUser}
                  initiallyLiked={likedPostIds.has(post.id)}
                  initialComments={commentsByPost.get(post.id) || []}
                />
                {idx === 0 && feedAd && <SponsoredBannerCard campaign={feedAd} />}
              </div>
            ))}
          </div>
        </div>

        {/* Right Marketing & Quick CTA Rail */}
        <div className="lg:col-span-4 space-y-4 sticky top-16">
          <div className="trc-card-glow rounded-2xl p-5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Megaphone className="h-3.5 w-3.5" /> Reach Real Markets
            </div>
            <h3 className="mt-1 text-base font-extrabold text-white">
              Advertise Your Business on The Remnant Clan
            </h3>
            <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
              Put your brand, product launch, or social handles directly in front of Mumcy Imisi&apos;s active community with measurable impression &amp; click analytics.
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
                • <strong className="text-zinc-200">Public Engagement:</strong> Every registered member can like and comment on all photos, albums, and short videos.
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
