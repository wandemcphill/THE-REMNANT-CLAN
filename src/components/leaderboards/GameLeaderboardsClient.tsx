"use client";

import { useEffect, useState } from "react";
import { Flame, ShieldCheck, Trophy } from "lucide-react";
import { PlayerAvatarBadge } from "@/components/profile/PlayerAvatarBadge";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import type { ClanRole } from "@/types/database";

const GAME_TABS = [
  { id: "chase", label: "Chase" },
  { id: "quiz_arena", label: "Quiz Arena" },
  { id: "box_battle", label: "Box Games" },
  { id: "penalty_clash", label: "Penalty Clash" },
  { id: "dice_race", label: "Dice Race" },
  { id: "drop_zone", label: "Drop Zone" },
  { id: "roll_and_drop", label: "Roll & Drop" },
  { id: "quiz_game_show", label: "Game Show" },
] as const;

type GameTabId = (typeof GAME_TABS)[number]["id"];
type PeriodType = "weekly" | "seasonal" | "all_time";

const VALID_GAME_IDS = new Set<string>(GAME_TABS.map((t) => t.id));

function sanitizeGameId(raw?: string): GameTabId {
  if (raw && VALID_GAME_IDS.has(raw)) return raw as GameTabId;
  return "chase";
}

interface LeaderboardEntry {
  rank: number;
  user_id: string;
  rating: number;
  season_points: number;
  matches_completed: number;
  wins: number;
  win_rate: number;
  avg_performance: number;
  current_streak: number;
  best_streak: number;
  is_qualified: boolean;
  player?: {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    role: ClanRole;
    is_verified: boolean;
    player_level?: number;
    gifter_tier?: number;
  } | null;
}

