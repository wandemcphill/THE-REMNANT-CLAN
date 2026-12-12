/**
 * Cross-game TRC Player Level (Level 0 provisional, Levels 1–70 verified mastery).
 *
 * Non-negotiable invariant:
 * - Computed EXCLUSIVELY from verified per-game competitive skill, evidence confidence,
 *   opponent diversity, and multi-game breadth.
 * - Money, coins, gift spending, DM unlocks, stickers, and followers NEVER alter Player Level.
 */

export interface GameCompetitiveEvidence {
  gameType: string;
  rating: number;
  rd: number;
  matchesCompleted: number;
  distinctOpponents: number;
}

export interface PlayerLevelConfig {
  minRankedMatchesForLevel1: number;
  singleGameLevelCap: number;
}

export const DEFAULT_PLAYER_LEVEL_CONFIG: PlayerLevelConfig = {
  minRankedMatchesForLevel1: 3,
  singleGameLevelCap: 52,
};

export interface PlayerLevelEvaluation {
  level: number;
  isProvisional: boolean;
  totalVerifiedMatches: number;
  qualifyingGamesCount: number;
  totalDistinctOpponents: number;
  crossGameMasteryScore: number;
  appliedBreadthCap: boolean;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeCrossGamePlayerLevel(
  gameEvidences: ReadonlyArray<GameCompetitiveEvidence>,
  config: PlayerLevelConfig = DEFAULT_PLAYER_LEVEL_CONFIG,
): PlayerLevelEvaluation {
  const validGames = gameEvidences.filter((g) => g.matchesCompleted > 0);
  const totalVerifiedMatches = validGames.reduce(
    (sum, g) => sum + Math.max(0, Math.trunc(g.matchesCompleted)),
    0,
  );
  const totalDistinctOpponents = validGames.reduce(
    (sum, g) => sum + Math.max(0, Math.trunc(g.distinctOpponents)),
    0,
  );

  if (totalVerifiedMatches < config.minRankedMatchesForLevel1) {
    return {
      level: 0,
      isProvisional: true,
      totalVerifiedMatches,
      qualifyingGamesCount: 0,
      totalDistinctOpponents,
      crossGameMasteryScore: 0,
      appliedBreadthCap: false,
    };
  }

  // Normalise each game independently (never add raw points across games!)
  const perGameNormalized = validGames
    .map((g) => {
      const skillNorm = clamp((g.rating - 1100) / 1100, 0, 1);
      const rdConf = clamp(1 - (g.rd - 50) / 300, 0.18, 1);
      const volumeConf = clamp(g.matchesCompleted / 15, 0.2, 1);
      const opponentConf = clamp(Math.max(1, g.distinctOpponents) / 6, 0.25, 1);
      return {
        gameType: g.gameType,
        matchesCompleted: g.matchesCompleted,
        effectiveSkill: skillNorm * rdConf * volumeConf * opponentConf,
      };
    })
    .sort((a, b) => b.effectiveSkill - a.effectiveSkill);

  const qualifyingGamesCount = perGameNormalized.filter(
    (g) => g.matchesCompleted >= 3,
  ).length;

  const weights = [0.78, 0.15, 0.07];
  let weightedSum = 0;
  for (let i = 0; i < Math.min(perGameNormalized.length, weights.length); i += 1) {
    weightedSum += perGameNormalized[i].effectiveSkill * weights[i];
  }

  // Small extra mastery bump when actively competing in 4+ games
  if (qualifyingGamesCount >= 4) {
    weightedSum = clamp(weightedSum + 0.03, 0, 1);
  }

  const crossGameMasteryScore = Number(clamp(weightedSum, 0, 1).toFixed(4));
  const curved = Math.pow(crossGameMasteryScore, 0.92);
  let level = 1 + Math.round(curved * 69);
  level = clamp(level, 1, 70);

  let appliedBreadthCap = false;
  if (qualifyingGamesCount < 2 && level > config.singleGameLevelCap) {
    level = config.singleGameLevelCap;
    appliedBreadthCap = true;
  }

  // Levels 53-70 require multi-game mastery + deep opponent diversity + match volume
  if (level > config.singleGameLevelCap) {
    if (totalDistinctOpponents < 10 || totalVerifiedMatches < 35) {
      level = Math.min(
        level,
        config.singleGameLevelCap +
          Math.floor(
            Math.min(18, Math.min(totalDistinctOpponents, 10) * 0.9 + Math.min(totalVerifiedMatches, 35) * 0.2),
          ),
      );
      appliedBreadthCap = true;
    }
  }

  return {
    level: clamp(level, 1, 70),
    isProvisional: false,
    totalVerifiedMatches,
    qualifyingGamesCount,
    totalDistinctOpponents,
    crossGameMasteryScore,
    appliedBreadthCap,
  };
}
