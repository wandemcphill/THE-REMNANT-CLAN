/**
 * TRC Quiz Arena — Server-Authoritative Competitive Quiz Engine (Section 6.A).
 *
 * Supports:
 * - Solo practice, Global 1v1, 3-player matches, Private rooms, Daily/Weekly challenges, Elimination.
 * - Duplicate-fact prevention per participant via `selectUnseenQuestionsForMatch` (`questionFamilyId`).
 * - Strict anti-cheat secrecy: NO contestant sees `correctIndex` or `explanation` until ALL active
 *   contestants submit OR the round timer closes (`revealQuizArenaRound`).
 */

import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import {
  projectMatchStateForViewer,
  type AuthoritativeMatchState,
  type ProjectedMatchState,
  type ProjectMatchViewOptions,
} from "@/lib/arena/projection";
import {
  selectUnseenQuestionsForMatch,
  type QuestionExposureRecord,
  type QuestionRecord,
} from "@/lib/arena/question-bank";

export type QuizArenaMode =
  | "solo"
  | "duel_1v1"
  | "three_player"
  | "private_room"
  | "daily_challenge"
  | "elimination";

export type QuizArenaPhase = "waiting" | "round_open" | "round_revealed" | "completed";

export interface QuizArenaConfig {
  mode: QuizArenaMode;
  questionDurationMs: number;
  basePoints: number;
  maxSpeedBonus: number;
  eliminateLowestAfterRound: boolean;
  broadcastDelayMs?: number;
}

export const DEFAULT_QUIZ_ARENA_CONFIG: Omit<QuizArenaConfig, "mode"> = {
  questionDurationMs: 15_000,
  basePoints: 100,
  maxSpeedBonus: 50,
  eliminateLowestAfterRound: false,
  broadcastDelayMs: 0,
};

export interface QuizArenaSubmission {
  userId: string;
  selectedIndex: number;
  elapsedMs: number;
  submittedAtMs: number;
  isCorrect: boolean;
  pointsAwarded: number;
}

export interface QuizArenaState {
  matchId: string;
  tournamentId?: string;
  config: QuizArenaConfig;
  phase: QuizArenaPhase;
  seq: number;
  roundIndex: number;
  questions: QuestionRecord[];
  participantIds: string[];
  eliminatedUserIds: string[];
  scores: Record<string, number>;
  roundOpenedAtMs: number;
  roundClosesAtMs: number;
  submissions: Record<string, QuizArenaSubmission>;
  exposures: QuestionExposureRecord[];
  winnerId: string | null;
}

