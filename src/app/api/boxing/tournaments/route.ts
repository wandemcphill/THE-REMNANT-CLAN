import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import {
  getBoxingService,
  handleBoxingError,
  readJsonBody,
  withAuthenticatedMember,
} from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const service = getBoxingService();
    const [settings, tournaments] = await Promise.all([
      service.getSettings(),
      service.listTournaments(),
    ]);
    return NextResponse.json({
      ok: true,
      tournamentsEnabled: settings.tournamentsEnabled,
      paidTournamentsEnabled: settings.paidTournamentsEnabled,
      tournaments,
    });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    if (body.action === "create") {
      const title = sanitizeText(body.title, 80);
      const division = sanitizeText(body.division, 32) || "Open";
      const maxP = [4, 8, 16, 32].includes(Number(body.maxParticipants))
        ? (Number(body.maxParticipants) as 4 | 8 | 16 | 32)
        : 8;
      const bracketType = body.bracketType === "round_robin" ? "round_robin" : "single_elimination";
      const created = await getBoxingEcosystemService().createMemberTournament({
        userId,
        title,
        division,
        bracketType,
        maxParticipants: maxP,
        equalised: Boolean(body.equalised),
      });
      return NextResponse.json({ ok: true, tournament: created }, { status: 201 });
    }

    const tournamentId = sanitizeText(body.tournamentId, 64);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!tournamentId || !fighterId) {
      return NextResponse.json(
        { ok: false, error: "tournamentId and fighterId are required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const res = await service.registerFighterForTournament({
      userId,
      tournamentId,
      fighterId,
    });
    return NextResponse.json({ ok: true, ...res }, { status: 201 });
  });
}
