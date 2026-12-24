export type CompetitiveMode = 'SPEED_CHALLENGE' | 'RISK_REWARD' | 'ELADA_LADDER';

/**
 * Compatibility alias supporting migration of saved preferences or legacy payloads
 * that previously stored `'FASTEST_FINGER'`.
 */
export type LegacyCompetitiveMode = CompetitiveMode | 'FASTEST_FINGER';

export type ContestantCount = 2 | 3 | 4 | 6;

export type AvatarId = 'player' | 'adaeze' | 'tunde' | 'zuri' | 'kemi' | 'emeka';

export type HostId = 'chidi' | 'amina' | 'babatunde' | 'ngozi';

export type StudioOutfitId =
  | 'classic-navy'
  | 'midnight-host-jacket'
  | 'royal-gold'
  | 'cyber-cobalt'
  | 'royal-purple-studio'
  | 'executive-formal'
  | 'contemporary-streetwear'
  | 'emerald-gala'
  | 'sovereign-crown'
  | 'crimson-spotlight';

export type StudioNameplateId =
  | 'studio-standard'
  | 'gold-contender'
  | 'electric-cyan'
  | 'quiz-master'
  | 'gilded-champion'
  | 'crimson-prime'
  | 'knowledge-seeker'
  | 'streak-legend'
  | 'sovereign-prism'
  | 'broadcast-legend';

export interface TrcUserIdentity {
  id: string;
  displayName: string;
  handle?: string;
  isAuthenticated: boolean;
}

export type QuizCategoryId =
  | 'mixed'
  | 'countries'
  | 'football'
  | 'bible-quiz'
  | 'science-education'
  | 'pop-culture'
  | 'history'
  | 'tech-gaming'
  | 'nigeria-general'
  | 'lagos-culture'
  | 'afrobeats-music'
  | 'nollywood-entertainment'
  | 'sports'
  | 'world-knowledge'
  | 'english-language';

export type SpecificCategoryId = Exclude<QuizCategoryId, 'mixed'>;

export type Difficulty = 'easy' | 'standard' | 'challenge';

export type AiLevel = 'rookie' | 'contender' | 'champion' | 'grandmaster';

export type RoundLength = 5 | 10 | 15;

export type GamePhase =
  | 'LOBBY'
  | 'TOURNAMENTS'
  | 'PROFILE_STUDIO'
  | 'MODE_CONFIG'
  | 'CATEGORY_SELECT'
  | 'READY'
  | 'COUNTDOWN'
  | 'QUESTION_ACTIVE'
  | 'ANSWER_LOCKED'
  | 'ANSWER_REVEAL'
  | 'NEXT_QUESTION'
  | 'RESULTS'
  | 'ELADA_SETUP'
  | 'ELADA_LADDER';

export type HostMood =
  | 'welcoming'
  | 'intro-show'
  | 'intro-contestants'
  | 'announce-question'
  | 'countdown'
  | 'waiting'
  | 'question-open'
  | 'round-resolved'
  | 'penalty'
  | 'skipped'
  | 'correct'
  | 'incorrect'
  | 'streak'
  | 'results-intro'
  | 'champion'
  | 'tournament-intro'
  | 'elimination'
  | 'finalist'
  | 'ladder-climb'
  | 'ladder-fall'
  | 'ladder-challenge'
  | 'briefcase-claimed';

export type AnswerOutcome =
  | 'correct'
  | 'incorrect'
  | 'timeout'
  | 'skipped'
  | 'failed-challenge'
  | 'unanswered';

export interface CategoryMeta {
  id: QuizCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  accentHex: string;
}

export interface QuizQuestion {
  id: string;
  canonicalFactId?: string;
  category: SpecificCategoryId;
  subcategory?: string;
  topic?: string;
  countryCode?: string;
  difficulty: Difficulty;
  prompt: string;
  /** Optional reading/listening stimulus shown or played before the question. */
  stimulusMode?: 'reading' | 'listening' | 'writing' | 'speaking';
  stimulusText?: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  flagAssetPath?: string;
  sourceNote?: string;
  attribution?: string;
  licence?: string;
  sourceRef?: {
    sourceId: string;
    recordId: string;
    referenceYear?: number;
  };
  /** True only when options are displayed from a server-sanitized question awaiting reveal */
  pendingServerReveal?: boolean;
}