export function GameLeaderboardsClient({
  viewerLevel,
  initialGame = "chase",
}: {
  viewerLevel: number | null;
  initialGame?: string;
}) {
  const [gameType, setGameType] = useState<GameTabId>(() => sanitizeGameId(initialGame));
  const [period, setPeriod] = useState<PeriodType>("seasonal");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [viewerEntry, setViewerEntry] = useState<LeaderboardEntry | null>(null);
  const [seasonTitle, setSeasonTitle] = useState<string>("Season 1");
  const [minMatches, setMinMatches] = useState<number>(3);
  const [algorithmVersion, setAlgorithmVersion] = useState<string>("trc_glicko2_v1");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    fetch(`/api/leaderboards/${encodeURIComponent(gameType)}?period=${period}&limit=50`)
      .then(async (r) => {
        const json = await r.json().catch(() => null);
        if (!r.ok) {
          throw new Error(json?.error || `Could not load standings (${r.status})`);
        }
        return json;
      })
      .then((json) => {
        if (cancelled) return;
        setEntries(Array.isArray(json?.entries) ? json.entries : []);
        setViewerEntry(
          json?.viewerEntry && typeof json.viewerEntry === "object"
            ? (json.viewerEntry as LeaderboardEntry)
            : null,
        );
        if (json?.season?.title) setSeasonTitle(json.season.title);
        if (typeof json?.minMatchesForQualification === "number") {
          setMinMatches(json.minMatchesForQualification);
        }
        if (json?.algorithmVersion) setAlgorithmVersion(json.algorithmVersion);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setEntries([]);
        setViewerEntry(null);
        setLoadError(
          err instanceof Error ? err.message : "Network error while loading leaderboard.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gameType, period]);

  const viewerInTopList = Boolean(
    viewerEntry && entries.some((e) => e.user_id === viewerEntry.user_id),
  );

  return (
    <div className="space-y-5">
      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
      />

      {/* Separation & Fairness Banner */}
      <div className="trc-card rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 text-xs">
          <div className="inline-flex items-center gap-1.5 font-bold text-[var(--trc-mint)]">
            <ShieldCheck className="h-4 w-4" />
            <span>Verified Competitive Standings · Separate Per-Game Tables</span>
          </div>
          <p className="text-[11px] text-[var(--trc-ink-muted)]">
            Every game maintains its own independent leaderboard and rating ({algorithmVersion}).
            Coins, gifts, stickers, and followers never boost competitive rank.
          </p>
        </div>

        {viewerLevel !== null ? (
          <div className="rounded-2xl border border-[var(--trc-blue)]/40 bg-[var(--trc-blue-soft)] px-4 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wider text-[var(--trc-ink-soft)] font-bold">
              Your TRC Player Level
            </div>
            <div className="text-base font-black text-[var(--trc-ink)]">
              {viewerLevel === 0 ? "Level 0 (Provisional)" : `Level ${viewerLevel} / 70`}
            </div>
          </div>
        ) : null}
      </div>

      {/* Game Selector Tabs (Strictly Separate Leaderboards) */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Game leaderboards">
        {GAME_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={gameType === tab.id}
            onClick={() => setGameType(tab.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
              gameType === tab.id ? "trc-btn-primary" : "trc-btn-quiet"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Period View Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: "weekly", label: "Weekly" },
              { id: "seasonal", label: seasonTitle },
              { id: "all_time", label: "All-Time" },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                period === p.id
                  ? "trc-btn-primary !min-h-0"
                  : "border border-[var(--trc-border)] text-[var(--trc-ink-soft)] hover:border-[var(--trc-flame)]/50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="text-[11px] text-[var(--trc-ink-muted)]">
          Qualification: {minMatches}+ verified ranked matches
        </span>
      </div>

      {loadError ? (
        <StatusBanner tone="error" title="Could not load rankings" message={loadError} />
      ) : null}

      {/* Signed-in Viewer's Own Standing when outside top 50 */}
      {!loading && viewerEntry && !viewerInTopList ? (
        <div className="rounded-2xl border border-[var(--trc-mint)]/45 bg-[var(--trc-mint-soft)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-sm font-black text-[var(--trc-mint)]">
              #{viewerEntry.rank}
            </span>
            <span className="font-bold text-[var(--trc-ink)]">
              Your Standing ({GAME_TABS.find((t) => t.id === gameType)?.label ?? gameType})
            </span>
          </div>
          <div className="flex items-center gap-4 tabular-nums">
            <span className="font-bold text-[var(--trc-flame)]">
              {Math.round(viewerEntry.rating)} Rating
            </span>
            <span className="text-[var(--trc-ink-soft)]">
              {viewerEntry.wins}/{viewerEntry.matches_completed} ({Math.round(viewerEntry.win_rate * 100)}% WR)
            </span>
          </div>
        </div>
      ) : null}

      {/* Leaderboard List */}
      {loading ? (
        <LoadingSkeleton rows={6} dense />
      ) : entries.length === 0 ? (
        <div className="trc-card rounded-3xl p-8 text-center space-y-2">
          <Trophy className="mx-auto h-7 w-7 text-[var(--trc-flame)]" />
          <div className="text-sm font-bold text-[var(--trc-ink)]">
            No verified matches yet for this period
          </div>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Play ranked matches in {GAME_TABS.find((t) => t.id === gameType)?.label ?? gameType} to
            qualify for this leaderboard.
          </p>
        </div>
      ) : (
        <div className="trc-card rounded-3xl divide-y divide-[var(--trc-border)] overflow-hidden">
          {entries.map((entry) => (
            <div
              key={entry.user_id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-white/[0.02]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 text-center font-mono text-sm font-black text-[var(--trc-flame)] shrink-0">
                  #{entry.rank}
                </div>
                {entry.player ? (
                  <PlayerAvatarBadge
                    userId={entry.player.id}
                    username={entry.player.username}
                    displayName={entry.player.display_name}
                    avatarUrl={entry.player.avatar_url}
                    playerLevel={entry.player.player_level}
                    gifterTier={entry.player.gifter_tier}
                    isVerified={entry.player.is_verified}
                    onOpenProfile={(uid) => setDrawerUserId(uid)}
                  />
                ) : (
                  <span className="font-semibold">Player {entry.user_id.slice(0, 6)}</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                <div className="text-right">
                  <div className="font-bold text-[var(--trc-mint)] text-sm">
                    {Math.round(entry.rating)}
                  </div>
                  <div className="text-[10px] text-[var(--trc-ink-muted)]">Rating</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold text-[var(--trc-ink)]">
                    {entry.wins}/{entry.matches_completed}
                  </div>
                  <div className="text-[10px] text-[var(--trc-ink-muted)]">
                    {Math.round(entry.win_rate * 100)}% WR
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-flex items-center gap-0.5 font-semibold text-[var(--trc-flame)]">
                    <Flame className="h-3 w-3" />
                    {entry.best_streak}
                  </div>
                  <div className="text-[10px] text-[var(--trc-ink-muted)]">Best streak</div>
                </div>
                {!entry.is_qualified ? (
                  <span className="rounded-full border border-[var(--trc-border)] px-2 py-0.5 text-[10px] text-[var(--trc-ink-muted)]">
                    Provisional
                  </span>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
