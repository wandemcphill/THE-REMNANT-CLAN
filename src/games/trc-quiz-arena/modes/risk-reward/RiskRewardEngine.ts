import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  type QuizArenaScoringConfig,
} from '../../config/scoringConfig';
import {
  planRiskRewardRivals,
  recalculateRankings,
} from '../../engine/opponentSimulation';
import {
  acceptContestantTimingEvent,
  buildRelativeSpeedRankings,
  createSharedQuestionTimer,
  markSharedTimerResolved,
  type AuthoritativeTimingService,
  defaultTimingService,
} from '../../engine/responseTimer';
import { calculateCompetitiveScore } from '../../engine/scoring';
import type { AiLevel, AnswerOutcome, Contestant, QuizQuestion } from '../../types';
import type {
  RiskRewardState,
  RiskRewardSubmission,
} from './RiskRewardState';

export interface RiskRewardStepResult {
  rrState: RiskRewardState;
  contestants: Contestant[];
  event?: 'locked' | 'rival-locked' | 'revealed';
}

export function createRiskRewardQuestionState(params: {
  question: QuizQuestion;
  questionIndex: number;
  contestants: readonly Contestant[];
  sessionSeed: number;
  aiLevel: AiLevel;
  responseDeadlineSeconds?: number;
  timingService?: AuthoritativeTimingService;
}): { rrState: RiskRewardState; contestants: Contestant[] } {
  const {
    question,
    questionIndex,
    contestants,
    sessionSeed,
    aiLevel,
    responseDeadlineSeconds = QUIZ_ARENA_SCORING.responseDeadlineSeconds,
    timingService = defaultTimingService,
  } = params;

  const safeDeadlineSeconds = clampResponseDeadlineSeconds(responseDeadlineSeconds);
  const responseDeadlineMs = safeDeadlineSeconds * 1000;

  const resetContestants = contestants.map((c) => ({
    ...c,
    lastPointsDelta: 0,
    status: 'thinking' as const,
  }));

  const rivalPlans = planRiskRewardRivals({
    contestants: resetContestants,
    question,
    questionIndex,
    sessionSeed,
    aiLevel,
    responseDeadlineSeconds: safeDeadlineSeconds,
  });

  const timingState = createSharedQuestionTimer({
    questionId: question.id,
    responseDeadlineMs,
    timingService,
  });

  const rrState: RiskRewardState = {
    questionId: question.id,
    subPhase: 'ACTIVE',
    elapsedMs: 0,
    responseDeadlineMs,
    timingState,
    submissionsById: {},
    rivalPlans,
    correctAnswerRevealed: false,
    humanBreakdown: null,
    humanOutcome: null,
    speedRankings: [],
    evaluated: false,
  };

  return { rrState, contestants: resetContestants };
}

