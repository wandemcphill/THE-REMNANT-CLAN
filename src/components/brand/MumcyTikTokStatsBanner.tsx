import { ExternalLink, Heart, Users, Radio, Sparkles } from "lucide-react";
import { formatTikTokCompact, type MumcyTikTokStats } from "@/lib/tiktok-stats";

interface MumcyTikTokStatsBannerProps {
  stats: MumcyTikTokStats;
  displayName?: string;
  compact?: boolean;
}

export function MumcyTikTokStatsBanner({
  stats,
  displayName = "Mumcy Imisi",
  compact = false,
}: MumcyTikTokStatsBannerProps) {
  if (compact) {
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-2.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-4 py-2.5 hover:border-[var(--trc-blue)]/50 transition"
          title={`${stats.followerCount.toLocaleString()} TikTok Followers on ${stats.handle}`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/30 text-[var(--trc-blue)]">
            <Users className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-black text-[var(--trc-ink)] tabular-nums">
                {formatTikTokCompact(stats.followerCount)}
              </span>
              <span className="text-[11px] font-semibold text-[var(--trc-blue)] tabular-nums">
                ({stats.followerCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)] group-hover:text-[var(--trc-blue)]">
              TikTok Followers · {stats.handle}
            </div>
          </div>
        </a>

        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline-flex items-center gap-2.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-4 py-2.5 hover:border-rose-400/50 transition"
          title={`${stats.heartCount.toLocaleString()} Total Likes on ${stats.handle}`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-400">
            <Heart className="h-4 w-4 fill-rose-500/25" />
          </div>
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-black text-[var(--trc-ink)] tabular-nums">
                {formatTikTokCompact(stats.heartCount)}
              </span>
              <span className="text-[11px] font-semibold text-rose-400 tabular-nums">
                ({stats.heartCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--trc-ink-muted)] group-hover:text-rose-400">
              Total TikTok Likes
            </div>
          </div>
        </a>
      </div>
    );
  }

  return (
    <section className="trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Official TikTok Creator Audience
          </div>
          <h2 className="mt-0.5 flex flex-wrap items-center gap-2 font-display text-base font-bold text-[var(--trc-ink)] sm:text-lg">
            <span>{displayName} ({stats.handle})</span>
            {stats.isLiveSynced && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--trc-mint)]/40 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-mint)]">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--trc-mint)] animate-pulse" />
                Live Synced from TikTok
              </span>
            )}
          </h2>
        </div>

        <a
          href={stats.profileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/10 px-3.5 py-2 text-xs font-extrabold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/18 transition"
        >
          <Radio className="h-3.5 w-3.5 text-rose-400" />
          <span>View {stats.handle} on TikTok</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--trc-border)] rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)]">
        <div className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/30 text-[var(--trc-blue)]">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-[var(--trc-ink)] tabular-nums">
                {formatTikTokCompact(stats.followerCount)}
              </span>
              <span className="text-xs font-bold text-[var(--trc-blue)] tabular-nums">
                ({stats.followerCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
              Total TikTok Followers
            </div>
          </div>
        </div>

        <div className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 border border-rose-500/30 text-rose-400">
            <Heart className="h-5 w-5 fill-rose-500/25" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-[var(--trc-ink)] tabular-nums">
                {formatTikTokCompact(stats.heartCount)}
              </span>
              <span className="text-xs font-bold text-rose-400 tabular-nums">
                ({stats.heartCount.toLocaleString()})
              </span>
            </div>
            <div className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
              Total TikTok Likes (Hearts)
            </div>
          </div>
        </div>

        <div className="p-4 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 border border-[var(--trc-mint)]/30 text-[var(--trc-mint)]">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-black text-[var(--trc-ink)] tabular-nums">
                {stats.followingCount.toLocaleString()}
              </span>
            </div>
            <div className="text-[11px] font-semibold text-[var(--trc-ink-muted)]">
              Following on TikTok
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
