import {
  QUIZ_ARENA_SCORING,
  clampResponseDeadlineSeconds,
} from '../../config/scoringConfig';
import { buildRelativeSpeedRankings } from '../../engine/responseTimer';
import { calculateCompetitiveScore } from '../../engine/scoring';
import type {
  AnswerOutcome,
  ContestantCount,
  Difficulty,
  HostId,
  QuizQuestion,
  SpecificCategoryId,
} from '../../types';
import type {
  EladaActionOutcome,
  EladaContestantInput,
  EladaContestantState,
  EladaMatchConfig,
  EladaMatchResult,
  EladaMatchState,
  EladaMovementRecord,
  EladaNumberTile,
  EladaStage3State,
  EladaStage3Submission,
  EladaStandingRow,
} from './EladaLadderTypes';

export const ELADA_MULTIPLAYER_POLICY_MESSAGE =
  'Ladder Match requires at least two human contestants. Computer opponents are not supported.';

export const ELADA_SUPPORTED_CONTESTANT_COUNTS: readonly ContestantCount[] = [2, 3, 4, 6];

export function validateEladaContestantCount(count: number): count is ContestantCount {
  return count === 2 || count === 3 || count === 4 || count === 6;
}

export function getStage1TileCount(contestantCount: ContestantCount): number {
  return contestantCount * QUIZ_ARENA_SCORING.eladaStage1TurnsPerPlayer;
}

export function getStage2TileCount(contestantCount: ContestantCount): number {
  return contestantCount * QUIZ_ARENA_SCORING.eladaStage2TurnsPerPlayer;
}

export function getMinimumRecommendedPoolSize(contestantCount: ContestantCount): number {
  // Stage 1 (N*7) + Stage 2 (N*5) + generous Stage 3 sudden-death buffer (at least 36)
  return getStage1TileCount(contestantCount) + getStage2TileCount(contestantCount) + 36;
}

/**
 * Generates a fair rotating turn order across `cycles` rounds so every contestant
 * receives the exact same number of turns AND rotates who picks first each cycle.
 */
export function buildFairRotatingTurnSequence(
  contestantIds: string[],
  cycles: number
): string[] {
  const n = contestantIds.length;
  const sequence: string[] = [];
  for (let cycle = 0; cycle < cycles; cycle += 1) {
    const startOffset = cycle % n;
    for (let i = 0; i < n; i += 1) {
      sequence.push(contestantIds[(startOffset + i) % n]);
    }
  }
  return sequence;
}

function createInitialStage3State(
  responseDeadlineSeconds: number,
  contestantIds: string[]
): EladaStage3State {
  return {
    questionIndex: 0,
    elapsedMs: 0,
    responseDeadlineMs: responseDeadlineSeconds * 1000,
    eligibleContestantIds: [...contestantIds],
    isTiebreaker: false,
    tiebreakRound: 0,
    pendingTiebreakContestantIds: [],
    submissionsById: {},
    speedRankings: [],
    answerRevealed: false,
    evaluated: false,
  };
}

export function computeEladaStandings(
  contestants: EladaContestantState[],
  winnerId: string | null,
  maxRungs = QUIZ_ARENA_SCORING.eladaLadderMaxRungs
): EladaStandingRow[] {
  const sorted = [...contestants].sort((a, b) => {
    if (winnerId && a.id === winnerId && b.id !== winnerId) return -1;
    if (winnerId && b.id === winnerId && a.id !== winnerId) return 1;
    if (b.rung !== a.rung) return b.rung - a.rung;
    if (b.score !== a.score) return b.score - a.score;
    if (b.totalClimbs !== a.totalClimbs) return b.totalClimbs - a.totalClimbs;
    if (b.stage2NominationsWon !== a.stage2NominationsWon) {
      return b.stage2NominationsWon - a.stage2NominationsWon;
    }
    if (a.totalFalls !== b.totalFalls) return a.totalFalls - b.totalFalls;
    return a.displayName.localeCompare(b.displayName);
  });

  return sorted.map((c, idx) => ({
    contestantId: c.id,
    displayName: c.displayName,
    avatarId: c.avatarId,
    accentHex: c.accentHex,
    studioOutfitId: c.studioOutfitId,
    studioNameplateId: c.studioNameplateId,
    score: c.score,
    rung: c.rung,
    rungsRemaining: Math.max(0, maxRungs - c.rung),
    rank: idx + 1,
    isWinner: winnerId === c.id,
    perfectSpeedCount: c.perfectSpeedCount,
    fastestCorrectMs: c.fastestCorrectMs,
    totalClimbs: c.totalClimbs,
    totalFalls: c.totalFalls,
    timesNominated: c.timesNominated,
    stage2NominationsWon: c.stage2NominationsWon,
    stage3Correct: c.stage3Correct,
  }));
}

function applyRanksToContestants(
  contestants: EladaContestantState[],
  winnerId: string | null,
  maxRungs: number
): EladaContestantState[] {
  const standings = computeEladaStandings(contestants, winnerId, maxRungs);
  const rankMap = new Map(standings.map((s) => [s.contestantId, s.rank]));
  return contestants.map((c) => ({
    ...c,
    finalRank: rankMap.get(c.id) ?? 1,
  }));
}

function clampRung(rung: number, maxRungs: number): number {
  return Math.max(0, Math.min(maxRungs, rung));
}

function recordExposed(exposedIds: string[], questionId: string): string[] {
  if (exposedIds.includes(questionId)) return exposedIds;
  return [...exposedIds, questionId];
}

export interface CreateEladaMatchParams {
  matchId: string;
  contestants: EladaContestantInput[];
  questionPool: QuizQuestion[];
  selectedCategories: SpecificCategoryId[];
  categoryDisplayLabel: string;
  difficulty: Difficulty;
  officialHostId: HostId;
  isDevelopmentSimulation: boolean;
  isTournamentMatch?: boolean;
  tournamentTitle?: string;
  seed?: number;
  responseDeadlineSeconds?: number;
  tiePrecisionMs?: number;
  startImmediatelyInStage1?: boolean;
}

/**
 * Creates a fresh Elada Match — Ladder Match state machine.
 * - Enforces 2, 3, 4, or 6 contestants.
 * - Allocates unique, non-overlapping questions across Stage 1 (N*7), Stage 2 (N*5), and Stage 3.
 * - Tracks BOTH universal speed-based Match Points (`score`) and 12-rung Ladder position (`rung`).
 * - Contains ZERO buzzer mechanics anywhere in Stages 1, 2, or 3.
 */
