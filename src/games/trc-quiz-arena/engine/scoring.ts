import {
  QUIZ_ARENA_SCORING,
  TRC_QUIZ_ARENA_SCORING,
  type QuizArenaScoringConfig,
} from '../config/scoringConfig';
import type { AnswerOutcome, ScoreBreakdown } from '../types';

export { QUIZ_ARENA_SCORING, TRC_QUIZ_ARENA_SCORING };
export type { QuizArenaScoringConfig };

export const BASE_CORRECT_POINTS = TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints;
export const FULL_POINTS_WINDOW_SECONDS = TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds;
export const POINTS_DECAY_PER_SECOND = TRC_QUIZ_ARENA_SCORING.pointsDecayPerSecond;
export const WRONG_ANSWER_PENALTY = TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty;
export const DEFAULT_RESPONSE_DEADLINE_SECONDS =
  TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds;
export const MAX_SPEED_BONUS = 50;

export const STREAK_THRESHOLDS = {
  hot: { minStreak: 3, bonus: 0, label: 'Hot Streak' },
  fire: { minStreak: 5, bonus: 0, label: 'On Fire' },
  unstoppable: { minStreak: 7, bonus: 0, label: 'Unstoppable' },
} as const;

export function getStreakBonus(streak: number): {
  bonus: number;
  tier: ScoreBreakdown['streakTier'];
} {
  if (streak >= STREAK_THRESHOLDS.unstoppable.minStreak) {
    return { bonus: 0, tier: 'unstoppable' };
  }
  if (streak >= STREAK_THRESHOLDS.fire.minStreak) {
    return { bonus: 0, tier: 'fire' };
  }
  if (streak >= STREAK_THRESHOLDS.hot.minStreak) {
    return { bonus: 0, tier: 'hot' };
  }
  return { bonus: 0, tier: 'none' };
}

/**
 * ONE UNIVERSAL SPEED-BASED CORRECT-ANSWER SCORING ENGINE FOR ALL THREE MODES:
 *   - SPEED CHALLENGE
 *   - RISK & REWARD
 *   - ELADA MATCH — LADDER MATCH
 *
 * Formula:
 *   correctPoints = max(0, round(200 - (10 * max(0, elapsedSeconds - 5))))
 *
 * First 5 seconds earn the full 200 points (PERFECT SPEED).
 * After 5 seconds, points decrease continuously by 10 points per additional second
 * down to a minimum of 0 points at 25+ seconds.
 *
 * Examples:
 *   0s   -> +200
 *   2s   -> +200
 *   5s   -> +200
 *   6s   -> +190
 *   7.4s -> +176
 *   8s   -> +170
 *   10s  -> +150
 *   14s  -> +110
 *   15s  -> +100
 *   20s  -> +50
 *   25s  -> 0
 *   30s  -> 0
 */
export function calculateSpeedCorrectPoints(
  elapsedMs: number,
  config: Partial<QuizArenaScoringConfig> = QUIZ_ARENA_SCORING
): number {
  const basePoints =
    config.correctAnswerBasePoints ?? TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints;
  const fullWindowSec =
    config.fullPointsWindowSeconds ?? TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds;
  const decayPerSec =
    config.pointsDecayPerSecond ?? TRC_QUIZ_ARENA_SCORING.pointsDecayPerSecond;
  const minPoints =
    config.minimumCorrectPoints ?? TRC_QUIZ_ARENA_SCORING.minimumCorrectPoints;

  const safeElapsedSeconds = Math.max(0, elapsedMs) / 1000;
  const decaySeconds = Math.max(0, safeElapsedSeconds - fullWindowSec);
  const raw = basePoints - decayPerSec * decaySeconds;
  return Math.max(minPoints, Math.round(raw));
}

export function isPerfectSpeedResponse(
  elapsedMs: number,
  config: Partial<QuizArenaScoringConfig> = QUIZ_ARENA_SCORING
): boolean {
  const fullWindowMs =
    (config.fullPointsWindowSeconds ?? TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds) *
    1000;
  return Math.max(0, elapsedMs) <= fullWindowMs;
}

/**
 * Standardized broadcast feedback labels across all three game modes:
 *   +200 — PERFECT SPEED
 *   +170 — CORRECT
 *   −150 — INCORRECT
 *   0 — SKIPPED
 *   0 — NO RESPONSE
 */
export function formatSpeedFeedbackLabel(params: {
  outcome: AnswerOutcome;
  pointsDelta: number;
  elapsedMs: number;
  config?: Partial<QuizArenaScoringConfig>;
}): string {
  const { outcome, pointsDelta, elapsedMs, config = QUIZ_ARENA_SCORING } = params;
  if (outcome === 'correct') {
    const perfect =
      pointsDelta >=
        (config.correctAnswerBasePoints ??
          TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints) &&
      isPerfectSpeedResponse(elapsedMs, config);
    return `${formatSignedPoints(pointsDelta)} — ${perfect ? 'PERFECT SPEED' : 'CORRECT'}`;
  }
  if (outcome === 'incorrect') {
    return `${formatSignedPoints(pointsDelta)} — INCORRECT`;
  }
  if (outcome === 'failed-challenge') {
    return `${formatSignedPoints(pointsDelta)} — CHALLENGE FAILED`;
  }
  if (outcome === 'skipped') {
    return '0 — SKIPPED';
  }
  return '0 — NO RESPONSE';
}

