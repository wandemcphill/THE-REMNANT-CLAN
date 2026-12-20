import { test } from 'vitest';
import assert from 'node:assert/strict';

import {
  QUIZ_ARENA_SCORING,
  TRC_QUIZ_ARENA_SCORING,
  normalizeCompetitiveMode,
} from '../config/scoringConfig';
import { QUESTION_BANK, validateQuestionBank } from '../data/questions';
import { SPECIFIC_CATEGORY_IDS } from '../data/categories';
import {
  applyScoreDelta,
  calculateAccuracyPercent,
  calculateCompetitiveScore,
  calculateSpeedCorrectPoints,
  formatScoreValue,
  formatSignedPoints,
  formatSpeedFeedbackLabel,
} from './scoring';
import {
  acceptContestantTimingEvent,
  createSharedQuestionTimer,
  getSharedTimerElapsedMs,
  markSharedTimerResolved,
  pauseSharedTimer,
  resumeSharedTimer,
} from './responseTimer';
import {
  createMonotonicClock,
  formatStopwatchSeconds,
  getClockElapsedMs,
  pauseMonotonicClock,
  resumeMonotonicClock,
} from './timer';
import {
  computeAdaptiveCounts,
  getProgressionTier,
  selectSessionQuestions,
} from './questionSelector';
import {
  createInitialContestants,
  planRiskRewardRivals,
  planRivalAnswersForQuestion,
  planSpeedChallengeRivals,
  recalculateRankings,
} from './opponentSimulation';
import { arenaReducer, createInitialArenaState } from './gameState';
import {
  createSpeedChallengeQuestionState,
  submitSpeedChallengeAnswer,
  tickSpeedChallenge,
} from '../modes/speed-challenge/SpeedChallengeEngine';
import {
  createRiskRewardQuestionState,
  submitRiskRewardDecision,
  tickRiskReward,
} from '../modes/risk-reward/RiskRewardEngine';
import {
  DAILY_COMPLETION_BONUS,
  DAILY_PERFECT_ACCURACY_BONUS,
  DAILY_PODIUM_FIRST_BONUS,
  DAILY_QUESTION_COUNT,
  DAILY_SHARP_ACCURACY_BONUS,
  DAILY_STREAK_BONUS_CAP,
  calculateDailyBonusRewards,
  computeNextDailyStreak,
  getDailyChallengeForDate,
  getUpcomingDailyChallenges,
  selectDailyChallengeQuestions,
} from './dailyChallenge';
import { getHostDialogue } from './hostDialogue';
import {
  buildAllTimeLeaderboard,
  buildDailyLeaderboard,
} from './leaderboard';
import {
  computeAudiencePoll,
  computeFiftyFiftyEliminations,
} from './powerUps';
import {
  ACHIEVEMENTS,
  createEmptyAchievementProgress,
  evaluateSessionAchievements,
} from './achievements';
import type { DailyProgress, QuizSessionResult } from '../types';

/* ============================================================================
 * 1. UNIVERSAL SPEED-BASED SCORING & SHARED RESPONSE TIMER TESTS
 * ============================================================================ */

test('universal scoring config & exact speed formula table (0s..30s)', () => {
  assert.equal(TRC_QUIZ_ARENA_SCORING.correctAnswerBasePoints, 200);
  assert.equal(TRC_QUIZ_ARENA_SCORING.fullPointsWindowSeconds, 5);
  assert.equal(TRC_QUIZ_ARENA_SCORING.pointsDecayPerSecond, 10);
  assert.equal(TRC_QUIZ_ARENA_SCORING.minimumCorrectPoints, 0);
  assert.equal(TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty, 150);
  assert.equal(TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds, 30);

  const expectedTable: Array<[number, number]> = [
    [-500, 200],
    [0, 200],
    [2000, 200],
    [3200, 200],
    [5000, 200],
    [6000, 190],
    [7400, 176],
    [8000, 170],
    [10000, 150],
    [14000, 110],
    [15000, 100],
    [20000, 50],
    [25000, 0],
    [30000, 0],
    [45000, 0],
  ];
  for (const [elapsedMs, expectedPts] of expectedTable) {
    assert.equal(
      calculateSpeedCorrectPoints(elapsedMs),
      expectedPts,
      `Expected ${expectedPts} pts at ${elapsedMs}ms`
    );
  }

  // Standardized feedback labels across all modes
  assert.equal(
    formatSpeedFeedbackLabel({ outcome: 'correct', pointsDelta: 200, elapsedMs: 3200 }),
    '+200 — PERFECT SPEED'
  );
  assert.equal(
    formatSpeedFeedbackLabel({ outcome: 'correct', pointsDelta: 170, elapsedMs: 8000 }),
    '+170 — CORRECT'
  );
  assert.equal(
    formatSpeedFeedbackLabel({ outcome: 'incorrect', pointsDelta: -150, elapsedMs: 4100 }),
    '−150 — INCORRECT'
  );
  assert.equal(
    formatSpeedFeedbackLabel({ outcome: 'skipped', pointsDelta: 0, elapsedMs: 6000 }),
    '0 — SKIPPED'
  );
  assert.equal(
    formatSpeedFeedbackLabel({ outcome: 'timeout', pointsDelta: 0, elapsedMs: 30000 }),
    '0 — NO RESPONSE'
  );
});

