import { deriveDeterministicInt } from "@/lib/games/rng";
import type { ChaseCanonicalOption, ChaseQuestionItem } from "@/lib/games/chase-question-seed";

export type ChaseMode =
  | "chase_2p"
  | "chase_3p"
  | "chase_4p"
  | "chase_solo_practice";

export type ChaseStageScoringPolicy = "reset_per_stage" | "cumulative";

export interface ChaseScoringConfig {
  normalCorrectPoints: number;
  chaseMatchMultiplier: number;
  chaseSuccessPoints: number;
  hotSeatCapturePenalty: number;
  hotSeatMisdirectionBonus: number;
}

export const DEFAULT_CHASE_SCORING: ChaseScoringConfig = {
  normalCorrectPoints: 2,
  chaseMatchMultiplier: 3,
  chaseSuccessPoints: 6,
  hotSeatCapturePenalty: -2,
  hotSeatMisdirectionBonus: 1,
};

export interface ChaseRulesConfig {
  questionsPerPlayerPerStage: number;
  hotSeatTimerMs: number;
  chaserTimerMs: number;
  revealHoldMs: number;
  stageScoringPolicy: ChaseStageScoringPolicy;
  scoring: ChaseScoringConfig;
}

export const DEFAULT_CHASE_RULES: ChaseRulesConfig = {
  questionsPerPlayerPerStage: 7,
  hotSeatTimerMs: 20_000,
  chaserTimerMs: 20_000,
  revealHoldMs: 5_000,
  stageScoringPolicy: "reset_per_stage",
  scoring: DEFAULT_CHASE_SCORING,
};

export interface ScoreChaseQuestionInput {
  correctOptionId: string;
  hotSeatUserId: string;
  /** null if the hot-seat participant timed out without choosing an answer. */
  hotSeatOptionId: string | null;
  chaserSubmissions: Readonly<Record<string, string | null>>;
  scoring?: ChaseScoringConfig;
}

export interface ScoreChaseQuestionResult {
  deltasByUserId: Record<string, number>;
  hotSeatTimedOut: boolean;
  hotSeatWasCorrect: boolean;
  captured: boolean;
  caughtByUserIds: string[];
  misdirectionTriggered: boolean;
  misdirectedOptionIds: string[];
  correctChaserUserIds: string[];
}

/**
 * Definitive server-authoritative CHASE scoring engine implementing Rules A–E and timeout safety.
 * Compares canonical option IDs only — never displayed text.
 */
export function scoreChaseQuestion(
  input: ScoreChaseQuestionInput,
): ScoreChaseQuestionResult {
  const scoring = input.scoring ?? DEFAULT_CHASE_SCORING;
  const chaseSuccessPoints =
    scoring.normalCorrectPoints * scoring.chaseMatchMultiplier;

  const deltasByUserId: Record<string, number> = {
    [input.hotSeatUserId]: 0,
  };
  const caughtByUserIds: string[] = [];
  const correctChaserUserIds: string[] = [];

  const chaserEntries = Object.entries(input.chaserSubmissions).filter(
    ([uid]) => uid !== input.hotSeatUserId,
  );
  for (const [uid] of chaserEntries) {
    deltasByUserId[uid] = 0;
  }

  // Timeout rule: hot-seat timeout / no-answer NEVER counts as a chosen wrong answer to capture or misdirect.
  if (input.hotSeatOptionId === null) {
    for (const [uid, optionId] of chaserEntries) {
      if (optionId !== null && optionId === input.correctOptionId) {
        deltasByUserId[uid] = scoring.normalCorrectPoints;
        correctChaserUserIds.push(uid);
      }
    }
    return {
      deltasByUserId,
      hotSeatTimedOut: true,
      hotSeatWasCorrect: false,
      captured: false,
      caughtByUserIds,
      misdirectionTriggered: false,
      misdirectedOptionIds: [],
      correctChaserUserIds,
    };
  }

  // Rule A: Hot-seat participant answers correctly -> +2 to hot-seat and +2 to each correct chaser. No capture.
  if (input.hotSeatOptionId === input.correctOptionId) {
    deltasByUserId[input.hotSeatUserId] = scoring.normalCorrectPoints;
    for (const [uid, optionId] of chaserEntries) {
      if (optionId !== null && optionId === input.correctOptionId) {
        deltasByUserId[uid] = scoring.normalCorrectPoints;
        correctChaserUserIds.push(uid);
      }
    }
    return {
      deltasByUserId,
      hotSeatTimedOut: false,
      hotSeatWasCorrect: true,
      captured: false,
      caughtByUserIds,
      misdirectionTriggered: false,
      misdirectedOptionIds: [],
      correctChaserUserIds,
    };
  }

  // Rules B, C, D, E: Hot-seat participant answered incorrectly (canonical ID !== correctOptionId).
  const wrongOptionCounts = new Map<string, number>();

  for (const [uid, optionId] of chaserEntries) {
    if (optionId === null) continue;
    if (optionId === input.hotSeatOptionId) {
      // Rule B: Successful Chase capture (+6 each catcher)
      deltasByUserId[uid] = chaseSuccessPoints;
      caughtByUserIds.push(uid);
    } else if (optionId === input.correctOptionId) {
      // Ordinary correct answer (+2)
      deltasByUserId[uid] = scoring.normalCorrectPoints;
      correctChaserUserIds.push(uid);
    } else {
      // Alternative wrong answer (0 pts; eligible to count toward hot-seat misdirection group)
      wrongOptionCounts.set(optionId, (wrongOptionCounts.get(optionId) ?? 0) + 1);
    }
  }

  const captured = caughtByUserIds.length > 0;
  const misdirectedOptionIds: string[] = [];
  for (const [optId, count] of wrongOptionCounts.entries()) {
    if (count >= 2) {
      misdirectedOptionIds.push(optId);
    }
  }
  const misdirectionTriggered = misdirectedOptionIds.length > 0;

  // Capture penalty (-2) applied ONCE per question regardless of catcher count.
  // Misdirection bonus (+1) applied ONCE per question and coexists independently with capture (Rule E).
  deltasByUserId[input.hotSeatUserId] =
    (captured ? scoring.hotSeatCapturePenalty : 0) +
    (misdirectionTriggered ? scoring.hotSeatMisdirectionBonus : 0);

  return {
    deltasByUserId,
    hotSeatTimedOut: false,
    hotSeatWasCorrect: false,
    captured,
    caughtByUserIds,
    misdirectionTriggered,
    misdirectedOptionIds,
    correctChaserUserIds,
  };
}