export function createEladaMatchState(params: CreateEladaMatchParams): EladaMatchState {
  const count = params.contestants.length;
  if (!validateEladaContestantCount(count)) {
    throw new Error(ELADA_MULTIPLAYER_POLICY_MESSAGE);
  }

  const uniqueQuestions: QuizQuestion[] = [];
  const seenIds = new Set<string>();
  for (const q of params.questionPool) {
    if (!seenIds.has(q.id)) {
      seenIds.add(q.id);
      uniqueQuestions.push(q);
    }
  }

  const stage1Count = getStage1TileCount(count);
  const stage2Count = getStage2TileCount(count);
  const minRequiredForStages1And2 = stage1Count + stage2Count;

  if (uniqueQuestions.length < minRequiredForStages1And2) {
    throw new Error(
      `Insufficient unique questions for ${count}-player Elada Match: need at least ${minRequiredForStages1And2} for Stage 1 and Stage 2, found ${uniqueQuestions.length}.`
    );
  }

  const questionLookup: Record<string, QuizQuestion> = {};
  for (const q of uniqueQuestions) {
    questionLookup[q.id] = q;
  }

  const stage1Slice = uniqueQuestions.slice(0, stage1Count);
  const stage2Slice = uniqueQuestions.slice(stage1Count, stage1Count + stage2Count);
  const stage3Slice = uniqueQuestions.slice(stage1Count + stage2Count);

  const stage1Tiles: EladaNumberTile[] = stage1Slice.map((q, idx) => ({
    tileNumber: idx + 1,
    questionId: q.id,
    used: false,
    selectedByContestantId: null,
    stage: 1,
  }));

  const stage2Tiles: EladaNumberTile[] = stage2Slice.map((q, idx) => ({
    tileNumber: idx + 1,
    questionId: q.id,
    used: false,
    selectedByContestantId: null,
    stage: 2,
  }));

  const contestants: EladaContestantState[] = params.contestants.map((c, idx) => ({
    ...c,
    score: 0,
    lastPointsDelta: 0,
    lastResponseMs: null,
    lastFeedbackLabel: null,
    streak: 0,
    bestStreak: 0,
    perfectSpeedCount: 0,
    fastestCorrectMs: null,
    totalResponseMs: 0,
    answeredCount: 0,
    rung: 0,
    previousRung: 0,
    lastMoveDirection: 'none',
    lastMoveLabel: 'READY AT BASE (0/12)',
    stage1TurnsTaken: 0,
    stage2SelectorTurnsTaken: 0,
    timesNominated: 0,
    stage1Correct: 0,
    stage1Wrong: 0,
    stage1Skipped: 0,
    stage1Timeout: 0,
    stage2AnsweredCorrect: 0,
    stage2AnsweredWrong: 0,
    stage2Timeout: 0,
    stage2NominationsWon: 0,
    stage3Correct: 0,
    stage3Wrong: 0,
    stage3Timeout: 0,
    stage3TiebreaksPlayed: 0,
    totalClimbs: 0,
    totalFalls: 0,
    finalRank: idx + 1,
  }));

  const contestantIds = contestants.map((c) => c.id);
  const stage1TurnSequence = buildFairRotatingTurnSequence(
    contestantIds,
    QUIZ_ARENA_SCORING.eladaStage1TurnsPerPlayer
  );
  const stage2TurnSequence = buildFairRotatingTurnSequence(
    contestantIds,
    QUIZ_ARENA_SCORING.eladaStage2TurnsPerPlayer
  );

  const responseDeadlineSeconds = clampResponseDeadlineSeconds(
    params.responseDeadlineSeconds
  );
  const tiePrecisionMs = Math.max(
    0,
    Math.round(params.tiePrecisionMs ?? QUIZ_ARENA_SCORING.eladaTiePrecisionMs)
  );

  const config: EladaMatchConfig = {
    matchId: params.matchId,
    contestantCount: count,
    selectedCategories: params.selectedCategories,
    categoryDisplayLabel: params.categoryDisplayLabel,
    difficulty: params.difficulty,
    officialHostId: params.officialHostId,
    maxRungs: QUIZ_ARENA_SCORING.eladaLadderMaxRungs,
    stage1TurnsPerPlayer: QUIZ_ARENA_SCORING.eladaStage1TurnsPerPlayer,
    stage2TurnsPerPlayer: QUIZ_ARENA_SCORING.eladaStage2TurnsPerPlayer,
    responseDeadlineSeconds,
    tiePrecisionMs,
    isDevelopmentSimulation: params.isDevelopmentSimulation,
    isTournamentMatch: params.isTournamentMatch,
    tournamentTitle: params.tournamentTitle,
    seed: params.seed ?? 2026,
  };

  const startInStage1 = params.startImmediatelyInStage1 ?? true;
  const deadlineMs = responseDeadlineSeconds * 1000;

  return {
    stateName: startInStage1 ? 'STAGE_1_NUMBER_SELECTION' : 'CONTESTANT_READY',
    config,
    currentStage: 1,
    contestants,
    questionLookup,
    stage1Tiles,
    stage2Tiles,
    stage3QuestionQueue: stage3Slice.map((q) => q.id),
    exposedQuestionIds: [],
    stage1TurnSequence,
    stage1TurnIndex: 0,
    stage2TurnSequence,
    stage2TurnIndex: 0,
    activeTileNumber: null,
    activeQuestion: null,
    activeSelectorId: startInStage1 ? stage1TurnSequence[0] : null,
    activeTargetId: null,
    stage1ElapsedMs: 0,
    stage1DeadlineMs: deadlineMs,
    stage2ElapsedMs: 0,
    stage2DeadlineMs: deadlineMs,
    stage3: createInitialStage3State(responseDeadlineSeconds, contestantIds),
    lastOutcome: null,
    winnerId: null,
    winningStage: null,
    briefcaseClaimedAtTurn: null,
    totalActionsProcessed: 0,
    eventLog: [
      `Elada Match initialised for ${count} contestants (${config.categoryDisplayLabel}). First to Rung 12 claims the TRC Briefcase!`,
    ],
    insufficientInventoryError: null,
  };
}

/** Transitions from CONTESTANT_READY into Stage 1 turn 1. */
export function beginEladaStage1(state: EladaMatchState): EladaMatchState {
  if (
    state.stateName !== 'CONTESTANT_READY' &&
    state.stateName !== 'LOBBY' &&
    state.stateName !== 'CATEGORY_SELECTION'
  ) {
    return state;
  }
  return {
    ...state,
    stateName: 'STAGE_1_NUMBER_SELECTION',
    currentStage: 1,
    activeSelectorId: state.stage1TurnSequence[0] ?? null,
    activeTargetId: null,
    activeQuestion: null,
    activeTileNumber: null,
    stage1ElapsedMs: 0,
    lastOutcome: null,
  };
}