test('universal scoring: wrong answer always deducts 150 without clamping at 0, streak never cancels penalty, skip=0, timeout=0', () => {
  // 500 -> 350 even with a huge previous streak (streak never cancels -150)
  const fromFiveHundred = calculateCompetitiveScore({
    outcome: 'incorrect',
    elapsedMs: 2500,
    previousScore: 500,
    previousStreak: 12,
  });
  assert.equal(fromFiveHundred.breakdown.totalEarned, -150);
  assert.equal(fromFiveHundred.newScore, 350);
  assert.equal(fromFiveHundred.breakdown.newStreak, 0);
  assert.equal(fromFiveHundred.breakdown.feedbackLabel, '−150 — INCORRECT');

  // 100 -> -50
  const fromHundred = calculateCompetitiveScore({
    outcome: 'incorrect',
    elapsedMs: 1200,
    previousScore: 100,
    previousStreak: 3,
  });
  assert.equal(fromHundred.newScore, -50);

  // 0 -> -150
  const fromZero = calculateCompetitiveScore({
    outcome: 'incorrect',
    elapsedMs: 3000,
    previousScore: 0,
    previousStreak: 2,
  });
  assert.equal(fromZero.newScore, -150);

  // -100 -> -250
  const fromNeg = calculateCompetitiveScore({
    outcome: 'incorrect',
    elapsedMs: 4000,
    previousScore: -100,
    previousStreak: 0,
  });
  assert.equal(fromNeg.newScore, -250);

  // Skip = 0 gained, 0 deducted
  const skipped = calculateCompetitiveScore({
    outcome: 'skipped',
    elapsedMs: 8000,
    previousScore: -150,
    previousStreak: 3,
  });
  assert.equal(skipped.breakdown.totalEarned, 0);
  assert.equal(skipped.newScore, -150);
  assert.equal(skipped.breakdown.feedbackLabel, '0 — SKIPPED');

  // Timeout / Unanswered = 0 gained, 0 deducted (never treated as wrong answer)
  const timedOut = calculateCompetitiveScore({
    outcome: 'timeout',
    elapsedMs: 30000,
    previousScore: 100,
    previousStreak: 4,
  });
  assert.equal(timedOut.breakdown.totalEarned, 0);
  assert.equal(timedOut.newScore, 100);
  assert.equal(timedOut.breakdown.feedbackLabel, '0 — NO RESPONSE');

  // Formatting
  assert.equal(applyScoreDelta(0, -150), -150);
  assert.equal(applyScoreDelta(100, -150), -50);
  assert.equal(formatScoreValue(-150), '−150');
  assert.equal(formatSignedPoints(-150), '−150');
  assert.equal(formatSignedPoints(176), '+176');
  assert.equal(formatSignedPoints(0), '0');
});

test('ranking engine orders negative scores accurately (+100 > 0 > -100 > -150)', () => {
  const roster = createInitialContestants('Hero', 'contender', 4);
  roster[0].score = -150;
  roster[1].score = 100;
  roster[2].score = -100;
  roster[3].score = 0;

  const ranked = recalculateRankings(roster);
  assert.equal(ranked.find((c) => c.id === roster[1].id)!.rank, 1); // +100
  assert.equal(ranked.find((c) => c.id === roster[3].id)!.rank, 2); // 0
  assert.equal(ranked.find((c) => c.id === roster[2].id)!.rank, 3); // -100
  assert.equal(ranked.find((c) => c.id === roster[0].id)!.rank, 4); // -150
});

test('shared responseTimer enforces pause/resume, rejects double-submissions and late/post-resolution answers', () => {
  let timer = createSharedQuestionTimer({
    questionId: 'q-timer-1',
    responseDeadlineSeconds: 30,
    revealTimestampMsOverride: 1000,
  });
  assert.equal(getSharedTimerElapsedMs(timer, 4200), 3200);

  timer = pauseSharedTimer(timer, 4200);
  assert.equal(getSharedTimerElapsedMs(timer, 9200), 3200, 'Paused timer must not advance');
  timer = resumeSharedTimer(timer, 9200);
  assert.equal(getSharedTimerElapsedMs(timer, 11200), 5200);

  const first = acceptContestantTimingEvent({
    timer,
    contestantId: 'player',
    eventType: 'answer',
    elapsedMsOverride: 3200,
  });
  assert.equal(first.accepted, true);
  assert.equal(first.elapsedMs, 3200);

  // Double-submission rejected
  const dup = acceptContestantTimingEvent({
    timer: first.timer,
    contestantId: 'player',
    eventType: 'answer',
    elapsedMsOverride: 4000,
  });
  assert.equal(dup.accepted, false);

  // Late submission strictly past 30s deadline rejected
  const late = acceptContestantTimingEvent({
    timer: first.timer,
    contestantId: 'rival-adaeze',
    eventType: 'answer',
    elapsedMsOverride: 31500,
  });
  assert.equal(late.accepted, false);

  // Post-resolution submission rejected
  const resolved = markSharedTimerResolved(first.timer);
  const afterResolve = acceptContestantTimingEvent({
    timer: resolved,
    contestantId: 'rival-tunde',
    eventType: 'answer',
    elapsedMsOverride: 5000,
  });
  assert.equal(afterResolve.accepted, false);

  // Monotonic clock helper check
  let clock = createMonotonicClock(1000);
  assert.equal(getClockElapsedMs(clock, 3500), 2500);
  clock = pauseMonotonicClock(clock, 3500);
  assert.equal(getClockElapsedMs(clock, 9000), 2500);
  clock = resumeMonotonicClock(clock, 9000);
  assert.equal(getClockElapsedMs(clock, 11000), 4500);
  assert.equal(formatStopwatchSeconds(4500), '4.5s');
});

