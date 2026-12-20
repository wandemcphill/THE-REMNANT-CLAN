import { NextResponse } from "next/server";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";
import type {
  Difficulty,
  QuizCategoryId,
  SpecificCategoryId,
} from "@/games/trc-quiz-arena/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();

  const res = await rt.solo.startSoloSession({
    userId: auth.userId,
    guestSessionId:
      auth.userId
        ? null
        : typeof body.guestSessionId === "string"
          ? body.guestSessionId.slice(0, 80)
          : "guest-session",
    mode:
      body.mode === "daily"
        ? "daily"
        : body.mode === "ELADA_LADDER"
          ? "ELADA_LADDER"
          : "solo",
    competitiveMode:
      typeof body.competitiveMode === "string" ? body.competitiveMode : "SPEED_CHALLENGE",
    category: (typeof body.category === "string" ? body.category : "mixed") as QuizCategoryId,
    selectedCategories: Array.isArray(body.selectedCategories)
      ? (body.selectedCategories.filter((x) => typeof x === "string") as SpecificCategoryId[])
      : undefined,
    subtopic: typeof body.subtopic === "string" ? body.subtopic : undefined,
    difficulty: (typeof body.difficulty === "string" ? body.difficulty : "standard") as Difficulty,
    count: typeof body.count === "number" ? body.count : 10,
    seed: typeof body.seed === "number" ? body.seed : undefined,
  });

  return NextResponse.json({ ok: true, ...res });
}
