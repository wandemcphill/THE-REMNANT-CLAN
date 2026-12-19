import type {
  DailyBonusBreakdown,
  DailyChallengeSpec,
  DailyProgress,
  Difficulty,
  QuizQuestion,
  SpecificCategoryId,
} from '../types';
import { DIFFICULTY_META, SPECIFIC_CATEGORY_IDS } from '../data/categories';
import { QUESTION_BANK } from '../data/questions';
import { createPrng, deriveSeed, shuffleWithRng } from './prng';

export const DAILY_QUESTION_COUNT = 8;
export const DAILY_COMPLETION_BONUS = 150;
export const DAILY_SHARP_ACCURACY_BONUS = 100; // >= 75%
export const DAILY_PERFECT_ACCURACY_BONUS = 250; // 100%
export const DAILY_PODIUM_FIRST_BONUS = 125;
export const DAILY_STREAK_STEP_BONUS = 50;
export const DAILY_STREAK_BONUS_CAP = 350; // 7-day cap

const DAILY_EPOCH_UTC_MS = Date.UTC(2026, 0, 1);

interface FeaturedTheme {
  category: SpecificCategoryId | 'mixed';
  title: string;
  tagline: string;
  difficulty: Difficulty;
}

const FEATURED_THEMES: FeaturedTheme[] = [
  {
    category: 'lagos-culture',
    title: 'Eko Spotlight',
    tagline: 'Lagos islands, heritage, street culture & iconic bridges.',
    difficulty: 'standard',
  },
  {
    category: 'afrobeats-music',
    title: 'Afrobeats Live',
    tagline: 'Chart-toppers, pioneers, producers & Grammy moments.',
    difficulty: 'challenge',
  },
  {
    category: 'nigeria-general',
    title: 'Naija Nation',
    tagline: 'States, landmarks, history & national civic pride.',
    difficulty: 'standard',
  },
  {
    category: 'sports',
    title: 'Stadium Showdown',
    tagline: 'Super Eagles, AFCON glory, Olympics & world champions.',
    difficulty: 'challenge',
  },
  {
    category: 'nollywood-entertainment',
    title: 'Silver Screen Gala',
    tagline: 'Nollywood classics, box-office hits & directors.',
    difficulty: 'standard',
  },
  {
    category: 'tech-gaming',
    title: 'Digital Arena',
    tagline: 'Fintech unicorns, computing fundamentals & gaming lore.',
    difficulty: 'challenge',
  },
  {
    category: 'science-education',
    title: 'Discovery Desk',
    tagline: 'Space missions, human biology, physics & breakthroughs.',
    difficulty: 'standard',
  },
  {
    category: 'world-knowledge',
    title: 'Global Prime',
    tagline: 'World capitals, wonders, geography & historic treaties.',
    difficulty: 'challenge',
  },
  {
    category: 'history',
    title: 'Time Capsule Live',
    tagline: 'Ancient empires, African queens & turning points in history.',
    difficulty: 'challenge',
  },
  {
    category: 'pop-culture',
    title: 'Pop Culture Pulse',
    tagline: 'Global cinema, chart icons, streaming hits & comic legends.',
    difficulty: 'standard',
  },
  {
    category: 'countries',
    title: 'Capitals, Flags & Tongues',
    tagline: 'World capitals, national flags & official languages across every continent.',
    difficulty: 'standard',
  },
  {
    category: 'countries',
    title: 'World Flags & Nations',
    tagline: 'Identify national banners, emblems, languages & capital cities worldwide.',
    difficulty: 'challenge',
  },
  {
    category: 'football',
    title: 'Matchday Pitch Live',
    tagline: 'World Cup drama, Champions League glory, AFCON & football icons.',
    difficulty: 'standard',
  },
  {
    category: 'bible-quiz',
    title: 'Scripture & Parables',
    tagline: 'Old & New Testament stories, prophets, psalms & epistles.',
    difficulty: 'standard',
  },
  {
    category: 'mixed',
    title: 'Champion’s Mix',
    tagline: 'High-stakes spotlight across all thirteen studio categories.',
    difficulty: 'challenge',
  },
];

export function formatUtcDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayDifferenceUtc(fromKey: string, toKey: string): number {
  const parse = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  };
  return Math.round((parse(toKey) - parse(fromKey)) / 86_400_000);
}

export function hashDateKey(dateKey: string): number {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i += 1) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function getDailyChallengeForDate(
  dateKey: string = formatUtcDateKey()
): DailyChallengeSpec {
  const [y, m, d] = dateKey.split('-').map(Number);
  const currentUtcMs = Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  const dayIndex = Math.max(
    0,
    Math.floor((currentUtcMs - DAILY_EPOCH_UTC_MS) / 86_400_000)
  );
  const theme = FEATURED_THEMES[dayIndex % FEATURED_THEMES.length];
  const seed = deriveSeed(hashDateKey(dateKey), dayIndex + 17);

  return {
    dateKey,
    editionNumber: dayIndex + 1,
    title: theme.title,
    tagline: theme.tagline,
    category: theme.category,
    difficulty: theme.difficulty,
    questionCount: DAILY_QUESTION_COUNT,
    secondsPerQuestion: DIFFICULTY_META[theme.difficulty].secondsPerQuestion,
    seed,
    maxBonusPoints:
      DAILY_COMPLETION_BONUS +
      DAILY_PERFECT_ACCURACY_BONUS +
      DAILY_PODIUM_FIRST_BONUS +
      DAILY_STREAK_BONUS_CAP,
  };
}

/**
 * Returns a consecutive schedule of daily rotating challenges starting from `startDateKey`.
 */
