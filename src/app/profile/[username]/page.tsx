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
} from "lucide-react";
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
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { fetchPublicTikTokProfile, getMumcyTikTokStats } from "@/lib/tiktok-stats";
import { followTargetForProfileRole } from "@/lib/follows/rules";
import { PUBLIC_PROFILE_COLUMNS } from "@/lib/public-profile";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  // Signed-in viewers keep the full row, as before. Anon visitors get only the public columns
  // (hidden fields such as birthday and loyalty points are not readable by anon).
  const { data: authData } = await supabase.auth.getUser();
  // The cast only narrows the select literal for the parser; the row is still typed as Profile below.
  const { data: profileRow } = await supabase
    .from("profiles")
    .select((authData.user ? "*" : PUBLIC_PROFILE_COLUMNS) as "*")
    .ilike("username", decodeURIComponent(username))
    .maybeSingle();

  if (!profileRow) {
    notFound();
  }

  const profile = profileRow as Profile;
  let currentUser: Profile | null = null;
  let likedIds = new Set<string>();

  if (authData.user) {
    const [{ data: me }, { data: likes }] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", authData.user.id)
        .maybeSingle(),
      supabase
        .from("post_likes")
        .select("post_id")
        .eq("user_id", authData.user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    likedIds = new Set((likes || []).map((l) => l.post_id));
  }

  const syncedRoleStats =
    profile.role === "mumcy_imisi"
      ? await getMumcyTikTokStats()
      : ["chief_moderator", "moderator", "gifter", "affiliate"].includes(
          profile.role
        ) || profile.is_destiny_helper
      ? await fetchPublicTikTokProfile(profile.tiktok_handle || profile.username)
      : null;

  if (syncedRoleStats && profile.role !== "mumcy_imisi") {
    await supabase.rpc("apply_synced_tiktok_profile", {
      p_profile_id: profile.id,
      p_followers: syncedRoleStats.followerCount,
      p_likes: syncedRoleStats.heartCount,
      p_following: syncedRoleStats.followingCount,
      p_bio: syncedRoleStats.signature || null,
    });
  }

  const founderTikTokStats = syncedRoleStats;

  const { data: userPostsRaw } = await supabase
    .from("posts")
    .select(
      `*, author:profiles!posts_author_id_fkey(${PUBLIC_PROFILE_COLUMNS}), media:post_media(*), album:albums(id, title)`
    )
    .eq("author_id", profile.id)
    .order("created_at", { ascending: false });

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
    { data: sharedAffiliatesRaw },
    { data: sharedModsRaw },
    { data: viewerMembershipsRaw },
  ] = await Promise.all([
    supabase
      .from("affiliate_community_members")
      .select("affiliate_id, affiliate:affiliate_communities(id, slug, community_name)")
      .eq("user_id", profile.id),
    supabase.from("affiliate_communities").select("id, owner_id, slug, community_name"),
    supabase.from("affiliate_moderators").select("affiliate_id, user_id"),
    currentUser
      ? supabase
          .from("affiliate_community_members")
          .select("affiliate_id")
          .eq("user_id", currentUser.id)
      : Promise.resolve({ data: [] as { affiliate_id: string }[] }),
  ]);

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

  // Strict 3-Tier Direct Messaging Eligibility Check
  let canDmThisProfile = false;
  if (currentUser && currentUser.id !== profile.id) {
    const rMe = currentUser.role;
    const rTarget = profile.role;
    const isBlockedAffiliatePoach =
      (rMe === "affiliate" && (rTarget === "gifter" || rTarget === "partner")) ||
      (rTarget === "affiliate" && (rMe === "gifter" || rMe === "partner"));

    if (!isBlockedAffiliatePoach) {
      if (
        (rTarget === "mumcy_imisi" && canDirectMessageFounder(rMe)) ||
        (rMe === "mumcy_imisi" && canDirectMessageFounder(rTarget))
      ) {
        canDmThisProfile = true;
      } else if (
        (rMe === "affiliate" &&
          (rTarget === "chief_moderator" || rTarget === "moderator")) ||
        (rTarget === "affiliate" &&
          (rMe === "chief_moderator" || rMe === "moderator"))
      ) {
        canDmThisProfile = true;
      } else if (rMe !== "mumcy_imisi" && rTarget !== "mumcy_imisi") {
        const targetMemIds = new Set(
          (profileMembershipsRaw || []).map((m) => m.affiliate_id as string)
        );
        const myMemIds = new Set(
          (viewerMembershipsRaw || []).map((m) => m.affiliate_id as string)
        );
        for (const aff of sharedAffiliatesRaw || []) {
          const modsForAff = (sharedModsRaw || [])
            .filter((m) => m.affiliate_id === aff.id)
            .map((m) => m.user_id as string);
          const meIsLead =
            aff.owner_id === currentUser.id ||
            modsForAff.includes(currentUser.id);
          const targetIsLead =
            aff.owner_id === profile.id || modsForAff.includes(profile.id);
          if (
            (meIsLead && (targetIsLead || targetMemIds.has(aff.id))) ||
            (targetIsLead && (meIsLead || myMemIds.has(aff.id)))
          ) {
            canDmThisProfile = true;
            break;
          }
        }
      }
    }
  }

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
    <div className="space-y-6">
      {/* Cover & Identity Card */}
      <div className="trc-card-glow rounded-3xl overflow-hidden">
        <div className="h-40 sm:h-52 relative bg-gradient-to-r from-[#1a0d12] via-[#13111c] to-[#191308]">
          {profile.cover_url && !isFillerMedia(profile.cover_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.cover_url}
              alt=""
              className="h-full w-full object-cover opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d14] via-transparent to-transparent" />
        </div>

        <div className="px-5 sm:px-8 pb-6 -mt-14 relative z-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-3xl overflow-hidden border-4 border-amber-400 bg-zinc-900 shadow-2xl flex items-center justify-center text-2xl font-black text-amber-300">
                {profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  profile.display_name.slice(0, 2).toUpperCase()
                )}
              </div>

              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
                    {profile.display_name}
                  </h1>
                  {profile.is_verified && (
                    <CheckCircle2 className="h-5 w-5 text-amber-400" />
                  )}
                </div>
                <div className="text-xs text-zinc-400">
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
                  {profile.top_gifter_rank && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                      <Crown className="h-3 w-3" /> #{profile.top_gifter_rank} Top Gifter
                    </span>
                  )}
                  {profile.seal_serial_code && (
                    <Link
                      href={`/verify/${profile.seal_serial_code}`}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <ShieldCheck className="h-3 w-3" /> {profile.seal_serial_code}
                    </Link>
                  )}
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

              {tiktokLink && (
                <a
                  href={tiktokLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
                >
                  <span>View on TikTok</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}

              {canDmThisProfile && (
                <Link
                  href={`/messages?partner=${profile.id}`}
                  className="trc-btn-quiet gap-1.5 text-xs"
                >
                  <MessageSquareLock className="h-4 w-4" />
                  <span>Direct Message</span>
                </Link>
              )}
            </div>
          </div>

          {profile.bio && (
            <p className="mt-4 text-sm text-zinc-200 leading-relaxed max-w-3xl">
              {profile.bio}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
            {(profile.city || profile.country) && (
              <span className="inline-flex items-center gap-1.5 text-zinc-200 font-semibold">
                <MapPin className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  {getCountryFlag(profile.country)}{" "}
                  {[profile.city, profile.country].filter(Boolean).join(", ")}
                </span>
              </span>
            )}
            {profile.state_of_origin && (
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <Compass className="h-3.5 w-3.5 text-emerald-400" />
                <span>Origin: {profile.state_of_origin}</span>
              </span>
            )}
            {profile.birth_day && profile.birth_month && (
              <span className="inline-flex items-center gap-1.5">
                <Cake className="h-3.5 w-3.5 text-rose-400" />
                Birthday: {profile.birth_day}{" "}
                {MONTH_NAMES[profile.birth_month - 1]}
              </span>
            )}
            {profile.gifter_coins_manual > 0 && (
              <span className="font-bold text-amber-300">
                Lifetime Support Score:{" "}
                {profile.gifter_coins_manual.toLocaleString()}
              </span>
            )}
          </div>

          {profileCommunities.length > 0 && (
            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <span className="trc-eyebrow inline-flex items-center gap-1">
                <Globe2 className="h-3 w-3 text-sky-400" /> Subscribed Communities:
              </span>
              {profileCommunities.map((c) => (
                <Link
                  key={c.id}
                  href={`/affiliates/${c.slug}`}
                  className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-bold text-indigo-200 hover:bg-indigo-500/25 transition"
                >
                  {c.community_name}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {founderTikTokStats && <MumcyTikTokStatsBanner stats={founderTikTokStats} />}

      {/* Business & Products Showcase (Gifters & Partners) */}
      {(profile.business_name ||
        (profile.business_products && profile.business_products.length > 0)) && (
        <section className="trc-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="trc-eyebrow inline-flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5" /> Official Business &amp; Brand Showcase
              </div>
              <h2 className="mt-1 font-display text-lg font-bold text-white">
                {profile.business_name}
              </h2>
              {profile.business_category && (
                <span className="text-xs text-zinc-400">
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
            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed mb-4">
              {profile.business_description}
            </p>
          )}

          {profile.business_products && profile.business_products.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {profile.business_products.map((prod, idx) => (
                <div
                  key={idx}
                  className="trc-row flex items-center justify-between p-3.5"
                >
                  <div className="flex items-center gap-2.5">
                    <ShoppingBag className="h-4 w-4 text-amber-300 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-white">
                        {prod.name}
                      </div>
                      {prod.price && (
                        <div className="text-[11px] font-semibold text-amber-300">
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
        <h2 className="font-display text-base font-bold text-white">
          Published Posts &amp; Media ({posts.length})
        </h2>
        {posts.length === 0 ? (
          <EmptyState title="No public media posts published yet." />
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
