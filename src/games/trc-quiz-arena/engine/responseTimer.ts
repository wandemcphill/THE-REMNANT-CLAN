import {
  TRC_QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
  type QuizArenaScoringConfig,
} from '../config/scoringConfig';
import type { AnswerOutcome } from '../types';
import { calculateCompetitiveScore } from './scoring';

/**
 * Authoritative Timing Service contract for Antigravity server-authoritative integration.
 *
 * - In AI Studio local preview, `LocalMonotonicTimingService` uses monotonic browser
 *   timestamps (`performance.now()` with `Date.now()` fallback) so React rerenders
 *   never corrupt elapsed-time calculations.
 * - In production, Antigravity can supply a server-authoritative timing adapter
 *   implementing this interface without changing game rules or UI components.
 */
export interface AuthoritativeTimingService {
  readonly authority: 'monotonic-local' | 'server-authoritative';
  readonly precisionMs: number;
  nowMs(): number;
}

export class LocalMonotonicTimingService implements AuthoritativeTimingService {
  readonly authority = 'monotonic-local' as const;
  readonly precisionMs = 1;

  nowMs(): number {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }
}

export const defaultTimingService: AuthoritativeTimingService =
  new LocalMonotonicTimingService();

export interface QuestionTimingRecord {
  questionId: string;
  matchId: string;
  officialRevealTimestampMs: number;
  contestantId: string;
  submissionTimestampMs: number;
  elapsedMs: number;
  result: AnswerOutcome;
  calculatedPoints: number;
  ladderDelta: number;
}

export interface SharedQuestionTimerState {
  questionId: string;
  matchId: string;
  officialRevealTimestampMs: number;
  responseDeadlineMs: number;
  pausedAccumulatedMs: number;
  pausedAtMs: number | null;
  resolved: boolean;
  recordsByContestantId: Record<string, QuestionTimingRecord>;
}

export function createSharedQuestionTimer(params: {
  questionId: string;
  matchId?: string;
  responseDeadlineSeconds?: number;
  responseDeadlineMs?: number;
  timingService?: AuthoritativeTimingService;
  revealTimestampMsOverride?: number;
}): SharedQuestionTimerState {
  const {
    questionId,
    matchId = 'local-session',
    responseDeadlineSeconds,
    responseDeadlineMs,
    timingService = defaultTimingService,
    revealTimestampMsOverride,
  } = params;
  const officialRevealTimestampMs =
    revealTimestampMsOverride ?? timingService.nowMs();
  const computedSeconds =
    responseDeadlineSeconds ??
    (responseDeadlineMs !== undefined
      ? responseDeadlineMs / 1000
      : TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds);
  const safeDeadlineSeconds = clampResponseDeadlineSeconds(computedSeconds);

  return {
    questionId,
    matchId,
    officialRevealTimestampMs,
    responseDeadlineMs: safeDeadlineSeconds * 1000,
    pausedAccumulatedMs: 0,
    pausedAtMs: null,
    resolved: false,
    recordsByContestantId: {},
  };
}

export function getSharedTimerElapsedMs(
  timer: SharedQuestionTimerState,
  nowMs: number
): number {
  const effectiveNow = timer.pausedAtMs !== null ? timer.pausedAtMs : nowMs;
  const rawElapsed =
    effectiveNow - timer.officialRevealTimestampMs - timer.pausedAccumulatedMs;
  return Math.max(0, Math.round(rawElapsed));
}

export function isSharedTimerExpired(
  timer: SharedQuestionTimerState,
  nowMs: number
): boolean {
  return getSharedTimerElapsedMs(timer, nowMs) >= timer.responseDeadlineMs;
}

export function pauseSharedTimer(
  timer: SharedQuestionTimerState,
  nowMs: number
): SharedQuestionTimerState {
  if (timer.pausedAtMs !== null || timer.resolved) return timer;
  return { ...timer, pausedAtMs: nowMs };
}

export function resumeSharedTimer(
  timer: SharedQuestionTimerState,
  nowMs: number
): SharedQuestionTimerState {
  if (timer.pausedAtMs === null || timer.resolved) return timer;
  const pauseDuration = Math.max(0, nowMs - timer.pausedAtMs);
  return {
    ...timer,
    pausedAccumulatedMs: timer.pausedAccumulatedMs + pauseDuration,
    pausedAtMs: null,
  };
}

/**
 * Authoritative single-write acceptance guard for contestant answer / skip / timeout events.
 * Protects against:
 *  - Double submission
 *  - Late submission after round resolution or past response deadline
 *  - Duplicate scoring or duplicate penalties
 *  - Repeated timeout processing
 */
