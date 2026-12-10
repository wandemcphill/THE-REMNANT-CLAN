/**
 * Quiz Game Show — Server-Authoritative Multi-Contestant Elimination & Buzzer Engine.
 *
 * Designed natively for TRC's 5-contestant elimination show format (Section 6.B),
 * informed by OpenQuester's buzzer lock/window fairness spec:
 *   OpenQuester/OpenQuester@8feac1ce50c46f9b4cc0c099358b4bbad82cf079 (MIT, docs/specs/buzzer-state-machine.md).
 */

import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import type { ViewerRole } from "@/lib/arena/projection";

export interface GameShowQuestion {
  questionId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface GameShowConfig {
  startingContestants: number;
  turnTimerMs: number;
  buzzWindowMs: number;
  buzzAnswerTimerMs: number;
  falseStartLockMs: number;
  eliminationPerRound: number;
  finalistsCount: number;
  pointsTurnCorrect: number;
  pointsStealCorrect: number;
  pointsWrongPenalty: number;
}

export const DEFAULT_GAME_SHOW_CONFIG: GameShowConfig = {
  startingContestants: 5,
  turnTimerMs: 15_000,
  buzzWindowMs: 8_000,
  buzzAnswerTimerMs: 10_000,
  falseStartLockMs: 3_000,
  eliminationPerRound: 1,
  finalistsCount: 2,
  pointsTurnCorrect: 20,
  pointsStealCorrect: 15,
  pointsWrongPenalty: 5,
};

export type GameShowPhase =
  | "lobby"
  | "turn_question"
  | "buzz_open"
  | "buzz_answering"
  | "round_reveal"
  | "final_duel"
  | "completed";

export interface GameShowContestant {
  userId: string;
  score: number;
  eliminated: boolean;
  eliminatedRound: number | null;
  buzzerLockedUntilMs: number;
}

export interface GameShowState {
  matchId: string;
  tournamentId?: string;
  config: GameShowConfig;
  phase: GameShowPhase;
  round: number;
  seq: number;
  contestants: GameShowContestant[];
  activeTurnUserId: string | null;
  activeBuzzerUserId: string | null;
  buzzOpenedAtMs: number | null;
  questionIndex: number;
  questions: GameShowQuestion[];
  currentReveal: {
    questionId: string;
    correctIndex: number;
    explanation: string;
    winnerUserId: string | null;
  } | null;
  winnerId: string | null;
}

export function createGameShowState(input: {
  matchId: string;
  tournamentId?: string;
  contestantIds: string[];
  questions: GameShowQuestion[];
  config?: Partial<GameShowConfig>;
}): GameShowState {
  const config: GameShowConfig = { ...DEFAULT_GAME_SHOW_CONFIG, ...input.config };
  if (input.contestantIds.length < 2) {
    throw new Error("Game show requires at least 2 contestants");
  }
  if (input.questions.length < 1) {
    throw new Error("Game show requires at least 1 question");
  }

  return {
    matchId: input.matchId,
    tournamentId: input.tournamentId,
    config,
    phase: "lobby",
    round: 1,
    seq: 0,
    contestants: input.contestantIds.map((userId) => ({
      userId,
      score: 0,
      eliminated: false,
      eliminatedRound: null,
      buzzerLockedUntilMs: 0,
    })),
    activeTurnUserId: input.contestantIds[0],
    activeBuzzerUserId: null,
    buzzOpenedAtMs: null,
    questionIndex: 0,
    questions: [...input.questions],
    currentReveal: null,
    winnerId: null,
  };
}

export function startTurnQuestion(
  state: GameShowState,
  turnUserId: string,
  occurredAtMs: number
): { nextState: GameShowState; events: ArenaEventEnvelope[] } {
  const c = state.contestants.find((p) => p.userId === turnUserId && !p.eliminated);
  if (!c) {
    throw new Error("Target contestant is eliminated or unknown");
  }
  if (state.questionIndex >= state.questions.length) {
    throw new Error("No questions remaining");
  }

  const q = state.questions[state.questionIndex];
  const nextSeq = state.seq + 1;
  const activeCount = state.contestants.filter((p) => !p.eliminated).length;
  const phase: GameShowPhase =
    activeCount <= state.config.finalistsCount ? "final_duel" : "turn_question";

  const nextState: GameShowState = {
    ...state,
    phase,
    seq: nextSeq,
    activeTurnUserId: turnUserId,
    activeBuzzerUserId: null,
    buzzOpenedAtMs: null,
    currentReveal: null,
  };

  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_game_show",
    type: "question.presented",
    seq: nextSeq,
    occurredAtMs,
    idempotencyKey: `${state.matchId}:q:${state.questionIndex}:turn:${turnUserId}`,
    payload: {
      round: state.round,
      questionIndex: state.questionIndex,
      questionId: q.questionId,
      prompt: q.prompt,
      options: q.options,
      turnUserId,
      turnTimerMs: state.config.turnTimerMs,
    },
  });

  return { nextState, events: [evt] };
}

