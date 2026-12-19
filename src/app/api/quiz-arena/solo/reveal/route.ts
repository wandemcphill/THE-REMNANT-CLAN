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
  const questionIds = Array.isArray(body.questionIds)
    ? body.questionIds.filter((x): x is string => typeof x === "string")
    : [];

  if (!sessionId || questionIds.length === 0) {
    return NextResponse.json(
      { ok: false, error: "sessionId and questionIds are required." },
      { status: 400 }
    );
  }

  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const res = await rt.solo.recordReveal({
    sessionId,
    userId: auth.userId,
    guestSessionId:
      auth.userId
        ? null
        : typeof body.guestSessionId === "string"
          ? body.guestSessionId
          : "guest-session",
    questionIds,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }
  return NextResponse.json({ ok: true, seenCount: res.seenCount });
}
