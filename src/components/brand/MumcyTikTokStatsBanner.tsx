import { ExternalLink, Heart, Users, Radio, Sparkles } from "lucide-react";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";

interface MumcyTikTokStatsBannerProps {
  stats: MumcyTikTokStats;
  compact?: boolean;
}

export function MumcyTikTokStatsBanner({
  stats,
  compact = false,
}: MumcyTikTokStatsBannerProps) {
  if (compact) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-black/55 backdrop-blur-md px-4 py-2.5 hover:border-amber-400 transition"
          title={`${stats.followerCount.toLocaleString()} TikTok Followers on ${stats.handle}`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/15 border border-amber-400/35 text-amber-300">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-black text-white tabular-nums">
                {formatTikTokCompact(stats.followerCount)}
              </span>
              <span className="text-[11px] font-semibold text-amber-200 tabular-nums">
                ({stats.followerCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 group-hover:text-amber-300">
              TikTok Followers · {stats.handle}
            </div>
          </div>
        </a>

        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-2.5 rounded-2xl border border-rose-500/40 bg-black/55 backdrop-blur-md px-4 py-2.5 hover:border-rose-400 transition"
          title={`${stats.heartCount.toLocaleString()} Total Likes on ${stats.handle}`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400">
            <Heart className="h-4 w-4 fill-rose-500/30" />
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-black text-white tabular-nums">
                {formatTikTokCompact(stats.heartCount)}
              </span>
              <span className="text-[11px] font-semibold text-rose-200 tabular-nums">
                ({stats.heartCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 group-hover:text-rose-300">
              Total TikTok Likes
            </div>
          </div>
        </a>
      </div>
    );
  }

  return (
    <section className="trc-card-glow rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
            <Sparkles className="h-3.5 w-3.5" /> Official TikTok Creator Audience
          </div>
          <h2 className="mt-0.5 text-base sm:text-lg font-black text-white flex flex-wrap items-center gap-2">
            <span>Mumcy Imisi ({stats.handle})</span>
            {stats.isLiveSynced && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Synced from TikTok
              </span>
            )}
          </h2>
        </div>

        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/20 transition"
        >
          <Radio className="h-3.5 w-3.5 text-rose-400" />
          <span>View {stats.handle} on TikTok</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-amber-400/30 bg-black/40 p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-400/35 text-amber-300">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white tabular-nums">
                {formatTikTokCompact(stats.followerCount)}
              </span>
              <span className="text-xs font-bold text-amber-300 tabular-nums">
                ({stats.followerCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">
              Total TikTok Followers
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-rose-500/30 bg-black/40 p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400">
            <Heart className="h-5 w-5 fill-rose-500/30" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white tabular-nums">
                {formatTikTokCompact(stats.heartCount)}
              </span>
              <span className="text-xs font-bold text-rose-300 tabular-nums">
                ({stats.heartCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">
              Total TikTok Likes (Hearts)
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/40 p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-white tabular-nums">
                {stats.followingCount.toLocaleString()}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-zinc-400">
              Following on TikTok
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
