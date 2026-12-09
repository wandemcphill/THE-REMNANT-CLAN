import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe2,
  Heart,
  Radio,
  Sparkles,
  Users,
} from "lucide-react";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import type { AffiliateCommunity, Profile } from "@/types/database";
import { VerificationRequestTrigger } from "@/components/auth/VerificationRequestModal";
import { fetchPublicTikTokProfile, formatTikTokCompact } from "@/lib/tiktok-stats";
import { getFormatSpec } from "@/lib/tiktok-formats";

export const metadata = pageMetadata("/affiliates");

export default async function AffiliatesPage() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data },
    { data: memberRowsRaw },
    { data: memberCountRows },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("affiliate_communities")
      .select("*")
      .order("is_live_now", { ascending: false })
      .order("community_member_count", { ascending: false }),
    supabase
      .from("affiliate_community_members")
      .select("affiliate_id, user_id"),
    supabase.rpc("affiliate_member_counts"),
  ]);
  // Rows: only the viewer's own memberships (RLS). Counts: from the count-only RPC.

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  const affiliates = (data || []) as AffiliateCommunity[];

  // Auto-sync stale Affiliate TikTok profiles in parallel (up to 4 per render)
  const staleAffiliates = affiliates
    .filter(
      (a) =>
        Boolean(a.tiktok_handle) &&
        (!a.tiktok_synced_at ||
          Date.now() - new Date(a.tiktok_synced_at).getTime() > 30 * 60_000)
    )
    .slice(0, 4);

  if (staleAffiliates.length > 0) {
    await Promise.all(
      staleAffiliates.map(async (aff) => {
        const stats = await fetchPublicTikTokProfile(aff.tiktok_handle);
        if (stats) {
          aff.tiktok_followers = stats.followerCount;
          aff.tiktok_likes = stats.heartCount;
          aff.tiktok_synced_at = new Date().toISOString();
          if (!aff.avatar_url && stats.avatarUrl) {
            aff.avatar_url = stats.avatarUrl;
          }
          await supabase.rpc("apply_synced_affiliate_tiktok", {
            p_affiliate_id: aff.id,
            p_followers: stats.followerCount,
            p_likes: stats.heartCount,
            p_avatar_url: stats.avatarUrl || null,
          });
        }
      })
    );
  }

  const myJoinedSet = new Set<string>();
  const regCountByAff = new Map<string, number>();

  for (const row of memberRowsRaw || []) {
    if (user && row.user_id === user.id) {
      myJoinedSet.add(row.affiliate_id as string);
    }
  }
  for (const row of (memberCountRows || []) as { affiliate_id: string; member_count: number }[]) {
    regCountByAff.set(row.affiliate_id, Number(row.member_count) || 0);
  }

  const myOwnedAffiliate = currentUser
    ? affiliates.find((a) => a.owner_id === currentUser!.id) ?? null
    : null;

  return (
    <PageFrame>
    <div className="space-y-6">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5" /> Autonomous Creator Network
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            TRC Affiliate Creator Hubs
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Each Approved Affiliate operates their own dedicated Hub inside The
            Remnant Clan — with a shareable landing URL, internal Box Games &amp;
            live voting, Follow-for-Follow trains, Top Gifters, Moderators, and
            multi-community member subscriptions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {myOwnedAffiliate && (
            <Link
              href={`/affiliates/${myOwnedAffiliate.slug}?tab=studio`}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open My Affiliate Studio</span>
            </Link>
          )}
          <VerificationRequestTrigger
            currentUser={currentUser}
            requestType="affiliate"
            buttonLabel="Apply as Affiliate Host"
          />
        </div>
      </section>

      {affiliates.length === 0 ? (
        <EmptyState
          eyebrow="Affiliates"
          title="No affiliate hubs yet"
          description="Approved affiliate hosts will appear here when their communities go live."
        />
      ) : null}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {affiliates.map((aff) => {
          const isSubscribed = myJoinedSet.has(aff.id);
          const regMembers = regCountByAff.get(aff.id) || 0;
          const formats = aff.subscribed_formats || [];

          return (
            <div
              key={aff.id}
              className="trc-card rounded-3xl overflow-hidden flex flex-col justify-between hover:border-amber-400/45 transition"
            >
              <div>
                <div className="h-36 relative bg-gradient-to-r from-indigo-950/70 via-amber-950/25 to-amber-950/50">
                  {aff.banner_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={aff.banner_url}
                      alt={aff.community_name}
                      className="h-full w-full object-cover opacity-75"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101016] to-transparent" />
                  <div className="absolute left-4 top-3 flex items-center gap-2">
                    {aff.is_live_now && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                        <Radio className="h-3 w-3 animate-pulse" /> LIVE NOW
                      </span>
                    )}
                    {isSubscribed && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        <CheckCircle2 className="h-3 w-3" /> Subscribed Member
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-5 -mt-8 relative z-10 space-y-3">
                  <div className="flex items-end justify-between gap-3">
                    <div className="flex items-end gap-3 min-w-0">
                      <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 bg-amber-400/10 shrink-0 flex items-center justify-center text-sm font-black text-amber-300">
                        {aff.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={aff.avatar_url}
                            alt={aff.host_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          aff.community_name.slice(0, 2).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display text-lg font-bold text-white truncate">
                          {aff.community_name}
                        </h2>
                        <div className="text-xs text-amber-300 font-semibold truncate">
                          Host: {aff.host_name}
                          {aff.tiktok_handle && !aff.host_name.includes(aff.tiktok_handle)
                            ? ` (${aff.tiktok_handle})`
                            : ""}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-amber-300 flex items-center justify-end gap-1 tabular-nums">
                        <Users className="h-3.5 w-3.5" />
                        {(
                          aff.community_member_count + regMembers
                        ).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-zinc-400">
                        Community Reach
                      </div>
                    </div>
                  </div>

                  {(Number(aff.tiktok_followers) > 0 ||
                    Number(aff.tiktok_likes) > 0) && (
                    <div className="flex items-center gap-3 text-[11px] text-zinc-300">
                      <span>
                        TikTok Followers:{" "}
                        <strong className="text-white">
                          {formatTikTokCompact(Number(aff.tiktok_followers || 0))}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3 w-3 text-rose-400" />
                        <strong className="text-rose-200">
                          {formatTikTokCompact(Number(aff.tiktok_likes || 0))}
                        </strong>{" "}
                        likes
                      </span>
                    </div>
                  )}

                  <p className="text-xs text-zinc-300 leading-relaxed line-clamp-2">
                    {aff.what_they_do || aff.bio}
                  </p>

                  {formats.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {formats.slice(0, 5).map((fid) => {
                        const spec = getFormatSpec(fid);
                        return (
                          <span
                            key={fid}
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                              spec?.accentClass ||
                              "border-amber-400/25 text-zinc-300"
                            }`}
                          >
                            {spec?.shortLabel || fid}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 pt-0 flex items-center gap-2.5">
                <Link
                  href={`/affiliates/${aff.slug}`}
                  className="flex-1 trc-gold-btn flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
                >
                  <span>
                    {isSubscribed
                      ? "Enter Subscribed Hub"
                      : "Open Hub & Box Games"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <a
                  href={aff.tiktok_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="trc-btn-quiet"
                >
                  <span>TikTok</span>
                  <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
                </a>
              </div>
            </div>
          );
        })}
      </section>
    </div>
    </PageFrame>
  );
}
