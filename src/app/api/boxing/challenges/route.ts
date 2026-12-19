import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const challenges = await getBoxingEcosystemService().listChallengesForMember(userId);
    return NextResponse.json({ ok: true, challenges });
  });
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const challengerFighterId = sanitizeText(body.challengerFighterId, 64);
    const targetFighterId = sanitizeText(body.targetFighterId, 64);
    if (!challengerFighterId || !targetFighterId) {
      return NextResponse.json(
        { ok: false, error: "challengerFighterId and targetFighterId are required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const challenge = await getBoxingEcosystemService().createDirectChallenge({
      userId,
      challengerFighterId,
      targetFighterId,
      roundsScheduled: Number(body.roundsScheduled ?? 3),
      isRanked: body.isRanked !== false,
      message: typeof body.message === "string" ? body.message : "",
    });
    return NextResponse.json({ ok: true, challenge }, { status: 201 });
  });
}

export async function PATCH(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const challengeId = sanitizeText(body.challengeId, 64);
    const action = body.action;
    if (!challengeId || (action !== "accept" && action !== "decline" && action !== "withdraw")) {
      return NextResponse.json(
        { ok: false, error: "challengeId and valid action (accept|decline|withdraw) required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }
    const result = await getBoxingEcosystemService().respondToDirectChallenge({
      userId,
      challengeId,
      action,
    });
    return NextResponse.json({ ok: true, ...result });
  });
}