/* ============================================================================
 * 2. MODE 1 — SPEED CHALLENGE (SIMULTANEOUS, ZERO BUZZER, NO SKIP)
 * ============================================================================ */

test('SPEED CHALLENGE: 4 contestants submit independently on same question with concealed answers until resolution and distinct speed scores (3.2s=+200, 7.4s=+176, 4.1s wrong=-150, 14s=+110)', () => {
  const contestants = createInitialContestants('Player A', 'contender', 4);
  const q = QUESTION_BANK[0];
  const wrongIdx = (q.correctIndex + 1) % 4;

  const init = createSpeedChallengeQuestionState({
    question: q,
    questionIndex: 0,
    contestants,
    sessionSeed: 101,
    aiLevel: 'contender',
    responseDeadlineSeconds: 30,
  });

  assert.equal(init.scState.subPhase, 'ACTIVE');
  assert.equal(init.scState.responseDeadlineMs, 30000);
  assert.equal(init.scState.correctAnswerRevealed, false);

  // Player A (index 0) answers correctly in 3.2s -> locked neutrally, others NOT blocked!
  const stepA = submitSpeedChallengeAnswer({
    scState: init.scState,
    contestants: init.contestants,
    question: q,
    contestantId: contestants[0].id,
    optionIndex: q.correctIndex,
    elapsedMsOverride: 3200,
  });
  assert.equal(stepA.scState.subPhase, 'WAITING_FOR_OTHERS');
  assert.equal(stepA.scState.correctAnswerRevealed, false, 'Must not reveal before all lock or deadline');
  assert.equal(stepA.contestants.find((c) => c.id === contestants[0].id)!.score, 0);

  // Duplicate submission from Player A must be rejected (cannot change locked answer)
  const dupA = submitSpeedChallengeAnswer({
    scState: stepA.scState,
    contestants: stepA.contestants,
    question: q,
    contestantId: contestants[0].id,
    optionIndex: wrongIdx,
    elapsedMsOverride: 3500,
  });
  assert.equal(
    dupA.scState.submissionsById[contestants[0].id].selectedOptionIndex,
    q.correctIndex
  );

  // Player C (index 2) answers incorrectly in 4.1s -> still concealed
  const stepC = submitSpeedChallengeAnswer({
    scState: stepA.scState,
    contestants: stepA.contestants,
    question: q,
    contestantId: contestants[2].id,
    optionIndex: wrongIdx,
    elapsedMsOverride: 4100,
  });
  assert.equal(stepC.scState.correctAnswerRevealed, false);

  // Player B (index 1) answers correctly in 7.4s -> still waiting for Player D
  const stepB = submitSpeedChallengeAnswer({
    scState: stepC.scState,
    contestants: stepC.contestants,
    question: q,
    contestantId: contestants[1].id,
    optionIndex: q.correctIndex,
    elapsedMsOverride: 7400,
  });
  assert.equal(stepB.scState.correctAnswerRevealed, false);

  // Player D (index 3) answers correctly in 14.0s -> all 4 locked -> simultaneous reveal!
  const resolved = submitSpeedChallengeAnswer({
    scState: stepB.scState,
    contestants: stepB.contestants,
    question: q,
    contestantId: contestants[3].id,
    optionIndex: q.correctIndex,
    elapsedMsOverride: 14000,
  });

  assert.equal(resolved.scState.subPhase, 'REVEALED');
  assert.equal(resolved.scState.correctAnswerRevealed, true);

  // Verify exact individual speed scores
  assert.equal(resolved.contestants.find((c) => c.id === contestants[0].id)!.score, 200);
  assert.equal(resolved.contestants.find((c) => c.id === contestants[1].id)!.score, 176);
  assert.equal(resolved.contestants.find((c) => c.id === contestants[2].id)!.score, -150);
  assert.equal(resolved.contestants.find((c) => c.id === contestants[3].id)!.score, 110);

  // Verify relative speed rankings order fastest correct first: A (#1), B (#2), D (#3), C (null)
  assert.equal(resolved.scState.speedRankings[0].contestantId, contestants[0].id);
  assert.equal(resolved.scState.speedRankings[0].speedRank, 1);
  assert.equal(resolved.scState.speedRankings[1].contestantId, contestants[1].id);
  assert.equal(resolved.scState.speedRankings[1].speedRank, 2);
  assert.equal(resolved.scState.speedRankings[2].contestantId, contestants[3].id);
  assert.equal(resolved.scState.speedRankings[2].speedRank, 3);
  assert.equal(resolved.scState.speedRankings[3].speedRank, null);

  // Late submission after reveal must be ignored
  const afterReveal = submitSpeedChallengeAnswer({
    scState: resolved.scState,
    contestants: resolved.contestants,
    question: q,
    contestantId: contestants[2].id,
    optionIndex: q.correctIndex,
    elapsedMsOverride: 15000,
  });
  assert.equal(afterReveal.contestants.find((c) => c.id === contestants[2].id)!.score, -150);
});

