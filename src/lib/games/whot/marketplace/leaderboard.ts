/**
 * Permanent WHOT ARENA Leaderboard Engine (Section 71 & 80).
 * - 10 categories, 5 periods (Daily, Weekly, Monthly, Seasonal, All-time).
 * - Separates friendly, ranked, paid-entry, and tournament statistics.
 * - Excludes cancelled/refunded matches and duplicate match IDs.
 * - Computes net coin winnings strictly from verified platform settlements (prize - buyIn).
 */

export type LeaderboardCategory =
  | 'overall_champions'
  | 'most_wins'
  | 'highest_win_percentage'
  | 'highest_net_coin_winnings'
  | 'longest_winning_streak'
  | 'most_tournament_victories'
  | 'most_competition_victories'
  | 'best_monthly_players'
  | 'best_weekly_players'
  | 'best_daily_players';

export type LeaderboardPeriod = 'daily' | 'weekly' | 'monthly' | 'seasonal' | 'all_time';
export type MatchLedgerMode = 'friendly' | 'ranked' | 'paid_competition' | 'tournament';

export interface VerifiedMatchRecord {
  matchId: string;
  completedAtUtc: string;
  mode: MatchLedgerMode;
  playerCount: number;
  buyInAmount: number;
  status: 'completed_validated' | 'cancelled' | 'refunded';
  participants: {
    userId: string;
    displayName: string;
    avatarId: string;
    won: boolean;
    position: number;
    tournamentChampion?: boolean;
    competitionWinner?: boolean;
    verifiedPrizeAwarded: number;
    verifiedBuyInPaid: number;
  }[];
}

export interface LeaderboardEntry {
  position: number;
  userId: string;
  displayName: string;
  avatarId: string;
  matchesPlayed: number;
  totalWins: number;
  totalLosses: number;
  winPercentage: number;
  currentWinningStreak: number;
  bestWinningStreak: number;
  tournamentVictories: number;
  competitionVictories: number;
  /** Strictly computed from verified paid settlements (never inflated by free games). */
  netCoinWinnings: number;
  friendlyWins: number;
  paidWins: number;
  badges: string[];
  championScore: number;
}

export interface LeaderboardFilterOptions {
  category: LeaderboardCategory;
  period: LeaderboardPeriod;
  mode?: MatchLedgerMode | 'all';
  playerCount?: number | null;
  entryFilter?: 'all' | 'free' | 'wagered';
  minBuyIn?: number | null;
  referenceNowUtc?: string;
}

export const LEADERBOARD_CATEGORIES: readonly { id: LeaderboardCategory; label: string }[] = [
  { id: 'overall_champions', label: 'Overall Champions' },
  { id: 'most_wins', label: 'Most Wins' },
  { id: 'highest_win_percentage', label: 'Highest Win %' },
  { id: 'highest_net_coin_winnings', label: 'Highest Net Coin Winnings' },
  { id: 'longest_winning_streak', label: 'Longest Winning Streak' },
  { id: 'most_tournament_victories', label: 'Most Tournament Victories' },
  { id: 'most_competition_victories', label: 'Most Competition Victories' },
  { id: 'best_monthly_players', label: 'Best Monthly Players' },
  { id: 'best_weekly_players', label: 'Best Weekly Players' },
  { id: 'best_daily_players', label: 'Best Daily Players' },
];

export const LEADERBOARD_PERIODS: readonly { id: LeaderboardPeriod; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'seasonal', label: 'Seasonal' },
  { id: 'all_time', label: 'All-time' },
];

function isWithinPeriod(completedIso: string, period: LeaderboardPeriod, refNowMs: number): boolean {
  if (period === 'all_time') return true;
  const ts = Date.parse(completedIso);
  if (Number.isNaN(ts)) return false;
  const diffDays = (refNowMs - ts) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return true;
  if (period === 'daily') return diffDays <= 1;
  if (period === 'weekly') return diffDays <= 7;
  if (period === 'monthly') return diffDays <= 30;
  if (period === 'seasonal') return diffDays <= 90;
  return true;
}

