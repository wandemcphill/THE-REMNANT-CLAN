import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { getBoxingService, handleBoxingError } from "@/lib/boxing/runtime";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  try {
    const { fighterId } = await context.params;
    const extended = await getBoxingEcosystemService().getExtendedPublicProfile(fighterId);
    if (extended) {
      return NextResponse.json({ ok: true, profile: extended });
    }
    const baseProfile = await getBoxingService().getPublicFighterProfile(fighterId);
    if (!baseProfile) {
      return NextResponse.json({ ok: false, error: "Fighter not found.", code: "NOT_FOUND" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, profile: baseProfile });
  } catch (err) {
    return handleBoxingError(err);
  }
}
