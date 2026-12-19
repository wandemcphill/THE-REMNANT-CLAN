import type { DailyProgress, LeaderboardEntry } from '../types';
import { createPrng, deriveSeed } from './prng';
import { hashDateKey } from './dailyChallenge';

const SIMULATED_PROFILES = [
  { name: 'Adaeze_K', region: 'Lagos, NG' },
  { name: 'TundeBlitz', region: 'Abuja, NG' },
  { name: 'ZuriSpark', region: 'Nairobi, KE' },
  { name: 'Kofi_Live', region: 'Accra, GH' },
  { name: 'Chiamaka_V', region: 'Enugu, NG' },
  { name: 'Damilola99', region: 'Ibadan, NG' },
  { name: 'SeyiPulse', region: 'Port Harcourt, NG' },
  { name: 'AminaQuiz', region: 'Kano, NG' },
  { name: 'BolaCrown', region: 'London, UK' },
  { name: 'Emeka_HQ', region: 'Toronto, CA' },
] as const;

export function buildDailyLeaderboard(params: {
  dateKey: string;
  playerName: string;
  dailyProgress: DailyProgress;
}): LeaderboardEntry[] {
  const { dateKey, playerName, dailyProgress } = params;
  const rng = createPrng(deriveSeed(hashDateKey(dateKey), 901));

  const entries: LeaderboardEntry[] = SIMULATED_PROFILES.slice(0, 8).map(
    (profile, idx) => {
      const rawScore = Math.round(520 + rng() * 680);
      const accuracyPercent = [63, 75, 88, 100][Math.floor(rng() * 4)];
      const bonusEarned =
        150 +
        (accuracyPercent === 100 ? 250 : accuracyPercent >= 75 ? 100 : 0) +
        Math.min(350, (1 + Math.floor(rng() * 5)) * 50);
      const streak = 1 + Math.floor(rng() * 6);
      return {
        id: `sim-daily-${dateKey}-${idx}`,
        playerName: profile.name,
        regionLabel: profile.region,
        score: rawScore,
        bonusEarned,
        totalScore: rawScore + bonusEarned,
        accuracyPercent,
        streak,
        isHuman: false,
        isSimulated: true,
        rank: 0,
        dateKey,
      };
    }
  );

  const todayRecord = dailyProgress.dailyBestByDate[dateKey];
  if (todayRecord) {
    entries.push({
      id: `local-player-daily-${dateKey}`,
      playerName: playerName.trim() || 'You',
      regionLabel: 'This Device',
      score: todayRecord.rawScore,
      bonusEarned: todayRecord.bonusEarned,
      totalScore: todayRecord.totalScore,
      accuracyPercent: todayRecord.accuracyPercent,
      streak: Math.max(1, dailyProgress.currentStreak),
      isHuman: true,
      isSimulated: false,
      rank: 0,
      dateKey,
    });
  }

  return sortAndRankEntries(entries);
}

export function buildAllTimeLeaderboard(params: {
  playerName: string;
  dailyProgress: DailyProgress;
  localBestScore: number;
  localTotalAnswered: number;
  localTotalCorrect: number;
}): LeaderboardEntry[] {
  const {
    playerName,
    dailyProgress,
    localBestScore,
    localTotalAnswered,
    localTotalCorrect,
  } = params;

  const rng = createPrng(20261201);
  const entries: LeaderboardEntry[] = SIMULATED_PROFILES.map((profile, idx) => {
    const score = Math.round(4200 + (9 - idx) * 620 + rng() * 480);
    const bonusEarned = Math.round(1100 + rng() * 1400);
    return {
      id: `sim-alltime-${idx}`,
      playerName: profile.name,
      regionLabel: profile.region,
      score,
      bonusEarned,
      totalScore: score + bonusEarned,
      accuracyPercent: Math.round(72 + rng() * 24),
      streak: 3 + Math.floor(rng() * 10),
      isHuman: false,
      isSimulated: true,
      rank: 0,
    };
  });

  const hasLocalScore = dailyProgress.totalArenaPoints > 0 || localBestScore > 0;
  if (hasLocalScore) {
    const totalScore =
      dailyProgress.totalArenaPoints > 0
        ? dailyProgress.totalArenaPoints
        : localBestScore;
    const bonusEarned = dailyProgress.totalBonusEarned;
    const accuracyPercent =
      localTotalAnswered > 0
        ? Math.round((localTotalCorrect / localTotalAnswered) * 100)
        : 0;
    entries.push({
      id: 'local-player-alltime',
      playerName: playerName.trim() || 'You',
      regionLabel: 'This Device',
      score: Math.max(0, totalScore - bonusEarned),
      bonusEarned,
      totalScore,
      accuracyPercent,
      streak: dailyProgress.bestStreak,
      isHuman: true,
      isSimulated: false,
      rank: 0,
    });
  }

  return sortAndRankEntries(entries);
}

export function sortAndRankEntries(
  entries: readonly LeaderboardEntry[]
): LeaderboardEntry[] {
  const sorted = [...entries].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.accuracyPercent !== a.accuracyPercent) {
      return b.accuracyPercent - a.accuracyPercent;
    }
    if (a.isHuman !== b.isHuman) return a.isHuman ? -1 : 1;
    return a.playerName.localeCompare(b.playerName);
  });

  return sorted.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}
