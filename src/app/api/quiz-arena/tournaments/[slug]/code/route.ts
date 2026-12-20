import { NextResponse } from "next/server";
import {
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
    return unauthorizedResponse("Organizer authentication required.");
  }

  const { slug } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const rt = getQuizArenaRuntime();
  const t =
    (await rt.store.getTournamentBySlug(slug)) ??
    (await rt.store.getTournamentById(slug));
  if (!t) {
    return NextResponse.json({ ok: false, error: "Tournament not found." }, { status: 404 });
  }

  if (body.action === "lock" || body.action === "unlock") {
    const res = await rt.tournaments.setRoomLock({
      tournamentId: t.id,
      organizerId: auth.userId,
      locked: body.action === "lock",
    });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
    }
    return NextResponse.json(res);
  }

  const res = await rt.tournaments.rotateRoomCode({
    tournamentId: t.id,
    organizerId: auth.userId,
  });
  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }
  return NextResponse.json(res);
}