/**
 * Process the active turn contestant's answer (or timeout if `selectedIndex === null`).
 * If correct -> reveal + score. If wrong/unanswered -> open buzzer for OTHER active contestants!
 */
export function submitTurnAnswer(
  state: GameShowState,
  input: {
    userId: string;
    selectedIndex: number | null;
    occurredAtMs: number;
  }
): { nextState: GameShowState; events: ArenaEventEnvelope[] } {
  if (state.phase !== "turn_question" && state.phase !== "final_duel") {
    throw new Error(`Cannot submit turn answer in phase ${state.phase}`);
  }
  if (input.userId !== state.activeTurnUserId) {
    throw new Error("Only the active turn contestant may answer before buzzer opens");
  }

  const q = state.questions[state.questionIndex];
  const isCorrect =
    input.selectedIndex !== null && input.selectedIndex === q.correctIndex;
  const events: ArenaEventEnvelope[] = [];
  let seq = state.seq;

  if (isCorrect) {
    seq += 1;
    const contestants = state.contestants.map((c) =>
      c.userId === input.userId
        ? { ...c, score: c.score + state.config.pointsTurnCorrect }
        : c
    );
    events.push(
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "quiz_game_show",
        type: "score.updated",
        seq,
        occurredAtMs: input.occurredAtMs,
        idempotencyKey: `${state.matchId}:q:${state.questionIndex}:turn-win:${input.userId}`,
        payload: {
          userId: input.userId,
          delta: state.config.pointsTurnCorrect,
          reason: "turn_correct",
          revealed: true,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        },
      })
    );
    return {
      nextState: {
        ...state,
        phase: "round_reveal",
        seq,
        contestants,
        currentReveal: {
          questionId: q.questionId,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          winnerUserId: input.userId,
        },
      },
      events,
    };
  }

  // Wrong or unanswered -> penalize wrong turn (if submitted) & open steal buzzer!
  const contestants = state.contestants.map((c) =>
    c.userId === input.userId && input.selectedIndex !== null
      ? { ...c, score: Math.max(0, c.score - state.config.pointsWrongPenalty) }
      : c
  );

  seq += 1;
  events.push(
    createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "quiz_game_show",
      type: "buzzer.opened",
      seq,
      occurredAtMs: input.occurredAtMs,
      idempotencyKey: `${state.matchId}:q:${state.questionIndex}:buzz-open`,
      payload: {
        questionId: q.questionId,
        excludedUserId: input.userId,
        buzzWindowMs: state.config.buzzWindowMs,
      },
      visualHints: { animationPreset: "buzzer-armed", soundCue: "buzz_open" },
    })
  );

  return {
    nextState: {
      ...state,
      phase: "buzz_open",
      seq,
      contestants,
      buzzOpenedAtMs: input.occurredAtMs,
      activeBuzzerUserId: null,
    },
    events,
  };
}

/**
 * Handle a contestant pressing the buzzer.
 * - Pressing before `buzz_open` applies a false-start lock (`falseStartLockMs`).
 * - First eligible non-locked contestant in `buzz_open` claims `buzz_answering`.
 */
