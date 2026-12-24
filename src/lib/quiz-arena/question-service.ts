import type { PublishedQuizQuestion } from "@/games/trc-quiz-arena/data/countrySubtopics";
import { SPECIFIC_CATEGORY_IDS } from "@/games/trc-quiz-arena/data/categories";
import { createPrng, shuffleWithRng } from "@/games/trc-quiz-arena/engine/prng";
import type {
  Difficulty,
  QuizCategoryId,
  QuizQuestion,
  SpecificCategoryId,
} from "@/games/trc-quiz-arena/types";
import {
  loadAllPrivateShardsSync,
  loadPrivateCategoryShardSync,
} from "./question-bank-disk";

export type QuestionExposureOutcome =
  | "answered"
  | "skipped"
  | "timeout"
  | "revealed"
  | "spectated";

export interface StoredExposureRow {
  userId: string;
  questionId: string;
  canonicalFactId?: string;
  category: string;
  subcategory?: string;
  lastMode: string;
  lastTournamentId?: string;
  lastMatchId?: string;
  exposureSource: string;
  outcome: QuestionExposureOutcome;
  fallbackUsed: boolean;
  exposureCount: number;
  firstSeenAtIso: string;
  lastSeenAtIso: string;
}

export interface SanitizedQuestion {
  id: string;
  canonicalFactId?: string;
  category: SpecificCategoryId;
  subcategory?: string;
  topic?: string;
  difficulty: Difficulty;
  countryCode?: string;
  flagAssetPath?: string;
  prompt: string;
  stimulusMode?: 'reading' | 'listening' | 'writing' | 'speaking';
  stimulusText?: string;
  options: [string, string, string, string];
  sourceRef?: {
    sourceId: string;
    recordId: string;
    referenceYear?: number;
  };
  licence?: string;
  attribution?: string;
  /** Omitted (undefined) until the server reveals the answer key! */
  correctIndex?: 0 | 1 | 2 | 3;
  /** Omitted (undefined) until reveal! */
  explanation?: string;
}

export function sanitizeQuestion(
  q: QuizQuestion | PublishedQuizQuestion,
  includeAnswerKey: boolean
): SanitizedQuestion {
  return {
    id: q.id,
    canonicalFactId: q.canonicalFactId,
    category: q.category,
    subcategory: q.subcategory,
    topic: q.topic,
    difficulty: q.difficulty,
    countryCode: q.countryCode,
    flagAssetPath: q.flagAssetPath,
    prompt: q.prompt,
    stimulusMode: q.stimulusMode,
    stimulusText: q.stimulusText,
    options: [q.options[0], q.options[1], q.options[2], q.options[3]],
    sourceRef: q.sourceRef,
    licence: q.licence,
    attribution: q.attribution,
    ...(includeAnswerKey
      ? {
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        }
      : {}),
  };
}

let byIdIndex: Map<string, PublishedQuizQuestion> | null = null;

export function getPrivateQuestionById(
  questionId: string
): PublishedQuizQuestion | null {
  if (!byIdIndex) {
    byIdIndex = new Map<string, PublishedQuizQuestion>();
    for (const q of loadAllPrivateShardsSync()) {
      byIdIndex.set(q.id, q);
    }
  }
  return byIdIndex.get(questionId) ?? null;
}

export function getPrivatePoolForFilter(params: {
  category: QuizCategoryId | SpecificCategoryId[];
  subtopic?: string;
  difficulty?: Difficulty;
}): PublishedQuizQuestion[] {
  let pool: PublishedQuizQuestion[];
  if (Array.isArray(params.category)) {
    const dedup = new Map<string, PublishedQuizQuestion>();
    for (const cat of params.category) {
      if ((SPECIFIC_CATEGORY_IDS as readonly string[]).includes(cat)) {
        for (const q of loadPrivateCategoryShardSync(cat)) {
          if (!dedup.has(q.id)) dedup.set(q.id, q);
        }
      }
    }
    pool = Array.from(dedup.values());
  } else if (params.category === "mixed") {
    pool = [...loadAllPrivateShardsSync()];
  } else {
    pool = [...loadPrivateCategoryShardSync(params.category)];
  }

  if (params.subtopic && params.subtopic !== "all") {
    pool = pool.filter((q) => q.subcategory === params.subtopic);
  }
  if (params.difficulty) {
    const diffFiltered = pool.filter((q) => q.difficulty === params.difficulty);
    if (diffFiltered.length > 0) {
      pool = diffFiltered;
    }
  }
  return pool;
}

/**
 * Selects fresh solo questions for a user (authenticated userId or isolated guestId):
 * 1. Filters out all seen questions + seen canonical facts for that user
 * 2. Balances across categories/subtopics using deterministic PRNG
 * 3. Uses least-recently-exposed fallback ONLY when fresh inventory is insufficient,
 *    never repeats a question inside one session, and explicitly flags fallbackUsed.
 */