export type ChasePhase =
  | "hot_seat_turn"
  | "chasers_turn"
  | "question_revealed"
  | "completed";

export interface ChaseTurnEntry {
  turnNumber: number;
  stageNumber: number;
  isSuddenDeath: boolean;
  suddenDeathCycle: number;
  hotSeatUserId: string;
  hotSeatQuestionNumber: number; // 1..7 in regular stage
  question: ChaseQuestionItem;
  shuffledOptions: ChaseCanonicalOption[];
  hotSeatOptionId: string | null;
  hotSeatSubmittedAtMs: number | null;
  chaserSubmissions: Record<string, string | null>;
  chaserSubmittedAtMs: Record<string, number>;
  openedAtMs: number;
  turnClosesAtMs: number;
  revealedAtMs: number | null;
  revealAutoAdvanceAtMs: number | null;
  scoringResult: ScoreChaseQuestionResult | null;
}

export interface ChaseStageRecord {
  stageNumber: number;
  stageLabel: string;
  participantIds: string[];
  stageScores: Record<string, number>;
  eliminatedUserId: string | null;
  hadSuddenDeath: boolean;
  suddenDeathCycles: number;
}

export interface ChaseMatchState {
  matchId: string;
  mode: ChaseMode;
  isRanked: boolean;
  isPractice?: boolean;
  seed: string;
  rules: ChaseRulesConfig;
  participantIds: string[];
  activePlayerIds: string[];
  eliminatedUserIds: string[];
  forfeitedUserIds: string[];
  stageNumber: number;
  totalPlannedStages: number;
  stageScores: Record<string, number>;
  cumulativeScores: Record<string, number>;
  hotSeatTurnsCompletedInStage: Record<string, number>;
  isSuddenDeath: boolean;
  suddenDeathMode: "elimination" | "final" | null;
  suddenDeathParticipantIds: string[];
  suddenDeathCycle: number;
  suddenDeathCycleIndex: number;
  turnQueueInStage: string[];
  questionPool: ChaseQuestionItem[];
  nextQuestionCursor: number;
  currentTurn: ChaseTurnEntry | null;
  lastReveal: ChaseTurnEntry | null;
  stageHistory: ChaseStageRecord[];
  phase: ChasePhase;
  winnerId: string | null;
  turnCounter: number;
}

