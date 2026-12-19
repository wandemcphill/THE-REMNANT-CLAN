import type {
  AnswerOutcome,
  AudiencePollResult,
  CompetitiveMode,
  Contestant,
  DailyChallengeSpec,
  GameConfig,
  GameMode,
  GamePhase,
  HostMood,
  LegacyCompetitiveMode,
  PowerUpId,
  PowerUpState,
  QuestionAnswerRecord,
  QuizQuestion,
  QuizSessionResult,
  RivalQuestionPlan,
  ScoreBreakdown,
} from '../types';
import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import { selectDailyChallengeQuestions } from './dailyChallenge';
import {
  createInitialContestants,
  recalculateRankings,
} from './opponentSimulation';
import {
  computeAudiencePoll,
  computeFiftyFiftyEliminations,
  createInitialPowerUps,
} from './powerUps';
import { selectSessionQuestions } from './questionSelector';
import { calculateAccuracyPercent } from './scoring';
import {
  createSpeedChallengeQuestionState,
  submitSpeedChallengeAnswer,
  tickSpeedChallenge,
} from '../modes/speed-challenge/SpeedChallengeEngine';
import type { SpeedChallengeState } from '../modes/speed-challenge/SpeedChallengeState';
import {
  createRiskRewardQuestionState,
  submitRiskRewardDecision,
  tickRiskReward,
} from '../modes/risk-reward/RiskRewardEngine';
import type { RiskRewardState } from '../modes/risk-reward/RiskRewardState';

export type EngineSoundEvent =
  | 'question-opened'
  | 'answer-locked'
  | 'rival-locked'
  | 'skipped'
  | 'revealed-correct'
  | 'revealed-wrong'
  | 'revealed-skipped'
  | 'revealed-timeout';

export interface ArenaState {
  phase: GamePhase;
  mode: GameMode;
  dailyChallenge: DailyChallengeSpec | null;
  isPaused: boolean;
  sessionId: number;
  sessionSeed: number;
  gamesPlayed: number;
  config: GameConfig;
  questions: QuizQuestion[];
  currentQuestionIndex: number;
  /** Shared response deadline in ms for stage lighting and timer bars */
  questionDurationMs: number;
  /** Remaining response window in ms (deadline - elapsed) */
  timeRemainingMs: number;
  countdownStep: 3 | 2 | 1 | 0; // 0 = "LET'S PLAY!"
  readyBeat: 'host' | 'contestants';
  contestants: Contestant[];
  rivalPlans: RivalQuestionPlan[];
  speedChallenge: SpeedChallengeState | null;
  riskReward: RiskRewardState | null;
  lastEngineEvent: EngineSoundEvent | null;
  lastEngineEventNonce: number;
  selectedOptionIndex: number | null;
  lockedQuestionId: string | null;
  lastOutcome: AnswerOutcome | null;
  lastScoreBreakdown: ScoreBreakdown | null;
  answerHistory: QuestionAnswerRecord[];
  scoredQuestionIds: string[];
  powerUps: PowerUpState;
  eliminatedOptionIndices: number[];
  audiencePoll: AudiencePollResult | null;
  powerUpsUsedCount: number;
  hostMood: HostMood;
  finalResultSnapshot: QuizSessionResult | null;
}

export type ArenaAction =
  | { type: 'UPDATE_CONFIG'; patch: Partial<GameConfig> }
  | {
      type: 'SELECT_COMPETITIVE_MODE';
      competitiveMode: LegacyCompetitiveMode;
      openConfig?: boolean;
    }
  | { type: 'OPEN_MODE_CONFIG' }
  | { type: 'BACK_TO_MODE_SELECT' }
  | { type: 'SET_GAMES_PLAYED'; count: number }
  | { type: 'OPEN_CATEGORY_SELECT' }
  | { type: 'CLOSE_CATEGORY_SELECT' }
  | { type: 'OPEN_TOURNAMENTS' }
  | { type: 'CLOSE_TOURNAMENTS' }
  | { type: 'OPEN_PROFILE_STUDIO' }
  | { type: 'CLOSE_PROFILE_STUDIO' }
  | {
      type: 'START_SHOW';
      seed?: number;
      skipToCountdown?: boolean;
      gamesPlayed?: number;
      preselectedQuestions?: QuizQuestion[];
    }
  | {
      type: 'START_DAILY_CHALLENGE';
      challenge: DailyChallengeSpec;
      skipToCountdown?: boolean;
      preselectedQuestions?: QuizQuestion[];
    }
  | { type: 'USE_POWER_UP'; powerUp: PowerUpId }
  | { type: 'ADVANCE_READY_BEAT' }
  | { type: 'BEGIN_COUNTDOWN' }
  | { type: 'TICK_COUNTDOWN' }
  | { type: 'TICK_MODE'; deltaMs: number }
  | { type: 'TICK_TIMER'; deltaMs: number }
  | {
      type: 'SUBMIT_SC_ANSWER';
      optionIndex: number;
      contestantId?: string;
      elapsedMsOverride?: number;
    }
  | {
      type: 'SUBMIT_RR_DECISION';
      decision: 'answer' | 'skip';
      optionIndex?: number;
      contestantId?: string;
      elapsedMsOverride?: number;
    }
  | { type: 'SUBMIT_ANSWER'; optionIndex: number; elapsedMsOverride?: number }
  | { type: 'GO_INTERSTITIAL' }
  | { type: 'ADVANCE_NEXT_QUESTION' }
  | { type: 'TOGGLE_PAUSE'; paused?: boolean }
  | {
      type: 'REPLAY_SESSION';
      seed?: number;
      gamesPlayed?: number;
      preselectedQuestions?: QuizQuestion[];
    }
  | { type: 'RETURN_TO_LOBBY' };

