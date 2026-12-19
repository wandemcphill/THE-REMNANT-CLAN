import type {
  AiLevel,
  AvatarId,
  CompetitiveMode,
  Difficulty,
  HostId,
  QuizCategoryId,
  SpecificCategoryId,
  StudioNameplateId,
  StudioOutfitId,
} from '../types';

export type TournamentMatchFormat = 2 | 3 | 4 | 6;

export type TournamentAdvancingPerMatch = 1 | 2;

export type TournamentStatus =
  | 'UPCOMING'
  | 'REGISTRATION_PAUSED'
  | 'LIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type TournamentVisibility = 'PUBLIC' | 'PRIVATE';

export type TournamentLaunchMode = 'MANUAL' | 'SCHEDULED';

export type TournamentEntryType = 'FREE' | 'COIN_ENTRY';

export type PrizeSplitPreset = 'WINNER_TAKES_ALL' | 'TOP_2' | 'TOP_3' | 'CUSTOM';

export type ArtworkThemeId =
  | 'royal-gold'
  | 'electric-cyan'
  | 'emerald-pitch'
  | 'crimson-stage'
  | 'violet-prime';

export interface PrizeSplitTier {
  rank: number;
  label: string;
  percentage: number; // 0..100, total across tiers must equal 100
}

export interface PrizeDistribution {
  preset: PrizeSplitPreset;
  tiers: PrizeSplitTier[];
}

export interface EntryPaymentPreview {
  entryType: TournamentEntryType;
  /** Simulated Coin entry fee per competitor (0 when FREE) */
  entryFeeCoins: number;
  /** Gross simulated coins based on registered count */
  grossPoolCoins: number;
  /** Gross simulated coins if tournament fills to maxCapacity */
  projectedFullGrossCoins: number;
  /** Operator-controlled immutable platform commission percentage (never editable by creator) */
  platformCommissionPercent: number;
  /** Platform fee deducted from gross pool */
  platformCommissionCoins: number;
  /** Net estimated prize pool distributed to winners */
  netPrizePoolCoins: number;
  /** Projected net prize pool at full capacity */
  projectedFullNetCoins: number;
  /** Estimated coin payout per prize rank */
  payoutsByRank: Array<{
    rank: number;
    label: string;
    percentage: number;
    estimatedCoins: number;
  }>;
  /** Always true in local prototype: paid entry & payouts are simulated preview only */
  isSimulatedPreview: true;
  disclaimer: string;
}

export interface TournamentSettings {
  title: string;
  description: string;
  category: QuizCategoryId;
  /** Optional multi-category selection for Ladder Match or custom tournament pools */
  selectedCategories?: SpecificCategoryId[];
  /** Optional focused subtopic when category === 'countries' (locked once competition starts) */
  countrySubtopic?: string;
  /** Official tournament host selected at creation and locked once competition starts */
  officialHostId?: HostId;
  artworkTheme: ArtworkThemeId;
  /** Dimension A: Competitive Game Mode (Speed Challenge, Risk & Reward, or Elada Ladder) */
  competitiveMode: CompetitiveMode;
  /** Dimension B: Match Format (contestants per individual match, NOT total tournament size) */
  matchFormat: TournamentMatchFormat;
  /** Dimension C: Elimination progression (1 for 1v1 & Elada Ladder; 1 or 2 for 3/4/6-player heats) */
  advancingPerMatch: TournamentAdvancingPerMatch;
  /** Total registered tournament capacity (2..60) */
  maxCapacity: number;
  difficulty: Difficulty;
  questionsPerMatch: number; // e.g., 5, 7, 10, 12, 15
  /** Shared response deadline in seconds (default 30s across all competitive modes) */
  responseDeadlineSeconds?: number;
  aiLevel: AiLevel;
  launchMode: TournamentLaunchMode;
  scheduledStartIso: string;
  registrationDeadlineIso: string;
  checkInWindowMinutes: number;
  visibility: TournamentVisibility;
  isRoomLocked: boolean;
  /**
   * 6-digit numeric access code (leading zeros preserved, e.g. "042819").
   * Never rendered on public discovery cards — server-validated in production TRC.
   */
  roomCode: string | null;
  allowSpectators: boolean;
  /** Spectators can watch locked rooms without entering the 6-digit contestant code */
  allowSpectatorsWithoutCode: boolean;
  entryType: TournamentEntryType;
  entryFeeCoins: number;
  prizeDistribution: PrizeDistribution;
}

export interface TournamentContestant {
  id: string;
  displayName: string;
  avatarId: AvatarId;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
  isHuman: boolean;
  isOrganizer: boolean;
  isSimulated: boolean;
  seed: number;
  registeredAtIso: string;
  checkedIn: boolean;
  eliminatedInRound: number | null;
  finalPlacement: number | null;
  cumulativeScore: number;
  matchesPlayed: number;
  matchesWon: number;
}

export interface TournamentSpectator {
  id: string;
  displayName: string;
  joinedAtIso: string;
  watchingMatchId: string | null;
}