test('SPEED CHALLENGE: response deadline timeout records UNANSWERED/TIMEOUT with 0 points gained and 0 penalty', () => {
  const contestants = createInitialContestants('Player', 'contender', 2);
  const q = QUESTION_BANK[1];
  let { scState, contestants: roster } = createSpeedChallengeQuestionState({
    question: q,
    questionIndex: 0,
    contestants,
    sessionSeed: 202,
    aiLevel: 'contender',
    responseDeadlineSeconds: 15,
  });

  // Tick full 15s deadline without human submitting
  for (let i = 0; i < 60; i += 1) {
    const step = tickSpeedChallenge({
      scState,
      contestants: roster,
      question: q,
      deltaMs: 250,
    });
    scState = step.scState;
    roster = step.contestants;
    if (scState.subPhase === 'REVEALED') break;
  }

  assert.equal(scState.subPhase, 'REVEALED');
  assert.equal(scState.correctAnswerRevealed, true);
  assert.equal(scState.humanOutcome, 'timeout');
  assert.equal(scState.humanBreakdown?.totalEarned, 0);
  assert.equal(scState.humanBreakdown?.feedbackLabel, '0 — NO RESPONSE');
  assert.equal(roster.find((c) => c.isHuman)!.score, 0);
  assert.equal(roster.find((c) => c.isHuman)!.timeoutCount, 1);
});

/* ============================================================================
 * 3. MODE 2 — RISK & REWARD (UNIVERSAL SPEED SCORING + SKIP, ZERO BUZZER)
 * ============================================================================ */

test('RISK & REWARD: shared count-up stopwatch enforces configurable response deadline (default 30s) and resolves timeout as 0 pts / 0 penalty', () => {
  const contestants = createInitialContestants('Player', 'contender', 3);
  const q = QUESTION_BANK[6];
  let { rrState, contestants: roster } = createRiskRewardQuestionState({
    question: q,
    questionIndex: 0,
    contestants,
    sessionSeed: 707,
    aiLevel: 'contender',
  });

  assert.equal(
    rrState.responseDeadlineMs,
    QUIZ_ARENA_SCORING.responseDeadlineSeconds * 1000
  );

  // Tick 29.5s -> still ACTIVE
  for (let i = 0; i < 118; i += 1) {
    const step = tickRiskReward({
      rrState,
      contestants: roster,
      question: q,
      deltaMs: 250,
    });
    rrState = step.rrState;
    roster = step.contestants;
  }
  assert.equal(rrState.subPhase, 'ACTIVE');
  assert.equal(rrState.correctAnswerRevealed, false);

  // Tick final 500ms -> hits 30s deadline -> REVEALED with human TIMEOUT (0 penalty)
  const finalStep = tickRiskReward({
    rrState,
    contestants: roster,
    question: q,
    deltaMs: 500,
  });
  assert.equal(finalStep.rrState.subPhase, 'REVEALED');
  assert.equal(finalStep.rrState.humanOutcome, 'timeout');
  assert.equal(finalStep.rrState.humanBreakdown?.totalEarned, 0);
  assert.equal(finalStep.contestants.find((c) => c.isHuman)!.score, 0);
  assert.equal(finalStep.contestants.find((c) => c.isHuman)!.timeoutCount, 1);
});