export function createInitialArenaState(
  initialConfig?: Partial<GameConfig> & { competitiveMode?: LegacyCompetitiveMode },
  initialSeed?: number,
  initialGamesPlayed = 0
): ArenaState {
  const deadlineSeconds = clampResponseDeadlineSeconds(
    initialConfig?.responseDeadlineSeconds
  );
  const config: GameConfig = {
    competitiveMode: normalizeCompetitiveMode(initialConfig?.competitiveMode),
    contestantCount: initialConfig?.contestantCount ?? 4,
    roundLength: initialConfig?.roundLength ?? 10,
    difficulty: initialConfig?.difficulty ?? 'standard',
    category: initialConfig?.category ?? 'mixed',
    countrySubtopic: initialConfig?.countrySubtopic,
    aiLevel: initialConfig?.aiLevel ?? 'contender',
    responseDeadlineSeconds: deadlineSeconds,
    playerName: initialConfig?.playerName ?? 'You',
    playerAvatarId: initialConfig?.playerAvatarId ?? 'player',
    selectedHostId: initialConfig?.selectedHostId ?? 'chidi',
    studioOutfitId: initialConfig?.studioOutfitId ?? 'classic-navy',
    studioNameplateId: initialConfig?.studioNameplateId ?? 'studio-standard',
  };

  const deadlineMs = deadlineSeconds * 1000;

  return {
    phase: 'LOBBY',
    mode: 'classic',
    dailyChallenge: null,
    isPaused: false,
    sessionId: 0,
    sessionSeed: initialSeed ?? 20261219,
    gamesPlayed: Math.max(0, initialGamesPlayed),
    config,
    questions: [],
    currentQuestionIndex: 0,
    questionDurationMs: deadlineMs,
    timeRemainingMs: deadlineMs,
    countdownStep: 3,
    readyBeat: 'host',
    contestants: createInitialContestants(
      config.playerName,
      config.aiLevel,
      config.contestantCount,
      config.playerAvatarId,
      {
        studioOutfitId: config.studioOutfitId,
        studioNameplateId: config.studioNameplateId,
      }
    ),
    rivalPlans: [],
    speedChallenge: null,
    riskReward: null,
    lastEngineEvent: null,
    lastEngineEventNonce: 0,
    selectedOptionIndex: null,
    lockedQuestionId: null,
    lastOutcome: null,
    lastScoreBreakdown: null,
    answerHistory: [],
    scoredQuestionIds: [],
    powerUps: createInitialPowerUps(),
    eliminatedOptionIndices: [],
    audiencePoll: null,
    powerUpsUsedCount: 0,
    hostMood: 'welcoming',
    finalResultSnapshot: null,
  };
}

function buildFinalSnapshot(state: ArenaState): QuizSessionResult {
  const ranked = recalculateRankings(state.contestants);
  const sorted = [...ranked].sort((a, b) => a.rank - b.rank);
  const player = ranked.find((c) => c.isHuman) ?? ranked[0];
  const totalQuestions = state.questions.length;

  const playerAvgResponseMs =
    player.answeredCount > 0
      ? Math.round(player.totalResponseMs / player.answeredCount)
      : null;

  return {
    completedAtIso: new Date().toISOString(),
    isSimulatedDemo: true,
    mode: state.mode,
    competitiveMode: state.config.competitiveMode,
    dailyDateKey: state.mode === 'daily' ? state.dailyChallenge?.dateKey : undefined,
    dailyTitle: state.mode === 'daily' ? state.dailyChallenge?.title : undefined,
    config: { ...state.config },
    finalRank: player.rank,
    totalContestants: ranked.length,
    playerScore: player.score,
    correctCount: player.correctCount,
    incorrectCount: player.incorrectCount,
    timedOutCount: player.timeoutCount,
    skippedCount: player.skippedCount,
    perfectSpeedCount: player.perfectSpeedCount,
    fastestCorrectMs: player.fastestCorrectMs,
    averageResponseMs: playerAvgResponseMs,
    accuracyPercent: calculateAccuracyPercent(player.correctCount, totalQuestions),
    bestStreak: player.bestStreak,
    totalQuestions,
    powerUpsUsedCount: state.powerUpsUsedCount,
    standings: sorted.map((c) => ({
      id: c.id,
      name: c.name,
      isHuman: c.isHuman,
      rank: c.rank,
      score: c.score,
      correctCount: c.correctCount,
      incorrectCount: c.incorrectCount,
      skippedCount: c.skippedCount,
      timedOutCount: c.timeoutCount,
      perfectSpeedCount: c.perfectSpeedCount,
      bestStreak: c.bestStreak,
      fastestCorrectMs: c.fastestCorrectMs,
      averageResponseMs:
        c.answeredCount > 0
          ? Math.round(c.totalResponseMs / c.answeredCount)
          : null,
    })),
  };
}

function finalizeResults(state: ArenaState): ArenaState {
  const ranked = recalculateRankings(state.contestants).map((c) => ({
    ...c,
    status: c.rank === 1 ? ('champion' as const) : c.status,
  }));
  const withRanked = { ...state, contestants: ranked };
  return {
    ...withRanked,
    phase: 'RESULTS',
    isPaused: false,
    hostMood: 'champion',
    finalResultSnapshot: buildFinalSnapshot(withRanked),
  };
}

