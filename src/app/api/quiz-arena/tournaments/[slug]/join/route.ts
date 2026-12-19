import { NextResponse } from "next/server";
import {
  extractClientIp,
  getQuizArenaRuntime,
  resolveQuizArenaAuth,
  unauthorizedResponse,
} from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const auth = await resolveQuizArenaAuth();
  if (!auth.userId) {
    return unauthorizedResponse("Sign in with your TRC account to join as a contestant.");
  }

  const { slug } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const rt = getQuizArenaRuntime();
  const res = await rt.tournaments.joinTournament({
    tournamentIdOrSlug: slug,
    userId: auth.userId,
    roomCode: typeof body.roomCode === "string" ? body.roomCode : undefined,
    ipAddress: extractClientIp(request),
    idempotencyKey:
      typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    jurisdiction: typeof body.jurisdiction === "string" ? body.jurisdiction : undefined,
  });

  if (!res.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: res.code,
        error: res.error,
        retryAfterSeconds: "retryAfterSeconds" in res ? res.retryAfterSeconds : undefined,
      },
      { status: res.status }
    );
  }

  return NextResponse.json({ ok: true, tournament: res.tournament });
}
