import { describe, expect, it } from "vitest";
import { INVENTIONS } from "@/lib/quiz-packs/data/sports-arts-finance-law-gk";
import {
  ALL_QUIZ_PACK_IDS,
  QUIZ_PACK_CATALOG,
  QUIZ_PACK_COUNTS,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import {
  drawPackQuestions,
  getCanonicalPackQuestionFamilyId,
  getPackQuestionAt,
  getPackQuestionById,
  signPracticeToken,
  toArenaQuestionRecords,
  toChaseQuestionItems,
  verifyPracticeToken,
} from "@/lib/quiz-packs/service";

describe("TRC Multi-Field Quiz Question Packs Engine (559,642+ addressable variants)", () => {
  it("exposes 18 fields and accurately counts generated question variations", () => {
    expect(QUIZ_PACK_CATALOG.length).toBe(18);
    expect(ALL_QUIZ_PACK_IDS.length).toBe(18);
    expect(TOTAL_QUIZ_PACK_QUESTIONS).toBe(559_642);
    for (const pack of QUIZ_PACK_CATALOG) {
      expect(pack.questionCount).toBe(QUIZ_PACK_COUNTS[pack.id]);
      expect(pack.questionCount).toBeGreaterThanOrEqual(4_000);
    }
  });

  it("generates valid, four-option questions at boundary and sampled indices", () => {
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

        const normalized = new Set(q.options.map((o) => o.trim().toLowerCase()));
        expect(normalized.size).toBe(4);
        expect(q.prompt).not.toContain("NaN");
        expect(q.prompt).not.toContain("undefined");
        expect(q.explanation).not.toContain("NaN");
        expect(q.explanation).not.toContain("undefined");
        expect(getPackQuestionById(q.id)).toEqual(q);
      }
    }
  });


  it("deduplicates generated prompt and answer variants even when distractors rotate", () => {
    const first = getPackQuestionAt("general_knowledge", 0);
    const rotated = getPackQuestionAt("general_knowledge", 4 * INVENTIONS.length);
    expect(first.prompt).toBe(rotated.prompt);
    expect(first.options[first.correctIndex]).toBe(rotated.options[rotated.correctIndex]);
    expect(first.questionFamilyId).not.toBe(rotated.questionFamilyId);
    expect(getCanonicalPackQuestionFamilyId(first)).toBe(getCanonicalPackQuestionFamilyId(rotated));
  });

  it("reuses one canonical animal fact across General Knowledge and Biology", () => {
    const general = getPackQuestionAt("general_knowledge", 28_000);
    const biology = getPackQuestionAt("science_biology", 24_000);
    expect(general.prompt).toBe("What is a young goat called?");
    expect(general.prompt).toBe(biology.prompt);
    expect(general.questionFamilyId).toBe(biology.questionFamilyId);
    expect(general.options[general.correctIndex]).toBe("Kid");
    expect(biology.options[biology.correctIndex]).toBe("Kid");
  });

  it("reuses continent and geography facts across General Knowledge and Geography", () => {
    const general = getPackQuestionAt("general_knowledge", 28_050);
    const geography = getPackQuestionAt("world_geography", 52_000);
    expect(general.prompt).toBe("Which continent has the greatest land area?");
    expect(general.prompt).toBe(geography.prompt);
    expect(general.questionFamilyId).toBe(geography.questionFamilyId);
    expect(general.options[general.correctIndex]).toBe("Asia");
    expect(geography.options[geography.correctIndex]).toBe("Asia");
  });

  it("includes animal-life and geography learning themes in the shared pools", () => {
    const animal = getPackQuestionAt("science_biology", 24_011);
    const groupName = getPackQuestionAt("general_knowledge", 28_028);
    const geography = getPackQuestionAt("world_geography", 52_020);
    expect(animal.subcategory).toBe("animal_life");
    expect(groupName.prompt).toContain("collective noun");
    expect(geography.prompt).toContain("Alps");
  });

  it("distributes correct answers across A/B/C/D without index bias", () => {
    const counts = [0, 0, 0, 0];
    const drawn = drawPackQuestions({
      count: 200,
      seed: "balance-check-2026",
    });
    expect(drawn).toHaveLength(200);
    for (const q of drawn) counts[q.correctIndex] += 1;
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
    for (const q of batch2) expect(fam1.has(q.questionFamilyId)).toBe(false);
  });

  it("converts cleanly into Arena QuestionRecords and CHASE QuestionItems", () => {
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

  it("signs and verifies practice tokens and rejects tampered payloads", () => {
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