export function pressShowBuzzer(
  state: GameShowState,
  input: { userId: string; occurredAtMs: number }
): {
  accepted: boolean;
  reason: "accepted" | "false_start_locked" | "still_locked" | "ineligible" | "already_claimed";
  nextState: GameShowState;
  events: ArenaEventEnvelope[];
} {
  const c = state.contestants.find((p) => p.userId === input.userId && !p.eliminated);
  if (!c || input.userId === state.activeTurnUserId) {
    return { accepted: false, reason: "ineligible", nextState: state, events: [] };
  }

  // Early press while in turn_question / final_duel -> false start penalty lock
  if (state.phase === "turn_question" || state.phase === "final_duel") {
    const seq = state.seq + 1;
    const lockUntil = input.occurredAtMs + state.config.falseStartLockMs;
    const contestants = state.contestants.map((p) =>
      p.userId === input.userId ? { ...p, buzzerLockedUntilMs: lockUntil } : p
    );
    const lockEvt = createArenaEvent({
      matchId: state.matchId,
      tournamentId: state.tournamentId,
      gameType: "quiz_game_show",
      type: "buzzer.locked",
      seq,
      occurredAtMs: input.occurredAtMs,
      idempotencyKey: `${state.matchId}:q:${state.questionIndex}:fs:${input.userId}:${seq}`,
      payload: {
        userId: input.userId,
        lockUntilMs: lockUntil,
        lockMs: state.config.falseStartLockMs,
      },
    });
    return {
      accepted: false,
      reason: "false_start_locked",
      nextState: { ...state, seq, contestants },
      events: [lockEvt],
    };
  }

  if (state.phase !== "buzz_open") {
    return { accepted: false, reason: "already_claimed", nextState: state, events: [] };
  }
  if (input.occurredAtMs < c.buzzerLockedUntilMs) {
    return { accepted: false, reason: "still_locked", nextState: state, events: [] };
  }

  const seq = state.seq + 1;
  const pressEvt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_game_show",
    type: "buzzer.pressed",
    seq,
    occurredAtMs: input.occurredAtMs,
    idempotencyKey: `${state.matchId}:q:${state.questionIndex}:buzz:${input.userId}`,
    payload: {
      userId: input.userId,
      buzzAnswerTimerMs: state.config.buzzAnswerTimerMs,
    },
    visualHints: { soundCue: "buzz_claim" },
  });

  return {
    accepted: true,
    reason: "accepted",
    nextState: {
      ...state,
      phase: "buzz_answering",
      seq,
      activeBuzzerUserId: input.userId,
    },
    events: [pressEvt],
  };
}

export function submitBuzzAnswer(
  state: GameShowState,
  input: { userId: string; selectedIndex: number | null; occurredAtMs: number }
): { nextState: GameShowState; isCorrect: boolean; events: ArenaEventEnvelope[] } {
  if (state.phase !== "buzz_answering" || input.userId !== state.activeBuzzerUserId) {
    throw new Error("Caller does not hold the active buzzer");
  }
  const q = state.questions[state.questionIndex];
  const isCorrect =
    input.selectedIndex !== null && input.selectedIndex === q.correctIndex;
  const delta = isCorrect
    ? state.config.pointsStealCorrect
    : -state.config.pointsWrongPenalty;

  const contestants = state.contestants.map((c) =>
    c.userId === input.userId ? { ...c, score: Math.max(0, c.score + delta) } : c
  );

  const seq = state.seq + 1;
  const evt = createArenaEvent({
    matchId: state.matchId,
    tournamentId: state.tournamentId,
    gameType: "quiz_game_show",
    type: "score.updated",
    seq,
    occurredAtMs: input.occurredAtMs,
    idempotencyKey: `${state.matchId}:q:${state.questionIndex}:steal:${input.userId}`,
    payload: {
      userId: input.userId,
      isCorrect,
      delta,
      revealed: true,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    },
  });

  return {
    nextState: {
      ...state,
      phase: "round_reveal",
      seq,
      contestants,
      currentReveal: {
        questionId: q.questionId,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        winnerUserId: isCorrect ? input.userId : null,
      },
    },
    isCorrect,
    events: [evt],
  };
}

