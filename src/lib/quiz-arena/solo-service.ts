import { randomInt, randomUUID } from "node:crypto";
import {
  QUIZ_ARENA_SCORING,
  normalizeCompetitiveMode,
} from "@/games/trc-quiz-arena/config/scoringConfig";
import { calculateSpeedCorrectPoints } from "@/games/trc-quiz-arena/engine/scoring";
import type {
  CompetitiveMode,
  Difficulty,
  QuizCategoryId,
  SpecificCategoryId,
} from "@/games/trc-quiz-arena/types";
import {
  getPrivateQuestionById,
  sanitizeQuestion,
  selectSoloQuestions,
  type SanitizedQuestion,
} from "./question-service";
import type { QuizArenaStore, SoloSessionRecord } from "./store-types";

export class QuizArenaSoloService {
  constructor(private readonly store: QuizArenaStore) {}

  async startSoloSession(params: {
    userId: string | null;
    guestSessionId: string | null;
    mode: "solo" | "daily" | "ELADA_LADDER";
    competitiveMode: CompetitiveMode | string;
    category: QuizCategoryId;
    selectedCategories?: SpecificCategoryId[];
    subtopic?: string;
    difficulty: Difficulty;
    count: number;
    seed?: number;
  }): Promise<{
    sessionId: string;
    questions: SanitizedQuestion[];
    fallbackUsed: boolean;
    freshCount: number;
  }> {
    const compMode = normalizeCompetitiveMode(params.competitiveMode);
    const historyKey = params.userId ?? `guest:${params.guestSessionId ?? "default"}`;
    const seenRows = params.userId ? await this.store.listExposures(historyKey) : [];
    const seed = params.seed ?? randomInt(1, 2_147_483_000);
    const count = Math.max(1, Math.min(40, params.count));

    const selection = selectSoloQuestions({
      seenRows,
      category:
        params.selectedCategories && params.selectedCategories.length > 0
          ? params.selectedCategories
          : params.category,
      subtopic: params.subtopic,
      difficulty: params.difficulty,
      count,
      seed,
    });

    const secretAnswers: SoloSessionRecord["secretAnswers"] = {};
    for (const q of selection.questions) {
      secretAnswers[q.id] = {
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      };
    }

    const sessionId = randomUUID();
    await this.store.createSoloSession({
      id: sessionId,
      userId: params.userId,
      guestSessionId: params.userId ? null : params.guestSessionId,
      mode: params.mode,
      competitiveMode: compMode,
      config: {
        category: params.category,
        subtopic: params.subtopic ?? null,
        difficulty: params.difficulty,
        fallbackUsed: selection.fallbackUsed,
      },
      questionIds: selection.questions.map((q) => q.id),
      secretAnswers,
      revealedIndices: [],
      answers: {},
      status: "active",
    });

    return {
      sessionId,
      questions: selection.questions.map((q) => sanitizeQuestion(q, false)),
      fallbackUsed: selection.fallbackUsed,
      freshCount: selection.freshCount,
    };
  }

