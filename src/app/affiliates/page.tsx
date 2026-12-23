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
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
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
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) throw new Error("Unable to load your member profile");
    currentUser = (me as unknown as Profile | null) ?? null;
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
      <DirectoryHubNav activeTab="affiliates" />
    <div className="space-y-6">
      <section className="trc-sheet trc-texture-adire flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-8">
        <div className="max-w-2xl min-w-0">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5" /> Autonomous Creator Network
          </div>
          <h1 className="trc-editorial-title mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
            TRC Affiliate Creator Hubs
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--trc-ink-muted)] sm:text-sm">
            Each Approved Affiliate operates their own dedicated Hub inside The
            Remnant Clan — with a shareable landing URL, internal Box Games &amp;
            live voting, Follow-for-Follow trains, Top Gifters, Moderators, and
            multi-community member subscriptions.
          </p>
        </div>

        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          {myOwnedAffiliate && (
            <Link
              href={`/affiliates/${myOwnedAffiliate.slug}?tab=studio`}
              className="trc-btn-primary inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs sm:w-auto"
            >
              <Sparkles className="h-4 w-4" />
              <span>Open My Affiliate Studio</span>
            </Link>
          )}
          <div className="w-full sm:w-auto [&_button]:w-full sm:[&_button]:w-auto">
            <VerificationRequestTrigger
              currentUser={currentUser}
              requestType="affiliate"
              buttonLabel="Apply as Affiliate Host"
            />
          </div>
        </div>
      </section>

      {affiliates.length === 0 ? (
        <EmptyState
          eyebrow="Affiliates"
          title="No affiliate hubs yet"
          description="Approved affiliate hosts appear here when their communities go live. Hosts can apply for an Affiliate Hub after verification."
          actionLabel={currentUser ? undefined : "Sign in to apply"}
          actionHref={currentUser ? undefined : "/auth?mode=login&next=/affiliates"}
        />
      ) : (
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {affiliates.map((aff) => {
          const isSubscribed = myJoinedSet.has(aff.id);
          const regMembers = regCountByAff.get(aff.id) || 0;
          const formats = aff.subscribed_formats || [];

          return (
            <div
              key={aff.id}
              className="trc-sheet flex flex-col justify-between overflow-hidden rounded-2xl transition hover:border-[var(--trc-blue)]"
            >
              <div>
                <div
                  className="relative h-36 bg-gradient-to-br from-[#121417] via-[#1B2A6B]/85 to-[#121417] bg-cover bg-center"
                  style={
                    aff.banner_url
                      ? { backgroundImage: `url(${aff.banner_url})` }
                      : undefined
                  }
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-[#121417] via-[#121417]/30 to-transparent" />
                  <div className="absolute left-4 top-3 flex flex-wrap items-center gap-2">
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

                <div className="relative z-10 -mt-8 space-y-3 p-5">
                  <div className="flex items-end justify-between gap-3">
                    <div className="flex min-w-0 items-end gap-3">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-[var(--trc-border-strong)] bg-[var(--trc-surface)] text-sm font-black text-[var(--trc-blue)] shadow-sm">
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
                        <h2 className="truncate font-display text-lg font-bold text-[var(--trc-ink)]">
                          {aff.community_name}
                        </h2>
                        <div className="truncate text-xs font-semibold text-[var(--trc-blue)]">
                          Host: {aff.host_name}
                          {aff.tiktok_handle && !aff.host_name.includes(aff.tiktok_handle)
                            ? ` (${aff.tiktok_handle})`
                            : ""}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="flex items-center justify-end gap-1 text-sm font-black tabular-nums text-[var(--trc-blue)]">
                        <Users className="h-3.5 w-3.5" />
                        {(
                          aff.community_member_count + regMembers
                        ).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-[var(--trc-ink-muted)]">
                        Community Reach
                      </div>
                    </div>
                  </div>

                  {(Number(aff.tiktok_followers) > 0 ||
                    Number(aff.tiktok_likes) > 0) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--trc-ink-muted)]">
                      <span>
                        TikTok Followers:{" "}
                        <strong className="text-[var(--trc-ink)]">
                          {formatTikTokCompact(Number(aff.tiktok_followers || 0))}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Heart className="h-3 w-3 text-[var(--trc-flame)]" />
                        <strong className="text-[var(--trc-flame)]">
                          {formatTikTokCompact(Number(aff.tiktok_likes || 0))}
                        </strong>{" "}
                        likes
                      </span>
                    </div>
                  )}

                  <p className="line-clamp-2 text-xs leading-relaxed text-[var(--trc-ink-soft)]">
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
                              "border-[var(--trc-border-strong)] text-[var(--trc-ink-soft)]"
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

              <div className="flex flex-col gap-2.5 p-4 pt-0 sm:flex-row sm:items-center">
                <Link
                  href={`/affiliates/${aff.slug}`}
                  className="trc-btn-primary flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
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
                  className="trc-btn-quiet justify-center"
                >
                  <span>TikTok</span>
                  <ExternalLink className="h-3.5 w-3.5 text-amber-300" />
                </a>
              </div>
            </div>
          );
        })}
      </section>
      )}
    </div>
    </PageFrame>
  );
}