export function selectSoloQuestions(params: {
  seenRows: readonly StoredExposureRow[];
  category: QuizCategoryId | SpecificCategoryId[];
  subtopic?: string;
  difficulty?: Difficulty;
  count: number;
  seed: number;
}): {
  questions: PublishedQuizQuestion[];
  freshCount: number;
  fallbackUsed: boolean;
} {
  const rng = createPrng(params.seed);
  const fullPool = getPrivatePoolForFilter({
    category: params.category,
    subtopic: params.subtopic,
    difficulty: params.difficulty,
  });

  const seenIdSet = new Set(params.seenRows.map((r) => r.questionId));
  const seenFactSet = new Set(
    params.seenRows
      .map((r) => r.canonicalFactId)
      .filter((f): f is string => Boolean(f))
  );

  const fresh = shuffleWithRng(
    fullPool.filter(
      (q) =>
        !seenIdSet.has(q.id) &&
        !(q.canonicalFactId && seenFactSet.has(q.canonicalFactId))
    ),
    rng
  );

  // Also widen difficulty inside same category/subtopic before touching already-seen items
  let widenedFresh: PublishedQuizQuestion[] = [];
  if (fresh.length < params.count && params.difficulty) {
    const pickedIds = new Set(fresh.map((q) => q.id));
    const broaderPool = getPrivatePoolForFilter({
      category: params.category,
      subtopic: params.subtopic,
    });
    widenedFresh = shuffleWithRng(
      broaderPool.filter(
        (q) =>
          !pickedIds.has(q.id) &&
          !seenIdSet.has(q.id) &&
          !(q.canonicalFactId && seenFactSet.has(q.canonicalFactId))
      ),
      rng
    );
  }

  const combinedFresh = [...fresh, ...widenedFresh];
  if (combinedFresh.length >= params.count) {
    return {
      questions: combinedFresh.slice(0, params.count),
      freshCount: params.count,
      fallbackUsed: false,
    };
  }

  // Least-recently-exposed explicit fallback (never duplicate within session)
  const chosenIds = new Set(combinedFresh.map((q) => q.id));
  const lastSeenByQ = new Map(
    params.seenRows.map((r) => [r.questionId, Date.parse(r.lastSeenAtIso) || 0])
  );
  const broaderFallbackPool = getPrivatePoolForFilter({
    category: params.category,
    subtopic: params.subtopic,
  })
    .filter((q) => !chosenIds.has(q.id))
    .sort((a, b) => (lastSeenByQ.get(a.id) ?? 0) - (lastSeenByQ.get(b.id) ?? 0));

  const needed = Math.max(0, params.count - combinedFresh.length);
  const fallbackItems = broaderFallbackPool.slice(0, needed);
  const result = [...combinedFresh, ...fallbackItems];

  return {
    questions: result,
    freshCount: combinedFresh.length,
    fallbackUsed: fallbackItems.length > 0,
  };
}

export type TournamentCohortDeckResult =
  | {
      ok: true;
      questions: PublishedQuizQuestion[];
      commonUnseenPoolSize: number;
      excludedParticipantSeenCount: number;
      excludedTournamentUsedCount: number;
      usedReservePool: boolean;
    }
  | {
      ok: false;
      insufficientInventory: true;
      availableCount: number;
      requiredCount: number;
      message: string;
    };

/**
 * Computes strictly common-unseen questions across ALL contestants in a tournament match.
 * Never yields personalized/different question sets per player, and never repeats
 * questions already played earlier in the same tournament.
 */
export function selectTournamentCohortDeck(params: {
  exposuresByUser: Map<string, StoredExposureRow[]>;
  participantUserIds: readonly string[];
  tournamentUsedQuestionIds: readonly string[];
  category: QuizCategoryId;
  subtopic?: string;
  difficulty?: Difficulty;
  count: number;
  seed: number;
}): TournamentCohortDeckResult {
  const rng = createPrng(params.seed);

  const seenQIds = new Set<string>();
  const seenFacts = new Set<string>();
  for (const uid of params.participantUserIds) {
    const rows = params.exposuresByUser.get(uid) ?? [];
    for (const row of rows) {
      seenQIds.add(row.questionId);
      if (row.canonicalFactId) seenFacts.add(row.canonicalFactId);
    }
  }

  const usedInTournament = new Set(params.tournamentUsedQuestionIds);
  const primaryPool = getPrivatePoolForFilter({
    category: params.category,
    subtopic: params.subtopic,
    difficulty: params.difficulty,
  });

  const primaryCommonUnseen = shuffleWithRng(
    primaryPool.filter(
      (q) =>
        !seenQIds.has(q.id) &&
        !(q.canonicalFactId && seenFacts.has(q.canonicalFactId)) &&
        !usedInTournament.has(q.id)
    ),
    rng
  );

  if (primaryCommonUnseen.length >= params.count) {
    return {
      ok: true,
      questions: primaryCommonUnseen.slice(0, params.count),
      commonUnseenPoolSize: primaryCommonUnseen.length,
      excludedParticipantSeenCount: seenQIds.size,
      excludedTournamentUsedCount: usedInTournament.size,
      usedReservePool: false,
    };
  }

  // Try verified reserve pool across mixed bank before refusing to launch match
  const chosenIds = new Set(primaryCommonUnseen.map((q) => q.id));
  const reservePool = loadAllPrivateShardsSync().filter(
    (q) =>
      !chosenIds.has(q.id) &&
      !seenQIds.has(q.id) &&
      !(q.canonicalFactId && seenFacts.has(q.canonicalFactId)) &&
      !usedInTournament.has(q.id) &&
      (!params.difficulty || q.difficulty === params.difficulty)
  );
  const reserveShuffled = shuffleWithRng(reservePool, rng);
  const combined = [...primaryCommonUnseen, ...reserveShuffled];

  if (combined.length >= params.count) {
    return {
      ok: true,
      questions: combined.slice(0, params.count),
      commonUnseenPoolSize: combined.length,
      excludedParticipantSeenCount: seenQIds.size,
      excludedTournamentUsedCount: usedInTournament.size,
      usedReservePool: true,
    };
  }

  return {
    ok: false,
    insufficientInventory: true,
    availableCount: combined.length,
    requiredCount: params.count,
    message: `Insufficient common unseen questions (${combined.length}/${params.count} available) across all match contestants. Replenish question inventory before launching this match.`,
  };
}
