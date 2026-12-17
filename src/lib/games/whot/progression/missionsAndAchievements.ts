/**
 * TRC WHOT ARENA — Daily Missions, Career Achievements & Avatar Customisation Token Engine.
 *
 * Pure, deterministic state transitions decoupled from React/DOM so every rule,
 * daily UTC reset, event deduplication, claim guard, and token spend is 100% unit-testable.
 */

import type { WhotGameEvent } from '@/lib/games/whot/engine/whotEngine';

export type MissionMetricKey =
  | 'cards_played'
  | 'special_cards_played'
  | 'whot_20_played'
  | 'hold_on_played'
  | 'pick_penalty_triggered'
  | 'suspension_triggered'
  | 'general_market_triggered'
  | 'last_card_announced'
  | 'matches_played'
  | 'matches_won'
  | 'paid_matches_completed'
  | 'win_streak_best'
  | 'ai_level_unlocked'
  | 'avatar_styles_unlocked';

export type AchievementCategory = 'Mastery' | 'Specials' | 'Competitive' | 'Style';
export type AchievementTier = 'Bronze' | 'Silver' | 'Gold' | 'Royal';

export interface DailyMissionItem {
  id: string;
  title: string;
  description: string;
  metric: MissionMetricKey;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardTokens: number;
  claimed: boolean;
}

export interface AchievementItem {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  metric: MissionMetricKey;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardTokens: number;
  claimed: boolean;
  unlockedAtUtc?: string;
}

export interface DailyBonusChestState {
  requiredClaimedMissions: number;
  rewardCoins: number;
  rewardTokens: number;
  claimed: boolean;
}

export interface PlayerProgressionState {
  dayKeyUtc: string;
  dailyStreakDays: number;
  dailyMissions: DailyMissionItem[];
  dailyBonusChest: DailyBonusChestState;
  achievements: AchievementItem[];
  currentWinStreak: number;
  bestWinStreak: number;
  processedEventIds: string[];
  processedMatchIds: string[];
}

export interface PremiumAvatarStylePack {
  readonly id: string;
  readonly name: string;
  readonly heritageLabel: string;
  readonly primaryHex: string;
  readonly accentHex: string;
  readonly tokenCost: number;
}

export const PREMIUM_AVATAR_STYLE_PACKS: readonly PremiumAvatarStylePack[] = [
  {
    id: 'style_royal_gold_asooke',
    name: 'Oba Royal Crimson',
    heritageLabel: 'Yoruba Ceremonial Aso-Oke',
    primaryHex: '#9E1B32',
    accentHex: '#F5C542',
    tokenCost: 2,
  },
  {
    id: 'style_lagos_emerald_silk',
    name: 'Victoria Island Emerald',
    heritageLabel: 'Lagos Luxury Silk',
    primaryHex: '#0F5C47',
    accentHex: '#2CEAA3',
    tokenCost: 2,
  },
  {
    id: 'style_kano_indigo_damask',
    name: 'Kano Midnight Indigo',
    heritageLabel: 'Northern Royal Damask',
    primaryHex: '#1B2E5C',
    accentHex: '#E6B84C',
    tokenCost: 3,
  },
  {
    id: 'style_benin_coral_velvet',
    name: 'Benin Bronze & Coral',
    heritageLabel: 'Heritage Velvet Trim',
    primaryHex: '#6A2318',
    accentHex: '#F26B3A',
    tokenCost: 3,
  },
  {
    id: 'style_abuja_ivory_gold',
    name: 'Ceremonial Ivory Gold',
    heritageLabel: 'Grand Gala Weave',
    primaryHex: '#EAE0C8',
    accentHex: '#D49E2A',
    tokenCost: 4,
  },
  {
    id: 'style_enugu_obsidian_gold',
    name: 'Isi Agu Obsidian Royal',
    heritageLabel: 'Igbo Titled Gold Crest',
    primaryHex: '#14131A',
    accentHex: '#FFD166',
    tokenCost: 4,
  },
];

interface DailyMissionTemplate {
  id: string;
  title: string;
  description: string;
  metric: MissionMetricKey;
  target: number;
  rewardCoins: number;
  rewardTokens: number;
}

