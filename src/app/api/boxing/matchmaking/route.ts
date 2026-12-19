import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const res = await getBoxingEcosystemService().enqueueMatchmaking({
      userId,
      fighterId,
      minRating: body.minRating != null ? Number(body.minRating) : undefined,
      maxRating: body.maxRating != null ? Number(body.maxRating) : undefined,
      minRank: body.minRank != null ? Number(body.minRank) : null,
      maxRank: body.maxRank != null ? Number(body.maxRank) : null,
    });
    return NextResponse.json({ ok: true, ...res });
  });
}
