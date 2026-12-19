import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import type { FightRequestKind } from "@/lib/boxing/ecosystem-types";
import { handleBoxingError, readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const division = searchParams.get("division") || undefined;
    const kindRaw = searchParams.get("requestKind");
    const requestKind =
      kindRaw === "ranked_professional" || kindRaw === "tournament_entry"
        ? (kindRaw as FightRequestKind)
        : undefined;
    const minRating = searchParams.get("minRating") ? Number(searchParams.get("minRating")) : undefined;
    const maxRating = searchParams.get("maxRating") ? Number(searchParams.get("maxRating")) : undefined;
    const maxRank = searchParams.get("maxRank") ? Number(searchParams.get("maxRank")) : undefined;

    const requests = await getBoxingEcosystemService().listFightRequests({
      division,
      requestKind,
      minRating: Number.isFinite(minRating) ? minRating : undefined,
      maxRating: Number.isFinite(maxRating) ? maxRating : undefined,
      maxRank: Number.isFinite(maxRank) ? maxRank : undefined,
    });
    return NextResponse.json({ ok: true, requests });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const fighterId = sanitizeText(body.fighterId, 64);
    const requestKind: FightRequestKind =
      body.requestKind === "tournament_entry" ? "tournament_entry" : "ranked_professional";
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId is required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const created = await getBoxingEcosystemService().publishFightRequest({
      userId,
      fighterId,
      requestKind,
      minRating: Number(body.minRating ?? 1300),
      maxRating: Number(body.maxRating ?? 2200),
      minRank: body.minRank != null ? Number(body.minRank) : null,
      maxRank: body.maxRank != null ? Number(body.maxRank) : null,
      preferredRounds: Number(body.preferredRounds ?? 3),
      preferredSchedule: typeof body.preferredSchedule === "string" ? body.preferredSchedule : "Flexible",
      description: typeof body.description === "string" ? body.description : "",
      tournamentId: typeof body.tournamentId === "string" ? sanitizeText(body.tournamentId, 64) : null,
    });
    return NextResponse.json({ ok: true, request: created }, { status: 201 });
  });
}

export async function PATCH(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const requestId = sanitizeText(body.requestId, 64);
    const acceptorFighterId = sanitizeText(body.acceptorFighterId, 64);
    if (!requestId || !acceptorFighterId) {
      return NextResponse.json(
        { ok: false, error: "requestId and acceptorFighterId are required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const result = await getBoxingEcosystemService().acceptFightRequest({
      userId,
      requestId,
      acceptorFighterId,
    });
    return NextResponse.json({ ok: true, ...result });
  });
}

export async function DELETE(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const requestId = sanitizeText(body.requestId, 64);
    if (!requestId) {
      return NextResponse.json({ ok: false, error: "requestId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const res = await getBoxingEcosystemService().withdrawFightRequest(userId, requestId);
    return NextResponse.json({ ok: true, ...res });
  });
}
