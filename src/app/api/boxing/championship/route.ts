import { NextRequest, NextResponse } from "next/server";
import { requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import type { ChampionshipLifecycleStatus } from "@/lib/boxing/ecosystem-types";
import { handleBoxingError, readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getBoxingEcosystemService().getHeavyweightChampionshipOverview();
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const championshipId = sanitizeText(body.championshipId, 64);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!championshipId || !fighterId) {
      return NextResponse.json(
        { ok: false, error: "championshipId and fighterId required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const qualifier = await getBoxingEcosystemService().applyForHeavyweightQualifier({
      userId,
      championshipId,
      fighterId,
    });
    return NextResponse.json({ ok: true, qualifier }, { status: 201 });
  });
}

/** Platform-admin-only Official Heavyweight Championship management. */
export async function PUT(request: NextRequest) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;
  try {
    const body = await readJsonBody(request);
    const championshipId = sanitizeText(body.championshipId, 64);
    const action = body.action as
      | "set_status"
      | "approve_qualifier"
      | "reject_qualifier"
      | "crown_champion"
      | "record_defence";
    const reason = sanitizeText(body.reason, 200);
    const res = await getBoxingEcosystemService().adminManageHeavyweightChampionship({
      adminUserId: ctx.userId,
      championshipId,
      action,
      reason,
      status: body.status as ChampionshipLifecycleStatus | undefined,
      fighterId: typeof body.fighterId === "string" ? sanitizeText(body.fighterId, 64) : undefined,
      defeatedFighterId:
        typeof body.defeatedFighterId === "string" ? sanitizeText(body.defeatedFighterId, 64) : undefined,
      method: typeof body.method === "string" ? sanitizeText(body.method, 16) : undefined,
      endedRound: typeof body.endedRound === "number" ? body.endedRound : undefined,
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    return handleBoxingError(err);
  }
}