  /**
   * Records question exposure strictly upon question delivery/reveal (authenticated accounts only).
   * Guests never pollute or impersonate real user accounts.
   */
  async recordReveal(params: {
    sessionId: string;
    userId: string | null;
    guestSessionId: string | null;
    questionIds: readonly string[];
  }): Promise<{ ok: true; seenCount: number } | { ok: false; status: number; error: string }> {
    const session = await this.store.getSoloSession(params.sessionId);
    if (!session) return { ok: false, status: 404, error: "Solo session not found." };
    if (session.userId && session.userId !== params.userId) {
      return { ok: false, status: 403, error: "Session belongs to another TRC account." };
    }
    if (!session.userId && session.guestSessionId !== params.guestSessionId) {
      return { ok: false, status: 403, error: "Guest session mismatch." };
    }

    const validIds = params.questionIds.filter((qid) => session.questionIds.includes(qid));
    if (session.userId && validIds.length > 0) {
      const fallbackUsed = Boolean(session.config.fallbackUsed);
      await this.store.recordExposures(
        [session.userId],
        validIds
          .map((qid) => {
            const q = getPrivateQuestionById(qid);
            if (!q) return null;
            return {
              questionId: q.id,
              canonicalFactId: q.canonicalFactId,
              category: q.category,
              subcategory: q.subcategory,
              lastMode: session.mode,
              exposureSource: "solo_reveal",
              outcome: "revealed" as const,
              fallbackUsed,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
      );
      const history = await this.store.listExposures(session.userId);
      return { ok: true, seenCount: history.length };
    }

    return { ok: true, seenCount: validIds.length };
  }

  /**
   * Grades one solo question server-side using the universal speed formula and reveals
   * correctIndex + explanation AFTER the participant commits their answer/skip/timeout.
   */
  async submitSoloOutcome(params: {
    sessionId: string;
    userId: string | null;
    guestSessionId: string | null;
    questionId: string;
    selectedOptionIndex: number | null;
    skipped?: boolean;
    timedOut?: boolean;
    elapsedMs: number;
  }): Promise<
    | {
        ok: true;
        outcome: "correct" | "incorrect" | "skipped" | "timeout";
        pointsDelta: number;
        correctIndex: 0 | 1 | 2 | 3;
        explanation: string;
      }
    | { ok: false; status: number; error: string }
  > {
    const session = await this.store.getSoloSession(params.sessionId);
    if (!session) return { ok: false, status: 404, error: "Solo session not found." };
    if (session.userId && session.userId !== params.userId) {
      return { ok: false, status: 403, error: "Session belongs to another TRC account." };
    }
    const secret = session.secretAnswers[params.questionId];
    if (!secret) {
      return { ok: false, status: 404, error: "Question not in session." };
    }
    if (session.answers[params.questionId]) {
      const prev = session.answers[params.questionId];
      return {
        ok: true,
        outcome: prev.outcome,
        pointsDelta: prev.pointsDelta,
        correctIndex: secret.correctIndex,
        explanation: secret.explanation,
      };
    }

    const canSkip =
      session.competitiveMode === "RISK_REWARD" ||
      session.competitiveMode === "ELADA_LADDER";
    const isSkip = Boolean(params.skipped) && canSkip;
    const isTimeout = Boolean(params.timedOut) && !isSkip;

    let outcome: "correct" | "incorrect" | "skipped" | "timeout";
    let pointsDelta = 0;

    if (isSkip) {
      outcome = "skipped";
      pointsDelta = 0;
    } else if (isTimeout || params.selectedOptionIndex === null) {
      outcome = "timeout";
      pointsDelta = 0;
    } else if (params.selectedOptionIndex === secret.correctIndex) {
      outcome = "correct";
      pointsDelta = calculateSpeedCorrectPoints(Math.max(0, params.elapsedMs));
    } else {
      outcome = "incorrect";
      pointsDelta = -QUIZ_ARENA_SCORING.wrongAnswerPenalty;
    }

    const nextAnswers = {
      ...session.answers,
      [params.questionId]: {
        selectedOptionIndex: params.selectedOptionIndex,
        skipped: isSkip,
        elapsedMs: Math.max(0, Math.round(params.elapsedMs)),
        pointsDelta,
        outcome,
      },
    };
    const allDone = session.questionIds.every((qid) => Boolean(nextAnswers[qid]));
    await this.store.updateSoloSession(session.id, {
      answers: nextAnswers,
      status: allDone ? "completed" : "active",
    });

    if (session.userId) {
      const q = getPrivateQuestionById(params.questionId);
      if (q) {
        await this.store.recordExposures([session.userId], [
          {
            questionId: q.id,
            canonicalFactId: q.canonicalFactId,
            category: q.category,
            subcategory: q.subcategory,
            lastMode: session.mode,
            exposureSource: "solo_submit",
            outcome: outcome === "correct" || outcome === "incorrect" ? "answered" : outcome,
          },
        ]);
      }
      if (allDone) {
        const vals = Object.values(nextAnswers);
        const totalScore = vals.reduce((s, v) => s + v.pointsDelta, 0);
        const correctCnt = vals.filter((v) => v.outcome === "correct").length;
        const skippedCnt = vals.filter((v) => v.outcome === "skipped").length;
        const perfectCnt = vals.filter((v) => v.pointsDelta >= 200).length;
        await this.store.updateStats(session.userId, (prev) => ({
          ...prev,
          gamesPlayed: prev.gamesPlayed + 1,
          bestScore: Math.max(prev.bestScore, totalScore),
          totalCorrect: prev.totalCorrect + correctCnt,
          totalAnswered: prev.totalAnswered + (vals.length - skippedCnt),
          totalSkipped: prev.totalSkipped + skippedCnt,
          perfectSpeedCount: prev.perfectSpeedCount + perfectCnt,
        }));
      }
    }

    return {
      ok: true,
      outcome,
      pointsDelta,
      correctIndex: secret.correctIndex,
      explanation: secret.explanation,
    };
  }

  /**
   * Computes 50:50 eliminations or weighted Audience Poll server-side without revealing `correctIndex`.
   */
  async getPowerUpHint(params: {
    sessionId: string;
    userId: string | null;
    questionId: string;
    kind: "fiftyFifty" | "audiencePoll";
  }): Promise<
    | { ok: true; eliminatedIndices?: number[]; pollPercentages?: number[] }
    | { ok: false; status: number; error: string }
  > {
    const session = await this.store.getSoloSession(params.sessionId);
    if (!session) return { ok: false, status: 404, error: "Solo session not found." };
    if (session.userId && session.userId !== params.userId) {
      return { ok: false, status: 403, error: "Session belongs to another TRC account." };
    }
    const secret = session.secretAnswers[params.questionId];
    if (!secret) {
      return { ok: false, status: 404, error: "Question not in session." };
    }

    if (params.kind === "fiftyFifty") {
      const wrong = [0, 1, 2, 3].filter((i) => i !== secret.correctIndex);
      const a = wrong[randomInt(0, wrong.length)];
      const remainingWrong = wrong.filter((i) => i !== a);
      const b = remainingWrong[randomInt(0, remainingWrong.length)];
      return { ok: true, eliminatedIndices: [a, b].sort((x, y) => x - y) };
    }

    const correctShare = randomInt(54, 73);
    let left = 100 - correctShare;
    const shares = [0, 0, 0, 0];
    const wrong = [0, 1, 2, 3].filter((i) => i !== secret.correctIndex);
    for (let i = 0; i < wrong.length; i++) {
      if (i === wrong.length - 1) {
        shares[wrong[i]] = left;
      } else {
        const piece = randomInt(4, Math.max(5, Math.floor(left / 2)));
        shares[wrong[i]] = piece;
        left -= piece;
      }
    }
    shares[secret.correctIndex] = correctShare;
    return { ok: true, pollPercentages: shares };
  }
}