export function createQuizArenaMatch(input: {
  matchId: string;
  tournamentId?: string;
  mode: QuizArenaMode;
  participantIds: string[];
  participantExposedFamilyIds: Record<string, ReadonlySet<string> | readonly string[]>;
  bank: readonly QuestionRecord[];
  questionCount: number;
  collections?: readonly string[];
  categories?: readonly string[];
  seed: string;
  nowMs: number;
  config?: Partial<Omit<QuizArenaConfig, "mode">>;
}): {
  state: QuizArenaState;
  events: ArenaEventEnvelope[];
  shortage: number;
} {
  if (input.participantIds.length < 1) {
    throw new Error("Quiz Arena requires at least 1 participant");
  }
  if (input.mode === "three_player" && input.participantIds.length !== 3) {
    throw new Error("Three-player Quiz Arena match requires exactly 3 participants");
  }
  if (input.mode === "duel_1v1" && input.participantIds.length !== 2) {
    throw new Error("1v1 Quiz Arena match requires exactly 2 participants");
  }

  const selection = selectUnseenQuestionsForMatch({
    bank: input.bank,
    participantExposedFamilyIds: input.participantExposedFamilyIds,
    count: input.questionCount,
    collections: input.collections,
    categories: input.categories,
    seed: input.seed,
    matchId: input.matchId,
    nowMs: input.nowMs,
  });

  if (selection.selected.length === 0) {
    throw new Error("No approved unseen questions available matching criteria");
  }

  const cfg: QuizArenaConfig = {
    ...DEFAULT_QUIZ_ARENA_CONFIG,
    eliminateLowestAfterRound: input.mode === "elimination",
    ...input.config,
    mode: input.mode,
  };

  const scores: Record<string, number> = {};
  for (const uid of input.participantIds) scores[uid] = 0;

  const firstQ = selection.selected[0];
  const opensAt = input.nowMs;
  const closesAt = opensAt + cfg.questionDurationMs;

  const startEvt = createArenaEvent({
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    gameType: "quiz_arena",
    type: "match.started",
    seq: 1,
    occurredAtMs: opensAt,
    broadcastDelayMs: cfg.broadcastDelayMs,
    idempotencyKey: `${input.matchId}:started`,
    payload: {
      mode: cfg.mode,
      participantCount: input.participantIds.length,
      totalQuestions: selection.selected.length,
    },
  });

  const qEvt = createArenaEvent({
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    gameType: "quiz_arena",
    type: "question.presented",
    seq: 2,
    occurredAtMs: opensAt,
    broadcastDelayMs: cfg.broadcastDelayMs,
    idempotencyKey: `${input.matchId}:r0:question`,
    payload: {
      round: 1,
      questionId: firstQ.id,
      prompt: firstQ.prompt,
      options: firstQ.options,
      openedAtMs: opensAt,
      closesAtMs: closesAt,
      category: firstQ.category,
      collections: firstQ.collections,
    },
  });

  return {
    state: {
      matchId: input.matchId,
      tournamentId: input.tournamentId,
      config: cfg,
      phase: "round_open",
      seq: 2,
      roundIndex: 0,
      questions: selection.selected,
      participantIds: [...input.participantIds],
      eliminatedUserIds: [],
      scores,
      roundOpenedAtMs: opensAt,
      roundClosesAtMs: closesAt,
      submissions: {},
      exposures: selection.newExposures,
      winnerId: null,
    },
    events: [startEvt, qEvt],
    shortage: selection.shortage,
  };
}

function activeContestantIds(state: QuizArenaState): string[] {
  const elim = new Set(state.eliminatedUserIds);
  return state.participantIds.filter((id) => !elim.has(id));
}

function computeQuizPoints(
  cfg: QuizArenaConfig,
  isCorrect: boolean,
  elapsedMs: number
): number {
  if (!isCorrect) return 0;
  const clamped = Math.max(0, Math.min(elapsedMs, cfg.questionDurationMs));
  const ratio = 1 - clamped / Math.max(1, cfg.questionDurationMs);
  return cfg.basePoints + Math.round(cfg.maxSpeedBonus * ratio);
}

/**
 * Submit a contestant's answer for the active question.
 * Keeps `correctIndex` and `explanation` strictly locked until ALL active contestants
 * have submitted (or until `revealQuizArenaRound` closes the round on timer expiry).
 */
