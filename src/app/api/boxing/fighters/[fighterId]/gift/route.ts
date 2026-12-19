import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const amountTrc = Number(body.amountTrc ?? body.amount);
    const idempotencyKey = sanitizeText(body.idempotencyKey, 120);
    // Reject any attempt to supply custom beneficiary user ID — owner is strictly derived server-side
    const res = await getBoxingEcosystemService().giftBoxer({
      senderUserId: userId,
      fighterId,
      amountTrc,
      idempotencyKey,
      publicAnonymous: Boolean(body.publicAnonymous),
      roomId: typeof body.roomId === "string" ? sanitizeText(body.roomId, 64) : null,
    });
    return NextResponse.json(res);
  });
}