function activateQuestion(state: ArenaState, questionIndex: number): ArenaState {
  const question = state.questions[questionIndex];
  if (!question) {
    return finalizeResults(state);
  }

  const deadlineSeconds = clampResponseDeadlineSeconds(
    state.config.responseDeadlineSeconds
  );

  if (state.config.competitiveMode === 'SPEED_CHALLENGE') {
    const { scState, contestants } = createSpeedChallengeQuestionState({
      question,
      questionIndex,
      contestants: state.contestants,
      sessionSeed: state.sessionSeed,
      aiLevel: state.config.aiLevel,
      responseDeadlineSeconds: deadlineSeconds,
    });

    return {
      ...state,
      phase: 'QUESTION_ACTIVE',
      isPaused: false,
      currentQuestionIndex: questionIndex,
      questionDurationMs: scState.responseDeadlineMs,
      timeRemainingMs: scState.responseDeadlineMs,
      contestants,
      rivalPlans: [],
      speedChallenge: scState,
      riskReward: null,
      lastEngineEvent: 'question-opened',
      lastEngineEventNonce: state.lastEngineEventNonce + 1,
      selectedOptionIndex: null,
      lockedQuestionId: null,
      lastOutcome: null,
      lastScoreBreakdown: null,
      eliminatedOptionIndices: [],
      audiencePoll: null,
      hostMood: 'question-open',
    };
  }

  // RISK_REWARD mode — simultaneous reveal, shared count-up timer, Skip allowed
  const { rrState, contestants } = createRiskRewardQuestionState({
    question,
    questionIndex,
    contestants: state.contestants,
    sessionSeed: state.sessionSeed,
    aiLevel: state.config.aiLevel,
    responseDeadlineSeconds: deadlineSeconds,
  });

  return {
    ...state,
    phase: 'QUESTION_ACTIVE',
    isPaused: false,
    currentQuestionIndex: questionIndex,
    questionDurationMs: rrState.responseDeadlineMs,
    timeRemainingMs: rrState.responseDeadlineMs,
    contestants,
    rivalPlans: [],
    speedChallenge: null,
    riskReward: rrState,
    lastEngineEvent: 'question-opened',
    lastEngineEventNonce: state.lastEngineEventNonce + 1,
    selectedOptionIndex: null,
    lockedQuestionId: null,
    lastOutcome: null,
    lastScoreBreakdown: null,
    eliminatedOptionIndices: [],
    audiencePoll: null,
    hostMood: 'announce-question',
  };
}

function finalizeSpeedChallengeQuestion(
  state: ArenaState,
  scState: SpeedChallengeState,
  contestants: Contestant[],
  question: QuizQuestion
): ArenaState {
  const alreadyScored = state.scoredQuestionIds.includes(question.id);
  const humanSub = scState.submissionsById['player'];
  const humanOutcome: AnswerOutcome = scState.humanOutcome ?? 'timeout';
  const breakdown = scState.humanBreakdown;

  const record: QuestionAnswerRecord = {
    questionId: question.id,
    category: question.category,
    difficulty: question.difficulty,
    selectedOptionIndex: humanSub?.selectedOptionIndex ?? null,
    correctIndex: question.correctIndex,
    outcome: humanOutcome,
    responseTimeMs: humanSub?.elapsedMs ?? scState.elapsedMs,
    pointsEarned: breakdown?.totalEarned ?? 0,
    speedBonus: 0,
    streakBonus: 0,
  };

  let hostMood: HostMood = 'round-resolved';
  let event: EngineSoundEvent = 'revealed-timeout';
  if (humanOutcome === 'correct') {
    hostMood =
      breakdown && breakdown.streakTier !== 'none' ? 'streak' : 'correct';
    event = 'revealed-correct';
  } else if (humanOutcome === 'incorrect') {
    hostMood = 'penalty';
    event = 'revealed-wrong';
  }

  return {
    ...state,
    phase: 'ANSWER_REVEAL',
    contestants,
    speedChallenge: scState,
    riskReward: null,
    timeRemainingMs: Math.max(0, scState.responseDeadlineMs - scState.elapsedMs),
    selectedOptionIndex: humanSub?.selectedOptionIndex ?? null,
    lockedQuestionId: question.id,
    lastOutcome: humanOutcome,
    lastScoreBreakdown: breakdown,
    answerHistory: alreadyScored
      ? state.answerHistory
      : [...state.answerHistory, record],
    scoredQuestionIds: alreadyScored
      ? state.scoredQuestionIds
      : [...state.scoredQuestionIds, question.id],
    lastEngineEvent: event,
    lastEngineEventNonce: state.lastEngineEventNonce + 1,
    hostMood,
  };
}

function finalizeRiskRewardQuestion(
  state: ArenaState,
  rrState: RiskRewardState,
  contestants: Contestant[],
  question: QuizQuestion
): ArenaState {
  const alreadyScored = state.scoredQuestionIds.includes(question.id);
  const humanSub = rrState.submissionsById['player'];
  const humanOutcome: AnswerOutcome = rrState.humanOutcome ?? 'timeout';
  const breakdown = rrState.humanBreakdown;

  const record: QuestionAnswerRecord = {
    questionId: question.id,
    category: question.category,
    difficulty: question.difficulty,
    selectedOptionIndex: humanSub?.selectedOptionIndex ?? null,
    correctIndex: question.correctIndex,
    outcome: humanOutcome,
    responseTimeMs: humanSub?.elapsedMs ?? rrState.elapsedMs,
    pointsEarned: breakdown?.totalEarned ?? 0,
    speedBonus: 0,
    streakBonus: 0,
  };

  let hostMood: HostMood = 'round-resolved';
  let event: EngineSoundEvent = 'revealed-timeout';
  if (humanOutcome === 'correct') {
    hostMood =
      breakdown && breakdown.streakTier !== 'none' ? 'streak' : 'correct';
    event = 'revealed-correct';
  } else if (humanOutcome === 'incorrect') {
    hostMood = 'penalty';
    event = 'revealed-wrong';
  } else if (humanOutcome === 'skipped') {
    hostMood = 'skipped';
    event = 'revealed-skipped';
  }

  return {
    ...state,
    phase: 'ANSWER_REVEAL',
    contestants,
    speedChallenge: null,
    riskReward: rrState,
    timeRemainingMs: Math.max(0, rrState.responseDeadlineMs - rrState.elapsedMs),
    selectedOptionIndex: humanSub?.selectedOptionIndex ?? null,
    lockedQuestionId: question.id,
    lastOutcome: humanOutcome,
    lastScoreBreakdown: breakdown,
    answerHistory: alreadyScored
      ? state.answerHistory
      : [...state.answerHistory, record],
    scoredQuestionIds: alreadyScored
      ? state.scoredQuestionIds
      : [...state.scoredQuestionIds, question.id],
    lastEngineEvent: event,
    lastEngineEventNonce: state.lastEngineEventNonce + 1,
    hostMood,
  };
}