export interface MatchParticipant {
  contestantId: string;
  displayName: string;
  avatarId: AvatarId;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
  isHuman: boolean;
  isSimulated: boolean;
  seed: number;
  score: number;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  perfectSpeedCount: number;
  placement: number | null;
  advanced: boolean;
  eliminated: boolean;
  tieBreakerWon?: boolean;
}

export type TournamentMatchStatus =
  | 'PENDING'
  | 'READY'
  | 'LIVE'
  | 'COMPLETED'
  | 'BYE';

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  roundNumber: number;
  matchNumberInRound: number;
  label: string;
  status: TournamentMatchStatus;
  isFinal: boolean;
  isByeMatch: boolean;
  advancingSlots: number;
  participants: MatchParticipant[];
  winnerIds: string[];
  eliminatedIds: string[];
  suddenDeathPlayed: boolean;
  suddenDeathNote?: string;
  startedAtIso?: string;
  completedAtIso?: string;
  matchSeed: number;
}

export interface TournamentRound {
  roundNumber: number;
  name: string;
  isFinal: boolean;
  matches: TournamentMatch[];
  byeContestantIds: string[];
  completed: boolean;
}

export interface TournamentBracket {
  tournamentId: string;
  currentRoundNumber: number;
  totalEstimatedRounds: number;
  rounds: TournamentRound[];
  championId: string | null;
  generatedAtIso: string;
}

export interface TournamentStandingRow {
  rank: number;
  contestantId: string;
  displayName: string;
  avatarId: AvatarId;
  isHuman: boolean;
  isSimulated: boolean;
  eliminatedInRound: number | null;
  cumulativeScore: number;
  matchesPlayed: number;
  matchesWon: number;
  estimatedPrizeCoins: number;
  statusLabel: 'Champion' | 'Active' | 'Eliminated' | 'Registered';
}

export interface TournamentResult {
  tournamentId: string;
  completedAtIso: string;
  champion: TournamentContestant | null;
  podium: TournamentStandingRow[];
  standings: TournamentStandingRow[];
  prizePreview: EntryPaymentPreview;
  totalMatchesPlayed: number;
  totalRoundsPlayed: number;
  isSimulatedDemo: true;
}

export interface Tournament {
  id: string;
  createdAtIso: string;
  startedAtIso: string | null;
  completedAtIso: string | null;
  organizerId: string;
  organizerName: string;
  organizerAvatarId: AvatarId;
  status: TournamentStatus;
  /** Once true (after tournament starts), scoring & format rules cannot be edited */
  rulesLocked: boolean;
  settings: TournamentSettings;
  contestants: TournamentContestant[];
  spectators: TournamentSpectator[];
  bracket: TournamentBracket | null;
  result: TournamentResult | null;
  inviteSlug: string;
  spectatorSlug: string;
  /** Room-scoped signed spectator token used for private room watch links (never exposes 6-digit code) */
  spectatorToken?: string;
  /** Question IDs already revealed in this tournament across rounds (never repeated within same tournament) */
  usedQuestionIds?: string[];
  /** Seeded demo tag for transparency */
  isSeededDemo?: boolean;
}

export interface TournamentPublicSummary {
  id: string;
  publicSlug: string;
  title: string;
  description: string;
  organizerName: string;
  organizerAvatarId: AvatarId;
  artworkTheme: ArtworkThemeId;
  category: QuizCategoryId;
  officialHostId?: HostId;
  competitiveMode: CompetitiveMode;
  matchFormat: TournamentMatchFormat;
  advancingPerMatch: TournamentAdvancingPerMatch;
  difficulty: Difficulty;
  questionsPerMatch: number;
  registeredCount: number;
  maxCapacity: number;
  remainingSeats: number;
  status: TournamentStatus;
  visibility: TournamentVisibility;
  isRoomLocked: boolean;
  allowSpectators: boolean;
  allowSpectatorsWithoutCode: boolean;
  entryType: TournamentEntryType;
  entryFeeCoins: number;
  netPrizePoolCoins: number;
  scheduledStartIso: string;
  launchMode: TournamentLaunchMode;
  spectatorCount: number;
  isUserJoined: boolean;
  isUserOrganizer: boolean;
  championName: string | null;
  /** Public card NEVER exposes roomCode! */
}

export interface RoomCodeVerificationResult {
  valid: boolean;
  lockedOut: boolean;
  remainingAttempts: number;
  retryAfterSeconds: number;
  message: string;
}

export interface TournamentFilters {
  searchQuery?: string;
  competitiveMode?: CompetitiveMode | 'ALL';
  matchFormat?: TournamentMatchFormat | 'ALL';
  entryType?: TournamentEntryType | 'ALL';
  lockFilter?: 'ALL' | 'OPEN' | 'LOCKED';
  status?: TournamentStatus | 'ALL';
}

export interface CreateTournamentInput {
  organizerId: string;
  organizerName: string;
  organizerAvatarId: AvatarId;
  settings: TournamentSettings;
}

export interface ProgressionRoundEstimate {
  roundNumber: number;
  name: string;
  entrantsIn: number;
  matchCount: number;
  byeCount: number;
  entrantsOut: number;
}

export interface TournamentProgressionPlan {
  valid: boolean;
  validationError: string | null;
  totalRounds: number;
  rounds: ProgressionRoundEstimate[];
}
