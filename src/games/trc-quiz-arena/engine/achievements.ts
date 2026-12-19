import type {
  AchievementDefinition,
  AchievementId,
  AchievementProgress,
  LocalStats,
  QuizSessionResult,
} from '../types';

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first-show',
    title: 'Studio Debut',
    description: 'Complete your very first TRC Quiz Arena broadcast.',
    rarity: 'bronze',
    accentHex: '#F59E0B',
    iconKey: 'mic',
  },
  {
    id: 'first-win',
    title: 'Center Podium',
    description: 'Finish 1st place in any studio round.',
    rarity: 'silver',
    accentHex: '#38BDF8',
    iconKey: 'crown',
  },
  {
    id: 'streak-3',
    title: 'Hot Streak',
    description: 'Answer 3 consecutive questions correctly.',
    rarity: 'bronze',
    accentHex: '#FB923C',
    iconKey: 'flame',
  },
  {
    id: 'streak-5',
    title: 'On Fire',
    description: 'Answer 5 consecutive questions correctly.',
    rarity: 'silver',
    accentHex: '#F97360',
    iconKey: 'zap',
  },
  {
    id: 'streak-7',
    title: 'Unstoppable Force',
    description: 'Reach a 7-answer winning streak in one show.',
    rarity: 'gold',
    accentHex: '#F5B731',
    iconKey: 'star',
  },
  {
    id: 'flawless-round',
    title: 'Flawless Broadcast',
    description: 'Finish a full round with 100% accuracy.',
    rarity: 'gold',
    accentHex: '#34D399',
    iconKey: 'sparkles',
  },
  {
    id: 'beat-champion',
    title: 'Giant Slayer',
    description: 'Finish 1st place against Champion AI rivals.',
    rarity: 'gold',
    accentHex: '#FBBF24',
    iconKey: 'shield',
  },
  {
    id: 'beat-grandmaster',
    title: 'Grandmaster Breaker',
    description: 'Finish 1st place against elite Grandmaster AI rivals.',
    rarity: 'mythic',
    accentHex: '#C084FC',
    iconKey: 'trophy',
  },
  {
    id: 'no-lifelines-win',
    title: 'Pure Instinct',
    description: 'Claim 1st place without using any power-up lifeline.',
    rarity: 'gold',
    accentHex: '#22D3EE',
    iconKey: 'brain',
  },
  {
    id: 'lifeline-master',
    title: 'Show Producer',
    description: 'Use all three power-ups strategically in one show.',
    rarity: 'silver',
    accentHex: '#F472B6',
    iconKey: 'users',
  },
  {
    id: 'daily-first',
    title: 'Daily Contender',
    description: 'Complete a Daily Featured Challenge spotlight.',
    rarity: 'silver',
    accentHex: '#60A5FA',
    categoryGroup: 'championship',
    iconKey: 'calendar',
  },
  {
    id: 'daily-champion',
    title: 'Daily Crown',
    description: 'Finish 1st place in any Daily Rotating Challenge.',
    rarity: 'mythic',
    accentHex: '#F5B731',
    categoryGroup: 'championship',
    isChampionshipExclusive: true,
    iconKey: 'crown',
  },
  {
    id: 'daily-streak-3',
    title: 'Three-Day Flame',
    description: 'Complete the Daily Challenge 3 consecutive days.',
    rarity: 'gold',
    accentHex: '#FB923C',
    categoryGroup: 'championship',
    isChampionshipExclusive: true,
    iconKey: 'flame',
  },
  {
    id: 'daily-streak-7',
    title: 'Seven-Day Monarch',
    description: 'Hold a 7-day Daily Rotating Challenge streak.',
    rarity: 'mythic',
    accentHex: '#FDE047',
    categoryGroup: 'championship',
    isChampionshipExclusive: true,
    iconKey: 'star',
  },
  {
    id: 'daily-global-top3',
    title: 'Global Top 3',
    description: 'Claim a Top 3 spot on the Daily Global Leaderboard.',
    rarity: 'mythic',
    accentHex: '#38BDF8',
    categoryGroup: 'championship',
    isChampionshipExclusive: true,
    iconKey: 'trophy',
  },
  {
    id: 'veteran-5',
    title: 'Arena Veteran',
    description: 'Complete 5 total studio rounds.',
    rarity: 'gold',
    accentHex: '#F5B731',
    categoryGroup: 'skill',
    iconKey: 'award',
  },
];

export const ACHIEVEMENT_MAP: Record<AchievementId, AchievementDefinition> =
  Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a])) as Record<
    AchievementId,
    AchievementDefinition
  >;

export const RARITY_LABEL: Record<AchievementDefinition['rarity'], string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  mythic: 'Championship',
};

export function createEmptyAchievementProgress(): AchievementProgress {
  return {
    unlockedIds: [],
    unlockedAtById: {},
  };
}

/**
 * Evaluates a completed quiz session against all 16 studio & championship milestones.
 * Returns both the updated progress record and the list of newly unlocked badges.
 */
export function evaluateSessionAchievements(params: {
  previous: AchievementProgress;
  result: QuizSessionResult;
  statsAfterSession: LocalStats;
  dailyStreakDays?: number;
  dailyLeaderboardRank?: number | null;
  nowIso?: string;
}): {
  nextProgress: AchievementProgress;
  newlyUnlocked: AchievementDefinition[];
} {
  const {
    previous,
    result,
    statsAfterSession,
    dailyStreakDays = 0,
    dailyLeaderboardRank = null,
    nowIso = new Date().toISOString(),
  } = params;
  const already = new Set<AchievementId>(previous.unlockedIds);
  const newlyUnlocked: AchievementDefinition[] = [];

  const check = (id: AchievementId, condition: boolean) => {
    if (condition && !already.has(id)) {
      already.add(id);
      const def = ACHIEVEMENT_MAP[id];
      if (def) newlyUnlocked.push(def);
    }
  };

  check('first-show', statsAfterSession.gamesPlayed >= 1);
  check('first-win', result.finalRank === 1);
  check('streak-3', result.bestStreak >= 3);
  check('streak-5', result.bestStreak >= 5);
  check('streak-7', result.bestStreak >= 7);
  check(
    'flawless-round',
    result.totalQuestions > 0 && result.accuracyPercent === 100
  );
  check(
    'beat-champion',
    result.finalRank === 1 &&
      (result.config.aiLevel === 'champion' ||
        result.config.aiLevel === 'grandmaster')
  );
  check(
    'beat-grandmaster',
    result.finalRank === 1 && result.config.aiLevel === 'grandmaster'
  );
  check(
    'no-lifelines-win',
    result.finalRank === 1 && (result.powerUpsUsedCount ?? 0) === 0
  );
  check('lifeline-master', (result.powerUpsUsedCount ?? 0) >= 3);
  check('daily-first', result.mode === 'daily');
  check('daily-champion', result.mode === 'daily' && result.finalRank === 1);
  check('daily-streak-3', dailyStreakDays >= 3);
  check('daily-streak-7', dailyStreakDays >= 7);
  check(
    'daily-global-top3',
    result.mode === 'daily' &&
      dailyLeaderboardRank !== null &&
      dailyLeaderboardRank >= 1 &&
      dailyLeaderboardRank <= 3
  );
  check('veteran-5', statsAfterSession.gamesPlayed >= 5);

  const nextUnlockedAt = { ...previous.unlockedAtById };
  for (const badge of newlyUnlocked) {
    nextUnlockedAt[badge.id] = nowIso;
  }

  return {
    nextProgress: {
      unlockedIds: [...already],
      unlockedAtById: nextUnlockedAt,
    },
    newlyUnlocked,
  };
}
