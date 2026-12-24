import SHARED_WORLD_KNOWLEDGE from '../../../src/lib/quiz-packs/data/shared-world-knowledge.json';
import type { PublishedQuizQuestion } from '../../../src/trc-quiz-arena/data/countrySubtopics';
import { createVerifiedQuestion } from '../questionFactory';

/** Build one Arena record per canonical shared fact; no pack-specific copies. */
export function buildSharedKnowledgeQuestions(): PublishedQuizQuestion[] {
  return SHARED_WORLD_KNOWLEDGE.flatMap((fact) => {
    const referenceYear =
      fact.sourceId === 'fort-wayne-zoo-education'
        ? 2011
        : fact.sourceId === 'usgs-hydro-geo' || fact.sourceId === 'unsd-m49'
          ? 2024
          : 2026;
    const common = {
      topic: fact.topic,
      difficulty: fact.arenaDifficulty,
      prompt: fact.prompt,
      correctAnswer: fact.answer,
      distractorPool: fact.distractors,
      explanation: fact.explanation,
      sourceRef: {
        sourceId: fact.sourceId,
        recordId: fact.sourceRecordId,
        referenceYear,
      },
    };
    const worldQuestion = createVerifiedQuestion({
      ...common,
      id: `shared-${fact.id}`,
      canonicalFactId: `shared-world:${fact.id}`,
      category: fact.arenaCategory,
      subcategory: fact.arenaSubcategory,
    });

    // Animal-life facts are shared with Science as well as World Knowledge.
    // Distinct category-specific IDs keep each Arena shard independently valid.
    if (fact.domain !== 'biology') return [worldQuestion];

    const scienceQuestion = createVerifiedQuestion({
      ...common,
      prompt: fact.sciencePrompt ?? fact.prompt,
      id: `shared-science-${fact.id}`,
      canonicalFactId: `shared-world:${fact.id}:science-education`,
      category: 'science-education',
      subcategory: 'animal-life',
    });
    return [worldQuestion, scienceQuestion];
  });
}