/** Eliminate lowest-scoring active contestant(s) when advancing rounds, up to `finalistsCount`. */
export function eliminateLowestContestants(
  state: GameShowState,
  occurredAtMs: number
): {
  nextState: GameShowState;
  eliminatedIds: string[];
  events: ArenaEventEnvelope[];
} {
  const active = state.contestants.filter((c) => !c.eliminated);
  const toEliminate = Math.min(
    state.config.eliminationPerRound,
    Math.max(0, active.length - 1)
  );
  if (toEliminate === 0) {
    const winner = active[0]?.userId ?? null;
    return {
      nextState: { ...state, phase: "completed", winnerId: winner },
      eliminatedIds: [],
      events: [],
    };
  }

  // Lowest score first; deterministic tiebreak by reverse original slot
  const rankedLow = [...active].sort((a, b) => a.score - b.score);
  const eliminatedIds = rankedLow.slice(0, toEliminate).map((c) => c.userId);
  const elimSet = new Set(eliminatedIds);

  const contestants = state.contestants.map((c) =>
    elimSet.has(c.userId)
      ? { ...c, eliminated: true, eliminatedRound: state.round }
      : c
  );

  const remaining = contestants.filter((c) => !c.eliminated);
  let seq = state.seq;
  const events: ArenaEventEnvelope[] = [];

  for (const uid of eliminatedIds) {
    seq += 1;
    events.push(
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "quiz_game_show",
        type: "player.eliminated",
        seq,
        occurredAtMs,
        idempotencyKey: `${state.matchId}:r${state.round}:elim:${uid}`,
        payload: { userId: uid, round: state.round },
        visualHints: { animationPreset: "elim-spotlight", soundCue: "eliminated" },
      })
    );
  }

  const completed = remaining.length <= 1;
  const winnerId = completed ? (remaining[0]?.userId ?? null) : null;
  if (completed && winnerId) {
    seq += 1;
    events.push(
      createArenaEvent({
        matchId: state.matchId,
        tournamentId: state.tournamentId,
        gameType: "quiz_game_show",
        type: "winner.confirmed",
        seq,
        occurredAtMs: occurredAtMs + 20,
        idempotencyKey: `${state.matchId}:winner`,
        payload: { winnerId },
        visualHints: { confettiBurst: true, soundCue: "victory" },
      })
    );
  }

  const nextState: GameShowState = {
    ...state,
    phase: completed
      ? "completed"
      : remaining.length <= state.config.finalistsCount
        ? "final_duel"
        : "lobby",
    round: state.round + 1,
    seq,
    contestants,
    questionIndex: Math.min(state.questionIndex + 1, state.questions.length - 1),
    activeTurnUserId: remaining[0]?.userId ?? null,
    activeBuzzerUserId: null,
    winnerId,
  };

  return { nextState, eliminatedIds, events };
}

export interface ProjectedGameShowView {
  matchId: string;
  phase: GameShowPhase;
  round: number;
  seq: number;
  contestants: GameShowContestant[];
  activeTurnUserId: string | null;
  activeBuzzerUserId: string | null;
  currentQuestion: {
    questionId: string;
    prompt: string;
    options: string[];
    correctIndex?: number;
    explanation?: string;
  } | null;
  remainingQuestionsCount: number;
  winnerId: string | null;
}

/** Strict viewer projection: never reveals answer key or future questions prematurely. */
export function projectGameShowForViewer(
  state: GameShowState,
  viewerRole: ViewerRole
): ProjectedGameShowView {
  const q = state.questions[state.questionIndex] ?? null;
  const isHost = viewerRole === "host";
  const isRevealed = state.phase === "round_reveal" && state.currentReveal !== null;

  return {
    matchId: state.matchId,
    phase: state.phase,
    round: state.round,
    seq: state.seq,
    contestants: state.contestants.map((c) => ({ ...c })),
    activeTurnUserId: state.activeTurnUserId,
    activeBuzzerUserId: state.activeBuzzerUserId,
    currentQuestion: q
      ? {
          questionId: q.questionId,
          prompt: q.prompt,
          options: [...q.options],
          ...(isHost || isRevealed
            ? { correctIndex: q.correctIndex, explanation: q.explanation }
            : {}),
        }
      : null,
    remainingQuestionsCount: Math.max(0, state.questions.length - state.questionIndex - 1),
    winnerId: state.winnerId,
  };
}