function shuffleOptionsDeterministic(
  options: ReadonlyArray<ChaseCanonicalOption>,
  seed: string,
): ChaseCanonicalOption[] {
  const arr = [...options];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = deriveDeterministicInt(seed, "chase_opt_shuffle", i, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function shuffleQuestionsDeterministic(
  bank: ReadonlyArray<ChaseQuestionItem>,
  seed: string,
): ChaseQuestionItem[] {
  const weighted = bank.map((q, idx) => ({
    q,
    rank: deriveDeterministicInt(seed, `chase_q:${q.id}`, idx, 1_000_000_000),
  }));
  weighted.sort((a, b) => a.rank - b.rank || a.q.id.localeCompare(b.q.id));
  return weighted.map((item) => item.q);
}

function buildRegularTurnQueue(
  activePlayerIds: ReadonlyArray<string>,
  questionsPerPlayer: number,
): string[] {
  const queue: string[] = [];
  for (let roundIdx = 0; roundIdx < questionsPerPlayer; roundIdx += 1) {
    for (const uid of activePlayerIds) {
      queue.push(uid);
    }
  }
  return queue;
}

function openNextTurn(
  state: ChaseMatchState,
  nowMs: number,
): ChaseMatchState {
  if (state.turnQueueInStage.length === 0) {
    throw new Error("No hot-seat turns queued in current Chase stage");
  }

  const [hotSeatUserId, ...remainingQueue] = state.turnQueueInStage;
  const qIndex = state.nextQuestionCursor;
  const question = state.questionPool[qIndex];
  if (!question) {
    throw new Error("Insufficient non-repeating questions in Chase pool for this turn");
  }

  const turnNumber = state.turnCounter + 1;
  const nextCompleted = (state.hotSeatTurnsCompletedInStage[hotSeatUserId] ?? 0) + 1;
  const shuffledOptions = shuffleOptionsDeterministic(
    question.options,
    `${state.seed}:${state.matchId}:t${turnNumber}`,
  );

  const chaserSubmissions: Record<string, string | null> = {};
  const chaserSubmittedAtMs: Record<string, number> = {};

  const turn: ChaseTurnEntry = {
    turnNumber,
    stageNumber: state.stageNumber,
    isSuddenDeath: state.isSuddenDeath,
    suddenDeathCycle: state.suddenDeathCycle,
    hotSeatUserId,
    hotSeatQuestionNumber: nextCompleted,
    question,
    shuffledOptions,
    hotSeatOptionId: null,
    hotSeatSubmittedAtMs: null,
    chaserSubmissions,
    chaserSubmittedAtMs,
    openedAtMs: nowMs,
    turnClosesAtMs: nowMs + state.rules.hotSeatTimerMs,
    revealedAtMs: null,
    revealAutoAdvanceAtMs: null,
    scoringResult: null,
  };

  return {
    ...state,
    turnQueueInStage: remainingQueue,
    nextQuestionCursor: qIndex + 1,
    turnCounter: turnNumber,
    currentTurn: turn,
    phase: "hot_seat_turn",
    hotSeatTurnsCompletedInStage: {
      ...state.hotSeatTurnsCompletedInStage,
      [hotSeatUserId]: nextCompleted,
    },
  };
}

export function createChaseMatch(input: {
  matchId: string;
  mode: ChaseMode;
  participantIds: ReadonlyArray<string>;
  bank: ReadonlyArray<ChaseQuestionItem>;
  seed: string;
  nowMs: number;
  rules?: Partial<ChaseRulesConfig>;
  isRanked?: boolean;
}): ChaseMatchState {
  const uniquePlayers = Array.from(new Set(input.participantIds.map((id) => id.trim()).filter(Boolean)));
  const expectedCount =
    input.mode === "chase_4p"
      ? 4
      : input.mode === "chase_3p"
        ? 3
        : input.mode === "chase_2p"
          ? 2
          : 1;

  if (uniquePlayers.length !== expectedCount) {
    throw new Error(`Mode ${input.mode} requires exactly ${expectedCount} real participants`);
  }

  const rules: ChaseRulesConfig = {
    questionsPerPlayerPerStage:
      input.rules?.questionsPerPlayerPerStage ?? DEFAULT_CHASE_RULES.questionsPerPlayerPerStage,
    hotSeatTimerMs: input.rules?.hotSeatTimerMs ?? DEFAULT_CHASE_RULES.hotSeatTimerMs,
    chaserTimerMs: input.rules?.chaserTimerMs ?? DEFAULT_CHASE_RULES.chaserTimerMs,
    revealHoldMs: input.rules?.revealHoldMs ?? DEFAULT_CHASE_RULES.revealHoldMs,
    stageScoringPolicy:
      input.rules?.stageScoringPolicy ?? DEFAULT_CHASE_RULES.stageScoringPolicy,
    scoring: input.rules?.scoring ?? DEFAULT_CHASE_RULES.scoring,
  };

  const totalPlannedStages =
    input.mode === "chase_4p" ? 3 : input.mode === "chase_3p" ? 2 : 1;

  const questionPool = shuffleQuestionsDeterministic(
    input.bank,
    `${input.seed}:${input.matchId}`,
  );
  const minQuestionsNeeded =
    expectedCount === 1
      ? rules.questionsPerPlayerPerStage
      : expectedCount === 2
        ? 2 * rules.questionsPerPlayerPerStage
        : expectedCount === 3
          ? (3 + 2) * rules.questionsPerPlayerPerStage
          : (4 + 3 + 2) * rules.questionsPerPlayerPerStage;

  if (questionPool.length < minQuestionsNeeded) {
    throw new Error(
      `Chase match requires at least ${minQuestionsNeeded} unique questions; received ${questionPool.length}`,
    );
  }

  const stageScores: Record<string, number> = {};
  const cumulativeScores: Record<string, number> = {};
  const hotSeatTurnsCompletedInStage: Record<string, number> = {};
  for (const uid of uniquePlayers) {
    stageScores[uid] = 0;
    cumulativeScores[uid] = 0;
    hotSeatTurnsCompletedInStage[uid] = 0;
  }

  const isRanked =
    input.mode === "chase_solo_practice" ? false : (input.isRanked ?? true);
  const isPractice = input.mode === "chase_solo_practice" || !isRanked;

  const base: ChaseMatchState = {
    matchId: input.matchId,
    mode: input.mode,
    isRanked,
    isPractice,
    seed: input.seed,
    rules,
    participantIds: uniquePlayers,
    activePlayerIds: [...uniquePlayers],
    eliminatedUserIds: [],
    forfeitedUserIds: [],
    stageNumber: 1,
    totalPlannedStages,
    stageScores,
    cumulativeScores,
    hotSeatTurnsCompletedInStage,
    isSuddenDeath: false,
    suddenDeathMode: null,
    suddenDeathParticipantIds: [],
    suddenDeathCycle: 0,
    suddenDeathCycleIndex: 0,
    turnQueueInStage: buildRegularTurnQueue(
      uniquePlayers,
      rules.questionsPerPlayerPerStage,
    ),
    questionPool,
    nextQuestionCursor: 0,
    currentTurn: null,
    lastReveal: null,
    stageHistory: [],
    phase: "hot_seat_turn",
    winnerId: null,
    turnCounter: 0,
  };

  return openNextTurn(base, input.nowMs);
}

function finalizeTurnReveal(
  state: ChaseMatchState,
  turn: ChaseTurnEntry,
  nowMs: number,
): ChaseMatchState {
  const chaserIds = state.activePlayerIds.filter((id) => id !== turn.hotSeatUserId);
  const fullChaserSubmissions: Record<string, string | null> = {};
  for (const cid of chaserIds) {
    fullChaserSubmissions[cid] =
      Object.prototype.hasOwnProperty.call(turn.chaserSubmissions, cid)
        ? turn.chaserSubmissions[cid]
        : null;
  }

  const scoringResult = scoreChaseQuestion({
    correctOptionId: turn.question.correctOptionId,
    hotSeatUserId: turn.hotSeatUserId,
    hotSeatOptionId: turn.hotSeatOptionId,
    chaserSubmissions: fullChaserSubmissions,
    scoring: state.rules.scoring,
  });

  const nextStageScores = { ...state.stageScores };
  const nextCumulativeScores = { ...state.cumulativeScores };
  for (const [uid, delta] of Object.entries(scoringResult.deltasByUserId)) {
    nextStageScores[uid] = (nextStageScores[uid] ?? 0) + delta;
    nextCumulativeScores[uid] = (nextCumulativeScores[uid] ?? 0) + delta;
  }

  const revealedTurn: ChaseTurnEntry = {
    ...turn,
    chaserSubmissions: fullChaserSubmissions,
    revealedAtMs: nowMs,
    revealAutoAdvanceAtMs: nowMs + state.rules.revealHoldMs,
    scoringResult,
  };

  return {
    ...state,
    stageScores: nextStageScores,
    cumulativeScores: nextCumulativeScores,
    currentTurn: revealedTurn,
    lastReveal: revealedTurn,
    phase: "question_revealed",
  };
}

export function submitHotSeatAnswer(input: {
  state: ChaseMatchState;
  userId: string;
  optionId: string;
  nowMs: number;
}): ChaseMatchState {
  const { state, userId, optionId, nowMs } = input;
  if (state.phase !== "hot_seat_turn" || !state.currentTurn) {
    throw new Error("Not accepting hot-seat submission right now");
  }
  if (state.currentTurn.hotSeatUserId !== userId) {
    throw new Error("Only the active hot-seat player can submit first");
  }
  if (!state.currentTurn.question.options.some((o) => o.id === optionId)) {
    throw new Error("Invalid canonical option ID");
  }

  const updatedTurn: ChaseTurnEntry = {
    ...state.currentTurn,
    hotSeatOptionId: optionId,
    hotSeatSubmittedAtMs: nowMs,
    turnClosesAtMs: nowMs + state.rules.chaserTimerMs,
  };

  // Solo practice has no chasers — immediately reveal and score
  const chaserCount = state.activePlayerIds.filter((id) => id !== userId).length;
  if (chaserCount === 0) {
    return finalizeTurnReveal(state, updatedTurn, nowMs);
  }

  return {
    ...state,
    currentTurn: updatedTurn,
    phase: "chasers_turn",
  };
}

export function submitChaserPrediction(input: {
  state: ChaseMatchState;
  userId: string;
  optionId: string;
  nowMs: number;
}): ChaseMatchState {
  const { state, userId, optionId, nowMs } = input;
  if (state.phase !== "chasers_turn" || !state.currentTurn) {
    throw new Error("Not accepting chaser predictions right now");
  }
  if (!state.activePlayerIds.includes(userId)) {
    throw new Error("Only active non-eliminated players can submit predictions");
  }
  if (state.currentTurn.hotSeatUserId === userId) {
    throw new Error("Hot-seat player cannot submit a chaser prediction");
  }
  if (Object.prototype.hasOwnProperty.call(state.currentTurn.chaserSubmissions, userId)) {
    throw new Error("Chaser prediction already locked for this question");
  }
  if (!state.currentTurn.question.options.some((o) => o.id === optionId)) {
    throw new Error("Invalid canonical option ID");
  }

  const nextSubmissions = {
    ...state.currentTurn.chaserSubmissions,
    [userId]: optionId,
  };
  const nextTimestamps = {
    ...state.currentTurn.chaserSubmittedAtMs,
    [userId]: nowMs,
  };
  const updatedTurn: ChaseTurnEntry = {
    ...state.currentTurn,
    chaserSubmissions: nextSubmissions,
    chaserSubmittedAtMs: nextTimestamps,
  };

  const requiredChasers = state.activePlayerIds.filter(
    (id) => id !== updatedTurn.hotSeatUserId,
  );
  const allSubmitted = requiredChasers.every((cid) =>
    Object.prototype.hasOwnProperty.call(nextSubmissions, cid),
  );

  if (allSubmitted) {
    return finalizeTurnReveal(state, updatedTurn, nowMs);
  }

  return {
    ...state,
    currentTurn: updatedTurn,
  };
}

function stageTitle(activeCount: number): string {
  if (activeCount <= 2) return "Final";
  return `Stage (${activeCount} Players)`;
}

function advanceStageOrSuddenDeath(
  state: ChaseMatchState,
  nowMs: number,
): ChaseMatchState {
  // If there are still queued turns in the current stage or sudden death cycle, open next turn
  if (state.turnQueueInStage.length > 0) {
    return openNextTurn(state, nowMs);
  }

  // Solo practice completes cleanly after its 7 questions
  if (state.mode === "chase_solo_practice" || state.activePlayerIds.length <= 1) {
    const winnerId = state.activePlayerIds[0] ?? null;
    const summary: ChaseStageRecord = {
      stageNumber: state.stageNumber,
      stageLabel: "Solo Practice",
      participantIds: [...state.activePlayerIds],
      stageScores: { ...state.stageScores },
      eliminatedUserId: null,
      hadSuddenDeath: false,
      suddenDeathCycles: 0,
    };
    return {
      ...state,
      currentTurn: null,
      stageHistory: [...state.stageHistory, summary],
      phase: "completed",
      winnerId,
    };
  }

  // Stage / Sudden-death cycle finished -> evaluate elimination or final winner!
  const contenders = state.isSuddenDeath
    ? state.suddenDeathParticipantIds.filter((id) => state.activePlayerIds.includes(id))
    : state.activePlayerIds;

  // Final (2 active players)
  if (state.activePlayerIds.length === 2) {
    const [p1, p2] = state.activePlayerIds;
    const s1 = state.stageScores[p1] ?? 0;
    const s2 = state.stageScores[p2] ?? 0;

    if (s1 === s2) {
      // Symmetric Sudden Death cycle: both finalists get 1 equal hot-seat turn
      const nextCycle = state.suddenDeathCycle + 1;
      const withSuddenDeath: ChaseMatchState = {
        ...state,
        isSuddenDeath: true,
        suddenDeathMode: "final",
        suddenDeathParticipantIds: [p1, p2],
        suddenDeathCycle: nextCycle,
        turnQueueInStage: [p1, p2],
      };
      return openNextTurn(withSuddenDeath, nowMs);
    }

    const winnerId = s1 > s2 ? p1 : p2;
    const runnerUpId = winnerId === p1 ? p2 : p1;
    const summary: ChaseStageRecord = {
      stageNumber: state.stageNumber,
      stageLabel: "Final",
      participantIds: [p1, p2],
      stageScores: { [p1]: s1, [p2]: s2 },
      eliminatedUserId: runnerUpId,
      hadSuddenDeath: state.isSuddenDeath,
      suddenDeathCycles: state.suddenDeathCycle,
    };

    return {
      ...state,
      currentTurn: null,
      eliminatedUserIds: [...state.eliminatedUserIds, runnerUpId],
      stageHistory: [...state.stageHistory, summary],
      phase: "completed",
      winnerId,
    };
  }

  // Elimination Stage (3 or 4 active players -> eliminate lowest scorer)
  let minScore = Number.POSITIVE_INFINITY;
  for (const uid of contenders) {
    const val = state.stageScores[uid] ?? 0;
    if (val < minScore) minScore = val;
  }
  const lowestTied = contenders.filter(
    (uid) => (state.stageScores[uid] ?? 0) === minScore,
  );

  if (lowestTied.length > 1) {
    // Symmetric Sudden Death at elimination boundary: ONLY tied lowest players play 1 hot-seat turn each
    const nextCycle = state.suddenDeathCycle + 1;
    const withSuddenDeath: ChaseMatchState = {
      ...state,
      isSuddenDeath: true,
      suddenDeathMode: "elimination",
      suddenDeathParticipantIds: lowestTied,
      suddenDeathCycle: nextCycle,
      turnQueueInStage: [...lowestTied],
    };
    return openNextTurn(withSuddenDeath, nowMs);
  }

  const eliminatedId = lowestTied[0];
  const survivors = state.activePlayerIds.filter((id) => id !== eliminatedId);
  const summary: ChaseStageRecord = {
    stageNumber: state.stageNumber,
    stageLabel: stageTitle(state.activePlayerIds.length),
    participantIds: [...state.activePlayerIds],
    stageScores: { ...state.stageScores },
    eliminatedUserId: eliminatedId,
    hadSuddenDeath: state.isSuddenDeath,
    suddenDeathCycles: state.suddenDeathCycle,
  };

  const nextStageNumber = state.stageNumber + 1;
  const nextStageScores: Record<string, number> = {};
  const nextHotSeatTurns: Record<string, number> = {};
  for (const uid of state.participantIds) {
    nextStageScores[uid] =
      state.rules.stageScoringPolicy === "reset_per_stage"
        ? 0
        : (state.cumulativeScores[uid] ?? 0);
    nextHotSeatTurns[uid] = 0;
  }

  const nextStageState: ChaseMatchState = {
    ...state,
    activePlayerIds: survivors,
    eliminatedUserIds: [...state.eliminatedUserIds, eliminatedId],
    stageNumber: nextStageNumber,
    stageScores: nextStageScores,
    hotSeatTurnsCompletedInStage: nextHotSeatTurns,
    isSuddenDeath: false,
    suddenDeathMode: null,
    suddenDeathParticipantIds: [],
    suddenDeathCycle: 0,
    turnQueueInStage: buildRegularTurnQueue(
      survivors,
      state.rules.questionsPerPlayerPerStage,
    ),
    stageHistory: [...state.stageHistory, summary],
  };

  return openNextTurn(nextStageState, nowMs);
}

export function advanceChaseTurn(input: {
  state: ChaseMatchState;
  nowMs: number;
}): ChaseMatchState {
  if (input.state.phase === "completed") return input.state;
  if (input.state.phase !== "question_revealed") {
    throw new Error("Current Chase question must be revealed before advancing");
  }
  return advanceStageOrSuddenDeath(input.state, input.nowMs);
}

export function forceChaseTimeout(input: {
  state: ChaseMatchState;
  nowMs: number;
}): ChaseMatchState {
  const { state, nowMs } = input;
  if (state.phase === "completed") return state;

  if (state.phase === "question_revealed" && state.currentTurn) {
    const due = state.currentTurn.revealAutoAdvanceAtMs ?? state.currentTurn.revealedAtMs ?? 0;
    if (nowMs < due) return state;
    return advanceStageOrSuddenDeath(state, nowMs);
  }

  if (!state.currentTurn) return state;
  if (nowMs < state.currentTurn.turnClosesAtMs) {
    throw new Error("Chase turn timer has not expired yet");
  }

  if (state.phase === "hot_seat_turn") {
    const updatedTurn: ChaseTurnEntry = {
      ...state.currentTurn,
      hotSeatOptionId: null,
      hotSeatSubmittedAtMs: nowMs,
      turnClosesAtMs: nowMs + state.rules.chaserTimerMs,
    };
    const chasers = state.activePlayerIds.filter(
      (id) => id !== updatedTurn.hotSeatUserId,
    );
    if (chasers.length === 0) {
      return finalizeTurnReveal(state, updatedTurn, nowMs);
    }
    return {
      ...state,
      currentTurn: updatedTurn,
      phase: "chasers_turn",
    };
  }

  if (state.phase === "chasers_turn") {
    return finalizeTurnReveal(state, state.currentTurn, nowMs);
  }

  return state;
}

export function forfeitChasePlayer(input: {
  state: ChaseMatchState;
  userId: string;
  nowMs: number;
}): ChaseMatchState {
  const { state, userId, nowMs } = input;
  if (state.phase === "completed") return state;
  if (!state.activePlayerIds.includes(userId)) {
    throw new Error("Player is not active in this Chase match");
  }

  const remainingActive = state.activePlayerIds.filter((id) => id !== userId);
  const nextForfeited = Array.from(new Set([...state.forfeitedUserIds, userId]));
  const nextEliminated = Array.from(new Set([...state.eliminatedUserIds, userId]));
  const nextQueue = state.turnQueueInStage.filter((id) => id !== userId);
  const nextSudden = state.suddenDeathParticipantIds.filter((id) => id !== userId);

  if (remainingActive.length <= 1) {
    return {
      ...state,
      activePlayerIds: remainingActive,
      eliminatedUserIds: nextEliminated,
      forfeitedUserIds: nextForfeited,
      turnQueueInStage: [],
      currentTurn: null,
      phase: "completed",
      winnerId: remainingActive[0] ?? null,
    };
  }

  let updated: ChaseMatchState = {
    ...state,
    activePlayerIds: remainingActive,
    eliminatedUserIds: nextEliminated,
    forfeitedUserIds: nextForfeited,
    turnQueueInStage: nextQueue,
    suddenDeathParticipantIds: nextSudden,
  };

  if (updated.currentTurn) {
    if (updated.currentTurn.hotSeatUserId === userId && updated.phase !== "question_revealed") {
      // Hot-seat forfeited mid-turn -> close current question without penalty and move on
      updated = finalizeTurnReveal(updated, { ...updated.currentTurn, hotSeatOptionId: null }, nowMs);
      return advanceStageOrSuddenDeath(updated, nowMs);
    }
    if (updated.phase === "chasers_turn") {
      const requiredChasers = remainingActive.filter(
        (id) => id !== updated.currentTurn?.hotSeatUserId,
      );
      const allDone = requiredChasers.every((cid) =>
        Object.prototype.hasOwnProperty.call(
          updated.currentTurn!.chaserSubmissions,
          cid,
        ),
      );
      if (allDone) {
        updated = finalizeTurnReveal(updated, updated.currentTurn, nowMs);
      }
    }
  }

  return updated;
}

export interface ProjectedChaseView {
  matchId: string;
  mode: ChaseMode;
  isRanked: boolean;
  isPractice?: boolean;
  phase: ChasePhase;
  stageNumber: number;
  totalPlannedStages: number;
  questionsPerPlayerPerStage: number;
  stageScoringPolicy: ChaseStageScoringPolicy;
  activePlayerIds: string[];
  eliminatedUserIds: string[];
  forfeitedUserIds: string[];
  stageScores: Record<string, number>;
  cumulativeScores: Record<string, number>;
  hotSeatTurnsCompletedInStage: Record<string, number>;
  isSuddenDeath: boolean;
  suddenDeathMode: "elimination" | "final" | null;
  suddenDeathCycle: number;
  winnerId: string | null;
  stageHistory: ChaseStageRecord[];
  scoringRules: ChaseScoringConfig;
  activeTurn: {
    turnNumber: number;
    hotSeatUserId: string;
    hotSeatQuestionNumber: number;
    questionId: string;
    prompt: string;
    category: string;
    difficulty: string;
    options: ChaseCanonicalOption[];
    openedAtMs: number;
    turnClosesAtMs: number;
    /** Revealed to ALL participants & spectators once phase is chasers_turn or question_revealed. */
    hotSeatOptionId: string | null;
    hotSeatLocked: boolean;
    submittedChaserIds: string[];
    viewerSelectedOptionId?: string | null;
    revealed?: {
      correctOptionId: string;
      explanation: string;
      chaserSubmissions: Record<string, string | null>;
      scoringResult: ScoreChaseQuestionResult;
      revealAutoAdvanceAtMs: number | null;
    };
  } | null;
  lastRevealSummary: {
    turnNumber: number;
    hotSeatUserId: string;
    prompt: string;
    correctOptionId: string;
    hotSeatOptionId: string | null;
    chaserSubmissions: Record<string, string | null>;
    scoringResult: ScoreChaseQuestionResult;
  } | null;
}

/**
 * Projects Chase match state safely for any viewer:
 * - Hides correctOptionId & explanation until reveal (unless host).
 * - Hides hotSeatOptionId during hot_seat_turn; REVEALS hotSeatOptionId during chasers_turn (core strategy!).
 * - Hides other chasers' predictions until question_revealed.
 */
export function projectChaseForViewer(
  state: ChaseMatchState,
  viewerRole: "spectator" | "contestant" | "host" | "commentator",
  viewerUserId?: string,
): ProjectedChaseView {
  const isHost = viewerRole === "host";
  const turn = state.currentTurn;

  let activeTurn: ProjectedChaseView["activeTurn"] = null;
  if (turn) {
    const canSeeHotSeatPick =
      isHost || state.phase === "chasers_turn" || state.phase === "question_revealed";
    const canSeeFullReveal = isHost || state.phase === "question_revealed";

    let viewerSelectedOptionId: string | null | undefined;
    if (viewerUserId) {
      if (turn.hotSeatUserId === viewerUserId) {
        viewerSelectedOptionId = turn.hotSeatOptionId;
      } else if (Object.prototype.hasOwnProperty.call(turn.chaserSubmissions, viewerUserId)) {
        viewerSelectedOptionId = turn.chaserSubmissions[viewerUserId];
      }
    }

    activeTurn = {
      turnNumber: turn.turnNumber,
      hotSeatUserId: turn.hotSeatUserId,
      hotSeatQuestionNumber: turn.hotSeatQuestionNumber,
      questionId: turn.question.id,
      prompt: turn.question.prompt,
      category: turn.question.category,
      difficulty: turn.question.difficulty,
      options: turn.shuffledOptions,
      openedAtMs: turn.openedAtMs,
      turnClosesAtMs: turn.turnClosesAtMs,
      hotSeatOptionId: canSeeHotSeatPick ? turn.hotSeatOptionId : null,
      hotSeatLocked: turn.hotSeatSubmittedAtMs !== null,
      submittedChaserIds: Object.keys(turn.chaserSubmissions),
      viewerSelectedOptionId,
      revealed:
        canSeeFullReveal && turn.scoringResult
          ? {
              correctOptionId: turn.question.correctOptionId,
              explanation: turn.question.explanation,
              chaserSubmissions: { ...turn.chaserSubmissions },
              scoringResult: turn.scoringResult,
              revealAutoAdvanceAtMs: turn.revealAutoAdvanceAtMs,
            }
          : undefined,
    };
  }

  return {
    matchId: state.matchId,
    mode: state.mode,
    isRanked: state.isRanked,
    isPractice: Boolean(
      state.isPractice ?? (state.mode === "chase_solo_practice" || !state.isRanked),
    ),
    phase: state.phase,
    stageNumber: state.stageNumber,
    totalPlannedStages: state.totalPlannedStages,
    questionsPerPlayerPerStage: state.rules.questionsPerPlayerPerStage,
    stageScoringPolicy: state.rules.stageScoringPolicy,
    activePlayerIds: [...state.activePlayerIds],
    eliminatedUserIds: [...state.eliminatedUserIds],
    forfeitedUserIds: [...state.forfeitedUserIds],
    stageScores: { ...state.stageScores },
    cumulativeScores: { ...state.cumulativeScores },
    hotSeatTurnsCompletedInStage: { ...state.hotSeatTurnsCompletedInStage },
    isSuddenDeath: state.isSuddenDeath,
    suddenDeathMode: state.suddenDeathMode,
    suddenDeathCycle: state.suddenDeathCycle,
    winnerId: state.winnerId,
    stageHistory: state.stageHistory,
    scoringRules: state.rules.scoring,
    activeTurn,
    lastRevealSummary:
      state.lastReveal && state.lastReveal.scoringResult
        ? {
            turnNumber: state.lastReveal.turnNumber,
            hotSeatUserId: state.lastReveal.hotSeatUserId,
            prompt: state.lastReveal.question.prompt,
            correctOptionId: state.lastReveal.question.correctOptionId,
            hotSeatOptionId: state.lastReveal.hotSeatOptionId,
            chaserSubmissions: { ...state.lastReveal.chaserSubmissions },
            scoringResult: state.lastReveal.scoringResult,
          }
        : null,
  };
}