test('RISK & REWARD: independent locking conceals choices until all commit, scores universal speed points, wrong=-150, skip=0, prevents duplicates', () => {
  const contestants = createInitialContestants('Player', 'contender', 3);
  const q = QUESTION_BANK[7];
  const wrongIdx = (q.correctIndex + 1) % 4;

  const init = createRiskRewardQuestionState({
    question: q,
    questionIndex: 0,
    contestants,
    sessionSeed: 808,
    aiLevel: 'contender',
  });

  // 1) Player submits WRONG at 4s -> locked neutrally, NOT revealed yet
  const step1 = submitRiskRewardDecision({
    rrState: init.rrState,
    contestants: init.contestants,
    question: q,
    contestantId: 'player',
    decision: 'answer',
    optionIndex: wrongIdx,
    elapsedMsOverride: 4000,
  });
  assert.equal(step1.rrState.subPhase, 'WAITING_FOR_OTHERS');
  assert.equal(step1.rrState.correctAnswerRevealed, false);
  assert.equal(step1.contestants.find((c) => c.id === 'player')!.score, 0);

  // Duplicate human skip after locking must be ignored
  const dup = submitRiskRewardDecision({
    rrState: step1.rrState,
    contestants: step1.contestants,
    question: q,
    contestantId: 'player',
    decision: 'skip',
  });
  assert.equal(dup.rrState.submissionsById['player'].decision, 'answer');

  // 2) Adaeze SKIPS -> still waiting for Tunde
  const step2 = submitRiskRewardDecision({
    rrState: step1.rrState,
    contestants: step1.contestants,
    question: q,
    contestantId: 'rival-adaeze',
    decision: 'skip',
    elapsedMsOverride: 5000,
  });
  assert.equal(step2.rrState.subPhase, 'WAITING_FOR_OTHERS');
  assert.equal(step2.rrState.correctAnswerRevealed, false);

  // 3) Tunde answers CORRECTLY at 10s (200 - 10*(10-5) = 150) -> ALL committed -> REVEALED!
  const step3 = submitRiskRewardDecision({
    rrState: step2.rrState,
    contestants: step2.contestants,
    question: q,
    contestantId: 'rival-tunde',
    decision: 'answer',
    optionIndex: q.correctIndex,
    elapsedMsOverride: 10000,
  });
  assert.equal(step3.rrState.subPhase, 'REVEALED');
  assert.equal(step3.rrState.correctAnswerRevealed, true);

  assert.equal(step3.contestants.find((c) => c.id === 'player')!.score, -150);
  assert.equal(step3.contestants.find((c) => c.id === 'rival-adaeze')!.score, 0);
  assert.equal(step3.contestants.find((c) => c.id === 'rival-adaeze')!.skippedCount, 1);
  assert.equal(step3.contestants.find((c) => c.id === 'rival-tunde')!.score, 150);

  // Duplicate submission after REVEALED must not alter scores
  const afterRevealDup = submitRiskRewardDecision({
    rrState: step3.rrState,
    contestants: step3.contestants,
    question: q,
    contestantId: 'player',
    decision: 'answer',
    optionIndex: wrongIdx,
  });
  assert.equal(afterRevealDup.contestants.find((c) => c.id === 'player')!.score, -150);
});

test('RISK & REWARD: human SKIP produces 0 gain, 0 deduction, preserves negative score across questions', () => {
  const contestants = createInitialContestants('Player', 'contender', 2);
  contestants[0].score = -150;
  const q = QUESTION_BANK[8];
  const init = createRiskRewardQuestionState({
    question: q,
    questionIndex: 1,
    contestants,
    sessionSeed: 909,
    aiLevel: 'contender',
  });

  const s1 = submitRiskRewardDecision({
    rrState: init.rrState,
    contestants: init.contestants,
    question: q,
    contestantId: 'player',
    decision: 'skip',
    elapsedMsOverride: 12000,
  });
  const s2 = submitRiskRewardDecision({
    rrState: s1.rrState,
    contestants: s1.contestants,
    question: q,
    contestantId: 'rival-adaeze',
    decision: 'skip',
    elapsedMsOverride: 12000,
  });

  assert.equal(s2.rrState.subPhase, 'REVEALED');
  assert.equal(s2.rrState.humanOutcome, 'skipped');
  assert.equal(s2.rrState.humanBreakdown?.totalEarned, 0);
  assert.equal(s2.contestants.find((c) => c.id === 'player')!.score, -150);
  assert.equal(s2.contestants.find((c) => c.id === 'player')!.skippedCount, 1);
});

/* ============================================================================
 * 4. CROSS-MODE ISOLATION, LEGACY MIGRATION & FULL REDUCER FLOW TESTS
 * ============================================================================ */

