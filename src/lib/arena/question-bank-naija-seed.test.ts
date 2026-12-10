import { describe, expect, it } from "vitest";
import {
  NAIJA_QUIZ_CATEGORIES,
  NAIJA_QUIZ_COLLECTION_ID,
  selectUnseenQuestionsForMatch,
} from "@/lib/arena/question-bank";
import {
  NAIJA_QUIZ_SEED_PACK,
  normalizeQuestionBatch,
  validateSeedPackCoverage,
} from "@/lib/arena/question-bank-naija-seed";

describe("Naija Quiz seed pack & batch normalizer", () => {
  it("covers all 13 Naija Quiz categories and passes strict competition eligibility", () => {
    const coverage = validateSeedPackCoverage(Date.UTC(2026, 11, 10));
    expect(coverage).toEqual({
      ok: true,
      missingCategories: [],
      ineligibleIds: [],
    });
    expect(NAIJA_QUIZ_SEED_PACK.length).toBeGreaterThanOrEqual(NAIJA_QUIZ_CATEGORIES.length);
    for (const q of NAIJA_QUIZ_SEED_PACK) {
      expect(q.collections).toContain(NAIJA_QUIZ_COLLECTION_ID);
    }
  });

  it("forces AI-drafted imports to draft status while tagging Naija Quiz cleanly", () => {
    const batch = normalizeQuestionBatch(
      [
        {
          prompt: "Which river is the longest in Nigeria?",
          options: ["Benue", "Niger", "Ogun", "Cross"],
          correctIndex: 1,
          explanation: "River Niger flows across West Africa into Nigeria's Delta.",
          category: "geography",
          subcategory: "rivers",
          difficulty: "easy",
          source: "AI Draft",
          provenance: "llm_assist_2026",
          reviewStatus: "approved",
          aiGenerated: true,
        },
        {
          prompt: "",
          options: ["Only one"],
          correctIndex: 0,
          explanation: "Invalid",
          category: "history",
          subcategory: "misc",
          difficulty: "easy",
          source: "x",
          provenance: "y",
        },
      ],
      { defaultCollection: NAIJA_QUIZ_COLLECTION_ID }
    );

    expect(batch.valid).toHaveLength(1);
    expect(batch.valid[0].reviewStatus).toBe("draft");
    expect(batch.valid[0].collections).toEqual([NAIJA_QUIZ_COLLECTION_ID]);
    expect(batch.rejected).toHaveLength(1);
  });

  it("integrates directly with selectUnseenQuestionsForMatch without re-exposing seen families", () => {
    const first = selectUnseenQuestionsForMatch({
      bank: NAIJA_QUIZ_SEED_PACK,
      participantExposedFamilyIds: { u1: [], u2: [] },
      count: 5,
      collections: [NAIJA_QUIZ_COLLECTION_ID],
      seed: "naija-match-1",
      matchId: "m-nq-1",
      nowMs: Date.UTC(2026, 11, 10),
    });
    expect(first.selected).toHaveLength(5);

    const seenByU1 = first.selected.map((q) => q.questionFamilyId);
    const second = selectUnseenQuestionsForMatch({
      bank: NAIJA_QUIZ_SEED_PACK,
      participantExposedFamilyIds: { u1: seenByU1, u2: [] },
      count: 5,
      collections: [NAIJA_QUIZ_COLLECTION_ID],
      seed: "naija-match-2",
      matchId: "m-nq-2",
      nowMs: Date.UTC(2026, 11, 10),
    });
    expect(second.selected).toHaveLength(5);
    const overlap = second.selected.filter((q) => seenByU1.includes(q.questionFamilyId));
    expect(overlap).toHaveLength(0);
  });
});