export interface GameConfig {
  competitiveMode: CompetitiveMode;
  contestantCount: ContestantCount;
  roundLength: RoundLength;
  responseDeadlineSeconds?: number;
  difficulty: Difficulty;
  category: QuizCategoryId;
  countrySubtopic?: string;
  aiLevel: AiLevel;
  playerName: string;
  playerAvatarId: AvatarId;
  selectedHostId?: HostId;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
}

export interface ProgressionTier {
  level: number;
  label: string;
  tagline: string;
  minGames: number;
  nextGamesTarget: number | null;
  difficultyWeights: Record<Difficulty, number>;
}

export type ContestantArchetype = 'human' | 'steady' | 'speedster' | 'wildcard';

export type ContestantStatus =
  | 'ready'
  | 'thinking'
  | 'waiting'
  | 'answering'
  | 'locked'
  | 'skipped'
  | 'correct'
  | 'incorrect'
  | 'timeout'
  | 'champion';

export interface Contestant {
  id: string;
  name: string;
  subtitle: string;
  isHuman: boolean;
  archetype: ContestantArchetype;
  avatarId: AvatarId;
  accentHex: string;
  score: number;
  lastPointsDelta: number;
  streak: number;
  bestStreak: number;
  correctCount: number;
  incorrectCount: number;
  timeoutCount: number;
  skippedCount: number;
  perfectSpeedCount: number;
  fastestCorrectMs: number | null;
  totalResponseMs: number;
  answeredCount: number;
  status: ContestantStatus;
  rank: number;
  previousRank: number;
  studioOutfitId?: StudioOutfitId;
  studioNameplateId?: StudioNameplateId;
}

export interface ScoreBreakdown {
  basePoints: number;
  speedBonus: number;
  streakBonus: number;
  penalty: number;
  totalEarned: number; // Negative (-150) on wrong answer or Stage 2 failed challenge
  elapsedMs: number;
  isPerfectSpeed: boolean;
  feedbackLabel: string;
  streakTier: 'none' | 'hot' | 'fire' | 'unstoppable';
  newStreak: number;
}

export interface QuestionAnswerRecord {
  questionId: string;
  category: SpecificCategoryId;
  difficulty: Difficulty;
  selectedOptionIndex: number | null;
  correctIndex: number;
  outcome: AnswerOutcome;
  responseTimeMs: number;
  pointsEarned: number;
  speedBonus: number;
  streakBonus: number;
}

export interface RivalQuestionPlan {
  contestantId: string;
  delayMs: number;
  willBeCorrect: boolean;
  selectedOptionIndex: number;
  resolved: boolean;
}

export type GameMode = 'classic' | 'daily';

export interface DailyChallengeSpec {
  dateKey: string; // YYYY-MM-DD (UTC)
  editionNumber: number;
  title: string;
  tagline: string;
  category: QuizCategoryId;
  difficulty: Difficulty;
  questionCount: number;
  secondsPerQuestion: number;
  seed: number;
  maxBonusPoints: number;
}

export interface DailyBonusBreakdown {
  completionBonus: number;
  accuracyBonus: number;
  accuracyTier: 'none' | 'sharp' | 'perfect';
  podiumBonus: number;
  dailyStreakDays: number;
  dailyStreakBonus: number;
  totalBonus: number;
  isPracticeReplay: boolean;
}

export interface DailyProgress {
  currentStreak: number;
  bestStreak: number;
  lastCompletedDateKey: string | null;
  completedDateKeys: string[];
  totalBonusEarned: number;
  totalArenaPoints: number;
  dailyBestByDate: Record<
    string,
    {
      rawScore: number;
      bonusEarned: number;
      totalScore: number;
      accuracyPercent: number;
      finalRank: number;
      completedAtIso: string;
    }
  >;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  regionLabel: string;
  score: number;
  bonusEarned: number;
  totalScore: number;
  accuracyPercent: number;
  streak: number;
  isHuman: boolean;
  isSimulated: boolean;
  rank: number;
  dateKey?: string;
}

export type PowerUpId = 'fiftyFifty' | 'audiencePoll' | 'extraTime';

export interface PowerUpState {
  fiftyFifty: boolean; // true = still available
  audiencePoll: boolean;
  extraTime: boolean;
}

export interface AudiencePollResult {
  questionId: string;
  percentages: [number, number, number, number];
  topOptionIndex: number;
}

export type AchievementRarity = 'bronze' | 'silver' | 'gold' | 'mythic';