export function acceptContestantTimingEvent(params: {
  timer: SharedQuestionTimerState;
  contestantId: string;
  result?: AnswerOutcome;
  eventType?: 'answer' | 'skip' | 'timeout';
  submissionTimestampMs?: number;
  elapsedMsOverride?: number;
  ladderDelta?: number;
  allowAfterDeadline?: boolean;
  scoringConfig?: Partial<QuizArenaScoringConfig>;
}): {
  accepted: boolean;
  elapsedMs: number;
  timer: SharedQuestionTimerState;
  record?: QuestionTimingRecord;
} {
  const {
    timer,
    contestantId,
    result,
    eventType,
    submissionTimestampMs,
    elapsedMsOverride,
    ladderDelta = 0,
    allowAfterDeadline = false,
    scoringConfig,
  } = params;

  if (timer.resolved) {
    return { accepted: false, elapsedMs: 0, timer };
  }
  if (timer.recordsByContestantId[contestantId]) {
    return {
      accepted: false,
      elapsedMs: timer.recordsByContestantId[contestantId].elapsedMs,
      timer,
    };
  }

  const effectiveResult: AnswerOutcome =
    result ??
    (eventType === 'skip'
      ? 'skipped'
      : eventType === 'timeout'
        ? 'timeout'
        : 'unanswered');

  const elapsedMs =
    elapsedMsOverride !== undefined
      ? Math.max(0, Math.round(elapsedMsOverride))
      : getSharedTimerElapsedMs(
          timer,
          submissionTimestampMs ?? timer.officialRevealTimestampMs
        );

  const effectiveTimestampMs =
    submissionTimestampMs ??
    timer.officialRevealTimestampMs + timer.pausedAccumulatedMs + elapsedMs;

  const isTimeoutResult =
    effectiveResult === 'timeout' ||
    effectiveResult === 'failed-challenge' ||
    eventType === 'timeout';

  if (
    !isTimeoutResult &&
    !allowAfterDeadline &&
    elapsedMs > timer.responseDeadlineMs
  ) {
    return { accepted: false, elapsedMs, timer };
  }

  const clampedElapsedMs = Math.min(elapsedMs, timer.responseDeadlineMs);
  const { breakdown } = calculateCompetitiveScore({
    outcome: effectiveResult,
    elapsedMs: clampedElapsedMs,
    previousScore: 0,
    previousStreak: 0,
    config: scoringConfig,
  });

  const record: QuestionTimingRecord = {
    questionId: timer.questionId,
    matchId: timer.matchId,
    officialRevealTimestampMs: timer.officialRevealTimestampMs,
    contestantId,
    submissionTimestampMs: effectiveTimestampMs,
    elapsedMs: clampedElapsedMs,
    result: effectiveResult,
    calculatedPoints: breakdown.totalEarned,
    ladderDelta,
  };

  return {
    accepted: true,
    elapsedMs: clampedElapsedMs,
    record,
    timer: {
      ...timer,
      recordsByContestantId: {
        ...timer.recordsByContestantId,
        [contestantId]: record,
      },
    },
  };
}

export function markSharedTimerResolved(
  timer: SharedQuestionTimerState
): SharedQuestionTimerState {
  if (timer.resolved) return timer;
  return { ...timer, resolved: true };
}

export interface RelativeSpeedRankingEntry {
  contestantId: string;
  displayName?: string;
  isHuman?: boolean;
  speedRank: number | null; // 1 = fastest correct answer; null for non-correct
  elapsedMs: number | null;
  pointsDelta: number;
  outcome: AnswerOutcome;
}

export type SpeedRankingRow = RelativeSpeedRankingEntry;

/**
 * Computes relative response-speed rankings for all contestants after a round resolves.
 * Correct answers rank 1..K fastest-first; incorrect/skipped/unanswered appear after.
 */
export function buildRelativeSpeedRankings(
  entries: readonly {
    contestantId: string;
    displayName?: string;
    isHuman?: boolean;
    outcome: AnswerOutcome;
    elapsedMs: number | null;
    pointsDelta: number;
  }[]
): RelativeSpeedRankingEntry[] {
  const correctEntries = entries
    .filter((e) => e.outcome === 'correct' && e.elapsedMs !== null)
    .sort(
      (a, b) =>
        (a.elapsedMs ?? Number.POSITIVE_INFINITY) -
          (b.elapsedMs ?? Number.POSITIVE_INFINITY) ||
        b.pointsDelta - a.pointsDelta
    );

  const rankById = new Map<string, number>();
  correctEntries.forEach((e, idx) => {
    rankById.set(e.contestantId, idx + 1);
  });

  return entries
    .map((e) => ({
      contestantId: e.contestantId,
      displayName: e.displayName,
      isHuman: e.isHuman,
      speedRank: rankById.get(e.contestantId) ?? null,
      elapsedMs: e.elapsedMs,
      pointsDelta: e.pointsDelta,
      outcome: e.outcome,
    }))
    .sort((a, b) => {
      if (a.speedRank !== null && b.speedRank !== null) {
        return a.speedRank - b.speedRank;
      }
      if (a.speedRank !== null) return -1;
      if (b.speedRank !== null) return 1;
      return (
        b.pointsDelta - a.pointsDelta ||
        (a.elapsedMs ?? Number.POSITIVE_INFINITY) -
          (b.elapsedMs ?? Number.POSITIVE_INFINITY)
      );
    });
}
