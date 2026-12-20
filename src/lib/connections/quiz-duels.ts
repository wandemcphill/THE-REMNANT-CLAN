export function getSynchronizedDuelQuestionIndex(
  startedAtIso: string,
  questionSeconds: number,
  questionCount: number,
  nowMs = Date.now(),
): number {
  const startMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startMs) || !Number.isFinite(questionSeconds) || questionSeconds <= 0) return 0;
  const count = Math.max(0, Math.trunc(questionCount));
  const elapsedMs = Math.max(0, nowMs - startMs);
  return Math.min(count, Math.floor(elapsedMs / (Math.trunc(questionSeconds) * 1000)));
}

export function getQuizPackPoints(
  difficulty: "easy" | "medium" | "hard",
  correct: boolean,
): number {
  if (!correct) return 0;
  return difficulty === "hard" ? 20 : difficulty === "medium" ? 15 : 10;
}