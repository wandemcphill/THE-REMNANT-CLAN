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
  const kind = body.kind === "audiencePoll" ? "audiencePoll" : body.kind === "fiftyFifty" ? "fiftyFifty" : null;
  if (!sessionId || !questionId || !kind) {
    return NextResponse.json(
      { ok: false, error: "sessionId, questionId, and kind are required." },
      { status: 400 }
    );
  }

  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const res = await rt.solo.getPowerUpHint({
    sessionId,
    userId: auth.userId,
    questionId,
    kind,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }
  return NextResponse.json(res);
}