test('cross-mode isolation: legacy FASTEST_FINGER migration, SPEED_CHALLENGE & RISK_REWARD full rounds, negative score persistence, clean replay reset', () => {
  assert.equal(normalizeCompetitiveMode('FASTEST_FINGER'), 'SPEED_CHALLENGE');
  assert.equal(normalizeCompetitiveMode('SPEED_CHALLENGE'), 'SPEED_CHALLENGE');
  assert.equal(normalizeCompetitiveMode('RISK_REWARD'), 'RISK_REWARD');
  assert.equal(normalizeCompetitiveMode('ELADA_LADDER'), 'ELADA_LADDER');

  let state = createInitialArenaState(
    {
      competitiveMode: 'SPEED_CHALLENGE',
      contestantCount: 2,
      roundLength: 5,
      difficulty: 'standard',
      category: 'nigeria-general',
      responseDeadlineSeconds: 30,
    },
    5555
  );
  assert.equal(state.contestants.length, 2);

  // Switch contestant count to 3 & start SPEED_CHALLENGE
  state = arenaReducer(state, { type: 'UPDATE_CONFIG', patch: { contestantCount: 3 } });
  assert.equal(state.contestants.length, 3);
  state = arenaReducer(state, { type: 'START_SHOW', seed: 5555, skipToCountdown: true });
  for (let i = 0; i < 4; i += 1) {
    state = arenaReducer(state, { type: 'TICK_COUNTDOWN' });
  }
  assert.equal(state.phase, 'QUESTION_ACTIVE');
  assert.ok(state.speedChallenge !== null);
  assert.equal(state.riskReward, null);

  // Submitting Risk & Reward SKIP decision in SPEED_CHALLENGE must be ignored
  const ignoredSkip = arenaReducer(state, {
    type: 'SUBMIT_RR_DECISION',
    decision: 'skip',
  });
  assert.equal(ignoredSkip.phase, 'QUESTION_ACTIVE');
  assert.equal(ignoredSkip.contestants.find((c) => c.isHuman)!.skippedCount, 0);

  // Complete a 5-question SPEED_CHALLENGE round (Q1 wrong -> -150, Q2-Q5 correct at 2s -> +200 each -> total +650)
  for (let idx = 0; idx < 5; idx += 1) {
    const q = state.questions[idx];
    const pick = idx === 0 ? (q.correctIndex + 1) % 4 : q.correctIndex;
    state = arenaReducer(state, { type: 'SUBMIT_SC_ANSWER', optionIndex: pick });

    let guard = 0;
    while (state.phase === 'QUESTION_ACTIVE' && guard < 400) {
      state = arenaReducer(state, { type: 'TICK_MODE', deltaMs: 200 });
      guard += 1;
    }
    assert.equal(state.phase, 'ANSWER_REVEAL');
    state = arenaReducer(state, { type: 'GO_INTERSTITIAL' });
    if (idx < 4) {
      state = arenaReducer(state, { type: 'ADVANCE_NEXT_QUESTION' });
    }
  }

  assert.equal(state.phase, 'RESULTS');
  assert.equal(state.finalResultSnapshot?.competitiveMode, 'SPEED_CHALLENGE');
  assert.equal(state.finalResultSnapshot?.totalContestants, 3);
  assert.equal(state.finalResultSnapshot?.incorrectCount, 1);
  assert.equal(state.finalResultSnapshot?.correctCount, 4);
  assert.equal(state.finalResultSnapshot?.perfectSpeedCount, 4);
  assert.equal(state.finalResultSnapshot?.playerScore, 650);

  // Switch cleanly to RISK_REWARD -> zero SPEED_CHALLENGE state leaks!
  state = arenaReducer(state, {
    type: 'SELECT_COMPETITIVE_MODE',
    competitiveMode: 'RISK_REWARD',
    openConfig: true,
  });
  assert.equal(state.phase, 'MODE_CONFIG');
  assert.equal(state.config.competitiveMode, 'RISK_REWARD');
  assert.equal(state.speedChallenge, null);
  assert.equal(state.riskReward, null);
  assert.ok(state.contestants.every((c) => c.score === 0 && c.perfectSpeedCount === 0));

  // Start Risk & Reward, answer Q1 wrong (-150), skip Q2–Q5 (0) -> final score MUST be -150!
  state = arenaReducer(state, { type: 'START_SHOW', seed: 6666, skipToCountdown: true });
  for (let i = 0; i < 4; i += 1) {
    state = arenaReducer(state, { type: 'TICK_COUNTDOWN' });
  }
  assert.equal(state.phase, 'QUESTION_ACTIVE');
  assert.equal(state.speedChallenge, null);
  assert.ok(state.riskReward !== null);

  for (let idx = 0; idx < 5; idx += 1) {
    const q = state.questions[idx];
    if (idx === 0) {
      state = arenaReducer(state, {
        type: 'SUBMIT_RR_DECISION',
        decision: 'answer',
        optionIndex: (q.correctIndex + 1) % 4,
      });
    } else {
      state = arenaReducer(state, { type: 'SUBMIT_RR_DECISION', decision: 'skip' });
    }
    let guard = 0;
    while (state.phase === 'QUESTION_ACTIVE' && guard < 200) {
      state = arenaReducer(state, { type: 'TICK_MODE', deltaMs: 200 });
      guard += 1;
    }
    assert.equal(state.phase, 'ANSWER_REVEAL');
    state = arenaReducer(state, { type: 'GO_INTERSTITIAL' });
    if (idx < 4) {
      state = arenaReducer(state, { type: 'ADVANCE_NEXT_QUESTION' });
    }
  }

  assert.equal(state.phase, 'RESULTS');
  assert.equal(state.finalResultSnapshot?.competitiveMode, 'RISK_REWARD');
  assert.equal(
    state.finalResultSnapshot?.playerScore,
    -150,
    'Negative score (-150) must persist accurately to final results without clamping at 0'
  );
  assert.equal(state.finalResultSnapshot?.skippedCount, 4);
  assert.equal(state.finalResultSnapshot?.incorrectCount, 1);

  // Replay resets everything cleanly
  const replayed = arenaReducer(state, { type: 'REPLAY_SESSION', seed: 7777 });
  assert.equal(replayed.phase, 'COUNTDOWN');
  assert.equal(replayed.contestants.find((c) => c.isHuman)!.score, 0);
  assert.equal(replayed.contestants.find((c) => c.isHuman)!.skippedCount, 0);
  assert.equal(replayed.finalResultSnapshot, null);
});

