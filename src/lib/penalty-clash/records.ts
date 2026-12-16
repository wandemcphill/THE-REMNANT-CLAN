/**
 * Pure statistics + leaderboard helpers.
 *
 * Leaderboards only count COMPETITIVE HUMAN channels. Computer and Career results are practice against a
 * seeded AI and Practice drills are unrated, so none of them may feed a public ranking.
 */

import type { PcLeaderboardEntry, PcLeaderboardMetric, PcProfileRef, PcStatsRow } from "./types";

export const LEADERBOARD_CHANNELS = ["quick_friendly", "friend_room", "tournament"] as const;

const METRIC_FIELD: Record<PcLeaderboardMetric, (r: PcStatsRow) => number> = {
  wins: (r) => r.wins,
  goals: (r) => r.goalsScored,
  saves: (r) => r.savesMade,
  win_streak: (r) => r.bestWinStreak,
  tournament_wins: (r) => r.tournamentWins,
};

/** Aggregate per-channel rows into a ranked list (ties share the lower rank by played count, then stable by user id). */
export function aggregateLeaderboard(
  rows: readonly PcStatsRow[],
  metric: PcLeaderboardMetric,
  profiles: ReadonlyMap<string, PcProfileRef>,
  limit: number,
): PcLeaderboardEntry[] {
  const allowed = metric === "tournament_wins" ? new Set(["tournament"]) : new Set<string>(LEADERBOARD_CHANNELS);
  const pick = METRIC_FIELD[metric];
  const acc = new Map<string, { value: number; played: number; wins: number }>();
  for (const r of rows) {
    if (!allowed.has(r.channel)) continue;
    const cur = acc.get(r.userId) ?? { value: 0, played: 0, wins: 0 };
    // Streaks are a per-channel best; the leaderboard shows the best single-channel streak, other metrics add up.
    cur.value = metric === "win_streak" ? Math.max(cur.value, pick(r)) : cur.value + pick(r);
    cur.played += r.shootoutsPlayed;
    cur.wins += r.wins;
    acc.set(r.userId, cur);
  }
  return [...acc.entries()]
    .filter(([, v]) => v.value > 0)
    .sort((a, b) => b[1].value - a[1].value || a[1].played - b[1].played || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([userId, v], i) => {
      const p = profiles.get(userId);
      return {
        rank: i + 1,
        userId,
        username: p?.username ?? "member",
        displayName: p?.displayName ?? "Member",
        value: v.value,
        shootoutsPlayed: v.played,
        wins: v.wins,
      };
    });
}

export function conversionRate(row: Pick<PcStatsRow, "penaltiesTaken" | "goalsScored"> | undefined): number {
  if (!row || row.penaltiesTaken === 0) return 0;
  return Math.round((row.goalsScored / row.penaltiesTaken) * 1000) / 10;
}

export function saveRate(row: Pick<PcStatsRow, "penaltiesFaced" | "savesMade"> | undefined): number {
  if (!row || row.penaltiesFaced === 0) return 0;
  return Math.round((row.savesMade / row.penaltiesFaced) * 1000) / 10;
}
