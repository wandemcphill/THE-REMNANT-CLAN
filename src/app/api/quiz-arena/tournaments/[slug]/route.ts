import { NextResponse } from "next/server";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();

  const record =
    (await rt.store.getTournamentBySlug(slug)) ??
    (await rt.store.getTournamentById(slug));
  if (!record) {
    return NextResponse.json({ ok: false, error: "Tournament room not found." }, { status: 404 });
  }

  const dto = await rt.tournaments.toClientTournament(record, auth.userId);
  return NextResponse.json({ ok: true, tournament: dto });
}