// ---------------------------------------------------------------------------
// STAGE 1: INDIVIDUAL NUMBER SELECTION (N * 7 TILES, SKIP ALLOWED, UNIVERSAL SCORING)
// ---------------------------------------------------------------------------

export function selectStage1Tile(
  state: EladaMatchState,
  contestantId: string,
  tileNumber: number
): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_1_NUMBER_SELECTION') {
    return state;
  }
  if (state.activeSelectorId !== contestantId) {
    return state;
  }
  const tile = state.stage1Tiles.find((t) => t.tileNumber === tileNumber);
  if (!tile || tile.used) {
    return state;
  }
  const question = state.questionLookup[tile.questionId];
  if (!question) {
    return state;
  }

  const nextTiles = state.stage1Tiles.map((t) =>
    t.tileNumber === tileNumber
      ? { ...t, used: true, selectedByContestantId: contestantId }
      : t
  );
  const actor = state.contestants.find((c) => c.id === contestantId);

  return {
    ...state,
    stateName: 'STAGE_1_QUESTION_ACTIVE',
    stage1Tiles: nextTiles,
    activeTileNumber: tileNumber,
    activeQuestion: question,
    activeTargetId: contestantId,
    stage1ElapsedMs: 0,
    stage1DeadlineMs: state.config.responseDeadlineSeconds * 1000,
    exposedQuestionIds: recordExposed(state.exposedQuestionIds, question.id),
    lastOutcome: null,
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      `Stage 1: ${actor?.displayName ?? contestantId} picked Tile #${tileNumber}.`,
    ],
  };
}

function resolveStage1Attempt(
  state: EladaMatchState,
  contestantId: string,
  outcome: 'correct' | 'incorrect' | 'skipped' | 'timeout',
  selectedOptionIndex: number | null,
  elapsedMsOverride?: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stateName !== 'STAGE_1_QUESTION_ACTIVE' ||
    state.activeSelectorId !== contestantId ||
    !state.activeQuestion
  ) {
    return state;
  }

  const question = state.activeQuestion;
  const maxRungs = state.config.maxRungs;
  const elapsedMs = Math.max(
    0,
    Math.round(elapsedMsOverride ?? state.stage1ElapsedMs)
  );

  let moveRecord: EladaMovementRecord | null = null;

  const updatedContestants = state.contestants.map((c) => {
    if (c.id !== contestantId) return c;

    const { newScore, breakdown } = calculateCompetitiveScore({
      outcome,
      elapsedMs,
      previousScore: c.score,
      previousStreak: c.streak,
    });

    const fromRung = c.rung;
    const toRung =
      outcome === 'correct'
        ? clampRung(fromRung + 1, maxRungs)
        : outcome === 'incorrect'
          ? clampRung(fromRung - 1, maxRungs)
          : fromRung;
    const delta = toRung - fromRung;
    const label =
      outcome === 'correct'
        ? `CLIMBED 1 RUNG (${breakdown.feedbackLabel})`
        : outcome === 'incorrect'
          ? fromRung === 0
            ? `STAYED AT BASE (${breakdown.feedbackLabel})`
            : `FELL 1 RUNG (${breakdown.feedbackLabel})`
          : outcome === 'skipped'
            ? 'STAYED IN PLACE (0 — SKIPPED)'
            : 'STAYED IN PLACE (0 — NO RESPONSE)';

    moveRecord = {
      contestantId: c.id,
      contestantName: c.displayName,
      fromRung,
      toRung,
      delta,
      pointsDelta: breakdown.totalEarned,
      elapsedMs: outcome === 'skipped' || outcome === 'timeout' ? null : elapsedMs,
      feedbackLabel: breakdown.feedbackLabel,
      label,
    };

    return {
      ...c,
      score: newScore,
      lastPointsDelta: breakdown.totalEarned,
      lastResponseMs:
        outcome === 'skipped' || outcome === 'timeout' ? null : elapsedMs,
      lastFeedbackLabel: breakdown.feedbackLabel,
      streak: breakdown.newStreak,
      bestStreak: Math.max(c.bestStreak, breakdown.newStreak),
      perfectSpeedCount:
        c.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
      fastestCorrectMs:
        outcome === 'correct'
          ? c.fastestCorrectMs === null
            ? elapsedMs
            : Math.min(c.fastestCorrectMs, elapsedMs)
          : c.fastestCorrectMs,
      totalResponseMs:
        outcome === 'skipped' || outcome === 'timeout'
          ? c.totalResponseMs
          : c.totalResponseMs + elapsedMs,
      answeredCount:
        outcome === 'skipped' || outcome === 'timeout'
          ? c.answeredCount
          : c.answeredCount + 1,
      previousRung: fromRung,
      rung: toRung,
      lastMoveDirection:
        delta > 0
          ? ('climbed' as const)
          : delta < 0
            ? ('fell' as const)
            : ('stayed' as const),
      lastMoveLabel: label,
      stage1TurnsTaken: c.stage1TurnsTaken + 1,
      stage1Correct: c.stage1Correct + (outcome === 'correct' ? 1 : 0),
      stage1Wrong: c.stage1Wrong + (outcome === 'incorrect' ? 1 : 0),
      stage1Skipped: c.stage1Skipped + (outcome === 'skipped' ? 1 : 0),
      stage1Timeout: c.stage1Timeout + (outcome === 'timeout' ? 1 : 0),
      totalClimbs: c.totalClimbs + (delta > 0 ? 1 : 0),
      totalFalls: c.totalFalls + (delta < 0 ? 1 : 0),
    };
  });

  const actor = updatedContestants.find((c) => c.id === contestantId)!;
  const outcomeType: EladaActionOutcome['outcomeType'] =
    outcome === 'incorrect' ? 'wrong' : outcome;

  const actionOutcome: EladaActionOutcome = {
    stage: 1,
    questionId: question.id,
    prompt: question.prompt,
    correctIndex: question.correctIndex,
    correctOptionText: question.options[question.correctIndex],
    explanation: question.explanation,
    selectedOptionIndex,
    actorId: actor.id,
    actorName: actor.displayName,
    outcomeType,
    movements: moveRecord ? [moveRecord] : [],
    claimedBriefcase: false, // Stage 1 max rung is 7 (< 12)
  };

  return {
    ...state,
    stateName: 'STAGE_1_ANSWER_EVALUATION',
    stage1ElapsedMs: elapsedMs,
    contestants: applyRanksToContestants(updatedContestants, null, maxRungs),
    lastOutcome: actionOutcome,
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      `Stage 1: ${actor.displayName} → ${actor.lastFeedbackLabel ?? outcome} | Rung ${actor.rung}/${maxRungs} (${actor.score} pts).`,
    ],
  };
}

