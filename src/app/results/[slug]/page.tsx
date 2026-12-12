import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CheckCircle2, ShieldCheck, Swords } from "lucide-react";
import { PageFrame } from "@/components/layout/PageChrome";
import { ShareAccomplishmentToolbar } from "@/components/accomplishments/ShareAccomplishmentModal";
import {
  formatGameLabel,
  loadPublicAccomplishment,
} from "@/lib/accomplishments/card-renderer";
import { DEFAULT_GIFTER_TIER_RULES } from "@/lib/progression/gifter-tier";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await loadPublicAccomplishment(slug);

  if (!loaded) {
    return {
      title: "Verified Result | The Remnant Clan",
      description: "Verified competitive gaming result on The Remnant Clan.",
    };
  }

  const { accomplishment, owner } = loaded;
  const title = `${accomplishment.title} — @${owner.username} | TRC`;
  const description =
    accomplishment.subtitle ||
    `Verified ${formatGameLabel(accomplishment.game_type)} achievement on The Remnant Clan.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function PublicResultPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const loaded = await loadPublicAccomplishment(slug);

  if (!loaded) {
    notFound();
  }

  const { accomplishment, owner } = loaded;
  const gameLabel = formatGameLabel(accomplishment.game_type);
  const gifterRule =
    DEFAULT_GIFTER_TIER_RULES[owner.gifter_tier] ?? DEFAULT_GIFTER_TIER_RULES[0];
  const stats = accomplishment.stats_snapshot ?? {};

  return (
    <PageFrame width="read">
      <div className="space-y-6">
        <div
          data-surface="dark"
          className="rounded-3xl border border-amber-500/30 bg-zinc-950 p-6 shadow-2xl text-zinc-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Server-Verified Achievement
            </span>
            <span className="text-xs text-zinc-400">
              {gameLabel} ·{" "}
              {new Date(accomplishment.achieved_at).toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </span>
          </div>

          <div className="mt-5 flex items-center gap-4">
            <Link
              href={`/profile/${encodeURIComponent(owner.username)}`}
              className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-amber-500/50 bg-zinc-800"
            >
              {owner.avatar_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={owner.avatar_url}
                  alt={owner.display_name || owner.username}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-lg font-bold text-amber-300">
                  {owner.username.slice(0, 2).toUpperCase()}
                </div>
              )}
            </Link>
            <div>
              <div className="flex items-center gap-1.5">
                <Link
                  href={`/profile/${encodeURIComponent(owner.username)}`}
                  className="text-base font-bold text-zinc-100 hover:text-amber-300"
                >
                  {owner.display_name || `@${owner.username}`}
                </Link>
                {owner.is_verified && (
                  <CheckCircle2 className="h-4 w-4 text-amber-400" />
                )}
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded bg-zinc-800 px-2 py-0.5 font-semibold text-amber-200">
                  Level {owner.player_level}
                </span>
                {owner.gifter_tier > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                    <Award className="h-3 w-3" /> {gifterRule.badgeName}
                  </span>
                )}
              </div>
            </div>
          </div>

          <h1 className="mt-5 text-2xl font-extrabold text-zinc-50 sm:text-3xl">
            {accomplishment.title}
          </h1>
          {accomplishment.subtitle && (
            <p className="mt-1.5 text-sm text-zinc-300">{accomplishment.subtitle}</p>
          )}

          {Object.keys(stats).length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {typeof stats.score === "number" && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs">
                  <span className="text-zinc-400">Score: </span>
                  <strong className="text-amber-300">{stats.score}</strong>
                </div>
              )}
              {typeof stats.rank === "number" && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs">
                  <span className="text-zinc-400">Placement: </span>
                  <strong className="text-zinc-100">#{stats.rank}</strong>
                </div>
              )}
              {typeof stats.total_players === "number" && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs">
                  <span className="text-zinc-400">Competitors: </span>
                  <strong className="text-zinc-100">{stats.total_players}</strong>
                </div>
              )}
            </div>
          )}

          <div className="mt-6">
            <ShareAccomplishmentToolbar
              slug={accomplishment.share_slug}
              title={accomplishment.title}
              username={owner.username}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
            <Link
              href={`/profile/${encodeURIComponent(owner.username)}`}
              className="text-xs font-semibold text-zinc-300 hover:text-amber-300"
            >
              View @{owner.username}&apos;s Full Profile
            </Link>
            <Link
              href="/chase"
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
            >
              <Swords className="h-3.5 w-3.5" /> Play CHASE &amp; Challenge Friends
            </Link>
          </div>
        </div>
      </div>
    </PageFrame>
  );
}
