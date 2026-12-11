"use client";

import { useEffect, useState } from "react";
import { Flame, Loader2, ShieldCheck, Trophy } from "lucide-react";
import { PlayerAvatarBadge } from "@/components/profile/PlayerAvatarBadge";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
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

type PeriodType = "weekly" | "seasonal" | "all_time";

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
  const [gameType, setGameType] = useState(initialGame);
  const [period, setPeriod] = useState<PeriodType>("seasonal");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [seasonTitle, setSeasonTitle] = useState<string>("Season 1");
  const [minMatches, setMinMatches] = useState<number>(3);
  const [algorithmVersion, setAlgorithmVersion] = useState<string>("trc_glicko2_v1");
  const [loading, setLoading] = useState(true);
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/leaderboards/${encodeURIComponent(gameType)}?period=${period}&limit=50`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        setEntries(Array.isArray(json.entries) ? json.entries : []);
        if (json.season?.title) setSeasonTitle(json.season.title);
        if (typeof json.minMatchesForQualification === "number") {
          setMinMatches(json.minMatchesForQualification);
        }
        if (json.algorithmVersion) setAlgorithmVersion(json.algorithmVersion);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gameType, period]);

  return (
    <div className="space-y-5">
      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
      />

      {/* Separation & Fairness Banner */}
      <div className="trc-card rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 text-xs">
          <div className="inline-flex items-center gap-1.5 font-bold text-amber-300">
            <ShieldCheck className="h-4 w-4" />
            <span>Verified Competitive Standings · Separate Per-Game Tables</span>
          </div>
          <p className="text-[11px] opacity-80">
            Every game maintains its own independent leaderboard and rating ({algorithmVersion}).
            Coins, gifts, stickers, and followers never boost competitive rank.
          </p>
        </div>

        {viewerLevel !== null ? (
          <div className="rounded-2xl border border-indigo-400/40 bg-indigo-500/15 px-4 py-2 text-right">
            <div className="text-[10px] uppercase tracking-wider text-indigo-200 font-bold">
              Your TRC Player Level
            </div>
            <div className="text-base font-black text-white">
              {viewerLevel === 0 ? "Level 0 (Provisional)" : `Level ${viewerLevel} / 70`}
            </div>
          </div>
        ) : null}
      </div>

      {/* Game Selector Tabs (Strictly Separate Leaderboards) */}
      <div className="flex flex-wrap gap-1.5">
        {GAME_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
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
              className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                period === p.id
                  ? "bg-amber-400 text-black"
                  : "border border-[var(--trc-border)] opacity-80"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="text-[11px] opacity-70">
          Qualification: {minMatches}+ verified ranked matches
        </span>
      </div>

      {/* Leaderboard List */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-xs opacity-75 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading standings...</span>
        </div>
      ) : entries.length === 0 ? (
        <div className="trc-card rounded-3xl p-8 text-center space-y-2">
          <Trophy className="mx-auto h-7 w-7 text-amber-400/70" />
          <div className="text-sm font-bold">No verified matches yet for this period</div>
          <p className="text-xs opacity-75">
            Play ranked matches in {GAME_TABS.find((t) => t.id === gameType)?.label ?? gameType} to qualify for this leaderboard.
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
                <div className="w-8 text-center font-mono text-sm font-black text-amber-300 shrink-0">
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
                  <div className="font-bold text-amber-300 text-sm">
                    {Math.round(entry.rating)}
                  </div>
                  <div className="text-[10px] opacity-65">Rating</div>
                </div>
                <div className="text-right">
                  <div className="font-semibold">
                    {entry.wins}/{entry.matches_completed}
                  </div>
                  <div className="text-[10px] opacity-65">
                    {Math.round(entry.win_rate * 100)}% WR
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-flex items-center gap-0.5 font-semibold text-orange-300">
                    <Flame className="h-3 w-3" />
                    {entry.best_streak}
                  </div>
                  <div className="text-[10px] opacity-65">Best streak</div>
                </div>
                {!entry.is_qualified ? (
                  <span className="rounded-full border border-zinc-600 px-2 py-0.5 text-[10px] opacity-70">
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