/**
 * Aggregates verified match records into ranked LeaderboardEntries.
 * Deduplicates matchIds, excludes cancelled/refunded matches, and isolates paid vs free coin math.
 */
export function computeLeaderboard(
  records: readonly VerifiedMatchRecord[],
  options: LeaderboardFilterOptions
): LeaderboardEntry[] {
  const refNowMs = Date.parse(options.referenceNowUtc ?? '2026-12-16T20:00:00.000Z');
  const effectivePeriod: LeaderboardPeriod =
    options.category === 'best_daily_players'
      ? 'daily'
      : options.category === 'best_weekly_players'
      ? 'weekly'
      : options.category === 'best_monthly_players'
      ? 'monthly'
      : options.period;

  // Deduplicate by matchId & filter strictly to completed_validated
  const seenMatchIds = new Set<string>();
  const validMatches = records
    .filter((rec) => {
      if (rec.status !== 'completed_validated') return false;
      if (seenMatchIds.has(rec.matchId)) return false;
      seenMatchIds.add(rec.matchId);

      if (!isWithinPeriod(rec.completedAtUtc, effectivePeriod, refNowMs)) return false;
      if (options.mode && options.mode !== 'all' && rec.mode !== options.mode) return false;
      if (options.playerCount && rec.playerCount !== options.playerCount) return false;
      if (options.entryFilter === 'free' && rec.buyInAmount > 0) return false;
      if (options.entryFilter === 'wagered' && rec.buyInAmount <= 0) return false;
      if (options.minBuyIn && rec.buyInAmount < options.minBuyIn) return false;
      return true;
    })
    .sort((a, b) => Date.parse(a.completedAtUtc) - Date.parse(b.completedAtUtc));

  const map = new Map<
    string,
    {
      userId: string;
      displayName: string;
      avatarId: string;
      matchesPlayed: number;
      totalWins: number;
      totalLosses: number;
      currentWinningStreak: number;
      bestWinningStreak: number;
      tournamentVictories: number;
      competitionVictories: number;
      netCoinWinnings: number;
      friendlyWins: number;
      paidWins: number;
    }
  >();

  for (const match of validMatches) {
    const isPaidMatch = match.buyInAmount > 0 && (match.mode === 'paid_competition' || match.mode === 'tournament');
    for (const p of match.participants) {
      let acc = map.get(p.userId);
      if (!acc) {
        acc = {
          userId: p.userId,
          displayName: p.displayName,
          avatarId: p.avatarId,
          matchesPlayed: 0,
          totalWins: 0,
          totalLosses: 0,
          currentWinningStreak: 0,
          bestWinningStreak: 0,
          tournamentVictories: 0,
          competitionVictories: 0,
          netCoinWinnings: 0,
          friendlyWins: 0,
          paidWins: 0,
        };
        map.set(p.userId, acc);
      }

      acc.matchesPlayed += 1;
      if (p.won) {
        acc.totalWins += 1;
        acc.currentWinningStreak += 1;
        if (acc.currentWinningStreak > acc.bestWinningStreak) {
          acc.bestWinningStreak = acc.currentWinningStreak;
        }
        if (match.mode === 'friendly') acc.friendlyWins += 1;
        if (isPaidMatch) acc.paidWins += 1;
      } else {
        acc.totalLosses += 1;
        acc.currentWinningStreak = 0;
      }

      if (p.tournamentChampion) acc.tournamentVictories += 1;
      if (p.competitionWinner) acc.competitionVictories += 1;

      // Free games NEVER inflate paid-competition net coin winnings
      if (isPaidMatch) {
        acc.netCoinWinnings += p.verifiedPrizeAwarded - p.verifiedBuyInPaid;
      }
    }
  }

  const entries: LeaderboardEntry[] = Array.from(map.values()).map((acc) => {
    const winPercentage =
      acc.matchesPlayed > 0 ? Math.round((acc.totalWins / acc.matchesPlayed) * 1000) / 10 : 0;
    const badges: string[] = [];
    if (acc.tournamentVictories > 0) badges.push('Cup Champion');
    if (acc.bestWinningStreak >= 3) badges.push('Hot Streak');
    if (acc.netCoinWinnings >= 5000) badges.push('High Roller');
    if (acc.totalWins >= 5) badges.push('Arena Veteran');

    const championScore =
      acc.totalWins * 25 +
      acc.tournamentVictories * 150 +
      acc.competitionVictories * 60 +
      Math.max(0, Math.floor(acc.netCoinWinnings / 200)) +
      acc.bestWinningStreak * 12;

    return {
      position: 0,
      ...acc,
      winPercentage,
      badges,
      championScore,
    };
  });

  entries.sort((a, b) => {
    switch (options.category) {
      case 'most_wins':
        return b.totalWins - a.totalWins || b.winPercentage - a.winPercentage;
      case 'highest_win_percentage':
        return b.winPercentage - a.winPercentage || b.totalWins - a.totalWins;
      case 'highest_net_coin_winnings':
        return b.netCoinWinnings - a.netCoinWinnings || b.paidWins - a.paidWins;
      case 'longest_winning_streak':
        return b.bestWinningStreak - a.bestWinningStreak || b.currentWinningStreak - a.currentWinningStreak;
      case 'most_tournament_victories':
        return b.tournamentVictories - a.tournamentVictories || b.totalWins - a.totalWins;
      case 'most_competition_victories':
        return b.competitionVictories - a.competitionVictories || b.totalWins - a.totalWins;
      case 'best_daily_players':
      case 'best_weekly_players':
      case 'best_monthly_players':
      case 'overall_champions':
      default:
        return b.championScore - a.championScore || b.totalWins - a.totalWins;
    }
  });

  return entries.map((e, idx) => ({ ...e, position: idx + 1 }));
}

