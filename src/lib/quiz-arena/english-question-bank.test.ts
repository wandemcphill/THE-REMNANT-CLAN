import { describe, expect, it } from "vitest";
import { loadPrivateCategoryShardSync } from "./question-bank-disk";
import { sanitizeQuestion } from "./question-service";

describe("IELTS Prep Quiz question bank", () => {
  const questions = loadPrivateCategoryShardSync("english-language");

  it("contains thousands of original English practice questions", () => {
    expect(questions.length).toBeGreaterThanOrEqual(2000);
  });

  it("has unique IDs and prompts with four distinct options", () => {
    expect(new Set(questions.map((question) => question.id)).size).toBe(questions.length);
    expect(new Set(questions.map((question) => question.prompt)).size).toBe(questions.length);

    for (const question of questions) {
      expect(question.category).toBe("english-language");
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options.map((option) => option.toLowerCase())).size).toBe(4);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(4);
      expect(question.explanation.length).toBeGreaterThan(8);
    }
  });

  it("contains listening, reading, writing and speaking practice stimuli", () => {
    const modes = new Set(
      questions
        .map((question) => question.stimulusMode)
        .filter((mode): mode is NonNullable<typeof mode> => Boolean(mode))
    );

    expect(modes).toEqual(new Set(["listening", "reading", "writing", "speaking"]));
  });

  it("keeps answer keys hidden until the server reveal", () => {
    const question = questions.find((item) => item.stimulusMode === "listening");
    expect(question).toBeDefined();
    if (!question) return;

    const unrevealed = sanitizeQuestion(question, false);
    const revealed = sanitizeQuestion(question, true);

    expect(unrevealed.correctIndex).toBeUndefined();
    expect(unrevealed.explanation).toBeUndefined();
    expect(unrevealed.stimulusText).toBe(question.stimulusText);
    expect(revealed.correctIndex).toBe(question.correctIndex);
    expect(revealed.explanation).toBe(question.explanation);
  });
});