const DAILY_MISSION_POOL: readonly DailyMissionTemplate[] = [
  {
    id: 'daily_cards_12',
    title: 'Lagos Table Regular',
    description: 'Play 12 legal Whot cards across any lounge or competition match.',
    metric: 'cards_played',
    target: 12,
    rewardCoins: 250,
    rewardTokens: 1,
  },
  {
    id: 'daily_specials_3',
    title: 'Special Card Tactician',
    description: 'Trigger 3 special action cards (Hold On, Pick Two, Suspension, or General Market).',
    metric: 'special_cards_played',
    target: 3,
    rewardCoins: 400,
    rewardTokens: 2,
  },
  {
    id: 'daily_whot_20',
    title: 'WHOT 20 Commander',
    description: 'Play a WHOT (20) wildcard and declare the next shape.',
    metric: 'whot_20_played',
    target: 1,
    rewardCoins: 350,
    rewardTokens: 1,
  },
  {
    id: 'daily_last_card',
    title: 'Voice of the Lounge',
    description: 'Announce "Last Card!" cleanly before checking up.',
    metric: 'last_card_announced',
    target: 1,
    rewardCoins: 500,
    rewardTokens: 2,
  },
  {
    id: 'daily_win_match',
    title: 'Daily Table Champion',
    description: 'Win 1 complete Nigerian Whot match in Solo, Friendly, or Coin rooms.',
    metric: 'matches_won',
    target: 1,
    rewardCoins: 750,
    rewardTokens: 3,
  },
  {
    id: 'daily_hold_on_2',
    title: 'Hold On Maestro',
    description: 'Play 2 Hold On (1) cards to control table momentum.',
    metric: 'hold_on_played',
    target: 2,
    rewardCoins: 350,
    rewardTokens: 1,
  },
  {
    id: 'daily_pick_pressure',
    title: 'Market Pressure',
    description: 'Force opponents to draw with 2 Pick Two or Pick Three plays.',
    metric: 'pick_penalty_triggered',
    target: 2,
    rewardCoins: 450,
    rewardTokens: 2,
  },
  {
    id: 'daily_general_market',
    title: 'General Market Call',
    description: 'Trigger General Market (14) to send the entire table to the market.',
    metric: 'general_market_triggered',
    target: 1,
    rewardCoins: 400,
    rewardTokens: 2,
  },
];

interface AchievementTemplate {
  id: string;
  title: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  metric: MissionMetricKey;
  target: number;
  rewardCoins: number;
  rewardTokens: number;
}

const ACHIEVEMENT_CATALOGUE: readonly AchievementTemplate[] = [
  {
    id: 'ach_first_win',
    title: 'First Check-Up',
    description: 'Win your first Nigerian Whot match in TRC Whot Arena.',
    category: 'Mastery',
    tier: 'Bronze',
    metric: 'matches_won',
    target: 1,
    rewardCoins: 500,
    rewardTokens: 2,
  },
  {
    id: 'ach_card_veteran',
    title: 'Victoria Island Regular',
    description: 'Play 50 legal Whot cards across lounge and competitive matches.',
    category: 'Mastery',
    tier: 'Silver',
    metric: 'cards_played',
    target: 50,
    rewardCoins: 800,
    rewardTokens: 3,
  },
  {
    id: 'ach_last_card_legend',
    title: 'Last Card Legend',
    description: 'Announce "Last Card!" cleanly 5 times without missing a call.',
    category: 'Mastery',
    tier: 'Gold',
    metric: 'last_card_announced',
    target: 5,
    rewardCoins: 1500,
    rewardTokens: 5,
  },
  {
    id: 'ach_whot_master',
    title: 'Master of WHOT 20',
    description: 'Play 10 WHOT (20) cards and dictate the table shape.',
    category: 'Specials',
    tier: 'Silver',
    metric: 'whot_20_played',
    target: 10,
    rewardCoins: 900,
    rewardTokens: 3,
  },
  {
    id: 'ach_hold_on_virtuoso',
    title: 'Hold On Virtuoso',
    description: 'Play 5 Hold On (1) cards to keep consecutive turns.',
    category: 'Specials',
    tier: 'Bronze',
    metric: 'hold_on_played',
    target: 5,
    rewardCoins: 600,
    rewardTokens: 2,
  },
  {
    id: 'ach_general_market_boss',
    title: 'General Market Boss',
    description: 'Send the table to General Market (14) 5 times.',
    category: 'Specials',
    tier: 'Silver',
    metric: 'general_market_triggered',
    target: 5,
    rewardCoins: 850,
    rewardTokens: 3,
  },
  {
    id: 'ach_pick_two_enforcer',
    title: 'Pick Two Enforcer',
    description: 'Deliver 8 Pick Two or Pick Three penalty strikes.',
    category: 'Specials',
    tier: 'Gold',
    metric: 'pick_penalty_triggered',
    target: 8,
    rewardCoins: 1200,
    rewardTokens: 4,
  },
  {
    id: 'ach_coin_contender',
    title: 'Coin Table Contender',
    description: 'Complete your first paid TRC Coin competition match.',
    category: 'Competitive',
    tier: 'Bronze',
    metric: 'paid_matches_completed',
    target: 1,
    rewardCoins: 600,
    rewardTokens: 2,
  },
  {
    id: 'ach_win_streak_3',
    title: 'Unstoppable Naija Streak',
    description: 'Win 3 consecutive Whot matches without a loss.',
    category: 'Competitive',
    tier: 'Gold',
    metric: 'win_streak_best',
    target: 3,
    rewardCoins: 2000,
    rewardTokens: 6,
  },
  {
    id: 'ach_ai_climber_5',
    title: 'Arena Challenger (Tier 5)',
    description: 'Unlock Computer Tier Level 5 in Solo progression.',
    category: 'Competitive',
    tier: 'Silver',
    metric: 'ai_level_unlocked',
    target: 5,
    rewardCoins: 1000,
    rewardTokens: 4,
  },
  {
    id: 'ach_ai_grandmaster_10',
    title: 'Lagos Grandmaster (Tier 10)',
    description: 'Unlock Computer Tier Level 10 in Solo progression.',
    category: 'Competitive',
    tier: 'Royal',
    metric: 'ai_level_unlocked',
    target: 10,
    rewardCoins: 3000,
    rewardTokens: 8,
  },
  {
    id: 'ach_style_collector',
    title: 'Heritage Wardrobe Collector',
    description: 'Unlock 2 Royal Avatar Style Packs using Customisation Tokens.',
    category: 'Style',
    tier: 'Silver',
    metric: 'avatar_styles_unlocked',
    target: 2,
    rewardCoins: 1000,
    rewardTokens: 3,
  },
];

