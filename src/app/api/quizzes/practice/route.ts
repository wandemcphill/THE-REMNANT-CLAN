import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ALL_QUIZ_PACK_IDS,
  isValidQuizPackId,
  QUIZ_PACK_BY_ID,
} from "@/lib/quiz-packs/catalog";
import {
  drawPackQuestions,
  getPackQuestionById,
  signPracticeToken,
  verifyPracticeToken,
} from "@/lib/quiz-packs/service";
import type { QuizPackDifficulty, QuizPackId } from "@/lib/quiz-packs/types";

export const dynamic = "force-dynamic";

const ALLOWED_DIFFICULTIES = new Set<QuizPackDifficulty | "mixed">([
  "easy",
  "medium",
  "hard",
  "mixed",
]);

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const action = String(body.action ?? "start");

  if (action === "start") {
    const rawPack = String(body.packId ?? "all_mixed");
    const packIds: QuizPackId[] =
      rawPack === "all_mixed"
        ? [...ALL_QUIZ_PACK_IDS]
        : isValidQuizPackId(rawPack)
          ? [rawPack]
          : [];

    if (packIds.length === 0) {
      return NextResponse.json({ error: "Unknown quiz question pack" }, { status: 400 });
    }

    const rawDiff = String(body.difficulty ?? "mixed") as QuizPackDifficulty | "mixed";
    const difficulty: QuizPackDifficulty | "mixed" = ALLOWED_DIFFICULTIES.has(rawDiff)
      ? rawDiff
      : "mixed";

    const rawCount = Number(body.count ?? 10);
    const count = Number.isFinite(rawCount)
      ? Math.max(5, Math.min(50, Math.trunc(rawCount)))
      : 10;

    const excludeList = Array.isArray(body.excludeFamilyIds)
      ? body.excludeFamilyIds.filter((x): x is string => typeof x === "string").slice(0, 500)
      : [];

    const seed = `practice:${randomUUID()}:${Date.now()}`;
    const drawn = drawPackQuestions({
      packIds,
      count,
      difficulty,
      seed,
      excludeFamilyIds: new Set(excludeList),
    });

    const practiceToken = signPracticeToken({
      ids: drawn.map((q) => q.id),
      issuedAt: Date.now(),
      packId: rawPack,
      difficulty,
    });

    return NextResponse.json({
      ok: true,
      practiceToken,
      packId: rawPack,
      packTitle:
        rawPack === "all_mixed"
          ? "All 18 Fields — Mixed Mega Pack"
          : QUIZ_PACK_BY_ID[rawPack as QuizPackId].title,
      difficulty,
      questions: drawn.map((q, idx) => ({
        id: q.id,
        order: idx,
        packId: q.packId,
        packTitle: QUIZ_PACK_BY_ID[q.packId].shortTitle,
        subcategory: q.subcategory,
        difficulty: q.difficulty,
        prompt: q.prompt,
        options: q.options,
        familyId: q.questionFamilyId,
      })),
    });
  }

  if (action === "answer") {
    const token = String(body.practiceToken ?? "");
    const questionId = String(body.questionId ?? "");
    const selectedIndex = Number(body.selectedIndex);

    const verified = verifyPracticeToken(token);
    if (!verified) {
      return NextResponse.json(
        { error: "Practice session expired or invalid. Start a fresh round." },
        { status: 400 },
      );
    }

    if (!verified.ids.includes(questionId)) {
      return NextResponse.json(
        { error: "Question does not belong to this practice round." },
        { status: 400 },
      );
    }

    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
      return NextResponse.json({ error: "Invalid option selected." }, { status: 400 });
    }

    const question = getPackQuestionById(questionId);
    if (!question) {
      return NextResponse.json({ error: "Question not found." }, { status: 404 });
    }

    const isCorrect = selectedIndex === question.correctIndex;
    const basePoints =
      question.difficulty === "hard" ? 20 : question.difficulty === "medium" ? 15 : 10;

    return NextResponse.json({
      ok: true,
      questionId: question.id,
      isCorrect,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      source: question.source,
      pointsAwarded: isCorrect ? basePoints : 0,
    });
  }

  return NextResponse.json({ error: "Unsupported practice action" }, { status: 400 });
}
