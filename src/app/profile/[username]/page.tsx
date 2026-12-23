import { loadPostComments } from "@/lib/feed/post-comments";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/StatePrimitives";
import {
  CheckCircle2,
  MapPin,
  Cake,
  ShieldCheck,
  ExternalLink,
  MessageSquareLock,
  Briefcase,
  ShoppingBag,
  Crown,
  Globe2,
  Compass,
  GraduationCap,
  Gift,
  Trophy,
  Star,
  AlertTriangle,
} from "lucide-react";
import { getSafePublicAjoTrustMap } from "@/lib/ajo/public-trust";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import type { Post, PostComment, Profile } from "@/types/database";
import {
  canDirectMessageFounder,
  MONTH_NAMES,
  ROLE_META,
} from "@/lib/clan-config";
import { getCountryFlag } from "@/lib/geography";
import { isFillerMedia } from "@/lib/presentation";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { FollowButton } from "@/components/follows/FollowButton";
import { ProfilePageActions } from "@/components/profile/ProfilePageActions";
import { ProfileSignOutButton } from "@/components/profile/ProfileSignOutButton";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { fetchPublicTikTokProfile, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import { followTargetForProfileRole } from "@/lib/follows/rules";
import {
  getGifterTierBadge,
  type ProjectedPlayerCard,
  PUBLIC_PROFILE_COLUMNS,
  resolvePublicMediaUrl,
  withPublicProfileColumns,
} from "@/lib/public-profile";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  // Every visitor reads only the public column allowlist. Privacy-controlled profile
  // fields come from the card RPC; the full profile comes only from the self-only RPC.
  const { data: authData } = await supabase.auth.getUser();
  const { data: profileRow, error: profileLookupError } = await withPublicProfileColumns((cols) =>
    supabase
      .from("profiles")
      .select(cols as "*")
      .ilike("username", decodeURIComponent(username))
      .maybeSingle()
  );

  if (profileLookupError) {
    throw new Error("Unable to load the public profile record");
  }
  if (!profileRow) {
    notFound();
  }

  const { data: profileCardData, error: profileCardError } = await supabase.rpc(
    "trc_get_player_profile_card",
    { p_user_id: profileRow.id },
  );
  if (profileCardError || !profileCardData || typeof profileCardData !== "object") {
    throw new Error("The privacy-filtered profile card is unavailable");
  }

  let currentUser: Profile | null = null;
  let likedIds = new Set<string>();

  if (authData.user) {
    const [{ data: me, error: meError }, { data: likes }] = await Promise.all([
      supabase.rpc("trc_get_my_profile"),
      supabase
        .from("post_likes")
        .select("post_id")
        .eq("user_id", authData.user.id),
    ]);
    if (meError) {
      throw new Error("Unable to load your own profile");
    }
    currentUser = (me as unknown as Profile | null) ?? null;
    likedIds = new Set((likes || []).map((l) => l.post_id));
  }

  const projectedCard = profileCardData as unknown as ProjectedPlayerCard;
  const profile = {
    ...(profileRow as unknown as Profile),
    ...(profileCardData as unknown as Partial<Profile>),
    ...(currentUser?.id === profileRow.id ? currentUser : {}),
  } as Profile;

  const syncedRoleStats =
    profile.role === "mumcy_imisi"
      ? await getMumcyTikTokStats()
      : ["chief_moderator", "moderator", "gifter", "affiliate"].includes(
          profile.role
        ) || profile.is_destiny_helper
      ? await fetchPublicTikTokProfile(profile.tiktok_handle || profile.username)
      : null;

  const canRunTikTokSync =
    currentUser &&
    (currentUser.id === profile.id ||
      ["mumcy_imisi", "chief_moderator", "moderator"].includes(currentUser.role));

  if (syncedRoleStats && profile.role !== "mumcy_imisi" && canRunTikTokSync) {
    await supabase.rpc("apply_synced_tiktok_profile", {
      p_profile_id: profile.id,
      p_followers: syncedRoleStats.followerCount,
      p_likes: syncedRoleStats.heartCount,
      p_following: syncedRoleStats.followingCount,
      p_bio: syncedRoleStats.signature || null,
    });
  }

  const founderTikTokStats = syncedRoleStats;

  const { data: userPostsRaw } = await withPublicProfileColumns((cols) =>
    supabase
      .from("posts")
      .select(
        `*, author:profiles!posts_author_id_fkey(${cols}), media:post_media(*), album:albums(id, title)`
      )
      .eq("author_id", profile.id)
      .order("created_at", { ascending: false })
  );

  const posts = (userPostsRaw || []) as Post[];
  const commentsByPost = new Map<string, PostComment[]>();
  if (posts.length > 0) {
    const { data: comments } = await supabase
      .from("post_comments")
      .select(
        "*, author:profiles!post_comments_author_id_fkey(username, display_name, avatar_url, role, is_verified)"
      )
      .in(
        "post_id",
        posts.map((p) => p.id)
      )
      .order("created_at", { ascending: true });
    for (const c of (comments || []) as PostComment[]) {
      const list = commentsByPost.get(c.post_id) || [];
      list.push(c);
      commentsByPost.set(c.post_id, list);
    }
  }

  const [
    { data: profileMembershipsRaw },
    { data: favouriteRow },
    { data: gameRatingsRaw },
    { data: activityEventsRaw },
    ajoTrustMap,
  ] = await Promise.all([
    supabase
      .from("affiliate_community_members")
      .select("affiliate_id, affiliate:affiliate_communities(id, slug, community_name)")
      .eq("user_id", profile.id),
    currentUser && currentUser.id !== profile.id
      ? supabase
          .from("trc_member_favourites")
          .select("favourite_user_id")
          .eq("user_id", currentUser.id)
          .eq("favourite_user_id", profile.id)
          .maybeSingle()
          .then((res) => (res.error ? { data: null } : res))
      : Promise.resolve({ data: null }),
    supabase
      .from("trc_game_player_ratings")
      .select("game_type, rating, matches_completed, wins, best_streak")
      .eq("user_id", profile.id)
      .order("rating", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("trc_public_activity_events")
      .select("id, activity_type, game_type, title, summary, created_at")
      .eq("actor_user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(8)
      .then((res) => (res.error ? { data: [] } : res)),
    getSafePublicAjoTrustMap([profile.id]),
  ]);

  const ajoTrust = ajoTrustMap.get(profile.id) ?? null;

  const profileCommunities = (profileMembershipsRaw || [])
    .map(
      (r) =>
        r.affiliate as unknown as
          | { id: string; slug: string; community_name: string }
          | null
    )
    .filter((a): a is { id: string; slug: string; community_name: string } =>
      Boolean(a)
    );

  // Strict 1-on-1 Direct Messaging Eligibility:
  // Preserves protected Tier 1 (mumcy_imisi <-> privileged roles) and allows member <-> member.
  let canDmThisProfile = false;
  if (currentUser && currentUser.id !== profile.id) {
    const rMe = currentUser.role;
    const rTarget = profile.role;
    if (
      (rTarget === "mumcy_imisi" && canDirectMessageFounder(rMe)) ||
      (rMe === "mumcy_imisi" && canDirectMessageFounder(rTarget)) ||
      (rMe === "member" && rTarget === "member")
    ) {
      canDmThisProfile = true;
    }
  }

  const isOwner = Boolean(currentUser && currentUser.id === profile.id);
  const gifterTierBadge = getGifterTierBadge(projectedCard.gifter_tier);
  const gameRatings = (gameRatingsRaw ?? []) as Array<{
    game_type: string;
    rating: number;
    matches_completed: number;
    wins: number;
    best_streak: number;
  }>;
  const recentActivity = projectedCard.show_activity
    ? ((activityEventsRaw ?? []) as Array<{
        id: string;
        activity_type: string;
        game_type: string | null;
        title: string;
        summary: string | null;
        created_at: string;
      }>)
    : [];

  const tiktokLink =
    profile.social_links?.tiktok ||
    (profile.tiktok_handle
      ? `https://www.tiktok.com/${
          profile.tiktok_handle.startsWith("@")
            ? profile.tiktok_handle
            : `@${profile.tiktok_handle}`
        }`
      : null);

  return (
    <PageFrame>
    <div className="space-y-5 sm:space-y-6">
      {/* Cover & Identity Card */}
      <div className="trc-sheet overflow-hidden rounded-2xl">
        <div className="relative h-32 trc-passport-foil sm:h-48">
          {resolvePublicMediaUrl(profile.cover_url) && !isFillerMedia(profile.cover_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvePublicMediaUrl(profile.cover_url)!}
              alt=""
              className="h-full w-full object-cover opacity-65"
            />
          )}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
        </div>

        <div className="relative z-10 px-4 pb-5 pt-3 sm:px-8 sm:pb-6 sm:pt-4">
          <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4">
            <div className="flex items-end gap-3 sm:gap-4">
              <div className="-mt-12 sm:-mt-16 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-[var(--trc-surface)] bg-[var(--trc-surface-elevated)] text-xl font-black text-[var(--trc-blue)] shadow-xl sm:h-28 sm:w-28 sm:text-2xl">
                {resolvePublicMediaUrl(projectedCard.avatar_url) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolvePublicMediaUrl(projectedCard.avatar_url)!}
                    alt={profile.display_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  profile.display_name.slice(0, 2).toUpperCase()
                )}
              </div>

              <div className="min-w-0 pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="trc-editorial-title text-xl font-bold text-[var(--trc-ink)] sm:text-3xl">
                    {profile.display_name}
                  </h1>
                  {profile.is_verified && (
                    <CheckCircle2 className="h-5 w-5 text-[var(--trc-blue)]" />
                  )}
                </div>
                <div className="text-xs text-[var(--trc-ink-muted)]">
                  @{profile.username}{" "}
                  {profile.tiktok_handle && `· TikTok: ${profile.tiktok_handle}`}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-3 py-0.5 text-[10px] font-extrabold ${
                      ROLE_META[profile.role].badgeClass
                    }`}
                  >
                    {ROLE_META[profile.role].label}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-blue)]">
                    <Trophy className="h-3 w-3" /> Level {projectedCard.player_level} / 70
                  </span>
                  {gifterTierBadge.tier > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${gifterTierBadge.badgeClass}`}
                    >
                      <Gift className="h-3 w-3" /> {gifterTierBadge.label}
                    </span>
                  )}
                  {!profile.hide_from_leaderboards && profile.top_gifter_rank && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-flame-soft)] border border-[var(--trc-flame)]/35 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-flame)]">
                      <Crown className="h-3 w-3" /> #{profile.top_gifter_rank} Top Gifter
                    </span>
                  )}
                  {profile.seal_serial_code && (
                    <Link
                      href={`/verify/${profile.seal_serial_code}`}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-mint)]/35 bg-[var(--trc-mint-soft)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-mint)] hover:opacity-90"
                    >
                      <ShieldCheck className="h-3 w-3" /> {profile.seal_serial_code}
                    </Link>
                  )}
                  {ajoTrust && ajoTrust.greenAjoStars > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-mint)]">
                      <Star className="h-3 w-3" /> {ajoTrust.greenAjoStars} Green Ajo Star{ajoTrust.greenAjoStars === 1 ? "" : "s"}
                    </span>
                  ) : null}
                  {ajoTrust && ajoTrust.activeRedDefaults > 0 ? (
                    <span
                      title="Unresolved post-payout Ajo default on record"
                      className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[var(--trc-flame)]"
                    >
                      <AlertTriangle className="h-3 w-3" /> Active Ajo Red Marker
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
              {(() => {
                const followTarget = followTargetForProfileRole(
                  profile.role,
                  profile.id
                );
                if (!followTarget || currentUser?.id === profile.id) return null;
                return (
                  <FollowButton
                    targetType={followTarget.targetType}
                    targetId={followTarget.targetId}
                    signedIn={Boolean(currentUser)}
                    isMandatory={followTarget.targetType === "platform"}
                    compact
                  />
                );
              })()}

              {currentUser?.id !== profile.id && (
                <ProfilePageActions
                  targetUserId={profile.id}
                  targetUsername={profile.username}
                  targetDisplayName={profile.display_name || profile.username}
                  signedIn={Boolean(currentUser)}
                  initialIsFavourite={Boolean(favouriteRow)}
                  canMessage={canDmThisProfile}
                  dmLinkHref={`/messages?partner=${profile.id}`}
                />
              )}

              {isOwner ? <ProfileSignOutButton /> : null}

              {tiktokLink && (
                <a
                  href={tiktokLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
                >
                  <span>View on TikTok</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 text-sm text-[var(--trc-ink-soft)] leading-relaxed max-w-3xl">
              {profile.bio}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[var(--trc-ink-muted)]">
            {(profile.city || profile.country) && (
              <span className="inline-flex items-center gap-1.5 text-[var(--trc-ink)] font-semibold">
                <MapPin className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
                <span>
                  {getCountryFlag(profile.country)}{" "}
                  {[profile.city, profile.country].filter(Boolean).join(", ")}
                </span>
              </span>
            )}
            {isOwner && profile.state_of_origin && (
              <span className="inline-flex items-center gap-1.5 text-[var(--trc-ink-soft)]">
                <Compass className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
                <span>Origin: {profile.state_of_origin}</span>
              </span>
            )}
            {isOwner && profile.birth_day && profile.birth_month && (
              <span className="inline-flex items-center gap-1.5">
                <Cake className="h-3.5 w-3.5 text-[var(--trc-flame)]" />
                Birthday: {profile.birth_day}{" "}
                {MONTH_NAMES[profile.birth_month - 1]}
              </span>
            )}
            {profile.gifter_coins_manual > 0 && (
              <span className="font-bold text-[var(--trc-blue)]">
                Lifetime Support Score:{" "}
                {profile.gifter_coins_manual.toLocaleString()}
              </span>
            )}
            {projectedCard.age_display && (
              <span className="inline-flex items-center gap-1.5 text-[var(--trc-ink-soft)]">
                Age: {projectedCard.age_display}
              </span>
            )}
            {projectedCard.education_level && (
              <span className="inline-flex items-center gap-1.5 text-[var(--trc-ink-soft)]">
                <GraduationCap className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
                <span>{projectedCard.education_level}</span>
              </span>
            )}
            {projectedCard.profession && (
              <span className="inline-flex items-center gap-1.5 text-[var(--trc-ink-soft)]">
                <Briefcase className="h-3.5 w-3.5 text-[var(--trc-mint)]" />
                <span>{projectedCard.profession}</span>
              </span>
            )}
            <span className="text-[var(--trc-ink-soft)]">
              {projectedCard.follower_count.toLocaleString()} Followers ·{" "}
              {projectedCard.following_count.toLocaleString()} Following
            </span>
          </div>

          {projectedCard.interests.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {projectedCard.interests.map((tag) => (
                <span
                  key={tag}
                  className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-2)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--trc-ink-soft)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {profileCommunities.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span className="trc-eyebrow inline-flex items-center gap-1">
                <Globe2 className="h-3 w-3" /> Subscribed Communities:
              </span>
              {profileCommunities.map((c) => (
                <Link
                  key={c.id}
                  href={`/affiliates/${c.slug}`}
                  className="rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-blue-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--trc-blue)] hover:opacity-85 transition"
                >
                  {c.community_name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {founderTikTokStats && (
        <MumcyTikTokStatsBanner
          stats={founderTikTokStats}
          displayName={profile.display_name || profile.username}
        />
      )}

      {/* Individual Game Rankings & Public Activity */}
      {(gameRatings.length > 0 || recentActivity.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="trc-sheet rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between pb-1">
              <h2 className="trc-editorial-title text-base font-bold text-[var(--trc-ink)] flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[var(--trc-blue)]" /> Game Rankings (Level {projectedCard.player_level})
              </h2>
              <Link href="/leaderboards" className="text-xs font-bold text-[var(--trc-blue)] hover:underline">
                Leaderboards →
              </Link>
            </div>
            {gameRatings.length === 0 ? (
              <p className="text-xs text-[var(--trc-ink-muted)]">No verified ranked matches completed yet.</p>
            ) : (
              <div className="trc-hairline-list">
                {gameRatings.map((r) => (
                  <div key={r.game_type} className="trc-hairline-item text-xs">
                    <div>
                      <div className="font-bold text-[var(--trc-ink)] capitalize">{r.game_type.replace(/_/g, " ")}</div>
                      <div className="text-[11px] text-[var(--trc-ink-muted)]">
                        {r.matches_completed} matches · {r.wins} wins · Best streak {r.best_streak}
                      </div>
                    </div>
                    <div className="font-mono font-bold tabular-nums text-[var(--trc-blue)]">{Math.round(Number(r.rating))}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="trc-sheet rounded-2xl p-5 space-y-2">
            <h2 className="trc-editorial-title text-base font-bold text-[var(--trc-ink)] pb-1">
              Shared Public Activity
            </h2>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-[var(--trc-ink-muted)]">No shared public activity yet.</p>
            ) : (
              <div className="trc-hairline-list">
                {recentActivity.map((act) => (
                  <div key={act.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="font-semibold text-[var(--trc-ink)]">{act.title}</div>
                    {act.summary && <div className="text-[11px] text-[var(--trc-ink-muted)]">{act.summary}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Business & Products Showcase (Gifters & Partners) */}
      {(profile.business_name ||
        (profile.business_products && profile.business_products.length > 0)) && (
        <section className="trc-sheet space-y-4 rounded-2xl p-5 sm:p-6">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5" /> Official Business &amp; Brand Showcase
              </div>
              <h2 className="trc-editorial-title mt-1 text-lg font-bold text-[var(--trc-ink)]">
                {profile.business_name}
              </h2>
              {profile.business_category && (
                <span className="text-xs text-[var(--trc-ink-muted)]">
                  {profile.business_category}
                </span>
              )}
            </div>

            {profile.social_links?.website && (
              <a
                href={profile.social_links.website}
                target="_blank"
                rel="noopener noreferrer"
                className="trc-btn-quiet gap-1.5 text-xs"
              >
                <span>Visit Business Link</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>

          {profile.business_description && (
            <p className="text-xs sm:text-sm text-[var(--trc-ink-soft)] leading-relaxed mb-2">
              {profile.business_description}
            </p>
          )}

          {profile.business_products && profile.business_products.length > 0 && (
            <div className="trc-hairline-list">
              {profile.business_products.map((prod, idx) => (
                <div
                  key={idx}
                  className="trc-hairline-item"
                >
                  <div className="flex items-center gap-2.5">
                    <ShoppingBag className="h-4 w-4 text-[var(--trc-blue)] shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-[var(--trc-ink)]">
                        {prod.name}
                      </div>
                      {prod.price && (
                        <div className="text-[11px] font-semibold text-[var(--trc-mint)]">
                          {prod.price}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Published Posts & Media */}
      <section className="space-y-4">
        <h2 className="trc-editorial-title text-base font-bold text-[var(--trc-ink)]">
          Published Posts &amp; Media ({posts.length})
        </h2>
        {posts.length === 0 ? (
          <EmptyState
            eyebrow="Feed"
            title="No public media posts yet"
            description="When this member publishes photos or clips, they will appear here."
          />
        ) : (
          posts.map((post) => (
            <FeedPostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              initiallyLiked={likedIds.has(post.id)}
              initialComments={commentsByPost.get(post.id) || []}
            />
          ))
        )}
      </section>
    </div>
    </PageFrame>
  );
}


