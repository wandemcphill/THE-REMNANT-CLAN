import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ agreementId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { agreementId } = await context.params;
    const body = await readJsonBody(request);
    const action = typeof body.action === "string" ? body.action.toUpperCase() : "";

    if (!["ACCEPT", "COUNTER", "DECLINE"].includes(action)) {
      throw new AjoDomainError("INVALID_ACTION", "Valid Flex action required.", 400);
    }

    const result = await getAjoService().respondToFlexAgreement({
      agreementId,
      actorUserId: actor.userId,
      action: action as "ACCEPT" | "COUNTER" | "DECLINE",
      counterRequestedPercent:
        body.counterRequestedPercent != null
          ? Number(body.counterRequestedPercent)
          : undefined,
      counterReciprocalPercent:
        body.counterReciprocalPercent != null
          ? Number(body.counterReciprocalPercent)
          : undefined,
      note: typeof body.note === "string" ? body.note : undefined,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