export function getUpcomingDailyChallenges(
  startDateKey: string = formatUtcDateKey(),
  count = 7
): DailyChallengeSpec[] {
  const [y, m, d] = startDateKey.split('-').map(Number);
  const baseMs = Date.UTC(y || 2026, (m || 1) - 1, d || 1);
  const results: DailyChallengeSpec[] = [];
  const safeCount = Math.max(1, Math.min(30, Math.floor(count)));
  for (let i = 0; i < safeCount; i += 1) {
    const dayDate = new Date(baseMs + i * 86_400_000);
    results.push(getDailyChallengeForDate(formatUtcDateKey(dayDate)));
  }
  return results;
}

/**
 * Selects the exact same 8 curated questions for every player on a given UTC day.
 */
export function selectDailyChallengeQuestions(
  spec: DailyChallengeSpec,
  bank: QuizQuestion[] = QUESTION_BANK
): QuizQuestion[] {
  const rng = createPrng(spec.seed);
  const tierOrder: Difficulty[] =
    spec.difficulty === 'challenge'
      ? ['challenge', 'standard', 'easy']
      : ['standard', 'challenge', 'easy'];

  const selected: QuizQuestion[] = [];
  const usedIds = new Set<string>();

  if (spec.category !== 'mixed') {
    const catPool = bank.filter((q) => q.category === spec.category);
    for (const tier of tierOrder) {
      if (selected.length >= spec.questionCount) break;
      const tierItems = shuffleWithRng(
        catPool.filter((q) => q.difficulty === tier),
        rng
      );
      for (const q of tierItems) {
        if (selected.length >= spec.questionCount) break;
        if (!usedIds.has(q.id)) {
          usedIds.add(q.id);
          selected.push(q);
        }
      }
    }
    return shuffleWithRng(selected, rng);
  }

  // Featured mixed show: one question per category in shuffled order
  const cats = shuffleWithRng(SPECIFIC_CATEGORY_IDS, rng);
  for (const catId of cats) {
    if (selected.length >= spec.questionCount) break;
    const catPool: QuizQuestion[] = [];
    for (const tier of tierOrder) {
      catPool.push(
        ...shuffleWithRng(
          bank.filter((q) => q.category === catId && q.difficulty === tier),
          rng
        )
      );
    }
    const next = catPool.find((q) => !usedIds.has(q.id));
    if (next) {
      usedIds.add(next.id);
      selected.push(next);
    }
  }

  return shuffleWithRng(selected, rng);
}

export function computeNextDailyStreak(
  progress: DailyProgress,
  dateKey: string
): { nextStreak: number; alreadyCompletedToday: boolean } {
  if (progress.completedDateKeys.includes(dateKey)) {
    return {
      nextStreak: Math.max(1, progress.currentStreak),
      alreadyCompletedToday: true,
    };
  }
  if (!progress.lastCompletedDateKey) {
    return { nextStreak: 1, alreadyCompletedToday: false };
  }
  const diff = getDayDifferenceUtc(progress.lastCompletedDateKey, dateKey);
  if (diff === 1) {
    return {
      nextStreak: Math.max(1, progress.currentStreak + 1),
      alreadyCompletedToday: false,
    };
  }
  return { nextStreak: 1, alreadyCompletedToday: false };
}

export function calculateDailyBonusRewards(params: {
  accuracyPercent: number;
  finalRank: number;
  previousProgress: DailyProgress;
  dateKey: string;
}): DailyBonusBreakdown {
  const { accuracyPercent, finalRank, previousProgress, dateKey } = params;
  const { nextStreak, alreadyCompletedToday } = computeNextDailyStreak(
    previousProgress,
    dateKey
  );

  if (alreadyCompletedToday) {
    return {
      completionBonus: 0,
      accuracyBonus: 0,
      accuracyTier: 'none',
      podiumBonus: 0,
      dailyStreakDays: nextStreak,
      dailyStreakBonus: 0,
      totalBonus: 0,
      isPracticeReplay: true,
    };
  }

  const completionBonus = DAILY_COMPLETION_BONUS;

  let accuracyBonus = 0;
  let accuracyTier: DailyBonusBreakdown['accuracyTier'] = 'none';
  if (accuracyPercent >= 100) {
    accuracyBonus = DAILY_PERFECT_ACCURACY_BONUS;
    accuracyTier = 'perfect';
  } else if (accuracyPercent >= 75) {
    accuracyBonus = DAILY_SHARP_ACCURACY_BONUS;
    accuracyTier = 'sharp';
  }

  const podiumBonus = finalRank === 1 ? DAILY_PODIUM_FIRST_BONUS : 0;
  const dailyStreakBonus = Math.min(
    DAILY_STREAK_BONUS_CAP,
    nextStreak * DAILY_STREAK_STEP_BONUS
  );

  return {
    completionBonus,
    accuracyBonus,
    accuracyTier,
    podiumBonus,
    dailyStreakDays: nextStreak,
    dailyStreakBonus,
    totalBonus: completionBonus + accuracyBonus + podiumBonus + dailyStreakBonus,
    isPracticeReplay: false,
  };
}

export function getCountdownToNextUtcMidnight(nowMs: number = Date.now()): string {
  const now = new Date(nowMs);
  const nextMidnightMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const remainingSec = Math.max(0, Math.floor((nextMidnightMs - nowMs) / 1000));
  const hours = String(Math.floor(remainingSec / 3600)).padStart(2, '0');
  const mins = String(Math.floor((remainingSec % 3600) / 60)).padStart(2, '0');
  const secs = String(remainingSec % 60).padStart(2, '0');
  return `${hours}:${mins}:${secs}`;
}