function startFreshSession(
  state: ArenaState,
  seed: number,
  skipToCountdown: boolean,
  gamesPlayedOverride?: number,
  preselectedQuestions?: QuizQuestion[]
): ArenaState {
  const effectiveGamesPlayed =
    gamesPlayedOverride !== undefined ? gamesPlayedOverride : state.gamesPlayed;
  const previousIds = new Set(state.questions.map((q) => q.id));
  const questions =
    preselectedQuestions && preselectedQuestions.length > 0
      ? preselectedQuestions
      : selectSessionQuestions({
          category: state.config.category,
          difficulty: state.config.difficulty,
          roundLength: state.config.roundLength,
          seed,
          excludeIds: previousIds.size > 0 ? previousIds : undefined,
          gamesPlayed: effectiveGamesPlayed,
          adaptiveProgression: true,
        });

  const deadlineMs =
    clampResponseDeadlineSeconds(state.config.responseDeadlineSeconds) * 1000;

  return {
    ...state,
    mode: 'classic',
    dailyChallenge: null,
    phase: skipToCountdown ? 'COUNTDOWN' : 'READY',
    isPaused: false,
    sessionId: state.sessionId + 1,
    sessionSeed: seed,
    gamesPlayed: effectiveGamesPlayed,
    questions,
    currentQuestionIndex: 0,
    questionDurationMs: deadlineMs,
    timeRemainingMs: deadlineMs,
    countdownStep: 3,
    readyBeat: 'host',
    contestants: createInitialContestants(
      state.config.playerName,
      state.config.aiLevel,
      state.config.contestantCount,
      state.config.playerAvatarId,
      {
        studioOutfitId: state.config.studioOutfitId,
        studioNameplateId: state.config.studioNameplateId,
      }
    ),
    rivalPlans: [],
    speedChallenge: null,
    riskReward: null,
    lastEngineEvent: null,
    selectedOptionIndex: null,
    lockedQuestionId: null,
    lastOutcome: null,
    lastScoreBreakdown: null,
    answerHistory: [],
    scoredQuestionIds: [],
    powerUps: createInitialPowerUps(),
    eliminatedOptionIndices: [],
    audiencePoll: null,
    powerUpsUsedCount: 0,
    hostMood: skipToCountdown ? 'countdown' : 'intro-show',
    finalResultSnapshot: null,
  };
}

function startDailySession(
  state: ArenaState,
  challenge: DailyChallengeSpec,
  skipToCountdown: boolean,
  preselectedQuestions?: QuizQuestion[]
): ArenaState {
  const questions =
    preselectedQuestions && preselectedQuestions.length > 0
      ? preselectedQuestions
      : selectDailyChallengeQuestions(challenge);
  const dailyConfig: GameConfig = {
    ...state.config,
    category: challenge.category,
    difficulty: challenge.difficulty,
  };
  const deadlineMs =
    clampResponseDeadlineSeconds(dailyConfig.responseDeadlineSeconds) * 1000;

  return {
    ...state,
    mode: 'daily',
    dailyChallenge: challenge,
    config: dailyConfig,
    phase: skipToCountdown ? 'COUNTDOWN' : 'READY',
    isPaused: false,
    sessionId: state.sessionId + 1,
    sessionSeed: challenge.seed,
    questions,
    currentQuestionIndex: 0,
    questionDurationMs: deadlineMs,
    timeRemainingMs: deadlineMs,
    countdownStep: 3,
    readyBeat: 'host',
    contestants: createInitialContestants(
      state.config.playerName,
      state.config.aiLevel,
      state.config.contestantCount,
      state.config.playerAvatarId,
      {
        studioOutfitId: state.config.studioOutfitId,
        studioNameplateId: state.config.studioNameplateId,
      }
    ),
    rivalPlans: [],
    speedChallenge: null,
    riskReward: null,
    lastEngineEvent: null,
    selectedOptionIndex: null,
    lockedQuestionId: null,
    lastOutcome: null,
    lastScoreBreakdown: null,
    answerHistory: [],
    scoredQuestionIds: [],
    powerUps: createInitialPowerUps(),
    eliminatedOptionIndices: [],
    audiencePoll: null,
    powerUpsUsedCount: 0,
    hostMood: skipToCountdown ? 'countdown' : 'intro-show',
    finalResultSnapshot: null,
  };
}

export type ServerSoloSyncAction =
  | { type: 'REPLACE_SOLO_QUESTIONS'; sessionId: number; questions: QuizQuestion[] }
  | {
      type: 'HYDRATE_SOLO_QUESTION_ANSWER';
      questionId: string;
      correctIndex: 0 | 1 | 2 | 3;
      explanation: string;
    }
  | {
      type: 'APPLY_SERVER_POWERUP_HINT';
      kind: 'fiftyFifty' | 'audiencePoll';
      questionId: string;
      eliminatedIndices?: number[];
      pollPercentages?: [number, number, number, number];
    };

