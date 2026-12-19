import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import {
  DEFAULT_AUDIO_MIX,
  sanitizeAudioMix,
} from '../audio/soundEngine';
import type {
  AchievementId,
  AchievementProgress,
  DailyBonusBreakdown,
  DailyProgress,
  LocalStats,
  SavedPreferences,
} from '../types';

const STATS_KEY = 'trc_quiz_arena_local_stats_v1';
const PREFS_KEY = 'trc_quiz_arena_local_prefs_v1';
const DAILY_KEY = 'trc_quiz_arena_daily_progress_v1';
const ACHIEVEMENTS_KEY = 'trc_quiz_arena_achievements_v1';

const DEFAULT_STATS: LocalStats = {
  bestScore: 0,
  bestStreak: 0,
  gamesPlayed: 0,
  totalCorrect: 0,
  totalAnswered: 0,
};

const VALID_AVATAR_IDS = new Set([
  'player',
  'adaeze',
  'tunde',
  'zuri',
  'kemi',
  'emeka',
]);

const VALID_HOST_IDS = new Set(['chidi', 'amina', 'babatunde', 'ngozi']);

const VALID_OUTFIT_IDS = new Set([
  'classic-navy',
  'midnight-host-jacket',
  'royal-gold',
  'emerald-gala',
  'cyber-cobalt',
  'royal-purple-studio',
  'executive-formal',
  'contemporary-streetwear',
  'crimson-spotlight',
  'sovereign-crown',
]);

const VALID_NAMEPLATE_IDS = new Set([
  'studio-standard',
  'electric-cyan',
  'gold-contender',
  'knowledge-seeker',
  'gilded-champion',
  'crimson-prime',
  'streak-legend',
  'quiz-master',
  'sovereign-prism',
  'broadcast-legend',
]);

const DEFAULT_PREFS: SavedPreferences = {
  muted: false,
  voiceEnabled: false,
  audioMix: { ...DEFAULT_AUDIO_MIX },
  audienceChatVisible: true,
  competitiveMode: 'SPEED_CHALLENGE',
  contestantCount: 4,
  difficulty: 'standard',
  category: 'mixed',
  countrySubtopic: undefined,
  roundLength: 10,
  aiLevel: 'contender',
  responseDeadlineSeconds: QUIZ_ARENA_SCORING.responseDeadlineSeconds,
  playerName: 'You',
  playerAvatarId: 'player',
  selectedHostId: 'chidi',
  studioOutfitId: 'classic-navy',
  studioNameplateId: 'studio-standard',
};

const DEFAULT_DAILY: DailyProgress = {
  currentStreak: 0,
  bestStreak: 0,
  lastCompletedDateKey: null,
  completedDateKeys: [],
  totalBonusEarned: 0,
  totalArenaPoints: 0,
  dailyBestByDate: {},
};

const DEFAULT_ACHIEVEMENTS: AchievementProgress = {
  unlockedIds: [],
  unlockedAtById: {},
};

// In-memory fallback when localStorage is unavailable (e.g. strict privacy iframes)
let memoryStats: LocalStats = { ...DEFAULT_STATS };
let memoryPrefs: SavedPreferences = { ...DEFAULT_PREFS };
let memoryDaily: DailyProgress = { ...DEFAULT_DAILY, completedDateKeys: [], dailyBestByDate: {} };
let memoryAchievements: AchievementProgress = { unlockedIds: [], unlockedAtById: {} };

function safeGetStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const probe = '__trc_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadLocalStats(): LocalStats {
  const storage = safeGetStorage();
  if (!storage) return { ...memoryStats };
  try {
    const raw = storage.getItem(STATS_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<LocalStats>;
    return {
      bestScore: Number.isFinite(parsed.bestScore) ? Math.max(0, parsed.bestScore!) : 0,
      bestStreak: Number.isFinite(parsed.bestStreak) ? Math.max(0, parsed.bestStreak!) : 0,
      gamesPlayed: Number.isFinite(parsed.gamesPlayed) ? Math.max(0, parsed.gamesPlayed!) : 0,
      totalCorrect: Number.isFinite(parsed.totalCorrect) ? Math.max(0, parsed.totalCorrect!) : 0,
      totalAnswered: Number.isFinite(parsed.totalAnswered) ? Math.max(0, parsed.totalAnswered!) : 0,
    };
  } catch {
    return { ...memoryStats };
  }
}

