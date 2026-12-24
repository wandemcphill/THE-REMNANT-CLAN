import { makePackQuestion } from "@/lib/quiz-packs/prng";
import SHARED_WORLD_KNOWLEDGE from "@/lib/quiz-packs/data/shared-world-knowledge.json";
import type {
  CanonicalPackQuestion,
  QuizPackId,
} from "@/lib/quiz-packs/types";

type SharedWorldKnowledgeFact = (typeof SHARED_WORLD_KNOWLEDGE)[number];
const FACTS = SHARED_WORLD_KNOWLEDGE as readonly SharedWorldKnowledgeFact[];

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

  const safeIndex = ((Math.trunc(index) % pool.length) + pool.length) % pool.length;
  const fact = pool[safeIndex];
  const packSubcategories = fact.packSubcategoryByPack as Partial<Record<QuizPackId, string>>;
  const question = makePackQuestion({
    packId,
    index: (packId === "general_knowledge" ? 28_000 : packId === "science_biology" ? 24_000 : 52_000) + safeIndex,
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
