import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sha256Hex } from "@/lib/quiz-arena/compliance";
import { getPrivateQuestionById } from "@/lib/quiz-arena/question-service";
import { getQuizArenaRuntime, resolveQuizArenaAuth } from "@/lib/quiz-arena/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const { matchId } = await context.params;
  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();

  const match = await rt.store.getMatchById(matchId);
  if (!match) {
    return NextResponse.json({ ok: false, error: "Match not found." }, { status: 404 });
  }
  const [tournament, players] = await Promise.all([
    rt.store.getTournamentById(match.tournamentId),
    rt.store.listMatchPlayers(matchId),
  ]);
  if (!tournament) {
    return NextResponse.json({ ok: false, error: "Tournament not found." }, { status: 404 });
  }

  const isPlayer = Boolean(auth.userId && players.some((p) => p.userId === auth.userId));
  const { searchParams } = new URL(request.url);
  const spectatorRequested = searchParams.get("spectator") === "1";
  const specToken = searchParams.get("spectateToken")?.trim() ?? "";

  if (!isPlayer) {
    if (!tournament.allowSpectators) {
      return NextResponse.json({ ok: false, error: "Spectating is disabled." }, { status: 403 });
    }
    if (tournament.visibility === "PRIVATE" && tournament.organizerId !== auth.userId) {
      const h = specToken ? sha256Hex(specToken) : "";
      const valid =
        Boolean(tournament.spectateTokenHash) &&
        h.length === tournament.spectateTokenHash!.length &&
        timingSafeEqual(
          Buffer.from(h, "utf8"),
          Buffer.from(tournament.spectateTokenHash!, "utf8")
        );
      if (!valid) {
        return NextResponse.json({ ok: false, error: "Private spectator token required." }, { status: 403 });
      }
    }
  }

  const view = rt.matches.projectMatchForViewer(
    match,
    players,
    auth.userId,
    spectatorRequested || !isPlayer
  );

  // If authenticated spectator observes an already-revealed answer, record exposure so they cannot
  // carry unfair knowledge into a future match
  if (auth.userId && view.viewerRole === "spectator") {
    const qId =
      view.standard?.subPhase === "REVEALED"
        ? view.standard.currentQuestion?.id
        : view.elada &&
            (view.elada.stateName === "STAGE_1_ANSWER_EVALUATION" ||
              view.elada.stateName === "STAGE_2_ANSWER_EVALUATION" ||
              view.elada.stateName === "STAGE_3_ANSWER_EVALUATION")
          ? view.elada.activeQuestion?.id
          : null;
    if (qId) {
      const qObj = getPrivateQuestionById(qId);
      if (qObj) {
        await rt.store.recordExposures([auth.userId], [
          {
            questionId: qObj.id,
            canonicalFactId: qObj.canonicalFactId,
            category: qObj.category,
            subcategory: qObj.subcategory,
            lastMode: "tournament",
            lastTournamentId: tournament.id,
            lastMatchId: match.id,
            exposureSource: "spectator_reveal",
            outcome: "spectated",
          },
        ]);
      }
    }
  }

  return NextResponse.json({ ok: true, view });
}
