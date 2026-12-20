import { NextResponse } from "next/server";
import {
  getQuizArenaRuntime,
  resolveQuizArenaAuth,
  unauthorizedResponse,
} from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const auth = await resolveQuizArenaAuth();
  if (!auth.userId) {
    return unauthorizedResponse("Authenticated contestant account required.");
  }

  const { matchId } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.action || typeof body.action !== "object") {
    return NextResponse.json({ ok: false, error: "action object required." }, { status: 400 });
  }

  const rt = getQuizArenaRuntime();
  const res = await rt.matches.dispatchAction({
    matchId,
    actorUserId: auth.userId,
    clientActionId:
      typeof body.clientActionId === "string" ? body.clientActionId.slice(0, 80) : undefined,
    action: body.action as Parameters<typeof rt.matches.dispatchAction>[0]["action"],
  });

  if (!res.ok) {
    return NextResponse.json(
      { ok: false, code: res.code, error: res.error },
      { status: res.status }
    );
  }

  return NextResponse.json({ ok: true, view: res.view });
}
