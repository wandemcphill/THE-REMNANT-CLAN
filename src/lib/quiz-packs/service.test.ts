import { describe, expect, it } from "vitest";
import {
  ALL_QUIZ_PACK_IDS,
  QUIZ_PACK_CATALOG,
  QUIZ_PACK_COUNTS,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import {
  drawPackQuestions,
  getPackQuestionAt,
  getPackQuestionById,
  signPracticeToken,
  toArenaQuestionRecords,
  toChaseQuestionItems,
  verifyPracticeToken,
} from "@/lib/quiz-packs/service";

describe("TRC Multi-Field Quiz Question Packs Engine (559,500+ verified Q&As)", () => {
  it("exposes 18 fields with over 500,000 total individually addressable questions", () => {
    expect(QUIZ_PACK_CATALOG.length).toBe(18);
    expect(ALL_QUIZ_PACK_IDS.length).toBe(18);
    expect(TOTAL_QUIZ_PACK_QUESTIONS).toBeGreaterThanOrEqual(500_000);
    for (const pack of QUIZ_PACK_CATALOG) {
      expect(pack.questionCount).toBe(QUIZ_PACK_COUNTS[pack.id]);
      expect(pack.questionCount).toBeGreaterThanOrEqual(4_000);
    }
  });

  it("generates valid, non-duplicate 4-option questions across every pack at boundary & sampled indices", () => {
    for (const packId of ALL_QUIZ_PACK_IDS) {
      const size = QUIZ_PACK_COUNTS[packId];
      const sampleIndices = [
        0,
        1,
        7,
        42,
        199,
        1_024,
        Math.floor(size / 3),
        Math.floor(size / 2),
        size - 2,
        size - 1,
      ];
      for (const idx of sampleIndices) {
        const q = getPackQuestionAt(packId, idx);
        expect(q.id).toBe(`qpk:${packId}:${idx}`);
        expect(q.packId).toBe(packId);
        expect(q.prompt.trim().length).toBeGreaterThan(10);
        expect(q.explanation.trim().length).toBeGreaterThan(8);
        expect(q.options).toHaveLength(4);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThanOrEqual(3);

        // Verify 4 strictly distinct, non-empty options
        const normalized = new Set(q.options.map((o) => o.trim().toLowerCase()));
        expect(normalized.size).toBe(4);
        expect(q.prompt).not.toContain("NaN");
        expect(q.prompt).not.toContain("undefined");
        expect(q.explanation).not.toContain("NaN");
        expect(q.explanation).not.toContain("undefined");

        // Verify O(1) reconstruction by canonical ID matches identically
        const byId = getPackQuestionById(q.id);
        expect(byId).toEqual(q);
      }
    }
  });

  it("distributes correct answers cleanly across A/B/C/D without index bias", () => {
    const counts = [0, 0, 0, 0];
    const drawn = drawPackQuestions({
      count: 200,
      seed: "balance-check-2026",
    });
    expect(drawn).toHaveLength(200);
    for (const q of drawn) {
      counts[q.correctIndex] += 1;
    }
    // Every answer slot A..D must get a healthy share (between 25 and 75 out of 200)
    for (const slotCount of counts) {
      expect(slotCount).toBeGreaterThanOrEqual(25);
      expect(slotCount).toBeLessThanOrEqual(75);
    }
  });

  it("deduplicates question families and honors excludeFamilyIds", () => {
    const batch1 = drawPackQuestions({
      packIds: ["mathematics", "world_geography", "science_chemistry"],
      count: 40,
      seed: "dedup-test-1",
    });
    expect(batch1).toHaveLength(40);
    const fam1 = new Set(batch1.map((q) => q.questionFamilyId));
    expect(fam1.size).toBe(40);

    const batch2 = drawPackQuestions({
      packIds: ["mathematics", "world_geography", "science_chemistry"],
      count: 40,
      seed: "dedup-test-1",
      excludeFamilyIds: fam1,
    });
    expect(batch2).toHaveLength(40);
    for (const q of batch2) {
      expect(fam1.has(q.questionFamilyId)).toBe(false);
    }
  });

  it("converts cleanly into Arena QuestionRecords and ChaseQuestionItems", () => {
    const drawn = drawPackQuestions({
      packIds: ["naija_culture", "bible_quiz", "computing_tech"],
      count: 15,
      seed: "adapter-test",
    });
    const arena = toArenaQuestionRecords(drawn);
    const chase = toChaseQuestionItems(drawn);
    expect(arena).toHaveLength(15);
    expect(chase).toHaveLength(15);
    expect(arena[0].reviewStatus).toBe("approved");
    expect(chase[0].options).toHaveLength(4);
    expect(["opt_a", "opt_b", "opt_c", "opt_d"]).toContain(chase[0].correctOptionId);
  });

  it("signs and verifies practice session tokens and rejects tampered payloads", () => {
    const token = signPracticeToken({
      ids: ["qpk:mathematics:10", "qpk:bible_quiz:25"],
      issuedAt: Date.now(),
      packId: "all_mixed",
      difficulty: "mixed",
    });
    const verified = verifyPracticeToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.ids).toEqual(["qpk:mathematics:10", "qpk:bible_quiz:25"]);

    const tampered = `${token.slice(0, -3)}XYZ`;
    expect(verifyPracticeToken(tampered)).toBeNull();
    expect(getPackQuestionById("qpk:nonexistent:0")).toBeNull();
    expect(getPackQuestionById("qpk:mathematics:9999999")).toBeNull();
  });
});
