import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { ContributionFrequency } from "@/lib/ajo/types";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { roomId } = await context.params;
    const body = await readJsonBody(request);
    const service = getAjoService();

    if (body.action === "LAUNCH") {
      const launched = await service.launchNextCycleFromRenewal({
        roomId,
        actorUserId: actor.userId,
      });
      return jsonOk(launched);
    }

    if (body.action === "CREATE_SISTER_ROOM") {
      const amount = Number(body.contributionAmountCoins);
      if (!Number.isFinite(amount) || amount < 100) {
        throw new AjoDomainError("INVALID_AMOUNT", "Valid sister room amount required.", 400);
      }
      const sister = await service.createLinkedSisterRoom({
        parentRoomId: roomId,
        creatorUserId: actor.userId,
        name: typeof body.name === "string" ? body.name : "Linked Upgrade Circle",
        contributionAmountCoins: amount,
        frequency:
          typeof body.frequency === "string"
            ? (body.frequency.toUpperCase() as ContributionFrequency)
            : undefined,
        maxParticipants:
          body.maxParticipants != null ? Number(body.maxParticipants) : undefined,
      });
      return jsonOk(sister, 201);
    }

    const renewal = await service.submitRenewalDecision({
      roomId,
      userId: actor.userId,
      continueNextCycle: body.continueNextCycle !== false,
      proposedAmountCoins:
        body.proposedAmountCoins != null
          ? Number(body.proposedAmountCoins)
          : undefined,
      proposedFrequency:
        typeof body.proposedFrequency === "string"
          ? (body.proposedFrequency.toUpperCase() as ContributionFrequency)
          : undefined,
      proposedMemberCount:
        body.proposedMemberCount != null
          ? Number(body.proposedMemberCount)
          : undefined,
    });

    return jsonOk({ renewal });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
