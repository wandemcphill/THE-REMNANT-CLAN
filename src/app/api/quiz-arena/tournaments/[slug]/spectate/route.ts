import { NextResponse } from "next/server";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const res = await rt.tournaments.authorizeSpectator({
    tournamentIdOrSlug: slug,
    viewerUserId: auth.userId,
    spectatorToken:
      typeof body.spectatorToken === "string" ? body.spectatorToken : undefined,
  });

  if (!res.allowed) {
    return NextResponse.json(
      { ok: false, allowed: false, reason: res.reason },
      { status: res.status }
    );
  }

  return NextResponse.json({
    ok: true,
    allowed: true,
    spectatorSessionId: res.spectatorSessionId,
    tournament: res.tournament,
  });
}