export function submitStage1Answer(
  state: EladaMatchState,
  contestantId: string,
  selectedOptionIndex: number,
  elapsedMsOverride?: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stateName !== 'STAGE_1_QUESTION_ACTIVE' ||
    state.activeSelectorId !== contestantId ||
    !state.activeQuestion
  ) {
    return state;
  }
  const isCorrect = selectedOptionIndex === state.activeQuestion.correctIndex;
  return resolveStage1Attempt(
    state,
    contestantId,
    isCorrect ? 'correct' : 'incorrect',
    selectedOptionIndex,
    elapsedMsOverride
  );
}

export function skipStage1Question(
  state: EladaMatchState,
  contestantId: string
): EladaMatchState {
  return resolveStage1Attempt(state, contestantId, 'skipped', null);
}

export function tickEladaStage1Timer(
  state: EladaMatchState,
  deltaMs: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stateName !== 'STAGE_1_QUESTION_ACTIVE' ||
    !state.activeSelectorId
  ) {
    return state;
  }
  const safeDelta = Math.max(0, deltaMs);
  const nextElapsed = Math.min(state.stage1DeadlineMs, state.stage1ElapsedMs + safeDelta);
  if (nextElapsed >= state.stage1DeadlineMs) {
    return resolveStage1Attempt(
      state,
      state.activeSelectorId,
      'timeout',
      null,
      state.stage1DeadlineMs
    );
  }
  return {
    ...state,
    stage1ElapsedMs: nextElapsed,
  };
}

export function advanceAfterStage1Evaluation(state: EladaMatchState): EladaMatchState {
  if (state.stateName !== 'STAGE_1_ANSWER_EVALUATION') {
    return state;
  }

  const nextIndex = state.stage1TurnIndex + 1;
  if (nextIndex >= state.stage1TurnSequence.length) {
    return {
      ...state,
      stateName: 'STAGE_1_COMPLETE',
      stage1TurnIndex: nextIndex,
      activeTileNumber: null,
      activeQuestion: null,
      activeSelectorId: null,
      activeTargetId: null,
      stage1ElapsedMs: 0,
      eventLog: [
        ...state.eventLog,
        'Stage 1 complete! Advancing to Stage 2 (Opponent Nomination Challenge).',
      ],
    };
  }

  return {
    ...state,
    stateName: 'STAGE_1_NUMBER_SELECTION',
    stage1TurnIndex: nextIndex,
    activeTileNumber: null,
    activeQuestion: null,
    activeSelectorId: state.stage1TurnSequence[nextIndex],
    activeTargetId: null,
    stage1ElapsedMs: 0,
    lastOutcome: null,
  };
}

// ---------------------------------------------------------------------------
// STAGE 2: CHOOSE NUMBER & CHALLENGE AN OPPONENT (N * 5 TILES, NO SKIP, UNIVERSAL SCORING)
// ---------------------------------------------------------------------------

export function beginEladaStage2(state: EladaMatchState): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_1_COMPLETE') {
    return state;
  }
  return {
    ...state,
    stateName: 'STAGE_2_NUMBER_SELECTION',
    currentStage: 2,
    stage2TurnIndex: 0,
    activeTileNumber: null,
    activeQuestion: null,
    activeSelectorId: state.stage2TurnSequence[0] ?? null,
    activeTargetId: null,
    stage2ElapsedMs: 0,
    lastOutcome: null,
    eventLog: [
      ...state.eventLog,
      `Stage 2 LIVE! Fresh ${state.stage2Tiles.length}-tile board — choose a number and nominate an opponent!`,
    ],
  };
}

export function selectStage2Tile(
  state: EladaMatchState,
  selectorId: string,
  tileNumber: number
): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_2_NUMBER_SELECTION') {
    return state;
  }
  if (state.activeSelectorId !== selectorId) {
    return state;
  }
  const tile = state.stage2Tiles.find((t) => t.tileNumber === tileNumber);
  if (!tile || tile.used) {
    return state;
  }
  const question = state.questionLookup[tile.questionId];
  if (!question) {
    return state;
  }

  const nextTiles = state.stage2Tiles.map((t) =>
    t.tileNumber === tileNumber
      ? { ...t, used: true, selectedByContestantId: selectorId }
      : t
  );
  const selector = state.contestants.find((c) => c.id === selectorId);

  return {
    ...state,
    stateName: 'STAGE_2_TARGET_SELECTION',
    stage2Tiles: nextTiles,
    activeTileNumber: tileNumber,
    activeQuestion: question,
    activeTargetId: null,
    stage2ElapsedMs: 0,
    exposedQuestionIds: recordExposed(state.exposedQuestionIds, question.id),
    lastOutcome: null,
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      `Stage 2: ${selector?.displayName ?? selectorId} opened Tile #${tileNumber} — choosing an opponent to challenge.`,
    ],
  };
}

export function nominateStage2Target(
  state: EladaMatchState,
  selectorId: string,
  targetId: string
): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_2_TARGET_SELECTION') {
    return state;
  }
  if (state.activeSelectorId !== selectorId) {
    return state;
  }
  if (targetId === selectorId) {
    return state;
  }
  const target = state.contestants.find((c) => c.id === targetId);
  const selector = state.contestants.find((c) => c.id === selectorId);
  if (!target || !selector) {
    return state;
  }

  const deadlineMs = state.config.responseDeadlineSeconds * 1000;
  const updatedContestants = state.contestants.map((c) =>
    c.id === targetId ? { ...c, timesNominated: c.timesNominated + 1 } : c
  );

  return {
    ...state,
    stateName: 'STAGE_2_TARGET_ANSWER',
    contestants: updatedContestants,
    activeTargetId: targetId,
    stage2ElapsedMs: 0,
    stage2DeadlineMs: deadlineMs,
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      `Stage 2: ${selector.displayName} nominated ${target.displayName} to answer (${state.config.responseDeadlineSeconds}s limit, no Skip)!`,
    ],
  };
}

