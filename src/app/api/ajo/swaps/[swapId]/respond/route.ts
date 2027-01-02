import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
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
    const action = typeof body.action === "string" ? body.action.toUpperCase() : "";

    if (!["ACCEPT", "COUNTER", "DECLINE", "CANCEL"].includes(action)) {
      throw new AjoDomainError("INVALID_ACTION", "Valid swap action required.", 400);
    }

    const result = await getAjoService().respondToTurnSwap({
      swapId,
      actorUserId: actor.userId,
      consentSlotId:
        typeof body.consentSlotId === "string" ? body.consentSlotId : undefined,
      action: action as "ACCEPT" | "COUNTER" | "DECLINE" | "CANCEL",
      counterNote:
        typeof body.counterNote === "string" ? body.counterNote : undefined,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