export function getUtcDayKey(nowUtcIso?: string): string {
  const date = nowUtcIso ? new Date(nowUtcIso) : new Date();
  return date.toISOString().slice(0, 10);
}

export function formatUtcResetCountdown(nowMs: number = Date.now()): string {
  const now = new Date(nowMs);
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnight - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
}

function hashDayKey(dayKey: string): number {
  let h = 2166136261;
  for (let i = 0; i < dayKey.length; i++) {
    h ^= dayKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministically selects 5 distinct daily Whot challenges for a given UTC day. */
export function generateDailyMissionsForDay(dayKeyUtc: string): DailyMissionItem[] {
  const seed = hashDayKey(dayKeyUtc);
  // Always keep core variety: cards_played + matches_won + 3 rotating special/skill challenges
  const fixedPrimary = [DAILY_MISSION_POOL[0], DAILY_MISSION_POOL[4]];
  const rotatingPool = DAILY_MISSION_POOL.filter(
    (t) => t.id !== fixedPrimary[0].id && t.id !== fixedPrimary[1].id
  );
  const picked: DailyMissionTemplate[] = [fixedPrimary[0]];
  const used = new Set<string>([fixedPrimary[0].id, fixedPrimary[1].id]);

  let cursor = seed % rotatingPool.length;
  while (picked.length < 4 && used.size < DAILY_MISSION_POOL.length) {
    const candidate = rotatingPool[cursor % rotatingPool.length];
    if (!used.has(candidate.id)) {
      picked.push(candidate);
      used.add(candidate.id);
    }
    cursor += 1 + (seed % 3);
  }
  picked.push(fixedPrimary[1]);

  return picked.map((tpl) => ({
    ...tpl,
    progress: 0,
    claimed: false,
  }));
}

/**
 * Creates the initial player progression state aligned with the starter demo profile
 * (which already has 1 completed paid match win and 1 podium finish in recentPrizes)
 * so players immediately experience claiming a ready daily challenge & achievement
 * while actively progressing the rest.
 */
export function createInitialProgressionState(nowUtcIso?: string): PlayerProgressionState {
  const dayKeyUtc = getUtcDayKey(nowUtcIso);
  const dailyMissions = generateDailyMissionsForDay(dayKeyUtc).map((m, idx) => {
    if (idx === 0) {
      // Ready to claim from opening warm-up hands
      return { ...m, progress: m.target };
    }
    if (idx === 1) {
      // Partial progress in flight
      return { ...m, progress: Math.max(1, m.target - 1) };
    }
    return m;
  });

  const nowIso = nowUtcIso ?? new Date().toISOString();
  const achievements: AchievementItem[] = ACHIEVEMENT_CATALOGUE.map((tpl) => {
    let initialProgress = 0;
    if (tpl.id === 'ach_first_win' || tpl.id === 'ach_coin_contender') {
      initialProgress = tpl.target; // Ready to claim from demo career history
    } else if (tpl.id === 'ach_card_veteran') {
      initialProgress = 18;
    } else if (tpl.id === 'ach_whot_master') {
      initialProgress = 3;
    } else if (tpl.id === 'ach_hold_on_virtuoso') {
      initialProgress = 2;
    } else if (tpl.id === 'ach_win_streak_3') {
      initialProgress = 1;
    } else if (tpl.id === 'ach_ai_climber_5' || tpl.id === 'ach_ai_grandmaster_10') {
      initialProgress = 1;
    }
    return {
      ...tpl,
      progress: initialProgress,
      claimed: false,
      unlockedAtUtc: initialProgress >= tpl.target ? nowIso : undefined,
    };
  });

  return {
    dayKeyUtc,
    dailyStreakDays: 2,
    dailyMissions,
    dailyBonusChest: {
      requiredClaimedMissions: 3,
      rewardCoins: 1000,
      rewardTokens: 4,
      claimed: false,
    },
    achievements,
    currentWinStreak: 1,
    bestWinStreak: 1,
    processedEventIds: [],
    processedMatchIds: [],
  };
}

/**
 * Ensures daily missions rotate cleanly when the UTC calendar day advances,
 * while preserving all permanent Achievements and upgrading or resetting daily streak.
 */
export function syncDailyMissionsForDay(
  state: PlayerProgressionState,
  nowUtcIso?: string
): PlayerProgressionState {
  const todayKey = getUtcDayKey(nowUtcIso);
  if (state.dayKeyUtc === todayKey && state.dailyMissions.length > 0) {
    return state;
  }

  const prevDate = new Date(`${state.dayKeyUtc}T00:00:00.000Z`).getTime();
  const currDate = new Date(`${todayKey}T00:00:00.000Z`).getTime();
  const daysElapsed = Math.round((currDate - prevDate) / 86400000);
  const hadDailyClaim = state.dailyMissions.some((m) => m.claimed);
  const nextStreak =
    daysElapsed === 1 && hadDailyClaim ? state.dailyStreakDays + 1 : daysElapsed <= 0 ? state.dailyStreakDays : 1;

  return {
    ...state,
    dayKeyUtc: todayKey,
    dailyStreakDays: nextStreak,
    dailyMissions: generateDailyMissionsForDay(todayKey),
    dailyBonusChest: {
      ...state.dailyBonusChest,
      claimed: false,
    },
  };
}

function applyMetricIncrements(
  state: PlayerProgressionState,
  increments: Partial<Record<MissionMetricKey, number>>,
  absoluteHighWater?: Partial<Record<MissionMetricKey, number>>,
  nowUtcIso?: string
): { state: PlayerProgressionState; newlyCompletedTitles: string[] } {
  const nowIso = nowUtcIso ?? new Date().toISOString();
  const newlyCompletedTitles: string[] = [];

  const dailyMissions = state.dailyMissions.map((m) => {
    const inc = increments[m.metric] ?? 0;
    const abs = absoluteHighWater?.[m.metric];
    if (inc <= 0 && abs === undefined) return m;
    const prev = m.progress;
    const next = Math.min(m.target, Math.max(prev + inc, abs ?? 0));
    if (prev < m.target && next >= m.target) {
      newlyCompletedTitles.push(`Daily Mission: ${m.title}`);
    }
    return next === prev ? m : { ...m, progress: next };
  });

  const achievements = state.achievements.map((a) => {
    const inc = increments[a.metric] ?? 0;
    const abs = absoluteHighWater?.[a.metric];
    if (inc <= 0 && abs === undefined) return a;
    const prev = a.progress;
    const next = Math.min(a.target, Math.max(prev + inc, abs ?? 0));
    if (prev < a.target && next >= a.target) {
      newlyCompletedTitles.push(`Achievement: ${a.title}`);
    }
    return next === prev
      ? a
      : {
          ...a,
          progress: next,
          unlockedAtUtc: a.unlockedAtUtc ?? (next >= a.target ? nowIso : undefined),
        };
  });

  return {
    state: {
      ...state,
      dailyMissions,
      achievements,
    },
    newlyCompletedTitles,
  };
}

/**
 * Processes authoritative WhotGameEvents for the local human player, deduplicating by eventId.
 */
export function recordWhotGameplayEvents(
  state: PlayerProgressionState,
  events: readonly WhotGameEvent[],
  localPlayerId: string,
  nowUtcIso?: string
): { state: PlayerProgressionState; newlyCompletedTitles: string[] } {
  const seen = new Set(state.processedEventIds);
  const increments: Partial<Record<MissionMetricKey, number>> = {};
  const newlySeen: string[] = [];

  const bump = (key: MissionMetricKey, delta = 1) => {
    increments[key] = (increments[key] ?? 0) + delta;
  };

  for (const evt of events) {
    if (!evt.eventId || seen.has(evt.eventId)) continue;
    if (evt.actorId !== localPlayerId) continue;

    seen.add(evt.eventId);
    newlySeen.push(evt.eventId);

    switch (evt.type) {
      case 'CardPlayed': {
        bump('cards_played', 1);
        const num = Number(evt.payload.number ?? 0);
        if ([1, 2, 5, 8, 14, 20].includes(num)) {
          bump('special_cards_played', 1);
        }
        if (num === 20) {
          bump('whot_20_played', 1);
        }
        break;
      }
      case 'HoldOnTriggered':
        bump('hold_on_played', 1);
        break;
      case 'PenaltyAccumulated':
        bump('pick_penalty_triggered', 1);
        break;
      case 'PlayerSuspended':
        bump('suspension_triggered', 1);
        break;
      case 'GeneralMarketTriggered':
        bump('general_market_triggered', 1);
        break;
      case 'LastCardAnnounced':
        bump('last_card_announced', 1);
        break;
      default:
        break;
    }
  }

  if (newlySeen.length === 0) {
    return { state, newlyCompletedTitles: [] };
  }

  const nextProcessed = [...state.processedEventIds, ...newlySeen].slice(-400);
  const applied = applyMetricIncrements(
    { ...state, processedEventIds: nextProcessed },
    increments,
    undefined,
    nowUtcIso
  );
  return applied;
}

/**
 * Records a completed Whot match for daily missions and lifetime achievements (deduplicated by matchId).
 */
export function recordMatchCompletion(
  state: PlayerProgressionState,
  params: {
    matchId: string;
    won: boolean;
    isPaid: boolean;
    highestUnlockedAiLevel: number;
    nowUtcIso?: string;
  }
): { state: PlayerProgressionState; newlyCompletedTitles: string[] } {
  if (state.processedMatchIds.includes(params.matchId)) {
    return { state, newlyCompletedTitles: [] };
  }

  const currentWinStreak = params.won ? state.currentWinStreak + 1 : 0;
  const bestWinStreak = Math.max(state.bestWinStreak, currentWinStreak);

  const increments: Partial<Record<MissionMetricKey, number>> = {
    matches_played: 1,
    matches_won: params.won ? 1 : 0,
    paid_matches_completed: params.isPaid ? 1 : 0,
  };

  const highWater: Partial<Record<MissionMetricKey, number>> = {
    win_streak_best: bestWinStreak,
    ai_level_unlocked: params.highestUnlockedAiLevel,
  };

  const baseState: PlayerProgressionState = {
    ...state,
    currentWinStreak,
    bestWinStreak,
    processedMatchIds: [...state.processedMatchIds, params.matchId].slice(-200),
  };

  return applyMetricIncrements(baseState, increments, highWater, params.nowUtcIso);
}

/**
 * Records unlocking a Premium Avatar Style Pack toward the Style Collector achievement.
 */
export function recordAvatarStyleUnlockProgress(
  state: PlayerProgressionState,
  totalUnlockedStyleCount: number,
  nowUtcIso?: string
): { state: PlayerProgressionState; newlyCompletedTitles: string[] } {
  return applyMetricIncrements(
    state,
    {},
    { avatar_styles_unlocked: totalUnlockedStyleCount },
    nowUtcIso
  );
}

export interface RewardClaimResult {
  ok: boolean;
  state: PlayerProgressionState;
  coinsAwarded: number;
  tokensAwarded: number;
  error?: string;
}

export function claimDailyMission(
  state: PlayerProgressionState,
  missionId: string
): RewardClaimResult {
  const mission = state.dailyMissions.find((m) => m.id === missionId);
  if (!mission) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Daily mission not found.' };
  }
  if (mission.claimed) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Mission reward already claimed.' };
  }
  if (mission.progress < mission.target) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Mission is not yet complete.' };
  }

  const dailyMissions = state.dailyMissions.map((m) =>
    m.id === missionId ? { ...m, claimed: true } : m
  );

  return {
    ok: true,
    state: { ...state, dailyMissions },
    coinsAwarded: mission.rewardCoins,
    tokensAwarded: mission.rewardTokens,
  };
}

