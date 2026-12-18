import type { AIDifficulty } from "./ai-types";

export interface AIReasoningFactor {
  label: string;
  value: string;
  tone?: "positive" | "neutral" | "negative";
}

export interface AIReasoningReport {
  turnNumber: number;
  game: "scrabble" | "checkers";
  difficulty: AIDifficulty;
  moveLabel: string;
  evalLabel: string;
  evalValue: string;
  evalTone: "positive" | "neutral" | "caution";
  summary: string;
  factors: AIReasoningFactor[];
  alternative?: string;
  candidatesEvaluated: number;
}

export function formatCheckersEval(rawScore: number): {
  value: string;
  label: string;
  tone: "positive" | "neutral" | "caution";
} {
  if (rawScore >= 80000) return { value: "Winning", label: "Forced Win", tone: "positive" };
  if (rawScore <= -80000) return { value: "Lost", label: "Forced Loss", tone: "caution" };
  const rounded = Math.round(rawScore / 10) / 10;
  const displayVal = Object.is(rounded, -0) ? 0 : rounded;
  const value = `${displayVal > 0 ? "+" : ""}${displayVal.toFixed(1)}`;
  if (rawScore >= 140) return { value, label: "AI Winning", tone: "positive" };
  if (rawScore >= 35) return { value, label: "AI Edge", tone: "positive" };
  if (rawScore <= -140) return { value, label: "Player Winning", tone: "caution" };
  if (rawScore <= -35) return { value, label: "Player Edge", tone: "caution" };
  return { value, label: "Balanced", tone: "neutral" };
}

export function formatScrabbleEval(
  rawScore: number,
  strategicScore: number,
  difficulty: AIDifficulty,
): { value: string; label: string; tone: "positive" | "neutral" | "caution" } {
  if (difficulty === "beginner") {
    return {
      value: `+${rawScore} pts`,
      label: rawScore >= 24 ? "Strong Word" : "Steady Play",
      tone: rawScore >= 24 ? "positive" : "neutral",
    };
  }
  const value = `${strategicScore >= 0 ? "+" : ""}${strategicScore.toFixed(1)} eval`;
  if (strategicScore >= 32) return { value, label: "High-Value Play", tone: "positive" };
  if (strategicScore >= 16) return { value, label: "Solid Tempo", tone: "positive" };
  if (strategicScore < 8) return { value, label: "Tight Board", tone: "caution" };
  return { value, label: "Balanced Play", tone: "neutral" };
}
