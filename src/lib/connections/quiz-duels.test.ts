import { describe, expect, it } from "vitest";
import { drawPackQuestions } from "@/lib/quiz-packs/service";
import { getQuizPackPoints, getSynchronizedDuelQuestionIndex } from "./quiz-duels";

describe("Connections shared quiz duels", () => {
  it("uses one server-defined question clock for both participants", () => {
    const start = "2026-12-20T12:00:00.000Z";
    const base = Date.parse(start);
    expect(getSynchronizedDuelQuestionIndex(start, 25, 10, base)).toBe(0);
    expect(getSynchronizedDuelQuestionIndex(start, 25, 10, base + 24_999)).toBe(0);
    expect(getSynchronizedDuelQuestionIndex(start, 25, 10, base + 25_000)).toBe(1);
    expect(getSynchronizedDuelQuestionIndex(start, 25, 10, base + 250_000)).toBe(10);
  });

  it("uses a stable seeded question sequence so both users see the same quiz", () => {
    const args = {
      packIds: ["bible_quiz"] as const,
      count: 10,
      difficulty: "mixed" as const,
      seed: "test-connections-shared-token",
    };
    const first = drawPackQuestions(args).map((question) => question.id);
    const second = drawPackQuestions(args).map((question) => question.id);
    expect(first).toHaveLength(10);
    expect(second).toEqual(first);
  });

  it("uses existing difficulty scoring and awards no points for incorrect answers", () => {
    expect(getQuizPackPoints("easy", true)).toBe(10);
    expect(getQuizPackPoints("medium", true)).toBe(15);
    expect(getQuizPackPoints("hard", true)).toBe(20);
    expect(getQuizPackPoints("hard", false)).toBe(0);
  });
});