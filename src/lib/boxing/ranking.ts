import {
  DEFAULT_GLICKO_RATING,
  DEFAULT_GLICKO_RD,
  DEFAULT_GLICKO_VOLATILITY,
  computeAntiBoostWeight,
  updateGlicko2Rating,
  type PlayerRatingSnapshot,
} from "@/lib/progression/glicko2";
import type {
  BoxerCompetitiveMetrics,
  BoxingLeaderboardEntry,
  LeaderboardCategory,
} from "./ecosystem-types";

export const PRO_LEADERBOARD_MIN_BOUTS = 3;

export interface RankMapResult {
  overallRankByFighter: Map<string, number>;
  divisionRankByFighter: Map<string, number>;
}

/**
 * Computes numeric rank positions (#1 = highest rating) cleanly separate from Glicko-2 scores.
 */
export function computeBoxerRankPositions(
  fighters: ReadonlyArray<
    Pick<BoxerCompetitiveMetrics, "fighterId" | "division" | "rating" | "proWins" | "proKos">
  >,
): RankMapResult {
  const sortFn = (
    a: Pick<BoxerCompetitiveMetrics, "rating" | "proWins" | "proKos" | "fighterId">,
    b: Pick<BoxerCompetitiveMetrics, "rating" | "proWins" | "proKos" | "fighterId">,
  ) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.proWins !== a.proWins) return b.proWins - a.proWins;
    if (b.proKos !== a.proKos) return b.proKos - a.proKos;
    return a.fighterId.localeCompare(b.fighterId);
  };

  const overallSorted = [...fighters].sort(sortFn);
  const overallRankByFighter = new Map<string, number>();
  overallSorted.forEach((f, idx) => overallRankByFighter.set(f.fighterId, idx + 1));

  const byDiv = new Map<string, typeof overallSorted>();
  for (const f of overallSorted) {
    if (!byDiv.has(f.division)) byDiv.set(f.division, []);
    byDiv.get(f.division)!.push(f);
  }
  const divisionRankByFighter = new Map<string, number>();
  for (const group of byDiv.values()) {
    group.forEach((f, idx) => divisionRankByFighter.set(f.fighterId, idx + 1));
  }

  return { overallRankByFighter, divisionRankByFighter };
}

export interface ProBoutRatingInput {
  red: PlayerRatingSnapshot;
  blue: PlayerRatingSnapshot;
  outcomeForRed: "win" | "loss" | "draw";
  /** Same-pair count inside rolling 24h anti-boosting window */
  recentPairMatchesInWindow: number;
  /** True only when official ranked bout or sanctioned tournament; practice returns unchanged snapshots */
  countsForProRanking: boolean;
}

/**
 * Updates both fighters' Glicko-2 ratings using verified match results ONLY.
 * Practice bouts return identical ratings cleanly without touching professional progression.
 * Anti-boosting weight decays repeat-pair farming beyond 2 bouts in 24h.
 */
export function calculateProBoutGlicko2(input: ProBoutRatingInput): {
  nextRed: PlayerRatingSnapshot;
  nextBlue: PlayerRatingSnapshot;
  appliedWeight: number;
} {
  if (!input.countsForProRanking) {
    return {
      nextRed: { ...input.red },
      nextBlue: { ...input.blue },
      appliedWeight: 0,
    };
  }

  const weight = computeAntiBoostWeight(input.recentPairMatchesInWindow, 2);
  const redScore = input.outcomeForRed === "win" ? 1 : input.outcomeForRed === "draw" ? 0.5 : 0;
  const blueScore = 1 - redScore;

  // Higher-rated opponents drive stronger deltas; KOs do not grant unbalanced fixed rating bonuses
  const nextRed = updateGlicko2Rating(input.red, [
    {
      opponentRating: input.blue.rating,
      opponentRd: input.blue.rd,
      score: redScore,
      weight,
    },
  ]);

  const nextBlue = updateGlicko2Rating(input.blue, [
    {
      opponentRating: input.red.rating,
      opponentRd: input.red.rd,
      score: blueScore,
      weight,
    },
  ]);

  return { nextRed, nextBlue, appliedWeight: weight };
}

export function defaultBoxerGlicko(): PlayerRatingSnapshot {
  return {
    rating: DEFAULT_GLICKO_RATING,
    rd: DEFAULT_GLICKO_RD,
    volatility: DEFAULT_GLICKO_VOLATILITY,
  };
}

export function isBoxerQualifiedForLeaderboard(
  metrics: Pick<BoxerCompetitiveMetrics, "proFights" | "inGoodStanding" | "lastProMatchAt">,
  nowMs = Date.now(),
): boolean {
  if (!metrics.inGoodStanding) return false;
  if (metrics.proFights < PRO_LEADERBOARD_MIN_BOUTS) return false;
  if (metrics.lastProMatchAt) {
    const daysSinceLast = (nowMs - Date.parse(metrics.lastProMatchAt)) / (1000 * 60 * 60 * 24);
    if (daysSinceLast > 60) return false;
  }
  return true;
}

export function buildBoxingLeaderboard(params: {
  boxers: readonly BoxerCompetitiveMetrics[];
  category: LeaderboardCategory;
  division?: string;
}): BoxingLeaderboardEntry[] {
  const { boxers, category, division } = params;
  const filtered =
    category === "division" && division
      ? boxers.filter((b) => b.division.toLowerCase() === division.toLowerCase())
      : [...boxers];

  const mapped = filtered.map((b) => ({
    fighterId: b.fighterId,
    name: b.name,
    division: b.division,
    fightingStyle: b.fightingStyle,
    rating: Number(b.rating.toFixed(1)),
    rd: Number(b.rd.toFixed(1)),
    proRecord: `${b.proWins}-${b.proLosses}-${b.proDraws}`,
    proWins: b.proWins,
    proKos: b.proKos,
    knockoutPercentage: b.knockoutPercentage,
    bestWinStreak: b.bestWinStreak,
    championshipsWon: b.championshipsWon,
    championshipDefences: b.championshipDefences,
    qualified: isBoxerQualifiedForLeaderboard(b),
  }));

  mapped.sort((a, b) => {
    // Qualified fighters outrank provisional / inactive fighters on public rankings
    if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
    switch (category) {
      case "most_wins":
        return b.proWins - a.proWins || b.rating - a.rating;
      case "most_kos":
        return b.proKos - a.proKos || b.knockoutPercentage - a.knockoutPercentage;
      case "ko_percentage":
        return b.knockoutPercentage - a.knockoutPercentage || b.proKos - a.proKos;
      case "best_streak":
        return b.bestWinStreak - a.bestWinStreak || b.rating - a.rating;
      case "most_championships":
        return b.championshipsWon - a.championshipsWon || b.championshipDefences - a.championshipDefences;
      case "most_title_defences":
        return b.championshipDefences - a.championshipDefences || b.championshipsWon - a.championshipsWon;
      case "pound_for_pound":
      case "division":
      default:
        return b.rating - a.rating || b.proWins - a.proWins;
    }
  });

  return mapped.map((row, idx) => ({
    ...row,
    rankPosition: idx + 1,
  }));
}