function resolveStage2TargetAttempt(
  state: EladaMatchState,
  selectedOptionIndex: number | null,
  timedOut: boolean,
  elapsedMsOverride?: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stateName !== 'STAGE_2_TARGET_ANSWER' ||
    !state.activeQuestion ||
    !state.activeSelectorId ||
    !state.activeTargetId
  ) {
    return state;
  }

  const question = state.activeQuestion;
  const selectorId = state.activeSelectorId;
  const targetId = state.activeTargetId;
  const maxRungs = state.config.maxRungs;
  const elapsedMs = Math.max(
    0,
    Math.round(
      elapsedMsOverride ?? (timedOut ? state.stage2DeadlineMs : state.stage2ElapsedMs)
    )
  );
  const targetCorrect = !timedOut && selectedOptionIndex === question.correctIndex;

  // Stage 2 mandatory-answer exception: timeout by nominated target is a FAILED CHALLENGE (−150 pts, −1 rung, selector +1 rung)
  const targetOutcome: AnswerOutcome = timedOut
    ? 'failed-challenge'
    : targetCorrect
      ? 'correct'
      : 'incorrect';

  const movements: EladaMovementRecord[] = [];
  let winnerId: string | null = null;

  const updatedContestants = state.contestants.map((c) => {
    if (c.id === targetId) {
      const { newScore, breakdown } = calculateCompetitiveScore({
        outcome: targetOutcome,
        elapsedMs,
        previousScore: c.score,
        previousStreak: c.streak,
      });

      const fromRung = c.rung;
      const toRung = clampRung(targetCorrect ? fromRung + 1 : fromRung - 1, maxRungs);
      const delta = toRung - fromRung;
      const label = targetCorrect
        ? `CLIMBED 1 RUNG (${breakdown.feedbackLabel})`
        : fromRung === 0
          ? `STAYED AT BASE (${breakdown.feedbackLabel})`
          : `FELL 1 RUNG (${breakdown.feedbackLabel})`;

      movements.push({
        contestantId: c.id,
        contestantName: c.displayName,
        fromRung,
        toRung,
        delta,
        pointsDelta: breakdown.totalEarned,
        elapsedMs: timedOut ? null : elapsedMs,
        feedbackLabel: breakdown.feedbackLabel,
        label,
      });

      if (toRung >= maxRungs && !winnerId) {
        winnerId = c.id;
      }

      return {
        ...c,
        score: newScore,
        lastPointsDelta: breakdown.totalEarned,
        lastResponseMs: timedOut ? null : elapsedMs,
        lastFeedbackLabel: breakdown.feedbackLabel,
        streak: breakdown.newStreak,
        bestStreak: Math.max(c.bestStreak, breakdown.newStreak),
        perfectSpeedCount:
          c.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
        fastestCorrectMs: targetCorrect
          ? c.fastestCorrectMs === null
            ? elapsedMs
            : Math.min(c.fastestCorrectMs, elapsedMs)
          : c.fastestCorrectMs,
        totalResponseMs: timedOut ? c.totalResponseMs : c.totalResponseMs + elapsedMs,
        answeredCount: timedOut ? c.answeredCount : c.answeredCount + 1,
        previousRung: fromRung,
        rung: toRung,
        lastMoveDirection: targetCorrect
          ? ('climbed' as const)
          : delta < 0
            ? ('fell' as const)
            : ('stayed' as const),
        lastMoveLabel: label,
        stage2AnsweredCorrect: c.stage2AnsweredCorrect + (targetCorrect ? 1 : 0),
        stage2AnsweredWrong:
          c.stage2AnsweredWrong + (!targetCorrect && !timedOut ? 1 : 0),
        stage2Timeout: c.stage2Timeout + (timedOut ? 1 : 0),
        totalClimbs: c.totalClimbs + (delta > 0 ? 1 : 0),
        totalFalls: c.totalFalls + (delta < 0 ? 1 : 0),
      };
    }

    if (c.id === selectorId) {
      const fromRung = c.rung;
      const toRung = clampRung(targetCorrect ? fromRung : fromRung + 1, maxRungs);
      const delta = toRung - fromRung;
      const label = targetCorrect
        ? 'STAYED IN PLACE'
        : 'CLIMBED 1 RUNG (CHALLENGE WON)';

      movements.push({
        contestantId: c.id,
        contestantName: c.displayName,
        fromRung,
        toRung,
        delta,
        pointsDelta: 0,
        elapsedMs: null,
        feedbackLabel: targetCorrect ? '0 — UNCHANGED' : '+1 RUNG — CHALLENGE WON',
        label,
      });

      if (toRung >= maxRungs && !winnerId) {
        winnerId = c.id;
      }

      return {
        ...c,
        previousRung: fromRung,
        rung: toRung,
        lastPointsDelta: 0,
        lastMoveDirection: delta > 0 ? ('climbed' as const) : ('stayed' as const),
        lastMoveLabel: label,
        stage2SelectorTurnsTaken: c.stage2SelectorTurnsTaken + 1,
        stage2NominationsWon: c.stage2NominationsWon + (targetCorrect ? 0 : 1),
        totalClimbs: c.totalClimbs + (delta > 0 ? 1 : 0),
      };
    }

    return c;
  });

  const target = updatedContestants.find((c) => c.id === targetId)!;
  const selector = updatedContestants.find((c) => c.id === selectorId)!;
  const rankedContestants = applyRanksToContestants(updatedContestants, winnerId, maxRungs);

  const outcome: EladaActionOutcome = {
    stage: 2,
    questionId: question.id,
    prompt: question.prompt,
    correctIndex: question.correctIndex,
    correctOptionText: question.options[question.correctIndex],
    explanation: question.explanation,
    selectedOptionIndex,
    actorId: target.id,
    actorName: target.displayName,
    selectorId: selector.id,
    selectorName: selector.displayName,
    outcomeType: timedOut ? 'failed-challenge' : targetCorrect ? 'correct' : 'wrong',
    movements,
    claimedBriefcase: Boolean(winnerId),
    winnerReason: winnerId
      ? `${rankedContestants.find((c) => c.id === winnerId)?.displayName} reached Rung ${maxRungs} in Stage 2!`
      : undefined,
  };

  if (winnerId) {
    const champ = rankedContestants.find((c) => c.id === winnerId)!;
    return {
      ...state,
      stateName: 'BRIEFCASE_CLAIMED',
      contestants: rankedContestants,
      stage2ElapsedMs: elapsedMs,
      lastOutcome: outcome,
      winnerId,
      winningStage: 2,
      briefcaseClaimedAtTurn: state.totalActionsProcessed + 1,
      totalActionsProcessed: state.totalActionsProcessed + 1,
      eventLog: [
        ...state.eventLog,
        `BRIEFCASE CLAIMED! ${champ.displayName} hit Rung ${maxRungs}/${maxRungs} in Stage 2 and wins Elada Match!`,
      ],
    };
  }

  return {
    ...state,
    stateName: 'STAGE_2_ANSWER_EVALUATION',
    contestants: rankedContestants,
    stage2ElapsedMs: elapsedMs,
    lastOutcome: outcome,
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      targetCorrect
        ? `Stage 2: ${target.displayName} answered correctly (${target.lastFeedbackLabel}, +1 → Rung ${target.rung}). ${selector.displayName} stays at Rung ${selector.rung}.`
        : `Stage 2: ${target.displayName} ${timedOut ? 'failed to answer in time' : 'missed'} (${target.lastFeedbackLabel}, −1 → Rung ${target.rung})! ${selector.displayName} climbs +1 → Rung ${selector.rung}!`,
    ],
  };
}

