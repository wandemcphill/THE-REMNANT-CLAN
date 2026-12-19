export { TrcQuizArena } from './TrcQuizArena';
export {
  TRC_QUIZ_ARENA_SCORING,
  QUIZ_ARENA_SCORING,
  SUPPORTED_RESPONSE_DEADLINES,
  normalizeCompetitiveMode,
  getCompetitiveModeDisplayName,
  getCompetitiveModeShortName,
  clampResponseDeadlineSeconds,
  ARA_AVATAR_ASSETS,
  SELECTABLE_ARA_AVATARS,
  ARA_AVATAR_MAP,
  type AraAvatarOption,
  type QuizArenaScoringConfig,
} from './config/scoringConfig';
export { AraAvatarPicker } from './components/AraAvatarPicker';
export { SpeedChallengeStage } from './components/SpeedChallengeStage';
export { QUESTION_BANK, validateQuestionBank } from './data/questions';
export {
  QUIZ_CATEGORIES,
  SPECIFIC_CATEGORY_IDS,
  DIFFICULTY_META,
  AI_LEVEL_META,
  AI_LEVEL_ORDER,
  ROUND_LENGTH_OPTIONS,
} from './data/categories';
export {
  calculateSpeedCorrectPoints,
  isPerfectSpeedResponse,
  formatSpeedFeedbackLabel,
  applyScoreDelta,
  calculateCompetitiveScore,
  formatSignedPoints,
  formatScoreValue,
  calculateQuestionScore,
  calculateAccuracyPercent,
  getStreakBonus,
  BASE_CORRECT_POINTS,
  FULL_POINTS_WINDOW_SECONDS,
  POINTS_DECAY_PER_SECOND,
  WRONG_ANSWER_PENALTY,
  DEFAULT_RESPONSE_DEADLINE_SECONDS,
  MAX_SPEED_BONUS,
  STREAK_THRESHOLDS,
} from './engine/scoring';
export {
  LocalMonotonicTimingService,
  defaultTimingService,
  createSharedQuestionTimer,
  getSharedTimerElapsedMs,
  isSharedTimerExpired,
  pauseSharedTimer,
  resumeSharedTimer,
  acceptContestantTimingEvent,
  markSharedTimerResolved,
  buildRelativeSpeedRankings,
  type AuthoritativeTimingService,
  type QuestionTimingRecord,
  type SharedQuestionTimerState,
  type RelativeSpeedRankingEntry,
  type SpeedRankingRow,
} from './engine/responseTimer';
export {
  createMonotonicClock,
  getClockElapsedMs,
  pauseMonotonicClock,
  resumeMonotonicClock,
  formatStopwatchSeconds,
  type MonotonicClockState,
} from './engine/timer';
export {
  createSpeedChallengeQuestionState,
  submitSpeedChallengeAnswer,
  tickSpeedChallenge,
  type SpeedChallengeStepResult,
} from './modes/speed-challenge/SpeedChallengeEngine';
export type {
  SpeedChallengeSubPhase,
  SpeedChallengeSubmission,
  SpeedChallengeState,
} from './modes/speed-challenge/SpeedChallengeState';
export {
  createRiskRewardQuestionState,
  submitRiskRewardDecision,
  tickRiskReward,
} from './modes/risk-reward/RiskRewardEngine';
export type {
  RiskRewardSubPhase,
  RiskRewardSubmission,
  RiskRewardState,
} from './modes/risk-reward/RiskRewardState';
export {
  selectSessionQuestions,
  getProgressionTier,
  computeAdaptiveCounts,
  PROGRESSION_TIERS,
} from './engine/questionSelector';
export {
  createInitialContestants,
  planSpeedChallengeRivals,
  planRiskRewardRivals,
  planRivalAnswersForQuestion,
  recalculateRankings,
} from './engine/opponentSimulation';
export { arenaReducer, createInitialArenaState } from './engine/gameState';
export {
  loadLocalStats,
  clearLocalStats,
  loadDailyProgress,
  recordDailyCompletion,
  loadAchievementProgress,
  saveAchievementProgress,
  loadSavedPreferences,
  savePreferences,
} from './engine/storage';
export {
  EXTRA_TIME_BONUS_MS,
  createInitialPowerUps,
  computeFiftyFiftyEliminations,
  computeAudiencePoll,
} from './engine/powerUps';
export {
  ACHIEVEMENTS,
  ACHIEVEMENT_MAP,
  RARITY_LABEL,
  createEmptyAchievementProgress,
  evaluateSessionAchievements,
} from './engine/achievements';
export {
  getDailyChallengeForDate,
  selectDailyChallengeQuestions,
  computeNextDailyStreak,
  calculateDailyBonusRewards,
  formatUtcDateKey,
  getCountdownToNextUtcMidnight,
  DAILY_QUESTION_COUNT,
  DAILY_COMPLETION_BONUS,
  DAILY_SHARP_ACCURACY_BONUS,
  DAILY_PERFECT_ACCURACY_BONUS,
  DAILY_PODIUM_FIRST_BONUS,
  DAILY_STREAK_STEP_BONUS,
  DAILY_STREAK_BONUS_CAP,
} from './engine/dailyChallenge';
export {
  buildDailyLeaderboard,
  buildAllTimeLeaderboard,
  sortAndRankEntries,
} from './engine/leaderboard';