/* ============================================================================
 * 5. QUESTION BANK, PROGRESSION, POWER-UPS, DAILY & BADGES TESTS
 * ============================================================================ */

test('question bank has at least 200 valid questions across all categories', () => {
  const result = validateQuestionBank(QUESTION_BANK);
  assert.equal(result.valid, true, `Validation errors: ${result.errors.join('; ')}`);
  assert.ok(result.totalQuestions >= 200);
  for (const cat of SPECIFIC_CATEGORY_IDS) {
    assert.ok(result.countsByCategory[cat] >= 20);
  }
});

test('question selector respects category, difficulty, round length, and zero duplicates', () => {
  for (const roundLength of [5, 10, 15] as const) {
    const selected = selectSessionQuestions({
      category: 'afrobeats-music',
      difficulty: 'standard',
      roundLength,
      seed: 12345,
    });
    assert.equal(selected.length, roundLength);
    assert.equal(new Set(selected.map((q) => q.id)).size, roundLength);
    assert.ok(selected.every((q) => q.category === 'afrobeats-music'));
  }

  const mixedTen = selectSessionQuestions({
    category: 'mixed',
    difficulty: 'standard',
    roundLength: 10,
    seed: 4242,
  });
  assert.equal(new Set(mixedTen.map((q) => q.category)).size, 10);
});

test('mode rival planners are deterministic and scale with contestantCount (2, 3, 4, 6)', () => {
  const q = QUESTION_BANK[0];
  for (const count of [2, 3, 4, 6] as const) {
    const roster = createInitialContestants('Hero', 'contender', count);
    assert.equal(roster.length, count);
    const scPlans = planSpeedChallengeRivals({
      contestants: roster,
      question: q,
      questionIndex: 0,
      sessionSeed: 1234,
      aiLevel: 'contender',
      responseDeadlineSeconds: 30,
    });
    const rrPlans = planRiskRewardRivals({
      contestants: roster,
      question: q,
      questionIndex: 0,
      sessionSeed: 1234,
      aiLevel: 'contender',
      responseDeadlineSeconds: 30,
    });
    assert.equal(scPlans.length, count - 1);
    assert.equal(rrPlans.length, count - 1);
  }
});

test('progressive difficulty escalates question toughness as gamesPlayed increases', () => {
  assert.equal(getProgressionTier(0).level, 1);
  assert.equal(getProgressionTier(10).level, 4);
  const rookieCounts = computeAdaptiveCounts(10, 0);
  const legendCounts = computeAdaptiveCounts(10, 10);
  assert.ok(legendCounts.challenge > rookieCounts.challenge);
});

test('computer AI levels scale accuracy and speed deterministically', () => {
  const rookieRivals = createInitialContestants('Hero', 'rookie');
  const gmRivals = createInitialContestants('Hero', 'grandmaster');
  let rookieCorrect = 0;
  let gmCorrect = 0;
  const sampleQ = QUESTION_BANK[0];

  for (let i = 0; i < 120; i += 1) {
    for (const p of planRivalAnswersForQuestion({
      contestants: rookieRivals,
      question: sampleQ,
      questionIndex: i,
      totalTimeMs: 16000,
      sessionSeed: 9001,
      aiLevel: 'rookie',
    })) {
      if (p.willBeCorrect) rookieCorrect += 1;
    }
    for (const p of planRivalAnswersForQuestion({
      contestants: gmRivals,
      question: sampleQ,
      questionIndex: i,
      totalTimeMs: 16000,
      sessionSeed: 9001,
      aiLevel: 'grandmaster',
    })) {
      if (p.willBeCorrect) gmCorrect += 1;
    }
  }
  assert.ok(gmCorrect > rookieCorrect);
});

test('50/50 eliminates 2 wrong answers and audience poll sums to 100% respecting eliminations', () => {
  for (let i = 0; i < 15; i += 1) {
    const q = QUESTION_BANK[i];
    const eliminated = computeFiftyFiftyEliminations({
      question: q,
      sessionSeed: 1234 + i,
      questionIndex: i,
    });
    assert.equal(eliminated.length, 2);
    assert.ok(!eliminated.includes(q.correctIndex));

    const pollAfter5050 = computeAudiencePoll({
      question: q,
      eliminatedIndices: eliminated,
      sessionSeed: 1234 + i,
      questionIndex: i,
    });
    assert.equal(
      pollAfter5050.percentages.reduce((acc, v) => acc + v, 0),
      100
    );
    for (const idx of eliminated) {
      assert.equal(pollAfter5050.percentages[idx], 0);
    }
  }
});