export function claimDailyBonusChest(state: PlayerProgressionState): RewardClaimResult {
  if (state.dailyBonusChest.claimed) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Daily Royal Chest already claimed today.' };
  }
  const claimedCount = state.dailyMissions.filter((m) => m.claimed).length;
  if (claimedCount < state.dailyBonusChest.requiredClaimedMissions) {
    return {
      ok: false,
      state,
      coinsAwarded: 0,
      tokensAwarded: 0,
      error: `Claim at least ${state.dailyBonusChest.requiredClaimedMissions} daily missions first.`,
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      dailyBonusChest: { ...state.dailyBonusChest, claimed: true },
    },
    coinsAwarded: state.dailyBonusChest.rewardCoins,
    tokensAwarded: state.dailyBonusChest.rewardTokens,
  };
}

export function claimAchievement(
  state: PlayerProgressionState,
  achievementId: string
): RewardClaimResult {
  const ach = state.achievements.find((a) => a.id === achievementId);
  if (!ach) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Achievement not found.' };
  }
  if (ach.claimed) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Achievement reward already claimed.' };
  }
  if (ach.progress < ach.target) {
    return { ok: false, state, coinsAwarded: 0, tokensAwarded: 0, error: 'Achievement is not yet unlocked.' };
  }

  const achievements = state.achievements.map((a) =>
    a.id === achievementId ? { ...a, claimed: true } : a
  );

  return {
    ok: true,
    state: { ...state, achievements },
    coinsAwarded: ach.rewardCoins,
    tokensAwarded: ach.rewardTokens,
  };
}