export type {
  TrcQuizArenaProps,
  QuizSessionResult,
  CompetitiveMode,
  ContestantCount,
  GameConfig,
  GameMode,
  GamePhase,
  Difficulty,
  AiLevel,
  ProgressionTier,
  RoundLength,
  QuizCategoryId,
  SpecificCategoryId,
  QuizQuestion,
  Contestant,
  ContestantStatus,
  HostMood,
  ScoreBreakdown,
  AnswerOutcome,
  LocalStats,
  SavedPreferences,
  DailyChallengeSpec,
  DailyBonusBreakdown,
  DailyProgress,
  LeaderboardEntry,
  PowerUpId,
  PowerUpState,
  AudiencePollResult,
  AchievementRarity,
  AchievementId,
  AchievementDefinition,
  AchievementProgress,
  AvatarId,
} from './types';

// Multiplayer Tournament System (Local Simulation + Backend Integration Contract)
export { TournamentWorkspace } from './tournaments/components/TournamentWorkspace';
export { TournamentHub } from './tournaments/components/TournamentHub';
export { CreateTournamentWizard } from './tournaments/components/CreateTournamentWizard';
export { TournamentLobby } from './tournaments/components/TournamentLobby';
export { TournamentBracketView } from './tournaments/components/TournamentBracketView';
export { TournamentMatchRunner } from './tournaments/components/TournamentMatchRunner';
export { RoomCodeModal } from './tournaments/components/RoomCodeModal';
export {
  MockTournamentService,
  defaultTournamentService,
} from './tournaments/MockTournamentService';
export type {
  TournamentService,
  MyTournamentsResponse,
  JoinTournamentRequest,
  JoinTournamentResponse,
  SpectatorAccessRequest,
  SpectatorAccessResponse,
  MatchActionAck,
} from './tournaments/TournamentService';
export {
  PLATFORM_COMMISSION_PERCENT,
  DEMO_ENTRY_DISCLAIMER,
  getPresetPrizeTiers,
  validatePrizeDistribution,
  calculateEntryPaymentPreview,
} from './tournaments/prizePool';
export {
  MAX_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_CAPACITY,
  estimateTournamentProgression,
  partitionEntrantsForRound,
  generateInitialBracket,
  detectAdvancementCutoffTie,
  rankMatchParticipants,
  simulateTournamentMatchWithRealEngine,
  recordMatchResultAndAdvance,
  simulatePendingMatchesInCurrentRound,
  simulateFullTournamentToChampion,
  buildTournamentStandings,
} from './tournaments/bracketEngine';
export {
  createSeededDemoTournaments,
  generateSimulatedContestants,
} from './tournaments/seedTournaments';
export type {
  TournamentMatchFormat,
  TournamentAdvancingPerMatch,
  TournamentStatus,
  TournamentVisibility,
  TournamentLaunchMode,
  TournamentEntryType,
  PrizeSplitPreset,
  ArtworkThemeId,
  PrizeSplitTier,
  PrizeDistribution,
  EntryPaymentPreview,
  TournamentSettings,
  TournamentContestant,
  TournamentSpectator,
  MatchParticipant,
  TournamentMatchStatus,
  TournamentMatch,
  TournamentRound,
  TournamentBracket,
  TournamentStandingRow,
  TournamentResult,
  Tournament,
  TournamentPublicSummary,
  RoomCodeVerificationResult,
  TournamentFilters,
  CreateTournamentInput,
  ProgressionRoundEstimate,
  TournamentProgressionPlan,
} from './tournaments/types';

