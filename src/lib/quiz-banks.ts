import type { QuizTheme } from "@/types/database";
import { QUIZ_BANK_LABELS } from "@/lib/quiz-bank-labels";
import { ALL_QUIZ_PACK_IDS } from "@/lib/quiz-packs/catalog";
import { drawPackQuestions } from "@/lib/quiz-packs/service";
import type { QuizPackDifficulty } from "@/lib/quiz-packs/types";

export interface ReadyQuizQuestion {
  prompt: string;
  options: string[];
  correct_index: number;
  fun_fact: string;
}

function toReadyQuestions(
  theme: QuizTheme,
  count: number,
  seed: string,
  difficulty: QuizPackDifficulty | "mixed" = "mixed",
): ReadyQuizQuestion[] {
  return drawPackQuestions({
    packIds: [theme],
    count,
    difficulty,
    seed,
  }).map((q) => ({
    prompt: q.prompt,
    options: [...q.options],
    correct_index: q.correctIndex,
    fun_fact: q.explanation,
  }));
}

/**
 * Draws a fresh, randomized live quiz round from the 559,500+ multi-field TRC Quiz Pack Engine.
 * Answer keys stay strictly on the server — never import this module from a client component.
 */
export function drawReadyQuizPack(input: {
  theme: QuizTheme;
  count?: number;
  difficulty?: QuizPackDifficulty | "mixed";
  seed?: string;
}): ReadyQuizQuestion[] {
  const safeCount = Math.max(4, Math.min(30, Math.trunc(input.count ?? 10)));
  const seed = input.seed ?? `${input.theme}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  return toReadyQuestions(input.theme, safeCount, seed, input.difficulty ?? "mixed");
}

/**
 * Backward-compatible default banks for all 18 QuizTheme packs (server-only).
 * Live pack launches should call `drawReadyQuizPack` for fresh non-repeating rounds.
 */
export const READY_QUIZ_BANKS: Record<QuizTheme, { questions: ReadyQuizQuestion[] }> =
  Object.fromEntries(
    ALL_QUIZ_PACK_IDS.map((theme) => [
      theme,
      { questions: toReadyQuestions(theme, 10, `trc-default-pack:${theme}`) },
    ]),
  ) as Record<QuizTheme, { questions: ReadyQuizQuestion[] }>;

export function quizPackTitle(theme: QuizTheme, requested: string): string {
  const trimmed = requested.trim();
  if (trimmed) return trimmed;
  const label = QUIZ_BANK_LABELS[theme]?.label ?? "TRC Quiz Pack";
  return `${label} — LIVE Round`;
}
