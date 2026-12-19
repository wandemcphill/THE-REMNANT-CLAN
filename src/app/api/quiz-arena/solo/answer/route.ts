import { NextResponse } from "next/server";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const questionId = typeof body.questionId === "string" ? body.questionId : "";
  if (!sessionId || !questionId) {
    return NextResponse.json(
      { ok: false, error: "sessionId and questionId are required." },
      { status: 400 }
    );
  }

  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const res = await rt.solo.submitSoloOutcome({
    sessionId,
    userId: auth.userId,
    guestSessionId:
      auth.userId
        ? null
        : typeof body.guestSessionId === "string"
          ? body.guestSessionId
          : "guest-session",
    questionId,
    selectedOptionIndex:
      typeof body.selectedOptionIndex === "number" ? body.selectedOptionIndex : null,
    skipped: Boolean(body.skipped),
    timedOut: Boolean(body.timedOut),
    elapsedMs: typeof body.elapsedMs === "number" ? body.elapsedMs : 0,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }

  return NextResponse.json(res);
}
