import { randomUUID } from "node:crypto";
import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import type { QuestionRecord } from "@/lib/arena/question-bank";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import {
  MatchmakingQueue,
  type MatchmakingQueueMode,
  type QueueTicket,
} from "@/lib/arena/matchmaking-leaderboards";
import type { OrchestratedEngineState } from "@/lib/arena/match-orchestrator";
import { CHASE_QUESTION_SEED_PACK, type ChaseQuestionItem } from "@/lib/games/chase-question-seed";
import { createChaseMatch, type ChaseRulesConfig } from "@/lib/games/chase";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";

export const SERVER_QUEUE_RATING = 1000;

export function allReadyGroups(
  tickets: readonly QueueTicket[],
  nowMs: number
): Array<{ participantIds: string[] }> {
  const queue = new MatchmakingQueue();
  for (const ticket of tickets) queue.enqueue(ticket);
  return queue.matchReadyGroups(nowMs).map((ready) => ({
    participantIds: ready.participantIds,
  }));
}

export function groupForUser(
  tickets: readonly QueueTicket[],
  userId: string,
  nowMs: number
): { participantIds: string[] } | null {
  const group = allReadyGroups(tickets, nowMs).find((ready) =>
    ready.participantIds.includes(userId)
  );
  return group ?? null;
}

/** True only when every claimed ticket is still waiting at the same timestamp. */
export function claimKeepsEveryTicket(
  waiting: readonly { userId: string; enqueuedAtMs: number }[],
  claimed: readonly { userId: string; enqueuedAtMs: number }[]
): boolean {
  if (claimed.length < 2) return false;
  return claimed.every((member) =>
    waiting.some(
      (row) => row.userId === member.userId && row.enqueuedAtMs === member.enqueuedAtMs
    )
  );
}

export async function loadQuizArenaRuntimeBank(db: {
  from: (table: string) => any;
}): Promise<QuestionRecord[]> {
  try {
    const { data, error } = await db
      .from("trc_questions")
      .select(
        "id, question_family_id, prompt, options, correct_index, explanation, category, subcategory, difficulty, source, provenance, review_status, language",
      )
      .eq("review_status", "approved")
      .limit(200);
    if (error || !Array.isArray(data) || data.length === 0) {
      return [...NAIJA_QUIZ_SEED_PACK];
    }
    const dbRecords: QuestionRecord[] = [];
    const seenPrompts = new Set<string>();
    for (const row of data as Array<Record<string, unknown>>) {
      const options = Array.isArray(row.options)
        ? row.options.map((o) => String(o)).filter((o) => o.length > 0)
        : [];
      const correctIndex = Number(row.correct_index ?? -1);
      const prompt = String(row.prompt ?? "").trim();
      if (!prompt || options.length < 2 || correctIndex < 0 || correctIndex >= options.length) {
        continue;
      }
      const normPrompt = prompt.toLowerCase();
      if (seenPrompts.has(normPrompt)) continue;
      seenPrompts.add(normPrompt);
      const diff = String(row.difficulty ?? "medium");
      dbRecords.push({
        id: String(row.id),
        questionFamilyId: String(row.question_family_id || row.id),
        prompt,
        options,
        correctIndex,
        explanation: String(row.explanation ?? ""),
        category: String(row.category ?? "culture"),
        subcategory: String(row.subcategory ?? "general"),
        difficulty: diff === "easy" || diff === "hard" ? diff : "medium",
        source: String(row.source ?? "TRC Editorial Question Bank"),
        provenance: String(row.provenance ?? "trc_questions"),
        reviewStatus: "approved",
        language: String(row.language ?? "en"),
        collections: ["naija_quiz", "global"],
      });
    }
    // Merge with curated Naija Quiz seed pack so every category stays populated
    for (const seed of NAIJA_QUIZ_SEED_PACK) {
      if (!seenPrompts.has(seed.prompt.toLowerCase())) {
        seenPrompts.add(seed.prompt.toLowerCase());
        dbRecords.push(seed);
      }
    }
    return dbRecords.length >= 5 ? dbRecords : [...NAIJA_QUIZ_SEED_PACK];
  } catch {
    return [...NAIJA_QUIZ_SEED_PACK];
  }
}

export function buildQueuedQuizMatch(input: {
  mode: MatchmakingQueueMode;
  participantIds: readonly string[];
  serverRngSalt: string;
  nowMs: number;
  matchId?: string;
  quizBank?: ReadonlyArray<QuestionRecord>;
}): {
  matchId: string;
  initialEngine: OrchestratedEngineState;
  initialEvents: ArenaEventEnvelope[];
} {
  const salt = input.serverRngSalt.trim();
  if (!salt) {
    throw new Error("Competitive Arena matches require TRC_ARENA_RNG_SALT.");
  }
  const matchId = input.matchId ?? randomUUID();
  const quizMode = input.mode === "three_player" ? "three_player" : "duel_1v1";
  const bank =
    input.quizBank && input.quizBank.length >= 5 ? input.quizBank : NAIJA_QUIZ_SEED_PACK;
  const { state, events } = createQuizArenaMatch({
    matchId,
    mode: quizMode,
    participantIds: [...input.participantIds],
    participantExposedFamilyIds: {},
    bank,
    questionCount: 5,
    seed: `${salt}:${matchId}`,
    nowMs: input.nowMs,
  });
  return {
    matchId,
    initialEngine: { gameType: "quiz_arena", state },
    initialEvents: events,
  };
}

export function buildQueuedMatch(input: {
  mode: MatchmakingQueueMode;
  participantIds: readonly string[];
  serverRngSalt: string;
  nowMs: number;
  matchId?: string;
  chaseBank?: ReadonlyArray<ChaseQuestionItem>;
  chaseRules?: Partial<ChaseRulesConfig>;
  quizBank?: ReadonlyArray<QuestionRecord>;
}): {
  matchId: string;
  initialEngine: OrchestratedEngineState;
  initialEvents: ArenaEventEnvelope[];
} {
  if (
    input.mode === "chase_2p" ||
    input.mode === "chase_3p" ||
    input.mode === "chase_4p"
  ) {
    const salt = input.serverRngSalt.trim();
    if (!salt) {
      throw new Error("Competitive Arena matches require TRC_ARENA_RNG_SALT.");
    }
    const matchId = input.matchId ?? randomUUID();
    const state = createChaseMatch({
      matchId,
      mode: input.mode,
      participantIds: [...input.participantIds],
      bank:
        input.chaseBank && input.chaseBank.length >= 63
          ? input.chaseBank
          : CHASE_QUESTION_SEED_PACK,
      seed: `${salt}:${matchId}`,
      nowMs: input.nowMs,
      rules: input.chaseRules,
      isRanked: true,
    });
    const startEvent = createArenaEvent({
      matchId,
      gameType: "chase",
      type: "match.started",
      seq: 1,
      occurredAtMs: input.nowMs,
      broadcastDelayMs: 0,
      visibility: "public",
      idempotencyKey: `${matchId}:start`,
      payload: {
        mode: input.mode,
        stageNumber: 1,
        hotSeatUserId: state.currentTurn?.hotSeatUserId ?? null,
      },
    });
    return {
      matchId,
      initialEngine: { gameType: "chase", state, seq: 1 },
      initialEvents: [startEvent],
    };
  }

  return buildQueuedQuizMatch(input);
}
