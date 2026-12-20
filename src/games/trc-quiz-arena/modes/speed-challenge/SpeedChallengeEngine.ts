import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  type QuizArenaScoringConfig,
} from '../../config/scoringConfig';
import {
  planSpeedChallengeRivals,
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
  SpeedChallengeState,
  SpeedChallengeSubmission,
} from './SpeedChallengeState';

export interface SpeedChallengeStepResult {
  scState: SpeedChallengeState;
  contestants: Contestant[];
  event?: 'locked' | 'rival-locked' | 'revealed';
}

export function createSpeedChallengeQuestionState(params: {
  question: QuizQuestion;
  questionIndex: number;
  contestants: readonly Contestant[];
  sessionSeed: number;
  aiLevel: AiLevel;
  responseDeadlineSeconds?: number;
  timingService?: AuthoritativeTimingService;
}): { scState: SpeedChallengeState; contestants: Contestant[] } {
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

  const rivalPlans = planSpeedChallengeRivals({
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

  const scState: SpeedChallengeState = {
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

  return { scState, contestants: resetContestants };
}

function resolveAllSpeedChallengeSubmissions(params: {
  scState: SpeedChallengeState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  scoringConfig: QuizArenaScoringConfig;
}): SpeedChallengeStepResult {
  const { scState, contestants, question, scoringConfig } = params;
  if (scState.evaluated) {
    return { scState, contestants: [...contestants] };
  }

  const nextSubmissions: Record<string, SpeedChallengeSubmission> = {
    ...scState.submissionsById,
  };
  let humanBreakdown = scState.humanBreakdown;
  let humanOutcome: AnswerOutcome | null = scState.humanOutcome;

  const updatedContestants = recalculateRankings(
    contestants.map((c) => {
      const sub = nextSubmissions[c.id];
      const timedOut = !sub || sub.selectedOptionIndex === null;
      const elapsedMs = sub ? sub.elapsedMs : scState.responseDeadlineMs;

      const outcome: AnswerOutcome = timedOut
        ? 'timeout'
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
      const isTimeout = outcome === 'timeout';

      return {
        ...c,
        score: newScore,
        lastPointsDelta: breakdown.totalEarned,
        streak: breakdown.newStreak,
        bestStreak: Math.max(c.bestStreak, breakdown.newStreak),
        correctCount: c.correctCount + (isCorrect ? 1 : 0),
        incorrectCount: c.incorrectCount + (isIncorrect ? 1 : 0),
        timeoutCount: c.timeoutCount + (isTimeout ? 1 : 0),
        perfectSpeedCount:
          c.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
        fastestCorrectMs: isCorrect
          ? c.fastestCorrectMs === null
            ? elapsedMs
            : Math.min(c.fastestCorrectMs, elapsedMs)
          : c.fastestCorrectMs,
        totalResponseMs: isTimeout
          ? c.totalResponseMs
          : c.totalResponseMs + elapsedMs,
        answeredCount: isTimeout ? c.answeredCount : c.answeredCount + 1,
        status: isTimeout
          ? ('timeout' as const)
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
        elapsedMs: sub?.outcome === 'timeout' ? null : (sub?.elapsedMs ?? null),
        pointsDelta: sub?.pointsDelta ?? 0,
      };
    })
  );

  return {
    scState: {
      ...scState,
      subPhase: 'REVEALED',
      timingState: markSharedTimerResolved(scState.timingState),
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
 * Records an independent answer for a contestant in SPEED CHALLENGE.
 * - No buzzer, no exclusive first-answer lock, no Skip.
 * - Immediately locks the contestant's choice (rejects double submissions and late responses).
 * - Conceals correctness and other players' choices until ALL contestants lock or the deadline expires.
 */
export function submitSpeedChallengeAnswer(params: {
  scState: SpeedChallengeState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  contestantId: string;
  optionIndex: number;
  elapsedMsOverride?: number;
  scoringConfig?: QuizArenaScoringConfig;
}): SpeedChallengeStepResult {
  const {
    scState,
    contestants,
    question,
    contestantId,
    optionIndex,
    elapsedMsOverride,
    scoringConfig = QUIZ_ARENA_SCORING,
  } = params;

  if (scState.subPhase === 'REVEALED' || scState.evaluated) {
    return { scState, contestants: [...contestants] };
  }

  if (scState.submissionsById[contestantId]) {
    return { scState, contestants: [...contestants] };
  }

  if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 3) {
    return { scState, contestants: [...contestants] };
  }

  const contestant = contestants.find((c) => c.id === contestantId);
  if (!contestant) return { scState, contestants: [...contestants] };

  const elapsedMs = Math.max(
    0,
    Math.round(elapsedMsOverride ?? scState.elapsedMs)
  );

  const timingCheck = acceptContestantTimingEvent({
    timer: scState.timingState,
    contestantId,
    eventType: 'answer',
    elapsedMsOverride: elapsedMs,
  });

  if (!timingCheck.accepted) {
    return { scState, contestants: [...contestants] };
  }

  const submission: SpeedChallengeSubmission = {
    contestantId,
    selectedOptionIndex: optionIndex,
    elapsedMs: timingCheck.elapsedMs,
  };

  const nextSubmissions: Record<string, SpeedChallengeSubmission> = {
    ...scState.submissionsById,
    [contestantId]: submission,
  };

  const updatedContestants = contestants.map((c) =>
    c.id === contestantId ? { ...c, status: 'locked' as const } : c
  );

  const allCommitted = contestants.every((c) => Boolean(nextSubmissions[c.id]));

  if (allCommitted && !question.pendingServerReveal) {
    return resolveAllSpeedChallengeSubmissions({
      scState: {
        ...scState,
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
    scState: {
      ...scState,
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
 * Advances the shared Speed Challenge count-up stopwatch.
 * - Submits simulated rivals independently at their planned response times.
 * - Once the human player locks, accelerates remaining simulated rivals smoothly so waiting feels crisp
 *   while preserving each rival's exact recorded response time.
 * - If the configured response deadline expires, resolves the round and marks any non-responder as
 *   TIMEOUT / UNANSWERED (0 awarded, 0 deducted).
 */
export function tickSpeedChallenge(params: {
  scState: SpeedChallengeState;
  contestants: readonly Contestant[];
  question: QuizQuestion;
  deltaMs: number;
  scoringConfig?: QuizArenaScoringConfig;
}): SpeedChallengeStepResult {
  const {
    scState,
    contestants,
    question,
    deltaMs,
    scoringConfig = QUIZ_ARENA_SCORING,
  } = params;

  const safeDelta = Math.max(0, Math.min(500, deltaMs));
  if (safeDelta === 0 || scState.subPhase === 'REVEALED' || scState.evaluated) {
    return { scState, contestants: [...contestants] };
  }

  const speedMultiplier = scState.subPhase === 'WAITING_FOR_OTHERS' ? 2.6 : 1;
  const nextElapsed = Math.min(
    scState.responseDeadlineMs,
    scState.elapsedMs + safeDelta * speedMultiplier
  );

  let currentState: SpeedChallengeState = {
    ...scState,
    elapsedMs:
      scState.subPhase === 'ACTIVE'
        ? Math.min(scState.responseDeadlineMs, scState.elapsedMs + safeDelta)
        : nextElapsed,
  };
  let currentContestants = [...contestants];
  let lastEvent: SpeedChallengeStepResult['event'];

  for (const plan of currentState.rivalPlans) {
    if (!plan.willSubmit) continue;
    if (currentState.submissionsById[plan.contestantId]) continue;
    if (
      currentState.elapsedMs >= plan.delayMs &&
      plan.delayMs <= currentState.responseDeadlineMs
    ) {
      const step = submitSpeedChallengeAnswer({
        scState: currentState,
        contestants: currentContestants,
        question,
        contestantId: plan.contestantId,
        optionIndex: plan.selectedOptionIndex,
        elapsedMsOverride: plan.delayMs,
        scoringConfig,
      });
      currentState = step.scState;
      currentContestants = step.contestants;
      if (step.event) lastEvent = step.event;
      if (currentState.subPhase === 'REVEALED') break;
    }
  }

  // If all remaining simulated rivals were set to timeout and human already locked,
  // don't force an awkward wait until 30s — resolve immediately as timeout for non-responders.
  if (
    currentState.subPhase === 'WAITING_FOR_OTHERS' &&
    !currentState.evaluated
  ) {
    const anyPendingSubmittingRival = currentState.rivalPlans.some(
      (p) => p.willSubmit && !currentState.submissionsById[p.contestantId]
    );
    const allHumansSubmitted = currentContestants
      .filter((c) => c.isHuman)
      .every((c) => Boolean(currentState.submissionsById[c.id]));

    if (allHumansSubmitted && !anyPendingSubmittingRival && !question.pendingServerReveal) {
      return resolveAllSpeedChallengeSubmissions({
        scState: currentState,
        contestants: currentContestants,
        question,
        scoringConfig,
      });
    }
  }

  // Deadline reached -> resolve round, marking unanswered contestants as TIMEOUT (0 pts)
  if (
    currentState.elapsedMs >= currentState.responseDeadlineMs &&
    !currentState.evaluated &&
    !question.pendingServerReveal
  ) {
    return resolveAllSpeedChallengeSubmissions({
      scState: currentState,
      contestants: currentContestants,
      question,
      scoringConfig,
    });
  }

  return {
    scState: currentState,
    contestants: currentContestants,
    event: lastEvent,
  };
}
