import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ swapId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { swapId } = await context.params;
    const body = await readJsonBody(request);

    const result = await getAjoService().respondMultiWaySwap({
      swapId,
      actorUserId: actor.userId,
      consentSlotId:
        typeof body.consentSlotId === "string" ? body.consentSlotId : undefined,
      accept: body.accept !== false,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
