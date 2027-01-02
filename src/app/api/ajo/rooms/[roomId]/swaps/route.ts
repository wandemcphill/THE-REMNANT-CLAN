import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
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
    const targetUserId =
      typeof body.targetUserId === "string" ? body.targetUserId : "";
    if (!targetUserId) {
      throw new AjoDomainError("TARGET_REQUIRED", "targetUserId required.", 400);
    }

    const swap = await getAjoService().requestTurnSwap({
      roomId,
      requesterUserId: actor.userId,
      requesterSlotId:
        typeof body.requesterSlotId === "string" ? body.requesterSlotId : undefined,
      targetUserId,
      targetSlotId:
        typeof body.targetSlotId === "string" ? body.targetSlotId : undefined,
      note: typeof body.note === "string" ? body.note : undefined,
      incentiveCoins:
        body.incentiveCoins != null ? Number(body.incentiveCoins) : undefined,
    });

    return jsonOk({ swap }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