export function submitStage2TargetAnswer(
  state: EladaMatchState,
  targetId: string,
  selectedOptionIndex: number,
  elapsedMsOverride?: number
): EladaMatchState {
  if (state.activeTargetId !== targetId) return state;
  return resolveStage2TargetAttempt(state, selectedOptionIndex, false, elapsedMsOverride);
}

export function tickEladaStage2Timer(
  state: EladaMatchState,
  deltaMs: number
): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_2_TARGET_ANSWER') {
    return state;
  }
  const safeDelta = Math.max(0, deltaMs);
  const nextElapsed = Math.min(state.stage2DeadlineMs, state.stage2ElapsedMs + safeDelta);
  if (nextElapsed >= state.stage2DeadlineMs) {
    return resolveStage2TargetAttempt(state, null, true, state.stage2DeadlineMs);
  }
  return {
    ...state,
    stage2ElapsedMs: nextElapsed,
  };
}

export function advanceAfterStage2Evaluation(state: EladaMatchState): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_2_ANSWER_EVALUATION') {
    return state;
  }
  const nextIndex = state.stage2TurnIndex + 1;
  if (nextIndex >= state.stage2TurnSequence.length) {
    return {
      ...state,
      stateName: 'STAGE_2_COMPLETE',
      stage2TurnIndex: nextIndex,
      activeTileNumber: null,
      activeQuestion: null,
      activeSelectorId: null,
      activeTargetId: null,
      stage2ElapsedMs: 0,
      eventLog: [
        ...state.eventLog,
        'Stage 2 complete with no contestant at Rung 12! Entering Stage 3: Simultaneous Sudden Death!',
      ],
    };
  }

  return {
    ...state,
    stateName: 'STAGE_2_NUMBER_SELECTION',
    stage2TurnIndex: nextIndex,
    activeTileNumber: null,
    activeQuestion: null,
    activeSelectorId: state.stage2TurnSequence[nextIndex],
    activeTargetId: null,
    stage2ElapsedMs: 0,
    lastOutcome: null,
  };
}

// ---------------------------------------------------------------------------
// STAGE 3: SIMULTANEOUS SUDDEN DEATH (NO BUZZER, NO SKIP, UNIVERSAL SPEED SCORING)
// ---------------------------------------------------------------------------

function loadNextStage3Question(
  state: EladaMatchState,
  tiebreakCandidateIds?: string[]
): EladaMatchState {
  if (state.winnerId) return state;

  const nextId = state.stage3QuestionQueue[0];
  if (!nextId || !state.questionLookup[nextId]) {
    return {
      ...state,
      insufficientInventoryError:
        'Validated fresh question pool exhausted during Stage 3 sudden death. Please expand category selection or add more questions.',
      eventLog: [
        ...state.eventLog,
        'Stage 3 paused: no fresh unused questions remain in the selected pool.',
      ],
    };
  }

  const question = state.questionLookup[nextId];
  const remainingQueue = state.stage3QuestionQueue.slice(1);
  const nextQNum = state.stage3.questionIndex + 1;
  const isTiebreaker = Boolean(tiebreakCandidateIds && tiebreakCandidateIds.length >= 2);
  const eligibleContestantIds = isTiebreaker
    ? [...tiebreakCandidateIds!]
    : state.contestants.map((c) => c.id);

  const updatedContestants = isTiebreaker
    ? state.contestants.map((c) =>
        eligibleContestantIds.includes(c.id)
          ? { ...c, stage3TiebreaksPlayed: c.stage3TiebreaksPlayed + 1 }
          : c
      )
    : state.contestants;

  return {
    ...state,
    stateName: isTiebreaker ? 'STAGE_3_TIEBREAK_ACTIVE' : 'STAGE_3_QUESTION_ACTIVE',
    currentStage: 3,
    contestants: updatedContestants,
    stage3QuestionQueue: remainingQueue,
    activeTileNumber: null,
    activeQuestion: question,
    activeSelectorId: null,
    activeTargetId: null,
    exposedQuestionIds: recordExposed(state.exposedQuestionIds, question.id),
    lastOutcome: null,
    stage3: {
      questionIndex: nextQNum,
      elapsedMs: 0,
      responseDeadlineMs: state.config.responseDeadlineSeconds * 1000,
      eligibleContestantIds,
      isTiebreaker,
      tiebreakRound: isTiebreaker ? state.stage3.tiebreakRound + 1 : 0,
      pendingTiebreakContestantIds: [],
      submissionsById: {},
      speedRankings: [],
      answerRevealed: false,
      evaluated: false,
    },
    eventLog: [
      ...state.eventLog,
      isTiebreaker
        ? `Stage 3 Sudden-Death Tie-Breaker #${state.stage3.tiebreakRound + 1}: Simultaneous question live for ${eligibleContestantIds.length} tied top-of-ladder contenders!`
        : `Stage 3 Sudden Death Q${nextQNum}: Simultaneous question live for all ${eligibleContestantIds.length} contestants!`,
    ],
  };
}

export function beginEladaStage3(state: EladaMatchState): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_2_COMPLETE') {
    return state;
  }
  return loadNextStage3Question({
    ...state,
    stateName: 'STAGE_3_QUESTION_REVEAL',
    currentStage: 3,
  });
}

