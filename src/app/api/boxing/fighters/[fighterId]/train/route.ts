import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import type { SubAttributeKey } from "@/lib/boxing/types";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    const action = body.action;
    if (action === "upgrade_attribute") {
      const subAttribute = body.subAttribute as SubAttributeKey;
      const pointsToAdd = Number(body.pointsToAdd ?? 1);
      const fighter = await service.trainAttribute(userId, fighterId, subAttribute, pointsToAdd);
      return NextResponse.json({ ok: true, fighter });
    }
    if (action === "convert_credits") {
      const creditsToSpend = Number(body.creditsToSpend ?? 1);
      const fighter = await service.convertTrainingCredits(userId, fighterId, creditsToSpend);
      return NextResponse.json({ ok: true, fighter });
    }
    if (action === "unlock_third_slot") {
      const fighter = await service.unlockThirdSlotViaProgression(userId, fighterId);
      return NextResponse.json({ ok: true, fighter });
    }
    return NextResponse.json(
      { ok: false, error: "Unsupported training action.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  });
}