export function getClaimableSummary(state: PlayerProgressionState): {
  claimableDailyCount: number;
  claimableAchievementCount: number;
  chestClaimable: boolean;
  totalClaimable: number;
  dailyClaimedCount: number;
  achievementsUnlockedCount: number;
} {
  const claimableDailyCount = state.dailyMissions.filter(
    (m) => !m.claimed && m.progress >= m.target
  ).length;
  const dailyClaimedCount = state.dailyMissions.filter((m) => m.claimed).length;
  const chestClaimable =
    !state.dailyBonusChest.claimed &&
    dailyClaimedCount >= state.dailyBonusChest.requiredClaimedMissions;
  const claimableAchievementCount = state.achievements.filter(
    (a) => !a.claimed && a.progress >= a.target
  ).length;
  const achievementsUnlockedCount = state.achievements.filter(
    (a) => a.progress >= a.target
  ).length;

  return {
    claimableDailyCount,
    claimableAchievementCount,
    chestClaimable,
    totalClaimable: claimableDailyCount + claimableAchievementCount + (chestClaimable ? 1 : 0),
    dailyClaimedCount,
    achievementsUnlockedCount,
  };
}

export function unlockAvatarStylePack(
  availableTokens: number,
  unlockedPackIds: readonly string[],
  packId: string
): {
  ok: boolean;
  remainingTokens: number;
  unlockedPackIds: string[];
  pack?: PremiumAvatarStylePack;
  error?: string;
} {
  const pack = PREMIUM_AVATAR_STYLE_PACKS.find((p) => p.id === packId);
  if (!pack) {
    return {
      ok: false,
      remainingTokens: availableTokens,
      unlockedPackIds: [...unlockedPackIds],
      error: 'Style pack not found.',
    };
  }
  if (unlockedPackIds.includes(pack.id)) {
    return {
      ok: false,
      remainingTokens: availableTokens,
      unlockedPackIds: [...unlockedPackIds],
      error: 'Style pack is already unlocked.',
    };
  }
  if (availableTokens < pack.tokenCost) {
    return {
      ok: false,
      remainingTokens: availableTokens,
      unlockedPackIds: [...unlockedPackIds],
      error: `Need ${pack.tokenCost} Avatar Tokens (${availableTokens} available). Complete Daily Missions or Achievements to earn more.`,
    };
  }

  return {
    ok: true,
    remainingTokens: availableTokens - pack.tokenCost,
    unlockedPackIds: [...unlockedPackIds, pack.id],
    pack,
  };
}