function resolveStage3SimultaneousRound(state: EladaMatchState): EladaMatchState {
  if (
    state.winnerId ||
    state.stage3.evaluated ||
    !state.activeQuestion ||
    (state.stateName !== 'STAGE_3_QUESTION_ACTIVE' &&
      state.stateName !== 'STAGE_3_TIEBREAK_ACTIVE')
  ) {
    return state;
  }

  const question = state.activeQuestion;
  const maxRungs = state.config.maxRungs;
  const eligibleSet = new Set(state.stage3.eligibleContestantIds);
  const nextSubmissions: Record<string, EladaStage3Submission> = {
    ...state.stage3.submissionsById,
  };
  const movements: EladaMovementRecord[] = [];
  const topCandidates: Array<{ contestantId: string; displayName: string; elapsedMs: number }> = [];

  const updatedContestants = state.contestants.map((c) => {
    if (!eligibleSet.has(c.id)) return c;

    const sub = nextSubmissions[c.id];
    const timedOut = !sub || sub.selectedOptionIndex === null;
    const elapsedMs = sub ? sub.elapsedMs : state.stage3.responseDeadlineMs;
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

    const fromRung = c.rung;
    const toRung =
      outcome === 'correct'
        ? clampRung(fromRung + 1, maxRungs)
        : outcome === 'incorrect'
          ? clampRung(fromRung - 1, maxRungs)
          : fromRung;
    const delta = toRung - fromRung;
    const label =
      outcome === 'correct'
        ? state.stage3.isTiebreaker
          ? `TIEBREAK CORRECT (${breakdown.feedbackLabel})`
          : `CLIMBED 1 RUNG (${breakdown.feedbackLabel})`
        : outcome === 'incorrect'
          ? fromRung === 0
            ? `STAYED AT BASE (${breakdown.feedbackLabel})`
            : `FELL 1 RUNG (${breakdown.feedbackLabel})`
          : 'NO RESPONSE (0 — NO RESPONSE)';

    movements.push({
      contestantId: c.id,
      contestantName: c.displayName,
      fromRung,
      toRung,
      delta,
      pointsDelta: breakdown.totalEarned,
      elapsedMs: timedOut ? null : elapsedMs,
      feedbackLabel: breakdown.feedbackLabel,
      label,
    });

    // Briefcase candidacy:
    // - Regular Stage 3: any contestant reaching Rung 12 with a correct answer on this question
    // - Tie-breaker: any tied top-of-ladder contender who answers correctly on this tiebreak question
    if (outcome === 'correct' && (toRung >= maxRungs || state.stage3.isTiebreaker)) {
      topCandidates.push({
        contestantId: c.id,
        displayName: c.displayName,
        elapsedMs,
      });
    }

    return {
      ...c,
      score: newScore,
      lastPointsDelta: breakdown.totalEarned,
      lastResponseMs: timedOut ? null : elapsedMs,
      lastFeedbackLabel: breakdown.feedbackLabel,
      streak: breakdown.newStreak,
      bestStreak: Math.max(c.bestStreak, breakdown.newStreak),
      perfectSpeedCount:
        c.perfectSpeedCount + (breakdown.isPerfectSpeed ? 1 : 0),
      fastestCorrectMs:
        outcome === 'correct'
          ? c.fastestCorrectMs === null
            ? elapsedMs
            : Math.min(c.fastestCorrectMs, elapsedMs)
          : c.fastestCorrectMs,
      totalResponseMs: timedOut ? c.totalResponseMs : c.totalResponseMs + elapsedMs,
      answeredCount: timedOut ? c.answeredCount : c.answeredCount + 1,
      previousRung: fromRung,
      rung: toRung,
      lastMoveDirection:
        delta > 0
          ? ('climbed' as const)
          : delta < 0
            ? ('fell' as const)
            : ('stayed' as const),
      lastMoveLabel: label,
      stage3Correct: c.stage3Correct + (outcome === 'correct' ? 1 : 0),
      stage3Wrong: c.stage3Wrong + (outcome === 'incorrect' ? 1 : 0),
      stage3Timeout: c.stage3Timeout + (outcome === 'timeout' ? 1 : 0),
      totalClimbs: c.totalClimbs + (delta > 0 ? 1 : 0),
      totalFalls: c.totalFalls + (delta < 0 ? 1 : 0),
    };
  });

  const speedRankings = buildRelativeSpeedRankings(
    updatedContestants
      .filter((c) => eligibleSet.has(c.id))
      .map((c) => {
        const sub = nextSubmissions[c.id];
        return {
          contestantId: c.id,
          displayName: c.displayName,
          isHuman: Boolean(c.isPrimaryHuman),
          outcome: sub?.outcome ?? 'timeout',
          elapsedMs: sub?.outcome === 'timeout' ? null : (sub?.elapsedMs ?? null),
          pointsDelta: sub?.pointsDelta ?? 0,
        };
      })
  );

  // Determine if briefcase was claimed or if an exact-timestamp tie requires a simultaneous tie-breaker
  let winnerId: string | null = null;
  let winnerReason: string | undefined;
  let pendingTiebreakIds: string[] = [];

  if (topCandidates.length === 1) {
    winnerId = topCandidates[0].contestantId;
    winnerReason = `${topCandidates[0].displayName} reached Rung ${maxRungs} in ${(topCandidates[0].elapsedMs / 1000).toFixed(2)}s and claims the TRC Briefcase!`;
  } else if (topCandidates.length >= 2) {
    const sortedTop = [...topCandidates].sort((a, b) => a.elapsedMs - b.elapsedMs);
    const fastest = sortedTop[0];
    const tiedWithinPrecision = sortedTop.filter(
      (cand) => cand.elapsedMs - fastest.elapsedMs <= state.config.tiePrecisionMs
    );

    if (tiedWithinPrecision.length === 1) {
      winnerId = fastest.contestantId;
      winnerReason = `Multiple contestants reached Rung ${maxRungs} — ${fastest.displayName} wins the TRC Briefcase with the fastest accepted correct answer (${(fastest.elapsedMs / 1000).toFixed(2)}s)!`;
    } else {
      pendingTiebreakIds = tiedWithinPrecision.map((c) => c.contestantId);
    }
  } else if (state.stage3.isTiebreaker) {
    // Nobody answered correctly during the tie-breaker -> keep the same tied contenders in a fresh tie-breaker
    pendingTiebreakIds = [...state.stage3.eligibleContestantIds];
  }

  // Ensure winner sits visibly at rung 12
  const finalContestantsBase = winnerId
    ? updatedContestants.map((c) =>
        c.id === winnerId ? { ...c, rung: maxRungs } : c
      )
    : updatedContestants;

  const rankedContestants = applyRanksToContestants(
    finalContestantsBase,
    winnerId,
    maxRungs
  );

  const primaryActor =
    (winnerId ? rankedContestants.find((c) => c.id === winnerId) : null) ??
    rankedContestants.find((c) => c.isPrimaryHuman) ??
    rankedContestants[0];
  const primarySub = nextSubmissions[primaryActor.id];

  const outcome: EladaActionOutcome = {
    stage: 3,
    questionId: question.id,
    prompt: question.prompt,
    correctIndex: question.correctIndex,
    correctOptionText: question.options[question.correctIndex],
    explanation: question.explanation,
    selectedOptionIndex: primarySub?.selectedOptionIndex ?? null,
    actorId: primaryActor.id,
    actorName: primaryActor.displayName,
    outcomeType:
      pendingTiebreakIds.length >= 2
        ? 'tiebreak-required'
        : 'simultaneous-resolved',
    movements,
    speedRankings,
    tiedTopContestantIds:
      pendingTiebreakIds.length >= 2 ? pendingTiebreakIds : undefined,
    claimedBriefcase: Boolean(winnerId),
    winnerReason,
  };

  if (winnerId) {
    return {
      ...state,
      stateName: 'BRIEFCASE_CLAIMED',
      contestants: rankedContestants,
      lastOutcome: outcome,
      winnerId,
      winningStage: 3,
      briefcaseClaimedAtTurn: state.totalActionsProcessed + 1,
      stage3: {
        ...state.stage3,
        submissionsById: nextSubmissions,
        speedRankings,
        pendingTiebreakContestantIds: [],
        answerRevealed: true,
        evaluated: true,
      },
      totalActionsProcessed: state.totalActionsProcessed + 1,
      eventLog: [
        ...state.eventLog,
        `BRIEFCASE CLAIMED! ${winnerReason}`,
      ],
    };
  }

  return {
    ...state,
    stateName: 'STAGE_3_ANSWER_EVALUATION',
    contestants: rankedContestants,
    lastOutcome: outcome,
    stage3: {
      ...state.stage3,
      submissionsById: nextSubmissions,
      speedRankings,
      pendingTiebreakContestantIds: pendingTiebreakIds,
      answerRevealed: true,
      evaluated: true,
    },
    totalActionsProcessed: state.totalActionsProcessed + 1,
    eventLog: [
      ...state.eventLog,
      pendingTiebreakIds.length >= 2
        ? `Stage 3 Q${state.stage3.questionIndex}: Exact timestamp tie at Rung ${maxRungs}! Launching simultaneous tie-break question for ${pendingTiebreakIds.length} contenders.`
        : `Stage 3 Q${state.stage3.questionIndex}: All simultaneous answers scored. Next fresh question ready.`,
    ],
  };
}