function resolveAllRiskRewardSubmissions(params: {
  rrState: RiskRewardState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  scoringConfig: QuizArenaScoringConfig;
}): RiskRewardStepResult {
  const { rrState, contestants, question, scoringConfig } = params;
  if (rrState.evaluated) {
    return { rrState, contestants: [...contestants] };
  }

  const nextSubmissions: Record<string, RiskRewardSubmission> = {
    ...rrState.submissionsById,
  };
  let humanBreakdown = rrState.humanBreakdown;
  let humanOutcome: AnswerOutcome | null = rrState.humanOutcome;

  const updatedContestants = recalculateRankings(
    contestants.map((c) => {
      const sub = nextSubmissions[c.id];
      const elapsedMs = sub ? sub.elapsedMs : rrState.responseDeadlineMs;

      const outcome: AnswerOutcome = !sub || sub.decision === 'timeout'
        ? 'timeout'
        : sub.decision === 'skip'
          ? 'skipped'
          : sub.selectedOptionIndex === question.correctIndex
            ? 'correct'
            : 'incorrect';

      const { newScore, breakdown } = calculateCompetitiveScore({
        outcome,
        elapsedMs,
        previousScore: c.score,
        previousStreak: c.streak,
        config: scoringConfig,
      });

      nextSubmissions[c.id] = {
        contestantId: c.id,
        decision: sub?.decision ?? 'timeout',
        selectedOptionIndex: sub?.selectedOptionIndex ?? null,
        elapsedMs,
        outcome,
        pointsDelta: breakdown.totalEarned,
        feedbackLabel: breakdown.feedbackLabel,
        isPerfectSpeed: breakdown.isPerfectSpeed,
      };

      if (c.isHuman) {
        humanBreakdown = breakdown;
        humanOutcome = outcome;
      }

      const isCorrect = outcome === 'correct';
      const isIncorrect = outcome === 'incorrect';
      const isSkipped = outcome === 'skipped';
      const isTimeout = outcome === 'timeout';

      return {
        ...c,
        score: newScore,
        lastPointsDelta: breakdown.totalEarned,
        streak: breakdown.newStreak,
        bestStreak: Math.max(c.bestStreak, breakdown.newStreak),
        correctCount: c.correctCount + (isCorrect ? 1 : 0),
        incorrectCount: c.incorrectCount + (isIncorrect ? 1 : 0),
        skippedCount: c.skippedCount + (isSkipped ? 1 : 0),
        timeoutCount: c.timeoutCount + (isTimeout ? 1 : 0),
        perfectSpeedCount:
          c.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
        fastestCorrectMs: isCorrect
          ? c.fastestCorrectMs === null
            ? elapsedMs
            : Math.min(c.fastestCorrectMs, elapsedMs)
          : c.fastestCorrectMs,
        totalResponseMs:
          isSkipped || isTimeout ? c.totalResponseMs : c.totalResponseMs + elapsedMs,
        answeredCount:
          isSkipped || isTimeout ? c.answeredCount : c.answeredCount + 1,
        status: isTimeout
          ? ('timeout' as const)
          : isSkipped
            ? ('skipped' as const)
            : isCorrect
              ? ('correct' as const)
              : ('incorrect' as const),
      };
    })
  );

  const speedRankings = buildRelativeSpeedRankings(
    updatedContestants.map((c) => {
      const sub = nextSubmissions[c.id];
      return {
        contestantId: c.id,
        displayName: c.name,
        isHuman: c.isHuman,
        outcome: sub?.outcome ?? 'timeout',
        elapsedMs:
          sub?.outcome === 'timeout' || sub?.outcome === 'skipped'
            ? null
            : (sub?.elapsedMs ?? null),
        pointsDelta: sub?.pointsDelta ?? 0,
      };
    })
  );

  return {
    rrState: {
      ...rrState,
      subPhase: 'REVEALED',
      timingState: markSharedTimerResolved(rrState.timingState),
      submissionsById: nextSubmissions,
      correctAnswerRevealed: true,
      humanBreakdown,
      humanOutcome,
      speedRankings,
      evaluated: true,
    },
    contestants: updatedContestants,
    event: 'revealed',
  };
}

/**
 * Records an independent answer or skip decision for a contestant in Risk & Reward.
 * - Immediately locks the contestant's choice (no second attempts, no duplicate deductions).
 * - Conceals choices and the correct answer until ALL active contestants lock or the deadline expires.
 */
export function submitRiskRewardDecision(params: {
  rrState: RiskRewardState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  contestantId: string;
  decision: 'answer' | 'skip';
  optionIndex?: number;
  elapsedMsOverride?: number;
  scoringConfig?: QuizArenaScoringConfig;
}): RiskRewardStepResult {
  const {
    rrState,
    contestants,
    question,
    contestantId,
    decision,
    optionIndex,
    elapsedMsOverride,
    scoringConfig = QUIZ_ARENA_SCORING,
  } = params;

  if (rrState.subPhase === 'REVEALED' || rrState.evaluated) {
    return { rrState, contestants: [...contestants] };
  }

  // Already locked -> strictly ignore duplicate submission
  if (rrState.submissionsById[contestantId]) {
    return { rrState, contestants: [...contestants] };
  }

  const contestant = contestants.find((c) => c.id === contestantId);
  if (!contestant) return { rrState, contestants: [...contestants] };

  if (decision === 'answer') {
    if (
      optionIndex === undefined ||
      !Number.isInteger(optionIndex) ||
      optionIndex < 0 ||
      optionIndex > 3
    ) {
      return { rrState, contestants: [...contestants] };
    }
  }

  const elapsedMs = Math.max(
    0,
    Math.round(elapsedMsOverride ?? rrState.elapsedMs)
  );

  const timingCheck = acceptContestantTimingEvent({
    timer: rrState.timingState,
    contestantId,
    eventType: decision,
    elapsedMsOverride: elapsedMs,
  });

  if (!timingCheck.accepted) {
    return { rrState, contestants: [...contestants] };
  }

  const submission: RiskRewardSubmission = {
    contestantId,
    decision,
    selectedOptionIndex: decision === 'answer' ? optionIndex! : null,
    elapsedMs: timingCheck.elapsedMs,
  };

  const nextSubmissions: Record<string, RiskRewardSubmission> = {
    ...rrState.submissionsById,
    [contestantId]: submission,
  };

  // Mark contestant neutrally as 'locked' (or 'skipped' for the human's own clarity) without revealing answer
  const updatedContestants = contestants.map((c) => {
    if (c.id !== contestantId) return c;
    return {
      ...c,
      status: c.isHuman && decision === 'skip' ? ('skipped' as const) : ('locked' as const),
    };
  });

  const allCommitted = contestants.every((c) => Boolean(nextSubmissions[c.id]));

  if (allCommitted && !question.pendingServerReveal) {
    return resolveAllRiskRewardSubmissions({
      rrState: {
        ...rrState,
        timingState: timingCheck.timer,
        submissionsById: nextSubmissions,
      },
      contestants: updatedContestants,
      question,
      scoringConfig,
    });
  }

  const humanCommitted = contestants.some(
    (c) => c.isHuman && Boolean(nextSubmissions[c.id])
  );

  return {
    rrState: {
      ...rrState,
      subPhase: humanCommitted ? 'WAITING_FOR_OTHERS' : 'ACTIVE',
      timingState: timingCheck.timer,
      submissionsById: nextSubmissions,
      correctAnswerRevealed: false,
    },
    contestants: updatedContestants,
    event: contestant.isHuman ? 'locked' : 'rival-locked',
  };
}