test('daily challenge rotates deterministically, tracks streak bonuses, and merges leaderboard', () => {
  const dayA = getDailyChallengeForDate('2026-12-18');
  const dayB = getDailyChallengeForDate('2026-12-19');
  assert.notEqual(dayA.editionNumber, dayB.editionNumber);
  assert.equal(selectDailyChallengeQuestions(dayA).length, DAILY_QUESTION_COUNT);

  const emptyProgress: DailyProgress = {
    currentStreak: 0,
    bestStreak: 0,
    lastCompletedDateKey: null,
    completedDateKeys: [],
    totalBonusEarned: 0,
    totalArenaPoints: 0,
    dailyBestByDate: {},
  };
  const bonus = calculateDailyBonusRewards({
    accuracyPercent: 100,
    finalRank: 1,
    previousProgress: emptyProgress,
    dateKey: '2026-12-18',
  });
  assert.equal(
    bonus.totalBonus,
    DAILY_COMPLETION_BONUS +
      DAILY_PERFECT_ACCURACY_BONUS +
      DAILY_PODIUM_FIRST_BONUS +
      50
  );
  assert.equal(computeNextDailyStreak(emptyProgress, '2026-12-18').nextStreak, 1);
  assert.ok(DAILY_SHARP_ACCURACY_BONUS > 0 && DAILY_STREAK_BONUS_CAP > 0);
  assert.equal(calculateAccuracyPercent(7, 10), 70);

  const dailyBoard = buildDailyLeaderboard({
    dateKey: '2026-12-18',
    playerName: 'LagosChamp',
    dailyProgress: emptyProgress,
  });
  const allTimeBoard = buildAllTimeLeaderboard({
    playerName: 'LagosChamp',
    dailyProgress: emptyProgress,
    localBestScore: 1000,
    localTotalAnswered: 10,
    localTotalCorrect: 8,
  });
  assert.ok(dailyBoard.length >= 8);
  assert.ok(allTimeBoard.length >= 10);

  const schedule = getUpcomingDailyChallenges('2026-12-18', 7);
  assert.equal(schedule.length, 7);
  assert.equal(schedule[0].dateKey, '2026-12-18');
  assert.equal(schedule[6].dateKey, '2026-12-24');
  assert.equal(new Set(schedule.map((s) => s.title)).size, 7);
});

test('achievements evaluate cleanly for SPEED_CHALLENGE and exclusive championship badges without duplicate unlocks', () => {
  assert.equal(ACHIEVEMENTS.length, 16);
  const empty = createEmptyAchievementProgress();
  const snap: QuizSessionResult = {
    completedAtIso: '2026-12-18T12:00:00.000Z',
    isSimulatedDemo: true,
    mode: 'classic',
    competitiveMode: 'SPEED_CHALLENGE',
    config: {
      competitiveMode: 'SPEED_CHALLENGE',
      contestantCount: 4,
      roundLength: 10,
      responseDeadlineSeconds: 30,
      difficulty: 'standard',
      category: 'science-education',
      aiLevel: 'grandmaster',
      playerName: 'Ace',
      playerAvatarId: 'player',
    },
    finalRank: 1,
    totalContestants: 4,
    playerScore: 2000,
    correctCount: 10,
    incorrectCount: 0,
    timedOutCount: 0,
    skippedCount: 0,
    perfectSpeedCount: 10,
    fastestCorrectMs: 1800,
    averageResponseMs: 2600,
    accuracyPercent: 100,
    bestStreak: 10,
    totalQuestions: 10,
    powerUpsUsedCount: 0,
    standings: [],
  };

  const run1 = evaluateSessionAchievements({
    previous: empty,
    result: snap,
    statsAfterSession: {
      bestScore: 2000,
      bestStreak: 10,
      gamesPlayed: 1,
      totalCorrect: 10,
      totalAnswered: 10,
    },
  });
  assert.ok(run1.newlyUnlocked.some((b) => b.id === 'beat-grandmaster'));
  assert.ok(run1.newlyUnlocked.some((b) => b.id === 'flawless-round'));

  const run2 = evaluateSessionAchievements({
    previous: run1.nextProgress,
    result: snap,
    statsAfterSession: {
      bestScore: 2000,
      bestStreak: 10,
      gamesPlayed: 2,
      totalCorrect: 20,
      totalAnswered: 20,
    },
  });
  assert.equal(run2.newlyUnlocked.length, 0);

  const dailyChampionRun = evaluateSessionAchievements({
    previous: run1.nextProgress,
    result: { ...snap, mode: 'daily', finalRank: 1 },
    statsAfterSession: {
      bestScore: 2000,
      bestStreak: 10,
      gamesPlayed: 3,
      totalCorrect: 30,
      totalAnswered: 30,
    },
    dailyStreakDays: 7,
    dailyLeaderboardRank: 2,
  });
  assert.ok(dailyChampionRun.newlyUnlocked.some((b) => b.id === 'daily-first'));
  assert.ok(dailyChampionRun.newlyUnlocked.some((b) => b.id === 'daily-champion'));
  assert.ok(dailyChampionRun.newlyUnlocked.some((b) => b.id === 'daily-streak-3'));
  assert.ok(dailyChampionRun.newlyUnlocked.some((b) => b.id === 'daily-streak-7'));
  assert.ok(dailyChampionRun.newlyUnlocked.some((b) => b.id === 'daily-global-top3'));

  const openLine = getHostDialogue('question-open', {
    competitiveMode: 'SPEED_CHALLENGE',
  });
  assert.ok(openLine.speech.length > 0);
  assert.equal(/\bbuzz/i.test(openLine.speech), false);
});