export type AchievementId =
  | 'first-show'
  | 'first-win'
  | 'streak-3'
  | 'streak-5'
  | 'streak-7'
  | 'flawless-round'
  | 'beat-champion'
  | 'beat-grandmaster'
  | 'no-lifelines-win'
  | 'lifeline-master'
  | 'daily-first'
  | 'daily-champion'
  | 'daily-streak-3'
  | 'daily-streak-7'
  | 'daily-global-top3'
  | 'veteran-5';

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  rarity: AchievementRarity;
  accentHex: string;
  categoryGroup?: 'championship' | 'streak' | 'skill';
  isChampionshipExclusive?: boolean;
  iconKey:
    | 'mic'
    | 'crown'
    | 'flame'
    | 'zap'
    | 'star'
    | 'sparkles'
    | 'shield'
    | 'trophy'
    | 'brain'
    | 'users'
    | 'calendar'
    | 'award';
}

export interface AchievementProgress {
  unlockedIds: AchievementId[];
  unlockedAtById: Partial<Record<AchievementId, string>>;
}

export interface LocalStats {
  bestScore: number;
  bestStreak: number;
  gamesPlayed: number;
  totalCorrect: number;
  totalAnswered: number;
}

export interface AudioMixSettings {
  /** Game-show sound effects volume (0..1) */
  sfxVolume: number;
  /** Browser host speech readout volume (0..1) */
  hostSpeechVolume: number;
  /** Ambient studio room bed & crowd cheers/applause volume (0..1) */
  crowdVolume: number;
}

export interface SavedPreferences {
  muted: boolean;
  voiceEnabled: boolean;
  audioMix: AudioMixSettings;
  audienceChatVisible: boolean;
  competitiveMode: CompetitiveMode;
  contestantCount: ContestantCount;
  difficulty: Difficulty;
  category: QuizCategoryId;
  countrySubtopic?: string;
  roundLength: RoundLength;
  responseDeadlineSeconds?: number;
  aiLevel: AiLevel;
  playerName: string;
  playerAvatarId: AvatarId;
  selectedHostId: HostId;
  studioOutfitId: StudioOutfitId;
  studioNameplateId: StudioNameplateId;
}

export interface QuizSessionResult {
  completedAtIso: string;
  isSimulatedDemo: true;
  mode: GameMode;
  competitiveMode: CompetitiveMode;
  dailyDateKey?: string;
  dailyTitle?: string;
  config: GameConfig;
  finalRank: number;
  totalContestants: number;
  playerScore: number;
  correctCount: number;
  incorrectCount: number;
  timedOutCount: number;
  skippedCount: number;
  perfectSpeedCount: number;
  fastestCorrectMs: number | null;
  averageResponseMs: number | null;
  accuracyPercent: number;
  bestStreak: number;
  totalQuestions: number;
  powerUpsUsedCount: number;
  standings: Array<{
    id: string;
    name: string;
    isHuman: boolean;
    rank: number;
    score: number;
    correctCount: number;
    incorrectCount: number;
    skippedCount: number;
    perfectSpeedCount: number;
    bestStreak: number;
    fastestCorrectMs: number | null;
    averageResponseMs: number | null;
  }>;
}

export interface TrcQuizArenaProps {
  /** Base path for any host-managed static assets when embedded in an external Next.js app. */
  assetBasePath?: string;
  /** Host-injected authenticated TRC account identity. When supplied, player name is strictly bound to this account. */
  currentUser?: TrcUserIdentity | null;
  /** Optional host-injected question history service (defaults to local user-isolated storage adapter). */
  questionHistoryService?: import('./engine/questionHistoryService').QuestionHistoryService;
  /** Optional host-injected cosmetic profile persistence service (defaults to local per-user storage adapter). */
  cosmeticProfileService?: import('./engine/cosmeticProfileService').CosmeticProfileService;
  /** Optional host-injected server-authoritative timing service (defaults to local monotonic browser timer). */
  timingService?: import('./engine/responseTimer').AuthoritativeTimingService;
  /** Optional callback when the player chooses to exit the arena to the host platform. */
  onExit?: () => void;
  /** Optional callback invoked with local demo session results upon finishing a round. */
  onSessionComplete?: (result: QuizSessionResult) => void;
  /** Optional deterministic seed for reproducible question selection and AI rival simulation. */
  initialSeed?: number;
  /** Forces the non-WebGL architectural fallback studio (useful for testing or low-power embeds). */
  forceFallbackStage?: boolean;
  /** Optional initial competitive mode to pre-select (accepts legacy FASTEST_FINGER alias). */
  initialCompetitiveMode?: LegacyCompetitiveMode;
  /** Optional className appended to the scoped root element. */
  className?: string;
}