export function recordSessionToLocalStats(session: {
  score: number;
  bestStreak: number;
  correctCount: number;
  totalQuestions: number;
}): LocalStats {
  const current = loadLocalStats();
  const next: LocalStats = {
    bestScore: Math.max(current.bestScore, session.score),
    bestStreak: Math.max(current.bestStreak, session.bestStreak),
    gamesPlayed: current.gamesPlayed + 1,
    totalCorrect: current.totalCorrect + session.correctCount,
    totalAnswered: current.totalAnswered + session.totalQuestions,
  };
  memoryStats = { ...next };

  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.setItem(STATS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors; memoryStats already updated
    }
  }
  return next;
}

export function loadDailyProgress(): DailyProgress {
  const storage = safeGetStorage();
  if (!storage) {
    return {
      ...memoryDaily,
      completedDateKeys: [...memoryDaily.completedDateKeys],
      dailyBestByDate: { ...memoryDaily.dailyBestByDate },
    };
  }
  try {
    const raw = storage.getItem(DAILY_KEY);
    if (!raw) {
      return {
        ...DEFAULT_DAILY,
        completedDateKeys: [],
        dailyBestByDate: {},
      };
    }
    const parsed = JSON.parse(raw) as Partial<DailyProgress>;
    return {
      currentStreak: Number.isFinite(parsed.currentStreak)
        ? Math.max(0, parsed.currentStreak!)
        : 0,
      bestStreak: Number.isFinite(parsed.bestStreak)
        ? Math.max(0, parsed.bestStreak!)
        : 0,
      lastCompletedDateKey:
        typeof parsed.lastCompletedDateKey === 'string'
          ? parsed.lastCompletedDateKey
          : null,
      completedDateKeys: Array.isArray(parsed.completedDateKeys)
        ? parsed.completedDateKeys.filter((k): k is string => typeof k === 'string')
        : [],
      totalBonusEarned: Number.isFinite(parsed.totalBonusEarned)
        ? Math.max(0, parsed.totalBonusEarned!)
        : 0,
      totalArenaPoints: Number.isFinite(parsed.totalArenaPoints)
        ? Math.max(0, parsed.totalArenaPoints!)
        : 0,
      dailyBestByDate:
        parsed.dailyBestByDate && typeof parsed.dailyBestByDate === 'object'
          ? { ...parsed.dailyBestByDate }
          : {},
    };
  } catch {
    return {
      ...memoryDaily,
      completedDateKeys: [...memoryDaily.completedDateKeys],
      dailyBestByDate: { ...memoryDaily.dailyBestByDate },
    };
  }
}