/**
 * Shared score application that explicitly allows negative totals.
 * Never clamps scores at zero (e.g., 100 - 150 = -50; 0 - 150 = -150; -100 - 150 = -250).
 */
export function applyScoreDelta(previousScore: number, delta: number): number {
  return previousScore + delta;
}

/**
 * Unified deterministic scoring engine used across Speed Challenge, Risk & Reward,
 * and Elada Match — Ladder Match.
 *
 * - 'correct': awards `max(0, round(200 - 10 * max(0, elapsedSeconds - 5)))`
 * - 'incorrect' | 'failed-challenge': deducts exactly 150 (never clamped at 0, never cancelled by streak)
 * - 'skipped': 0 points gained, 0 deducted (Risk & Reward & Ladder Stage 1 only)
 * - 'unanswered' | 'timeout': 0 points gained, 0 deducted (except Ladder Stage 2 target -> 'failed-challenge')
 */
export function calculateCompetitiveScore(params: {
  outcome: AnswerOutcome;
  elapsedMs: number;
  previousScore: number;
  previousStreak: number;
  config?: Partial<QuizArenaScoringConfig>;
}): {
  newScore: number;
  breakdown: ScoreBreakdown;
} {
  const {
    outcome,
    elapsedMs,
    previousScore,
    previousStreak,
    config = QUIZ_ARENA_SCORING,
  } = params;
  const safeElapsedMs = Math.max(0, Math.round(elapsedMs));
  const basePoints =
    config.correctAnswerBasePoints ?? TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints;
  const wrongPenalty =
    config.wrongAnswerPenalty ?? TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty;

  if (outcome === 'correct') {
    const earned = calculateSpeedCorrectPoints(safeElapsedMs, config);
    const perfectSpeed = isPerfectSpeedResponse(safeElapsedMs, config);
    const newStreak = Math.max(0, previousStreak) + 1;
    const { tier } = getStreakBonus(newStreak);
    return {
      newScore: applyScoreDelta(previousScore, earned),
      breakdown: {
        basePoints,
        speedBonus: earned - basePoints,
        streakBonus: 0,
        penalty: 0,
        totalEarned: earned,
        elapsedMs: safeElapsedMs,
        isPerfectSpeed: perfectSpeed,
        feedbackLabel: formatSpeedFeedbackLabel({
          outcome,
          pointsDelta: earned,
          elapsedMs: safeElapsedMs,
          config,
        }),
        streakTier: tier,
        newStreak,
      },
    };
  }

  if (outcome === 'incorrect' || outcome === 'failed-challenge') {
    const delta = -wrongPenalty;
    return {
      newScore: applyScoreDelta(previousScore, delta),
      breakdown: {
        basePoints: 0,
        speedBonus: 0,
        streakBonus: 0,
        penalty: wrongPenalty,
        totalEarned: delta,
        elapsedMs: safeElapsedMs,
        isPerfectSpeed: false,
        feedbackLabel: formatSpeedFeedbackLabel({
          outcome,
          pointsDelta: delta,
          elapsedMs: safeElapsedMs,
          config,
        }),
        streakTier: 'none',
        newStreak: 0,
      },
    };
  }

  // 'skipped' | 'unanswered' | 'timeout' -> 0 points gained, 0 deducted
  return {
    newScore: previousScore,
    breakdown: {
      basePoints: 0,
      speedBonus: 0,
      streakBonus: 0,
      penalty: 0,
      totalEarned: 0,
      elapsedMs: safeElapsedMs,
      isPerfectSpeed: false,
      feedbackLabel: formatSpeedFeedbackLabel({
        outcome,
        pointsDelta: 0,
        elapsedMs: safeElapsedMs,
        config,
      }),
      streakTier: 'none',
      newStreak: outcome === 'skipped' ? previousStreak : 0,
    },
  };
}

/**
 * Convenience adapter preserving elapsed-time calculation from remaining/total time.
 */
export function calculateQuestionScore(params: {
  outcome: AnswerOutcome;
  timeRemainingMs: number;
  totalTimeMs: number;
  previousStreak: number;
  elapsedMs?: number;
  config?: Partial<QuizArenaScoringConfig>;
}): ScoreBreakdown {
  const elapsedMs =
    params.elapsedMs !== undefined
      ? params.elapsedMs
      : Math.max(0, params.totalTimeMs - params.timeRemainingMs);

  return calculateCompetitiveScore({
    outcome: params.outcome,
    elapsedMs,
    previousScore: 0,
    previousStreak: params.previousStreak,
    config: params.config,
  }).breakdown;
}

export function calculateAccuracyPercent(
  correctCount: number,
  totalQuestions: number
): number {
  if (totalQuestions <= 0) return 0;
  return Math.round((Math.max(0, correctCount) / totalQuestions) * 100);
}

export function formatSignedPoints(points: number): string {
  if (points > 0) return `+${points}`;
  if (points < 0) return `−${Math.abs(points)}`;
  return '0';
}

export function formatScoreValue(score: number): string {
  if (score < 0) return `−${Math.abs(score)}`;
  return `${score}`;
}