/**
 * Records an independent simultaneous answer for a Stage 3 contestant (NO buzzer, NO Skip).
 * Conceals correctness and other players' selections until all eligible contestants submit or deadline expires.
 */
export function submitStage3Answer(
  state: EladaMatchState,
  contestantId: string,
  selectedOptionIndex: number,
  elapsedMsOverride?: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stage3.evaluated ||
    !state.activeQuestion ||
    (state.stateName !== 'STAGE_3_QUESTION_ACTIVE' &&
      state.stateName !== 'STAGE_3_TIEBREAK_ACTIVE')
  ) {
    return state;
  }

  if (!state.stage3.eligibleContestantIds.includes(contestantId)) {
    return state;
  }

  // Already locked -> reject duplicate submission
  if (state.stage3.submissionsById[contestantId]) {
    return state;
  }

  if (!Number.isInteger(selectedOptionIndex) || selectedOptionIndex < 0 || selectedOptionIndex > 3) {
    return state;
  }

  const elapsedMs = Math.max(
    0,
    Math.round(elapsedMsOverride ?? state.stage3.elapsedMs)
  );

  // Reject submissions strictly beyond configured deadline
  if (elapsedMs > state.stage3.responseDeadlineMs) {
    return state;
  }

  const nextSubmissions: Record<string, EladaStage3Submission> = {
    ...state.stage3.submissionsById,
    [contestantId]: {
      contestantId,
      selectedOptionIndex,
      elapsedMs,
    },
  };

  const nextState: EladaMatchState = {
    ...state,
    stage3: {
      ...state.stage3,
      submissionsById: nextSubmissions,
    },
    totalActionsProcessed: state.totalActionsProcessed + 1,
  };

  const allEligibleSubmitted = state.stage3.eligibleContestantIds.every((id) =>
    Boolean(nextSubmissions[id])
  );

  if (allEligibleSubmitted) {
    return resolveStage3SimultaneousRound(nextState);
  }

  return nextState;
}

export function tickEladaStage3Timer(
  state: EladaMatchState,
  deltaMs: number
): EladaMatchState {
  if (
    state.winnerId ||
    state.stage3.evaluated ||
    (state.stateName !== 'STAGE_3_QUESTION_ACTIVE' &&
      state.stateName !== 'STAGE_3_TIEBREAK_ACTIVE')
  ) {
    return state;
  }

  const safeDelta = Math.max(0, deltaMs);
  const nextElapsed = Math.min(
    state.stage3.responseDeadlineMs,
    state.stage3.elapsedMs + safeDelta
  );

  const progressed: EladaMatchState = {
    ...state,
    stage3: {
      ...state.stage3,
      elapsedMs: nextElapsed,
    },
  };

  if (nextElapsed >= state.stage3.responseDeadlineMs) {
    return resolveStage3SimultaneousRound(progressed);
  }

  return progressed;
}

export function advanceAfterStage3Evaluation(state: EladaMatchState): EladaMatchState {
  if (state.winnerId || state.stateName !== 'STAGE_3_ANSWER_EVALUATION') {
    return state;
  }
  const tiebreakIds =
    state.stage3.pendingTiebreakContestantIds.length >= 2
      ? state.stage3.pendingTiebreakContestantIds
      : undefined;
  return loadNextStage3Question(state, tiebreakIds);
}

export function proceedToEladaResults(state: EladaMatchState): EladaMatchState {
  if (state.stateName !== 'BRIEFCASE_CLAIMED' || !state.winnerId) {
    return state;
  }
  return {
    ...state,
    stateName: 'RESULTS',
  };
}

export function buildEladaMatchResult(state: EladaMatchState): EladaMatchResult | null {
  if (!state.winnerId || !state.winningStage) return null;
  const standings = computeEladaStandings(
    state.contestants,
    state.winnerId,
    state.config.maxRungs
  );
  const winner = standings.find((s) => s.contestantId === state.winnerId);
  return {
    matchId: state.config.matchId,
    winnerId: state.winnerId,
    winnerName: winner?.displayName ?? 'Champion',
    winningStage: state.winningStage,
    officialHostId: state.config.officialHostId,
    standings,
    exposedQuestionIds: [...state.exposedQuestionIds],
    isDevelopmentSimulation: state.config.isDevelopmentSimulation,
  };
}