/**
 * Advances the shared Risk & Reward count-up stopwatch.
 * Uses the exact same response deadline (default 30s) as Speed Challenge.
 * Timeout awards 0 and deducts 0 (never treated as an incorrect answer).
 */
export function tickRiskReward(params: {
  rrState: RiskRewardState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  deltaMs: number;
  scoringConfig?: QuizArenaScoringConfig;
}): RiskRewardStepResult {
  const {
    rrState,
    contestants,
    question,
    deltaMs,
    scoringConfig = QUIZ_ARENA_SCORING,
  } = params;

  const safeDelta = Math.max(0, Math.min(500, deltaMs));
  if (safeDelta === 0 || rrState.subPhase === 'REVEALED' || rrState.evaluated) {
    return { rrState, contestants: [...contestants] };
  }

  // Once human has locked, accelerate remaining rivals smoothly so waiting feels crisp
  const speedMultiplier = rrState.subPhase === 'WAITING_FOR_OTHERS' ? 2.4 : 1;
  const nextElapsed = Math.min(
    rrState.responseDeadlineMs,
    rrState.elapsedMs + safeDelta * speedMultiplier
  );

  let currentState: RiskRewardState = {
    ...rrState,
    elapsedMs:
      rrState.subPhase === 'ACTIVE'
        ? Math.min(rrState.responseDeadlineMs, rrState.elapsedMs + safeDelta)
        : nextElapsed,
  };
  let currentContestants = [...contestants];
  let lastEvent: RiskRewardStepResult['event'];

  for (const plan of currentState.rivalPlans) {
    if (currentState.submissionsById[plan.contestantId]) continue;
    if (
      currentState.elapsedMs >= plan.delayMs &&
      plan.delayMs <= currentState.responseDeadlineMs
    ) {
      const step = submitRiskRewardDecision({
        rrState: currentState,
        contestants: currentContestants,
        question,
        contestantId: plan.contestantId,
        decision: plan.decision,
        optionIndex: plan.decision === 'answer' ? plan.selectedOptionIndex : undefined,
        elapsedMsOverride: plan.delayMs,
        scoringConfig,
      });
      currentState = step.rrState;
      currentContestants = step.contestants;
      if (step.event) lastEvent = step.event;
      if (currentState.subPhase === 'REVEALED') break;
    }
  }

  const allCommitted = currentContestants.every((c) =>
    Boolean(currentState.submissionsById[c.id])
  );
  if (allCommitted && !currentState.evaluated && !question.pendingServerReveal) {
    return resolveAllRiskRewardSubmissions({
      rrState: currentState,
      contestants: currentContestants,
      question,
      scoringConfig,
    });
  }

  // Deadline reached -> resolve round cleanly, non-responders recorded as TIMEOUT (0 pts, 0 penalty)
  if (
    currentState.elapsedMs >= currentState.responseDeadlineMs &&
    !currentState.evaluated &&
    !question.pendingServerReveal
  ) {
    return resolveAllRiskRewardSubmissions({
      rrState: currentState,
      contestants: currentContestants,
      question,
      scoringConfig,
    });
  }

  return {
    rrState: currentState,
    contestants: currentContestants,
    event: lastEvent,
  };
}