export function submitQuizArenaAnswer(
  state: QuizArenaState,
  input: {
    userId: string;
    selectedIndex: number;
    occurredAtMs: number;
  }
): {
  nextState: QuizArenaState;
  events: ArenaEventEnvelope[];
  roundAutoRevealed: boolean;
} {
  if (state.phase !== "round_open") {
    throw new Error(`Cannot submit answer in phase ${state.phase}`);
  }
  const activeIds = activeContestantIds(state);
  if (!activeIds.includes(input.userId)) {
    throw new Error("User is eliminated or not an active contestant");
  }
  if (input.occurredAtMs > state.roundClosesAtMs) {
    throw new Error("Question response window expired");
  }
  if (state.submissions[input.userId]) {
    // Idempotent duplicate protection
    return { nextState: state, events: [], roundAutoRevealed: false };
  }

  const q = state.questions[state.roundIndex];
  if (!Number.isInteger(input.selectedIndex) || input.selectedIndex < 0 || input.selectedIndex >= q.options.length) {
    throw new Error("Selected answer index out of range");
  }

  const elapsedMs = Math.max(0, input.occurredAtMs - state.roundOpenedAtMs);
  const isCorrect = input.selectedIndex === q.correctIndex;
  const pointsAwarded = computeQuizPoints(state.config, isCorrect, elapsedMs);

  const nextSeq = state.seq + 1;
  const subEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_arena",
    type: "answer.submitted",
    seq: nextSeq,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: state.config.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:r${state.roundIndex}:ans:${input.userId}`,
    payload: {
      round: state.roundIndex + 1,
      userId: input.userId,
      selectedIndex: input.selectedIndex,
      revealed: false,
    },
  });

  const nextSubmissions: Record<string, QuizArenaSubmission> = {
    ...state.submissions,
    [input.userId]: {
      userId: input.userId,
      selectedIndex: input.selectedIndex,
      elapsedMs,
      submittedAtMs: input.occurredAtMs,
      isCorrect,
      pointsAwarded,
    },
  };

  let nextState: QuizArenaState = {
    ...state,
    seq: nextSeq,
    submissions: nextSubmissions,
  };

  const events: ArenaEventEnvelope[] = [subEvt];
  const allAnswered = activeIds.every((uid) => Boolean(nextSubmissions[uid]));
  if (allAnswered) {
    const revealed = revealQuizArenaRound(nextState, {
      occurredAtMs: input.occurredAtMs,
      forceTimeout: false,
    });
    nextState = revealed.nextState;
    events.push(...revealed.events);
    return { nextState, events, roundAutoRevealed: true };
  }

  return { nextState, events, roundAutoRevealed: false };
}

/** Reveal answer, apply scores, handle elimination/completion at timer end or full submission. */
export function revealQuizArenaRound(
  state: QuizArenaState,
  opts: { occurredAtMs: number; forceTimeout: boolean }
): { nextState: QuizArenaState; events: ArenaEventEnvelope[] } {
  if (state.phase !== "round_open") {
    throw new Error(`Cannot reveal round in phase ${state.phase}`);
  }
  const activeIds = activeContestantIds(state);
  if (opts.forceTimeout && opts.occurredAtMs < state.roundClosesAtMs) {
    throw new Error("Cannot force timeout before roundClosesAtMs");
  }

  const q = state.questions[state.roundIndex];
  let seq = state.seq;
  const scores = { ...state.scores };
  const events: ArenaEventEnvelope[] = [];

  for (const uid of activeIds) {
    const sub = state.submissions[uid];
    if (sub && sub.pointsAwarded > 0) {
      scores[uid] = (scores[uid] ?? 0) + sub.pointsAwarded;
      seq += 1;
      events.push(
        createArenaEvent({
          matchId: state.matchId,
          tournamentId: state.tournamentId,
          gameType: "quiz_arena",
          type: "score.updated",
          seq,
          occurredAtMs: opts.occurredAtMs,
          broadcastDelayMs: state.config.broadcastDelayMs,
          idempotencyKey: `${state.matchId}:r${state.roundIndex}:score:${uid}`,
          payload: {
            userId: uid,
            delta: sub.pointsAwarded,
            totalScore: scores[uid],
          },
        })
      );
    }
  }

  const eliminatedUserIds = [...state.eliminatedUserIds];
  if (state.config.eliminateLowestAfterRound && activeIds.length > 1) {
    const lowest = [...activeIds].sort((a, b) => scores[a] - scores[b])[0];
    if (lowest && !eliminatedUserIds.includes(lowest)) {
      eliminatedUserIds.push(lowest);
      seq += 1;
      events.push(
        createArenaEvent({
          matchId: state.matchId,
          tournamentId: state.tournamentId,
          gameType: "quiz_arena",
          type: "player.eliminated",
          seq,
          occurredAtMs: opts.occurredAtMs,
          broadcastDelayMs: state.config.broadcastDelayMs,
          idempotencyKey: `${state.matchId}:r${state.roundIndex}:elim:${lowest}`,
          payload: { userId: lowest, round: state.roundIndex + 1 },
          visualHints: { soundCue: "eliminated" },
        })
      );
    }
  }

  seq += 1;
  events.push(
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "quiz_arena",
      type: "round.completed",
      seq,
      occurredAtMs: opts.occurredAtMs,
      broadcastDelayMs: state.config.broadcastDelayMs,
      idempotencyKey: `${state.matchId}:r${state.roundIndex}:done`,
      payload: {
        round: state.roundIndex + 1,
        questionId: q.id,
        revealed: true,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      },
    })
  );

  const remainingAfter = state.participantIds.filter((id) => !eliminatedUserIds.includes(id));
  const isLastQuestion = state.roundIndex >= state.questions.length - 1;
  const completed =
    isLastQuestion ||
    (state.config.eliminateLowestAfterRound && state.participantIds.length > 1 && remainingAfter.length <= 1);

  let winnerId: string | null = null;
  if (completed) {
    const candidates = remainingAfter.length > 0 ? remainingAfter : state.participantIds;
    winnerId = [...candidates].sort((a, b) => scores[b] - scores[a])[0] ?? null;
    if (winnerId) {
      seq += 1;
      events.push(
        createArenaEvent({
          matchId: state.matchId,
          tournamentId: state.tournamentId,
          gameType: "quiz_arena",
          type: "winner.confirmed",
          seq,
          occurredAtMs: opts.occurredAtMs + 10,
          broadcastDelayMs: state.config.broadcastDelayMs,
          idempotencyKey: `${state.matchId}:winner`,
          payload: { winnerId, scores },
          visualHints: { confettiBurst: true, soundCue: "victory" },
        })
      );
    }
  }

  return {
    nextState: {
      ...state,
      phase: completed ? "completed" : "round_revealed",
      seq,
      scores,
      eliminatedUserIds,
      winnerId,
    },
    events,
  };
}

/** Advance from `round_revealed` to the next unseen question. */
export function advanceQuizArenaQuestion(
  state: QuizArenaState,
  occurredAtMs: number
): { nextState: QuizArenaState; events: ArenaEventEnvelope[] } {
  if (state.phase !== "round_revealed") {
    throw new Error(`Cannot advance question in phase ${state.phase}`);
  }
  const nextIndex = state.roundIndex + 1;
  if (nextIndex >= state.questions.length) {
    throw new Error("No questions remaining");
  }

  const q = state.questions[nextIndex];
  const opensAt = occurredAtMs;
  const closesAt = opensAt + state.config.questionDurationMs;
  const nextSeq = state.seq + 1;

  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_arena",
    type: "question.presented",
    seq: nextSeq,
    occurredAtMs: opensAt,
    broadcastDelayMs: state.config.broadcastDelayMs,
    idempotencyKey: `${state.matchId}:r${nextIndex}:question`,
    payload: {
      round: nextIndex + 1,
      questionId: q.id,
      prompt: q.prompt,
      options: q.options,
      openedAtMs: opensAt,
      closesAtMs: closesAt,
      category: q.category,
      collections: q.collections,
    },
  });

  return {
    nextState: {
      ...state,
      phase: "round_open",
      seq: nextSeq,
      roundIndex: nextIndex,
      roundOpenedAtMs: opensAt,
      roundClosesAtMs: closesAt,
      submissions: {},
    },
    events: [evt],
  };
}

/** Project Quiz Arena state through the shared Live Arena anti-spoiler projector. */
export function projectQuizArenaForViewer(
  state: QuizArenaState,
  opts: ProjectMatchViewOptions
): ProjectedMatchState {
  const q = state.questions[state.roundIndex] ?? null;
  const answerRevealed = state.phase === "round_revealed" || state.phase === "completed";
  const prevQ = state.roundIndex > 0 ? (state.questions[state.roundIndex - 1] ?? null) : null;
  const lastRoundReveal = prevQ
    ? {
        round: state.roundIndex,
        prompt: prevQ.prompt,
        correctOption: prevQ.options[prevQ.correctIndex] ?? "",
        explanation: prevQ.explanation,
      }
    : null;

  const authState: AuthoritativeMatchState = {
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_arena",
    status: state.phase === "completed" ? "completed" : "live",
    seq: state.seq,
    round: state.roundIndex + 1,
    scores: state.scores,
    eliminatedUserIds: state.eliminatedUserIds,
    activeQuestion: q
      ? {
          questionId: q.id,
          prompt: q.prompt,
          options: q.options,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          openedAtMs: state.roundOpenedAtMs,
          closesAtMs: state.roundClosesAtMs,
          answerRevealed,
        }
      : null,
    upcomingQuestions: state.questions.slice(state.roundIndex + 1).map((u) => ({
      questionId: u.id,
      prompt: u.prompt,
      options: u.options,
      correctIndex: u.correctIndex,
      explanation: u.explanation,
      openedAtMs: 0,
      closesAtMs: 0,
      answerRevealed: false,
    })),
    submissionsByUser: state.submissions,
    penaltyRound: null,
    winnerId: state.winnerId,
    lastRoundReveal,
  };

  return projectMatchStateForViewer(authState, opts);
}
