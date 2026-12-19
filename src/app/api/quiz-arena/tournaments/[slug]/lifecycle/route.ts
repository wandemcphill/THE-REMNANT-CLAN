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
    return unauthorizedResponse("Authentication required.");
  }

  const { slug } = await context.params;
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const rt = getQuizArenaRuntime();
  const t =
    (await rt.store.getTournamentBySlug(slug)) ??
    (await rt.store.getTournamentById(slug));
  if (!t) {
    return NextResponse.json({ ok: false, error: "Tournament not found." }, { status: 404 });
  }

  switch (body.action) {
    case "check_in": {
      const updated = await rt.store.updateParticipant(t.id, auth.userId, {
        checkedIn: true,
        status: "checked_in",
      });
      if (!updated) {
        return NextResponse.json(
          { ok: false, error: "Register as a contestant before checking in." },
          { status: 404 }
        );
      }
      return NextResponse.json({
        ok: true,
        tournament: await rt.tournaments.toClientTournament(t, auth.userId),
      });
    }

    case "pause":
    case "reopen": {
      if (t.organizerId !== auth.userId && !auth.isStaff) {
        return NextResponse.json({ ok: false, error: "Organizer only." }, { status: 403 });
      }
      if (t.status !== "UPCOMING" && t.status !== "REGISTRATION_PAUSED") {
        return NextResponse.json(
          { ok: false, error: "Registration state cannot change once live." },
          { status: 409 }
        );
      }
      const nextStatus = body.action === "pause" ? "REGISTRATION_PAUSED" : "UPCOMING";
      const updated = await rt.store.updateTournament(t.id, { status: nextStatus });
      return NextResponse.json({
        ok: true,
        tournament: await rt.tournaments.toClientTournament(updated!, auth.userId),
      });
    }

    case "start": {
      const res = await rt.tournaments.startTournament({
        tournamentId: t.id,
        organizerId: auth.userId,
      });
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
      }
      return NextResponse.json({ ok: true, tournament: res.tournament });
    }

    case "cancel": {
      const res = await rt.tournaments.cancelTournament({
        tournamentId: t.id,
        actorUserId: auth.userId,
        isStaff: auth.isStaff,
      });
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
      }
      return NextResponse.json({ ok: true, tournament: res.tournament });
    }

    case "dispute": {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) {
        return NextResponse.json(
          { ok: false, error: "Dispute reason must be 3–500 characters." },
          { status: 400 }
        );
      }
      const dispute = await rt.store.createDispute({
        tournamentId: t.id,
        matchId: typeof body.matchId === "string" ? body.matchId : null,
        raisedBy: auth.userId,
        category:
          body.category === "payout_dispute" ||
          body.category === "suspicious_event" ||
          body.category === "collusion" ||
          body.category === "technical_failure"
            ? body.category
            : "result_dispute",
        reason,
        status: "open",
        resolutionNote: null,
        resolvedBy: null,
        resolvedAtIso: null,
      });
      if (t.settlementStatus === "pending") {
        await rt.store.updateTournament(t.id, { settlementStatus: "held_dispute" });
      }
      return NextResponse.json({ ok: true, dispute }, { status: 201 });
    }

    default:
      return NextResponse.json({ ok: false, error: "Unsupported lifecycle action." }, { status: 400 });
  }
}
