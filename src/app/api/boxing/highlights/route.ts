import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { handleBoxingError, readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const fighterId = sanitizeText(searchParams.get("fighterId"), 64);
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const highlights = await getBoxingEcosystemService().listHighlightsForFighter(fighterId);
    return NextResponse.json({ ok: true, highlights });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const highlight = await getBoxingEcosystemService().saveHighlightRecord({
      userId,
      fighterId,
      roomId: typeof body.roomId === "string" ? sanitizeText(body.roomId, 64) : null,
      matchId: typeof body.matchId === "string" ? sanitizeText(body.matchId, 64) : null,
      title: typeof body.title === "string" ? body.title : "Championship Highlight",
      aspectRatio:
        body.aspectRatio === "16:9" || body.aspectRatio === "4:5" ||
        body.aspectRatio === "1:1" || body.aspectRatio === "9:16"
          ? body.aspectRatio
          : "9:16",
      durationSec: Number(body.durationSec ?? 15),
      eventsIncluded: Array.isArray(body.eventsIncluded) ? body.eventsIncluded : [],
    });
    return NextResponse.json({ ok: true, highlight }, { status: 201 });
  });
}