export function recordDailyCompletion(params: {
  dateKey: string;
  rawScore: number;
  accuracyPercent: number;
  finalRank: number;
  bonus: DailyBonusBreakdown;
}): DailyProgress {
  const { dateKey, rawScore, accuracyPercent, finalRank, bonus } = params;
  const current = loadDailyProgress();
  const alreadyCompleted = current.completedDateKeys.includes(dateKey);
  const existingBest = current.dailyBestByDate[dateKey];

  const totalScore = bonus.isPracticeReplay && existingBest
    ? rawScore + existingBest.bonusEarned
    : rawScore + bonus.totalBonus;
  const savedBonusEarned = bonus.isPracticeReplay && existingBest
    ? existingBest.bonusEarned
    : bonus.totalBonus;
  const shouldUpdateDailyBest =
    !existingBest || totalScore > existingBest.totalScore;

  const nextCompletedKeys = alreadyCompleted
    ? current.completedDateKeys
    : [...current.completedDateKeys, dateKey].slice(-90);

  const nextStreak = alreadyCompleted
    ? current.currentStreak
    : bonus.dailyStreakDays;

  const nextBestStreak = Math.max(current.bestStreak, nextStreak);
  const nextTotalBonus = current.totalBonusEarned + bonus.totalBonus;
  const nextTotalArena =
    alreadyCompleted && existingBest
      ? current.totalArenaPoints + Math.max(0, totalScore - existingBest.totalScore)
      : current.totalArenaPoints + totalScore;

  const next: DailyProgress = {
    currentStreak: nextStreak,
    bestStreak: nextBestStreak,
    lastCompletedDateKey: alreadyCompleted
      ? current.lastCompletedDateKey
      : dateKey,
    completedDateKeys: nextCompletedKeys,
    totalBonusEarned: nextTotalBonus,
    totalArenaPoints: nextTotalArena,
    dailyBestByDate: {
      ...current.dailyBestByDate,
      [dateKey]: shouldUpdateDailyBest
        ? {
            rawScore,
            bonusEarned: savedBonusEarned,
            totalScore,
            accuracyPercent,
            finalRank,
            completedAtIso: new Date().toISOString(),
          }
        : existingBest,
    },
  };

  memoryDaily = {
    ...next,
    completedDateKeys: [...next.completedDateKeys],
    dailyBestByDate: { ...next.dailyBestByDate },
  };

  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.setItem(DAILY_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function loadAchievementProgress(): AchievementProgress {
  const storage = safeGetStorage();
  if (!storage) {
    return {
      unlockedIds: [...memoryAchievements.unlockedIds],
      unlockedAtById: { ...memoryAchievements.unlockedAtById },
    };
  }
  try {
    const raw = storage.getItem(ACHIEVEMENTS_KEY);
    if (!raw) return { unlockedIds: [], unlockedAtById: {} };
    const parsed = JSON.parse(raw) as Partial<AchievementProgress>;
    const unlockedIds = Array.isArray(parsed.unlockedIds)
      ? parsed.unlockedIds.filter((id): id is AchievementId => typeof id === 'string')
      : [];
    const unlockedAtById =
      parsed.unlockedAtById && typeof parsed.unlockedAtById === 'object'
        ? { ...parsed.unlockedAtById }
        : {};
    return { unlockedIds, unlockedAtById };
  } catch {
    return {
      unlockedIds: [...memoryAchievements.unlockedIds],
      unlockedAtById: { ...memoryAchievements.unlockedAtById },
    };
  }
}

export function saveAchievementProgress(
  progress: AchievementProgress
): AchievementProgress {
  const next: AchievementProgress = {
    unlockedIds: [...new Set(progress.unlockedIds)],
    unlockedAtById: { ...progress.unlockedAtById },
  };
  memoryAchievements = {
    unlockedIds: [...next.unlockedIds],
    unlockedAtById: { ...next.unlockedAtById },
  };
  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function clearLocalStats(): LocalStats {
  memoryStats = { ...DEFAULT_STATS };
  memoryDaily = {
    ...DEFAULT_DAILY,
    completedDateKeys: [],
    dailyBestByDate: {},
  };
  memoryAchievements = {
    ...DEFAULT_ACHIEVEMENTS,
    unlockedIds: [],
    unlockedAtById: {},
  };
  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.removeItem(STATS_KEY);
      storage.removeItem(DAILY_KEY);
      storage.removeItem(ACHIEVEMENTS_KEY);
    } catch {
      // Ignore
    }
  }
  return { ...DEFAULT_STATS };
}

export function loadSavedPreferences(): SavedPreferences {
  const storage = safeGetStorage();
  if (!storage) return { ...memoryPrefs };
  try {
    const raw = storage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<SavedPreferences> & {
      competitiveMode?: string;
    };
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFS.muted,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean'
          ? parsed.voiceEnabled
          : DEFAULT_PREFS.voiceEnabled,
      audioMix: sanitizeAudioMix(parsed.audioMix),
      audienceChatVisible:
        typeof parsed.audienceChatVisible === 'boolean'
          ? parsed.audienceChatVisible
          : DEFAULT_PREFS.audienceChatVisible,
      competitiveMode: (() => {
        const rawMode = parsed.competitiveMode as string | undefined;
        return rawMode === 'SPEED_CHALLENGE' ||
          rawMode === 'FASTEST_FINGER' ||
          rawMode === 'RISK_REWARD' ||
          rawMode === 'ELADA_LADDER'
          ? normalizeCompetitiveMode(rawMode)
          : DEFAULT_PREFS.competitiveMode;
      })(),
      contestantCount:
        parsed.contestantCount === 2 ||
        parsed.contestantCount === 3 ||
        parsed.contestantCount === 4 ||
        parsed.contestantCount === 6
          ? parsed.contestantCount
          : DEFAULT_PREFS.contestantCount,
      difficulty:
        parsed.difficulty === 'easy' ||
        parsed.difficulty === 'standard' ||
        parsed.difficulty === 'challenge'
          ? parsed.difficulty
          : DEFAULT_PREFS.difficulty,
      category:
        parsed.category === ('countries-capital' as string) ||
        parsed.category === ('countries-language' as string)
          ? 'countries'
          : (parsed.category ?? DEFAULT_PREFS.category),
      countrySubtopic:
        typeof parsed.countrySubtopic === 'string' && parsed.countrySubtopic.trim().length > 0
          ? parsed.countrySubtopic.trim()
          : undefined,
      roundLength:
        parsed.roundLength === 5 ||
        parsed.roundLength === 10 ||
        parsed.roundLength === 15
          ? parsed.roundLength
          : DEFAULT_PREFS.roundLength,
      aiLevel:
        parsed.aiLevel === 'rookie' ||
        parsed.aiLevel === 'contender' ||
        parsed.aiLevel === 'champion' ||
        parsed.aiLevel === 'grandmaster'
          ? parsed.aiLevel
          : DEFAULT_PREFS.aiLevel,
      responseDeadlineSeconds: clampResponseDeadlineSeconds(
        parsed.responseDeadlineSeconds
      ),
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
          ? parsed.playerName.trim().slice(0, 20)
          : DEFAULT_PREFS.playerName,
      playerAvatarId:
        typeof parsed.playerAvatarId === 'string' &&
        VALID_AVATAR_IDS.has(parsed.playerAvatarId)
          ? parsed.playerAvatarId
          : DEFAULT_PREFS.playerAvatarId,
      selectedHostId:
        typeof parsed.selectedHostId === 'string' &&
        VALID_HOST_IDS.has(parsed.selectedHostId)
          ? parsed.selectedHostId
          : DEFAULT_PREFS.selectedHostId,
      studioOutfitId:
        typeof parsed.studioOutfitId === 'string' &&
        VALID_OUTFIT_IDS.has(parsed.studioOutfitId)
          ? parsed.studioOutfitId
          : DEFAULT_PREFS.studioOutfitId,
      studioNameplateId:
        typeof parsed.studioNameplateId === 'string' &&
        VALID_NAMEPLATE_IDS.has(parsed.studioNameplateId)
          ? parsed.studioNameplateId
          : DEFAULT_PREFS.studioNameplateId,
    };
  } catch {
    return { ...memoryPrefs };
  }
}

export function savePreferences(prefs: Partial<SavedPreferences>): SavedPreferences {
  const merged: SavedPreferences = {
    ...loadSavedPreferences(),
    ...prefs,
  };
  const next: SavedPreferences = {
    ...merged,
    audioMix: sanitizeAudioMix(merged.audioMix),
    audienceChatVisible:
      typeof merged.audienceChatVisible === 'boolean'
        ? merged.audienceChatVisible
        : DEFAULT_PREFS.audienceChatVisible,
    competitiveMode: normalizeCompetitiveMode(merged.competitiveMode),
    responseDeadlineSeconds: clampResponseDeadlineSeconds(
      merged.responseDeadlineSeconds
    ),
  };
  if (next.playerName) {
    next.playerName = next.playerName.trim().slice(0, 20) || 'You';
  }
  memoryPrefs = { ...next };
  const storage = safeGetStorage();
  if (storage) {
    try {
      storage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}