export function arenaReducer(state: ArenaState, action: ArenaAction | ServerSoloSyncAction): ArenaState {
  switch (action.type) {
    case 'UPDATE_CONFIG': {
      const normalizedMode: CompetitiveMode =
        action.patch.competitiveMode !== undefined
          ? normalizeCompetitiveMode(action.patch.competitiveMode)
          : state.config.competitiveMode;
      const nextConfig: GameConfig = {
        ...state.config,
        ...action.patch,
        competitiveMode: normalizedMode,
        responseDeadlineSeconds:
          action.patch.responseDeadlineSeconds !== undefined
            ? clampResponseDeadlineSeconds(action.patch.responseDeadlineSeconds)
            : state.config.responseDeadlineSeconds,
      };
      const rebuildRoster =
        action.patch.playerName !== undefined ||
        action.patch.aiLevel !== undefined ||
        action.patch.contestantCount !== undefined ||
        action.patch.playerAvatarId !== undefined ||
        action.patch.studioOutfitId !== undefined ||
        action.patch.studioNameplateId !== undefined;
      const contestants = rebuildRoster
        ? createInitialContestants(
            nextConfig.playerName,
            nextConfig.aiLevel,
            nextConfig.contestantCount,
            nextConfig.playerAvatarId,
            {
              studioOutfitId: nextConfig.studioOutfitId,
              studioNameplateId: nextConfig.studioNameplateId,
            }
          )
        : state.contestants;
      return {
        ...state,
        config: nextConfig,
        contestants,
      };
    }

    case 'SELECT_COMPETITIVE_MODE': {
      const normalizedMode = normalizeCompetitiveMode(action.competitiveMode);
      const nextConfig: GameConfig = {
        ...state.config,
        competitiveMode: normalizedMode,
      };
      return {
        ...state,
        config: nextConfig,
        phase: action.openConfig === false ? state.phase : 'MODE_CONFIG',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        lastEngineEvent: null,
        contestants: createInitialContestants(
          nextConfig.playerName,
          nextConfig.aiLevel,
          nextConfig.contestantCount,
          nextConfig.playerAvatarId,
          {
            studioOutfitId: nextConfig.studioOutfitId,
            studioNameplateId: nextConfig.studioNameplateId,
          }
        ),
        hostMood: 'welcoming',
      };
    }

    case 'OPEN_MODE_CONFIG': {
      return {
        ...state,
        phase: 'MODE_CONFIG',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'BACK_TO_MODE_SELECT': {
      return {
        ...state,
        phase: 'LOBBY',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'OPEN_TOURNAMENTS': {
      return {
        ...state,
        phase: 'TOURNAMENTS',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'CLOSE_TOURNAMENTS': {
      return {
        ...state,
        phase: 'LOBBY',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'OPEN_PROFILE_STUDIO': {
      return {
        ...state,
        phase: 'PROFILE_STUDIO',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'CLOSE_PROFILE_STUDIO': {
      return {
        ...state,
        phase: 'LOBBY',
        isPaused: false,
        speedChallenge: null,
        riskReward: null,
        hostMood: 'welcoming',
      };
    }

    case 'SET_GAMES_PLAYED': {
      return {
        ...state,
        gamesPlayed: Math.max(0, Math.floor(action.count)),
      };
    }

    case 'OPEN_CATEGORY_SELECT': {
      return {
        ...state,
        phase: 'CATEGORY_SELECT',
        isPaused: false,
        hostMood: 'welcoming',
      };
    }

    case 'CLOSE_CATEGORY_SELECT': {
      return {
        ...state,
        phase: 'MODE_CONFIG',
        isPaused: false,
        hostMood: 'welcoming',
      };
    }

    case 'START_SHOW': {
      const nextSeed =
        action.seed ?? ((state.sessionSeed + 7919 + state.sessionId * 101) >>> 0);
      return startFreshSession(
        state,
        nextSeed,
        Boolean(action.skipToCountdown),
        action.gamesPlayed,
        action.preselectedQuestions
      );
    }

    case 'START_DAILY_CHALLENGE': {
      return startDailySession(
        state,
        action.challenge,
        Boolean(action.skipToCountdown),
        action.preselectedQuestions
      );
    }

    case 'ADVANCE_READY_BEAT': {
      if (state.phase !== 'READY') return state;
      return {
        ...state,
        readyBeat: 'contestants',
        hostMood: 'intro-contestants',
      };
    }

    case 'BEGIN_COUNTDOWN': {
      if (
        state.phase !== 'READY' &&
        state.phase !== 'LOBBY' &&
        state.phase !== 'MODE_CONFIG'
      ) {
        return state;
      }
      return {
        ...state,
        phase: 'COUNTDOWN',
        countdownStep: 3,
        hostMood: 'countdown',
      };
    }

    case 'TICK_COUNTDOWN': {
      if (state.phase !== 'COUNTDOWN' || state.isPaused) return state;
      if (state.countdownStep === 3) return { ...state, countdownStep: 2 };
      if (state.countdownStep === 2) return { ...state, countdownStep: 1 };
      if (state.countdownStep === 1) return { ...state, countdownStep: 0 };
      return activateQuestion(state, 0);
    }

    case 'SUBMIT_SC_ANSWER': {
      if (
        state.phase !== 'QUESTION_ACTIVE' ||
        state.isPaused ||
        state.config.competitiveMode !== 'SPEED_CHALLENGE' ||
        !state.speedChallenge
      ) {
        return state;
      }
      const question = state.questions[state.currentQuestionIndex];
      if (!question) return state;

      const contestantId = action.contestantId ?? 'player';
      if (
        contestantId === 'player' &&
        state.eliminatedOptionIndices.includes(action.optionIndex)
      ) {
        return state;
      }

      const step = submitSpeedChallengeAnswer({
        scState: state.speedChallenge,
        contestants: state.contestants,
        question,
        contestantId,
        optionIndex: action.optionIndex,
        elapsedMsOverride: action.elapsedMsOverride,
        scoringConfig: QUIZ_ARENA_SCORING,
      });

      if (!step.event) return state;

      if (step.scState.subPhase === 'REVEALED') {
        return finalizeSpeedChallengeQuestion(
          state,
          step.scState,
          step.contestants,
          question
        );
      }

      const soundEvent: EngineSoundEvent =
        contestantId === 'player' ? 'answer-locked' : 'rival-locked';

      return {
        ...state,
        speedChallenge: step.scState,
        contestants: step.contestants,
        selectedOptionIndex:
          contestantId === 'player'
            ? action.optionIndex
            : state.selectedOptionIndex,
        lastEngineEvent: soundEvent,
        lastEngineEventNonce: state.lastEngineEventNonce + 1,
        hostMood: 'waiting',
      };
    }

    case 'SUBMIT_RR_DECISION': {
      if (
        state.phase !== 'QUESTION_ACTIVE' ||
        state.isPaused ||
        state.config.competitiveMode !== 'RISK_REWARD' ||
        !state.riskReward
      ) {
        return state;
      }
      const question = state.questions[state.currentQuestionIndex];
      if (!question) return state;

      const contestantId = action.contestantId ?? 'player';
      if (
        contestantId === 'player' &&
        action.decision === 'answer' &&
        action.optionIndex !== undefined &&
        state.eliminatedOptionIndices.includes(action.optionIndex)
      ) {
        return state;
      }

      const step = submitRiskRewardDecision({
        rrState: state.riskReward,
        contestants: state.contestants,
        question,
        contestantId,
        decision: action.decision,
        optionIndex: action.optionIndex,
        elapsedMsOverride: action.elapsedMsOverride,
        scoringConfig: QUIZ_ARENA_SCORING,
      });

      if (!step.event) return state;

      if (step.rrState.subPhase === 'REVEALED') {
        return finalizeRiskRewardQuestion(
          state,
          step.rrState,
          step.contestants,
          question
        );
      }

      const soundEvent: EngineSoundEvent =
        action.decision === 'skip' && contestantId === 'player'
          ? 'skipped'
          : contestantId === 'player'
            ? 'answer-locked'
            : 'rival-locked';

      return {
        ...state,
        riskReward: step.rrState,
        contestants: step.contestants,
        selectedOptionIndex:
          contestantId === 'player' && action.decision === 'answer'
            ? (action.optionIndex ?? null)
            : state.selectedOptionIndex,
        lastEngineEvent: soundEvent,
        lastEngineEventNonce: state.lastEngineEventNonce + 1,
        hostMood:
          contestantId === 'player' && action.decision === 'skip'
            ? 'skipped'
            : 'waiting',
      };
    }

    case 'SUBMIT_ANSWER': {
      if (state.config.competitiveMode === 'SPEED_CHALLENGE') {
        return arenaReducer(state, {
          type: 'SUBMIT_SC_ANSWER',
          optionIndex: action.optionIndex,
          elapsedMsOverride: action.elapsedMsOverride,
        });
      }
      return arenaReducer(state, {
        type: 'SUBMIT_RR_DECISION',
        decision: 'answer',
        optionIndex: action.optionIndex,
        elapsedMsOverride: action.elapsedMsOverride,
      });
    }

    case 'TICK_TIMER':
    case 'TICK_MODE': {
      if (state.phase !== 'QUESTION_ACTIVE' || state.isPaused) return state;
      const question = state.questions[state.currentQuestionIndex];
      if (!question) return state;

      if (
        state.config.competitiveMode === 'SPEED_CHALLENGE' &&
        state.speedChallenge
      ) {
        const step = tickSpeedChallenge({
          scState: state.speedChallenge,
          contestants: state.contestants,
          question,
          deltaMs: action.deltaMs,
          scoringConfig: QUIZ_ARENA_SCORING,
        });

        if (step.scState.subPhase === 'REVEALED') {
          return finalizeSpeedChallengeQuestion(
            state,
            step.scState,
            step.contestants,
            question
          );
        }

        const soundEvent: EngineSoundEvent | null =
          step.event === 'rival-locked' ? 'rival-locked' : null;
        const remainingMs = Math.max(
          0,
          step.scState.responseDeadlineMs - step.scState.elapsedMs
        );

        return {
          ...state,
          speedChallenge: step.scState,
          contestants: step.contestants,
          timeRemainingMs: remainingMs,
          questionDurationMs: step.scState.responseDeadlineMs,
          lastEngineEvent: soundEvent ?? state.lastEngineEvent,
          lastEngineEventNonce: soundEvent
            ? state.lastEngineEventNonce + 1
            : state.lastEngineEventNonce,
        };
      }

      if (state.config.competitiveMode === 'RISK_REWARD' && state.riskReward) {
        const step = tickRiskReward({
          rrState: state.riskReward,
          contestants: state.contestants,
          question,
          deltaMs: action.deltaMs,
          scoringConfig: QUIZ_ARENA_SCORING,
        });

        if (step.rrState.subPhase === 'REVEALED') {
          return finalizeRiskRewardQuestion(
            state,
            step.rrState,
            step.contestants,
            question
          );
        }

        const soundEvent: EngineSoundEvent | null =
          step.event === 'rival-locked' ? 'rival-locked' : null;
        const remainingMs = Math.max(
          0,
          step.rrState.responseDeadlineMs - step.rrState.elapsedMs
        );

        return {
          ...state,
          riskReward: step.rrState,
          contestants: step.contestants,
          timeRemainingMs: remainingMs,
          questionDurationMs: step.rrState.responseDeadlineMs,
          lastEngineEvent: soundEvent ?? state.lastEngineEvent,
          lastEngineEventNonce: soundEvent
            ? state.lastEngineEventNonce + 1
            : state.lastEngineEventNonce,
        };
      }

      return state;
    }

    case 'USE_POWER_UP': {
      if (state.phase !== 'QUESTION_ACTIVE' || state.isPaused) return state;
      const currentQuestion = state.questions[state.currentQuestionIndex];
      if (!currentQuestion) return state;
      if (!state.powerUps[action.powerUp]) return state;

      // Extra Time is disabled in universal speed-based competitive modes
      if (action.powerUp === 'extraTime') return state;

      if (state.config.competitiveMode === 'SPEED_CHALLENGE') {
        if (
          !state.speedChallenge ||
          state.speedChallenge.subPhase !== 'ACTIVE' ||
          Boolean(state.speedChallenge.submissionsById['player'])
        ) {
          return state;
        }
      } else if (state.config.competitiveMode === 'RISK_REWARD') {
        if (
          !state.riskReward ||
          state.riskReward.subPhase !== 'ACTIVE' ||
          Boolean(state.riskReward.submissionsById['player'])
        ) {
          return state;
        }
      }

      const nextPowerUps: PowerUpState = {
        ...state.powerUps,
        [action.powerUp]: false,
      };
      const nextUsedCount = state.powerUpsUsedCount + 1;

      if (action.powerUp === 'fiftyFifty') {
        const eliminated = computeFiftyFiftyEliminations({
          question: currentQuestion,
          sessionSeed: state.sessionSeed,
          questionIndex: state.currentQuestionIndex,
        });
        return {
          ...state,
          powerUps: nextPowerUps,
          eliminatedOptionIndices: eliminated,
          powerUpsUsedCount: nextUsedCount,
        };
      }

      const poll = computeAudiencePoll({
        question: currentQuestion,
        eliminatedIndices: state.eliminatedOptionIndices,
        sessionSeed: state.sessionSeed,
        questionIndex: state.currentQuestionIndex,
      });
      return {
        ...state,
        powerUps: nextPowerUps,
        audiencePoll: poll,
        powerUpsUsedCount: nextUsedCount,
      };
    }

    case 'GO_INTERSTITIAL': {
      if (state.phase !== 'ANSWER_REVEAL') return state;
      const isLast = state.currentQuestionIndex >= state.questions.length - 1;
      if (isLast) {
        return finalizeResults(state);
      }
      return {
        ...state,
        phase: 'NEXT_QUESTION',
        hostMood: 'results-intro',
      };
    }

    case 'ADVANCE_NEXT_QUESTION': {
      if (state.phase !== 'ANSWER_REVEAL' && state.phase !== 'NEXT_QUESTION') {
        return state;
      }
      const nextIndex = state.currentQuestionIndex + 1;
      if (nextIndex >= state.questions.length) {
        return finalizeResults(state);
      }
      return activateQuestion(state, nextIndex);
    }

    case 'TOGGLE_PAUSE': {
      if (
        state.phase === 'LOBBY' ||
        state.phase === 'MODE_CONFIG' ||
        state.phase === 'CATEGORY_SELECT' ||
        state.phase === 'PROFILE_STUDIO' ||
        state.phase === 'TOURNAMENTS' ||
        state.phase === 'RESULTS'
      ) {
        return state;
      }
      const nextPaused =
        typeof action.paused === 'boolean' ? action.paused : !state.isPaused;
      return {
        ...state,
        isPaused: nextPaused,
      };
    }

    case 'REPLAY_SESSION': {
      if (state.mode === 'daily' && state.dailyChallenge) {
        return startDailySession(
          state,
          state.dailyChallenge,
          true,
          action.preselectedQuestions
        );
      }
      const nextSeed =
        action.seed ?? ((state.sessionSeed + 13007 + state.sessionId * 37) >>> 0);
      return startFreshSession(
        state,
        nextSeed,
        true,
        action.gamesPlayed,
        action.preselectedQuestions
      );
    }

    case 'RETURN_TO_LOBBY': {
      const deadlineMs =
        clampResponseDeadlineSeconds(state.config.responseDeadlineSeconds) * 1000;
      return {
        ...state,
        mode: 'classic',
        dailyChallenge: null,
        phase: 'LOBBY',
        isPaused: false,
        questions: [],
        currentQuestionIndex: 0,
        questionDurationMs: deadlineMs,
        timeRemainingMs: deadlineMs,
        countdownStep: 3,
        readyBeat: 'host',
        contestants: createInitialContestants(
          state.config.playerName,
          state.config.aiLevel,
          state.config.contestantCount,
          state.config.playerAvatarId,
          {
            studioOutfitId: state.config.studioOutfitId,
            studioNameplateId: state.config.studioNameplateId,
          }
        ),
        rivalPlans: [],
        speedChallenge: null,
        riskReward: null,
        lastEngineEvent: null,
        selectedOptionIndex: null,
        lockedQuestionId: null,
        lastOutcome: null,
        lastScoreBreakdown: null,
        answerHistory: [],
        scoredQuestionIds: [],
        powerUps: createInitialPowerUps(),
        eliminatedOptionIndices: [],
        audiencePoll: null,
        powerUpsUsedCount: 0,
        hostMood: 'welcoming',
        finalResultSnapshot: null,
      };
    }

    case 'REPLACE_SOLO_QUESTIONS': {
      if (state.sessionId !== action.sessionId || action.questions.length === 0) {
        return state;
      }
      if (
        state.phase === 'READY' ||
        state.phase === 'COUNTDOWN' ||
        (state.phase === 'QUESTION_ACTIVE' &&
          state.currentQuestionIndex === 0 &&
          Object.keys(state.speedChallenge?.submissionsById ?? {}).length === 0 &&
          Object.keys(state.riskReward?.submissionsById ?? {}).length === 0)
      ) {
        const nextBase = { ...state, questions: action.questions };
        return state.phase === 'QUESTION_ACTIVE' ? activateQuestion(nextBase, 0) : nextBase;
      }
      return state;
    }

    case 'HYDRATE_SOLO_QUESTION_ANSWER': {
      const idx = state.questions.findIndex((q) => q.id === action.questionId);
      if (idx < 0) return state;
      const updatedQuestion: QuizQuestion = {
        ...state.questions[idx],
        correctIndex: action.correctIndex,
        explanation: action.explanation,
        pendingServerReveal: false,
      };
      const nextQuestions = state.questions.map((q, i) => (i === idx ? updatedQuestion : q));
      const pickOption = (willBeCorrect: boolean, seedHint: number): number => {
        if (willBeCorrect) return action.correctIndex;
        const wrongs = [0, 1, 2, 3].filter((x) => x !== action.correctIndex);
        return wrongs[Math.abs(seedHint) % wrongs.length];
      };

      let nextState: ArenaState = { ...state, questions: nextQuestions };

      if (
        idx === state.currentQuestionIndex &&
        state.phase === 'QUESTION_ACTIVE' &&
        state.config.competitiveMode === 'SPEED_CHALLENGE' &&
        state.speedChallenge
      ) {
        const sc = state.speedChallenge;
        const nextPlans = sc.rivalPlans.map((p, i) => ({
          ...p,
          selectedOptionIndex: pickOption(p.willBeCorrect, state.sessionSeed + idx + i),
        }));
        const nextSubs: typeof sc.submissionsById = {};
        for (const [cid, sub] of Object.entries(sc.submissionsById)) {
          const plan = nextPlans.find((p) => p.contestantId === cid);
          nextSubs[cid] =
            plan && sub.selectedOptionIndex !== null
              ? { ...sub, selectedOptionIndex: plan.selectedOptionIndex }
              : sub;
        }
        const patchedSc = { ...sc, rivalPlans: nextPlans, submissionsById: nextSubs };
        const allCommitted = state.contestants.every((c) => Boolean(patchedSc.submissionsById[c.id]));
        const expired = patchedSc.elapsedMs >= patchedSc.responseDeadlineMs;
        if (allCommitted || expired) {
          const step = tickSpeedChallenge({
            scState: patchedSc,
            contestants: state.contestants,
            question: updatedQuestion,
            deltaMs: 1,
            scoringConfig: QUIZ_ARENA_SCORING,
          });
          if (step.scState.subPhase === 'REVEALED') {
            return finalizeSpeedChallengeQuestion(nextState, step.scState, step.contestants, updatedQuestion);
          }
          return { ...nextState, speedChallenge: step.scState, contestants: step.contestants };
        }
        return { ...nextState, speedChallenge: patchedSc };
      }

      if (
        idx === state.currentQuestionIndex &&
        state.phase === 'QUESTION_ACTIVE' &&
        state.config.competitiveMode === 'RISK_REWARD' &&
        state.riskReward
      ) {
        const rr = state.riskReward;
        const nextPlans = rr.rivalPlans.map((p, i) => ({
          ...p,
          selectedOptionIndex: pickOption(p.willBeCorrect, state.sessionSeed + idx + i),
        }));
        const nextSubs: typeof rr.submissionsById = {};
        for (const [cid, sub] of Object.entries(rr.submissionsById)) {
          const plan = nextPlans.find((p) => p.contestantId === cid);
          nextSubs[cid] =
            plan && sub.decision === 'answer' && sub.selectedOptionIndex !== null
              ? { ...sub, selectedOptionIndex: plan.selectedOptionIndex }
              : sub;
        }
        const patchedRr = { ...rr, rivalPlans: nextPlans, submissionsById: nextSubs };
        const allCommitted = state.contestants.every((c) => Boolean(patchedRr.submissionsById[c.id]));
        const expired = patchedRr.elapsedMs >= patchedRr.responseDeadlineMs;
        if (allCommitted || expired) {
          const step = tickRiskReward({
            rrState: patchedRr,
            contestants: state.contestants,
            question: updatedQuestion,
            deltaMs: 1,
            scoringConfig: QUIZ_ARENA_SCORING,
          });
          if (step.rrState.subPhase === 'REVEALED') {
            return finalizeRiskRewardQuestion(nextState, step.rrState, step.contestants, updatedQuestion);
          }
          return { ...nextState, riskReward: step.rrState, contestants: step.contestants };
        }
        return { ...nextState, riskReward: patchedRr };
      }

      return nextState;
    }

    case 'APPLY_SERVER_POWERUP_HINT': {
      const currentQuestion = state.questions[state.currentQuestionIndex];
      if (!currentQuestion || currentQuestion.id !== action.questionId) return state;
      if (!state.powerUps[action.kind]) return state;
      const nextPowerUps: PowerUpState = { ...state.powerUps, [action.kind]: false };
      if (action.kind === 'fiftyFifty' && action.eliminatedIndices) {
        return {
          ...state,
          powerUps: nextPowerUps,
          eliminatedOptionIndices: action.eliminatedIndices,
          powerUpsUsedCount: state.powerUpsUsedCount + 1,
        };
      }
      if (action.kind === 'audiencePoll' && action.pollPercentages) {
        const topIdx = action.pollPercentages.indexOf(Math.max(...action.pollPercentages));
        return {
          ...state,
          powerUps: nextPowerUps,
          audiencePoll: {
            questionId: currentQuestion.id,
            percentages: action.pollPercentages,
            topOptionIndex: topIdx,
          },
          powerUpsUsedCount: state.powerUpsUsedCount + 1,
        };
      }
      return state;
    }

    default:
      return state;
  }
}