// Profile Studio, Hosts, TRC Identity, Sharded Bank, Question History & Room Links
export { ProfileStudioPanel } from './components/ProfileStudioPanel';
export { CountriesExplorerModal } from './components/CountriesExplorerModal';
export { TournamentRoomSharePanel } from './tournaments/components/TournamentRoomSharePanel';
export { DirectRoomEntryScreen } from './tournaments/components/DirectRoomEntryScreen';
export {
  STUDIO_HOSTS,
  STUDIO_HOST_MAP,
  STUDIO_OUTFITS,
  STUDIO_OUTFIT_MAP,
  STUDIO_NAMEPLATES,
  STUDIO_NAMEPLATE_MAP,
  getStudioHost,
  type StudioHostProfile,
  type StudioOutfitDef,
  type StudioNameplateDef,
  type CosmeticUnlockContext,
} from './engine/cosmetics';
export {
  DEMO_TRC_ACCOUNTS,
  loadActiveTrcIdentity,
  switchDemoTrcAccount,
  getOrCreateGuestIdentity,
} from './identity/trcIdentity';
export {
  LocalQuestionHistoryService,
  defaultQuestionHistoryService,
  type QuestionHistoryService,
  type QuestionExposureRecord,
  type QuestionExposureMode,
  type QuestionHistoryFilter,
  type RecordExposureContext,
  type FreshMatchConfiguration,
  type FreshMatchSelectionResult,
} from './engine/questionHistoryService';
export {
  loadBankManifest,
  loadQuestionBankManifest,
  loadCountriesRegistry,
  loadCategoryShard,
  loadQuestionsForCategory,
  clearQuestionBankLoaderCache,
  type BankManifest,
  type CountryRegistrySummary,
} from './data/questionBankLoader';
export {
  COUNTRY_SUBTOPICS,
  COUNTRY_SUBTOPIC_MAP,
  type CountrySubtopicId,
  type CountrySubtopicMeta,
} from './data/countrySubtopics';
export {
  CANONICAL_TOURNAMENT_BASE_PATH,
  buildCanonicalTournamentPath,
  buildCanonicalTournamentUrl,
  parseTournamentLocation,
  generateRoomSpectatorToken,
  copyTextToClipboard,
  triggerNativeShare,
  type ParsedTournamentRoute,
} from './tournaments/roomLinks';
export type {
  HostId,
  StudioOutfitId,
  StudioNameplateId,
  TrcUserIdentity,
} from './types';

// Cosmetic Profile Persistence Contract & Service
export {
  MockCosmeticProfileService,
  defaultCosmeticProfileService,
  buildUnlockContext,
  type CosmeticProfile,
  type ContestantIdentitySnapshot,
  type CosmeticEquipResult,
  type CosmeticProfileService,
} from './engine/cosmeticProfileService';

// Elada Match — Ladder Match (3rd Official Competitive Mode)
export {
  ELADA_MULTIPLAYER_POLICY_MESSAGE,
  ELADA_SUPPORTED_CONTESTANT_COUNTS,
  validateEladaContestantCount,
  getStage1TileCount,
  getStage2TileCount,
  getMinimumRecommendedPoolSize,
  buildFairRotatingTurnSequence,
  createEladaMatchState,
  beginEladaStage1,
  selectStage1Tile,
  submitStage1Answer,
  skipStage1Question,
  tickEladaStage1Timer,
  advanceAfterStage1Evaluation,
  beginEladaStage2,
  selectStage2Tile,
  nominateStage2Target,
  submitStage2TargetAnswer,
  tickEladaStage2Timer,
  advanceAfterStage2Evaluation,
  beginEladaStage3,
  submitStage3Answer,
  tickEladaStage3Timer,
  advanceAfterStage3Evaluation,
  proceedToEladaResults,
  computeEladaStandings,
  buildEladaMatchResult,
  type CreateEladaMatchParams,
} from './modes/elada-ladder/EladaLadderEngine';
export {
  MockEladaMultiplayerAdapter,
  defaultEladaMultiplayerAdapter,
  simulateEladaMatchToCompletion,
  type EladaMultiplayerAdapter,
} from './modes/elada-ladder/MockEladaMultiplayerAdapter';
export type {
  EladaMatchStateName,
  EladaStageNumber,
  EladaNumberTile,
  EladaContestantInput,
  EladaContestantState,
  EladaActionOutcome,
  EladaStage3State,
  EladaMatchConfig,
  EladaMatchState,
  EladaStandingRow,
  EladaMatchResult,
} from './modes/elada-ladder/EladaLadderTypes';
export { EladaLadderSetupScreen, type EladaLaunchConfig } from './components/elada-ladder/EladaLadderSetupScreen';
export { EladaLadderMatchView } from './components/elada-ladder/EladaLadderMatchView';
export { EladaLadderStageCanvas } from './components/elada-ladder/EladaLadderStageCanvas';
export { TrcBriefcaseHero } from './components/elada-ladder/TrcBriefcaseHero';
export { NumberSelectionBoard } from './components/elada-ladder/NumberSelectionBoard';

// Studio Audio Mixer & Simulated Studio Audience Chat Ticker
export { AudioSettingsModal } from './components/AudioSettingsModal';
export { StudioAudienceTicker } from './components/StudioAudienceTicker';
export {
  QuizSoundEngine,
  DEFAULT_AUDIO_MIX,
  clampAudioVolume,
  sanitizeAudioMix,
} from './audio/soundEngine';
export {
  createInitialAudienceFeed,
  generateAudienceReactions,
  appendAudienceMessages,
  type AudienceChatCategory,
  type AudienceAccentTone,
  type AudienceChatMessage,
  type AudienceReactionEvent,
} from './engine/audienceChat';
export type { AudioMixSettings } from './types';