/**
 * Deterministic local demonstration match ledger fixtures (clearly marked local demo).
 */
export function createDemoMatchLedger(): VerifiedMatchRecord[] {
  return [
    {
      matchId: 'demo_m_001',
      completedAtUtc: '2026-12-16T18:10:00.000Z',
      mode: 'paid_competition',
      playerCount: 4,
      buyInAmount: 1000,
      status: 'completed_validated',
      participants: [
        { userId: 'demo_host_tunde', displayName: 'Tunde Balogun', avatarId: 'yoruba_male_adewale', won: true, position: 1, competitionWinner: true, verifiedPrizeAwarded: 2880, verifiedBuyInPaid: 1000 },
        { userId: 'local_player', displayName: 'You (TRC Challenger)', avatarId: 'modern_male_young', won: false, position: 2, verifiedPrizeAwarded: 720, verifiedBuyInPaid: 1000 },
        { userId: 'demo_p3_sadiq', displayName: 'Sadiq Musa', avatarId: 'hausa_male_ibrahim', won: false, position: 3, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 1000 },
        { userId: 'demo_p2_amaka', displayName: 'Amaka Okafor', avatarId: 'igbo_female_ngozi', won: false, position: 4, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 1000 },
      ],
    },
    {
      matchId: 'demo_m_002',
      completedAtUtc: '2026-12-16T16:40:00.000Z',
      mode: 'tournament',
      playerCount: 6,
      buyInAmount: 2000,
      status: 'completed_validated',
      participants: [
        { userId: 'demo_host_zainab', displayName: 'Zainab Bello', avatarId: 'hausa_female_amina', won: true, position: 1, tournamentChampion: true, competitionWinner: true, verifiedPrizeAwarded: 7560, verifiedBuyInPaid: 2000 },
        { userId: 'demo_p4_emeka', displayName: 'Emeka Nwosu', avatarId: 'igbo_male_emeka', won: false, position: 2, verifiedPrizeAwarded: 2160, verifiedBuyInPaid: 2000 },
        { userId: 'demo_host_tunde', displayName: 'Tunde Balogun', avatarId: 'yoruba_male_adewale', won: false, position: 3, verifiedPrizeAwarded: 1080, verifiedBuyInPaid: 2000 },
        { userId: 'local_player', displayName: 'You (TRC Challenger)', avatarId: 'modern_male_young', won: false, position: 4, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 2000 },
      ],
    },
    {
      matchId: 'demo_m_003',
      completedAtUtc: '2026-12-15T20:15:00.000Z',
      mode: 'paid_competition',
      playerCount: 2,
      buyInAmount: 1000,
      status: 'completed_validated',
      participants: [
        { userId: 'local_player', displayName: 'You (TRC Challenger)', avatarId: 'modern_male_young', won: true, position: 1, competitionWinner: true, verifiedPrizeAwarded: 1800, verifiedBuyInPaid: 1000 },
        { userId: 'demo_p3_sadiq', displayName: 'Sadiq Musa', avatarId: 'hausa_male_ibrahim', won: false, position: 2, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 1000 },
      ],
    },
    {
      matchId: 'demo_m_004',
      completedAtUtc: '2026-12-14T15:00:00.000Z',
      mode: 'friendly',
      playerCount: 4,
      buyInAmount: 0,
      status: 'completed_validated',
      participants: [
        { userId: 'local_player', displayName: 'You (TRC Challenger)', avatarId: 'modern_male_young', won: true, position: 1, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
        { userId: 'demo_host_adaora', displayName: 'Adaora Obi', avatarId: 'modern_female_young', won: false, position: 2, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
        { userId: 'demo_p3_folake', displayName: 'Chief Folake', avatarId: 'modern_female_mature', won: false, position: 3, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
        { userId: 'demo_p2_babatunde', displayName: 'Babatunde A.', avatarId: 'modern_male_mature', won: false, position: 4, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
      ],
    },
    {
      matchId: 'demo_m_005',
      completedAtUtc: '2026-12-12T19:20:00.000Z',
      mode: 'paid_competition',
      playerCount: 4,
      buyInAmount: 2000,
      status: 'completed_validated',
      participants: [
        { userId: 'demo_p4_emeka', displayName: 'Emeka Nwosu', avatarId: 'igbo_male_emeka', won: true, position: 1, competitionWinner: true, verifiedPrizeAwarded: 7200, verifiedBuyInPaid: 2000 },
        { userId: 'demo_host_zainab', displayName: 'Zainab Bello', avatarId: 'hausa_female_amina', won: false, position: 2, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 2000 },
        { userId: 'demo_host_tunde', displayName: 'Tunde Balogun', avatarId: 'yoruba_male_adewale', won: false, position: 3, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 2000 },
        { userId: 'demo_p2_amaka', displayName: 'Amaka Okafor', avatarId: 'igbo_female_ngozi', won: false, position: 4, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 2000 },
      ],
    },
    {
      matchId: 'demo_m_006',
      completedAtUtc: '2026-11-28T14:00:00.000Z',
      mode: 'tournament',
      playerCount: 6,
      buyInAmount: 1000,
      status: 'completed_validated',
      participants: [
        { userId: 'demo_host_tunde', displayName: 'Tunde Balogun', avatarId: 'yoruba_male_adewale', won: true, position: 1, tournamentChampion: true, competitionWinner: true, verifiedPrizeAwarded: 5400, verifiedBuyInPaid: 1000 },
        { userId: 'demo_p3_folake', displayName: 'Chief Folake', avatarId: 'modern_female_mature', won: false, position: 2, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 1000 },
      ],
    },
    {
      matchId: 'demo_m_cancelled_007',
      completedAtUtc: '2026-12-16T19:00:00.000Z',
      mode: 'paid_competition',
      playerCount: 2,
      buyInAmount: 5000,
      status: 'cancelled',
      participants: [
        { userId: 'demo_p3_sadiq', displayName: 'Sadiq Musa', avatarId: 'hausa_male_ibrahim', won: true, position: 1, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
        { userId: 'local_player', displayName: 'You (TRC Challenger)', avatarId: 'modern_male_young', won: false, position: 2, verifiedPrizeAwarded: 0, verifiedBuyInPaid: 0 },
      ],
    },
  ];
}
