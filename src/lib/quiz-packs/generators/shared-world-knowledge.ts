import { makePackQuestion } from "@/lib/quiz-packs/prng";
import SHARED_WORLD_KNOWLEDGE from "@/lib/quiz-packs/data/shared-world-knowledge.json";
import type {
  CanonicalPackQuestion,
  QuizPackId,
} from "@/lib/quiz-packs/types";

type SharedWorldKnowledgeFact = (typeof SHARED_WORLD_KNOWLEDGE)[number];
const FACTS = SHARED_WORLD_KNOWLEDGE as readonly SharedWorldKnowledgeFact[];

export const SHARED_PACK_START_INDEX: Partial<Record<QuizPackId, number>> = {
  general_knowledge: 28_000,
  science_biology: 24_000,
  world_geography: 52_000,
  science_physics: 36_000,
  world_history: 32_000,
  naija_culture: 26_000,
  computing_tech: 44_000,
  sports_athletics: 20_000,
  science_chemistry: 40_000,
  astronomy_space: 18_000,
  mathematics: 90_000,
  business_finance: 28_000,
  law_civics: 15_000,
  logic_puzzles: 28_000,
  english_literature: 32_000,
  music_film_arts: 18_000,
  bible_quiz: 24_000,
};

/**
 * A single curated fact can serve multiple relevant subjects without cloning
 * its knowledge into separate banks. Its family ID remains shared across packs.
 */
export function getSharedWorldKnowledgeFactsForPack(packId: QuizPackId) {
  return FACTS.filter((fact) => (fact.packIds as readonly string[]).includes(packId));
}

export function generateSharedWorldKnowledgeQuestion(
  packId: QuizPackId,
  index: number,
): CanonicalPackQuestion {
  const pool = getSharedWorldKnowledgeFactsForPack(packId);
  if (pool.length === 0) {
    throw new Error(`No shared world-knowledge facts are registered for ${packId}`);
  }

  const startIndex = SHARED_PACK_START_INDEX[packId];
  if (startIndex === undefined) throw new Error(`No shared-bank offset is registered for ${packId}`);
  const safeIndex = ((Math.trunc(index) % pool.length) + pool.length) % pool.length;
  const fact = pool[safeIndex];
  const packSubcategories = fact.packSubcategoryByPack as Partial<Record<QuizPackId, string>>;
  const question = makePackQuestion({
    packId,
    index: startIndex + safeIndex,
    familyKey: `shared-world:${fact.id}`,
    subcategory: packSubcategories[packId] ?? "world_knowledge",
    difficulty: fact.difficulty as "easy" | "medium" | "hard",
    prompt: fact.prompt,
    correctAnswer: fact.answer,
    distractors: fact.distractors,
    explanation: fact.explanation,
    source: fact.sourceLabel,
  });

  // Cross-pack identity: a fact played in General Knowledge is still "seen"
  // when the same fact appears later in Biology or World Geography.
  return {
    ...question,
    questionFamilyId: `qfam-shared-world-${fact.id}`,
  };
}

export function getSharedWorldKnowledgeQuestionCount(packId: QuizPackId): number {
  return getSharedWorldKnowledgeFactsForPack(packId).length;
}
