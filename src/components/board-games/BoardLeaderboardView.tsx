"use client";

import { useEffect, useState } from "react";
import { Globe, Trophy, Users } from "lucide-react";
import type { GameId } from "@/lib/board-games/model";

interface LeaderboardRow {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isFriend: boolean;
  rating: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  points: number;
  averageScore: number;
  bestScore: number;
  captures: number;
  kings: number;
  streak: number;
  bestStreak: number;
}

const PERIODS: Array<{ id: "daily" | "weekly" | "monthly" | "seasonal" | "all_time"; label: string }> = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "seasonal", label: "Seasonal" },
  { id: "all_time", label: "All-Time" },
];

export function BoardLeaderboardView({
  initialGame,
  signedIn,
}: {
  initialGame: GameId;
  signedIn: boolean;
}) {
  const [game, setGame] = useState<GameId>(initialGame);
  const [scope, setScope] = useState<"global" | "friends">("global");
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "seasonal" | "all_time">("all_time");
  const [ruleset, setRuleset] = useState(initialGame === "checkers" ? "english_american" : "");
  const [category, setCategory] = useState("rating");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setGame(initialGame);
    setRuleset(initialGame === "checkers" ? "english_american" : "");
    setCategory("rating");
  }, [initialGame]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({ game, period, category });
    if (ruleset) params.set("ruleset", ruleset);
    if (scope === "friends") params.set("friends", "1");
    fetch(`/api/board-games/leaderboard?${params.toString()}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        setRows(json.ok && Array.isArray(json.rows) ? json.rows : []);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [game, scope, period, ruleset, category]);

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">TRC Competitive Leaderboards</h2>
          <p className="mt-1 text-sm text-slate-400">
            Independent server-verified rankings for Scrabble and each Checkers ruleset. Solo computer practice never inflates ratings.
          </p>
        </div>
        <div className="flex items-center gap-1 self-start rounded-xl border border-white/10 bg-[#131820] p-1">
          <button
            type="button"
            onClick={() => {
              setGame("scrabble");
              setRuleset("");
              setCategory("rating");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              game === "scrabble" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
            }`}
          >
            Scrabble Rankings
          </button>
          <button
            type="button"
            onClick={() => {
              setGame("checkers");
              setRuleset("english_american");
              setCategory("rating");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              game === "checkers" ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-300 hover:text-white"
            }`}
          >
            Checkers Rankings
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#131820] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
            <button
              type="button"
              onClick={() => setScope("global")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                scope === "global" ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Globe className="h-3.5 w-3.5" /> Global
            </button>
            <button
              type="button"
              disabled={!signedIn}
              title={signedIn ? "Mutual TRC friends leaderboard" : "Sign in to view your friends"}
              onClick={() => setScope("friends")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium disabled:opacity-40 ${
                scope === "friends" ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              <Users className="h-3.5 w-3.5" /> Friends
            </button>
          </div>

          {game === "checkers" ? (
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
              <button
                type="button"
                onClick={() => setRuleset("english_american")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  ruleset === "english_american" ? "bg-emerald-700 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                8×8 English
              </button>
              <button
                type="button"
                onClick={() => setRuleset("international_draughts")}
                className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                  ruleset === "international_draughts" ? "bg-emerald-700 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                10×10 International
              </button>
            </div>
          ) : (
            <select
              aria-label="Scrabble ruleset filter"
              value={ruleset}
              onChange={(e) => setRuleset(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-slate-200"
            >
              <option value="">All Scrabble Rulesets</option>
              <option value="standard_english">Standard English</option>
              <option value="tournament_challenge">Tournament Challenge</option>
              <option value="nigerian_pack_scrabble">Nigerian Vocab Pack</option>
            </select>
          )}

          <select
            aria-label="Sort leaderboard category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-3 py-2 text-xs text-slate-200"
          >
            <option value="rating">Sort: Rating</option>
            <option value="wins">Sort: Wins</option>
            <option value="win_rate">Sort: Win %</option>
            <option value="games">Sort: Matches Played</option>
            {game === "scrabble" ? (
              <>
                <option value="points">Sort: Total Points</option>
                <option value="avg_score">Sort: Avg Score</option>
                <option value="best_score">Sort: Best Single Game</option>
              </>
            ) : (
              <>
                <option value="captures">Sort: Total Captures</option>
                <option value="kings">Sort: Kings Created</option>
              </>
            )}
          </select>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-white/10 bg-[#0B0E14] p-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium ${
                period === p.id ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#131820]">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading verified rankings…</div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            No verified multiplayer matches recorded in this window yet.
          </div>
        ) : (
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/10 bg-[#0F131B] text-xs text-slate-400">
                <th className="w-16 px-4 py-3.5 font-medium">Rank</th>
                <th className="px-4 py-3.5 font-medium">Player</th>
                <th className="px-4 py-3.5 text-right font-medium">Rating</th>
                <th className="px-4 py-3.5 text-right font-medium">Played</th>
                <th className="px-4 py-3.5 text-right font-medium">W / L / D</th>
                <th className="px-4 py-3.5 text-right font-medium">Win %</th>
                {game === "scrabble" ? (
                  <>
                    <th className="px-4 py-3.5 text-right font-medium">Points</th>
                    <th className="px-4 py-3.5 text-right font-medium">Avg</th>
                    <th className="px-4 py-3.5 text-right font-medium">Best</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3.5 text-right font-medium">Captures</th>
                    <th className="px-4 py-3.5 text-right font-medium">Kings</th>
                  </>
                )}
                <th className="px-4 py-3.5 text-right font-medium">Streak</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-sm">
              {rows.map((e) => (
                <tr key={e.userId} className="transition-colors hover:bg-white/[0.03]">
                  <td className="px-4 py-3.5 font-mono tabular-nums text-slate-300">
                    {e.rank === 1 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#D4A359]">
                        <Trophy className="h-3.5 w-3.5" /> #1
                      </span>
                    ) : (
                      `#${e.rank}`
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D4A359] text-xs font-bold text-[#0C0F14]">
                        {e.displayName.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <p className="font-medium leading-tight text-white">{e.displayName}</p>
                        <p className="text-xs text-slate-400">@{e.username}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-[#D4A359]">{e.rating}</td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-300">{e.matches}</td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-300">
                    {e.wins} / {e.losses} / {e.draws}
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-emerald-400">
                    {(e.winRate * 100).toFixed(1)}%
                  </td>
                  {game === "scrabble" ? (
                    <>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{e.points.toLocaleString()}</td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{e.averageScore}</td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{e.bestScore}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{e.captures}</td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-200">{e.kings}</td>
                    </>
                  )}
                  <td className="px-4 py-3.5 text-right font-mono tabular-nums text-amber-300">{e.streak}W</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
