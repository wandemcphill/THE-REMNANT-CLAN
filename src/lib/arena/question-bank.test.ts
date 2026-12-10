import { describe, expect, it } from "vitest";
import {
  computeFactFingerprint,
  isQuestionEligibleForCompetition,
  NAIJA_QUIZ_CATEGORIES,
  NAIJA_QUIZ_COLLECTION_ID,
  type QuestionRecord,
  selectUnseenQuestionsForMatch,
} from "@/lib/arena/question-bank";

const NOW = 1_765_000_000_000;

function makeQ(overrides: Partial<QuestionRecord> & { id: string }): QuestionRecord {
  return {
    questionFamilyId: `fam-${overrides.id}`,
    prompt: `Prompt ${overrides.id}`,
    options: ["Alpha", "Beta", "Gamma", "Delta"],
    correctIndex: 0,
    explanation: "Verified fact.",
    category: "history",
    subcategory: "west_africa",
    difficulty: "medium",
    source: "TRC Editorial",
    provenance: "human_verified",
    reviewStatus: "approved",
    language: "en",
    collections: ["global"],
    ...overrides,
  };
}

describe("arena/question-bank", () => {
  it("blocks unapproved, draft, expired, or not-yet-valid questions from competitive play", () => {
    expect(isQuestionEligibleForCompetition(makeQ({ id: "1" }), NOW)).toBe(true);
    expect(
      isQuestionEligibleForCompetition(makeQ({ id: "2", reviewStatus: "draft" }), NOW)
    ).toBe(false);
    expect(
      isQuestionEligibleForCompetition(makeQ({ id: "3", reviewStatus: "in_review" }), NOW)
    ).toBe(false);
    expect(
      isQuestionEligibleForCompetition(makeQ({ id: "4", validUntil: NOW - 1 }), NOW)
    ).toBe(false);
    expect(
      isQuestionEligibleForCompetition(makeQ({ id: "5", validFrom: NOW + 1000 }), NOW)
    ).toBe(false);
  });

  it("prevents exposing any participant to the same underlying questionFamilyId even when rewritten", () => {
    const bank: QuestionRecord[] = [
      makeQ({
        id: "q-nigeria-1960-v1",
        questionFamilyId: "fam-nigeria-independence",
        prompt: "In what year did Nigeria gain independence?",
        collections: [NAIJA_QUIZ_COLLECTION_ID, "global"],
      }),
      makeQ({
        id: "q-nigeria-1960-v2-rewrite",
        questionFamilyId: "fam-nigeria-independence",
        prompt: "Nigeria became an independent nation in which year?",
        collections: [NAIJA_QUIZ_COLLECTION_ID, "global"],
      }),
      makeQ({
        id: "q-nollywood-1",
        questionFamilyId: "fam-living-in-bondage",
        category: "nollywood",
        collections: [NAIJA_QUIZ_COLLECTION_ID],
      }),
      makeQ({
        id: "q-music-1",
        questionFamilyId: "fam-afrobeat-fela",
        category: "music",
        collections: [NAIJA_QUIZ_COLLECTION_ID],
      }),
      makeQ({
        id: "q-ai-draft",
        questionFamilyId: "fam-draft",
        category: "music",
        reviewStatus: "draft",
        collections: [NAIJA_QUIZ_COLLECTION_ID],
      }),
    ];

    // User A already saw v1 of fam-nigeria-independence -> v2 rewrite MUST ALSO be excluded!
    const res = selectUnseenQuestionsForMatch({
      bank,
      participantExposedFamilyIds: {
        userA: new Set(["fam-nigeria-independence"]),
        userB: new Set(),
      },
      count: 3,
      collections: [NAIJA_QUIZ_COLLECTION_ID],
      seed: "seed-123",
      matchId: "match-55",
      nowMs: NOW,
    });

    expect(res.selected.map((q) => q.questionFamilyId).sort()).toEqual([
      "fam-afrobeat-fela",
      "fam-living-in-bondage",
    ]);
    expect(res.shortage).toBe(1);
    expect(res.newExposures).toHaveLength(4); // 2 questions * 2 participants
  });

  it("supports Naija Quiz as a first-class collection across global categories and normalizes fact fingerprints", () => {
    expect(NAIJA_QUIZ_CATEGORIES).toContain("nollywood");
    expect(NAIJA_QUIZ_CATEGORIES).toContain("governance");
    expect(NAIJA_QUIZ_CATEGORIES).toContain("current_affairs");

    const f1 = computeFactFingerprint("What is the capital of Nigeria?", "Abuja");
    const f2 = computeFactFingerprint("  what IS the capital of nigeria ", "abuja!");
    expect(f1).toBe(f2);
  });
});
