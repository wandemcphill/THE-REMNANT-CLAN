import Link from "next/link";
import { notFound } from "next/navigation";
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
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Post, PostComment, Profile } from "@/types/database";
import {
  canDirectMessageFounder,
  MONTH_NAMES,
  ROLE_META,
} from "@/lib/clan-config";
import { FeedPostCard } from "@/components/feed/FeedPostCard";
import { MumcyTikTokStatsBanner } from "@/components/brand/MumcyTikTokStatsBanner";
import { fetchPublicTikTokProfile, getMumcyTikTokStats } from "@/lib/tiktok-stats";

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const supabase = await createClient();

  const [{ data: profileRow }, { data: authData }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .ilike("username", decodeURIComponent(username))
      .maybeSingle(),
    supabase.auth.getUser(),
  ]);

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
      : ["chief_moderator", "moderator", "gifter"].includes(profile.role) ||
        profile.is_destiny_helper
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
      "*, author:profiles!posts_author_id_fkey(*), media:post_media(*), album:albums(id, title)"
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

  // Strict Direct Messaging Eligibility Check
  const canDmThisProfile =
    currentUser &&
    currentUser.id !== profile.id &&
    ((profile.role === "mumcy_imisi" &&
      canDirectMessageFounder(currentUser.role)) ||
      (currentUser.role === "mumcy_imisi" &&
        canDirectMessageFounder(profile.role)));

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
    <div className="space-y-6">
      {/* Cover & Identity Card */}
      <div className="trc-card-glow rounded-3xl overflow-hidden">
        <div className="h-40 sm:h-52 relative bg-gradient-to-r from-[#1a0d12] via-[#13111c] to-[#191308]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={profile.cover_url || "/brand/trc-hero.jpg"}
            alt=""
            className="h-full w-full object-cover opacity-55"
          />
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
                  <h1 className="text-xl sm:text-2xl font-black text-white">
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
                  <Link
                    href={`/verify/${profile.seal_serial_code}`}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <ShieldCheck className="h-3 w-3" /> {profile.seal_serial_code}
                  </Link>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 transition"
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
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-amber-400" />
                {[profile.city, profile.country].filter(Boolean).join(", ")}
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
        </div>
      </div>

      {founderTikTokStats && <MumcyTikTokStatsBanner stats={founderTikTokStats} />}

      {/* Business & Products Showcase (Gifters & Partners) */}
      {(profile.business_name ||
        (profile.business_products && profile.business_products.length > 0)) && (
        <section className="trc-card rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Briefcase className="h-3.5 w-3.5" /> Official Business &amp; Brand Showcase
              </div>
              <h2 className="text-lg font-extrabold text-white mt-0.5">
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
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
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-black/40 p-3.5"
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
        <h2 className="text-base font-extrabold text-white">
          Published Posts &amp; Media ({posts.length})
        </h2>
        {posts.length === 0 ? (
          <div className="trc-card rounded-2xl p-6 text-center text-xs text-zinc-400">
            No public media posts published yet.
          </div>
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
  );
}
