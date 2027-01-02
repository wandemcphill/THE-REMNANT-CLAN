import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ deferralId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { deferralId } = await context.params;
    const body = await readJsonBody(request);

    if (body.action === "RETAIN") {
      await getAjoService().retainOriginalTurnOnDeferral({
        deferralId,
        actorUserId: actor.userId,
      });
      return jsonOk({ ok: true, retained: true });
    }

    const result = await getAjoService().volunteerForDeferral({
      deferralId,
      volunteerUserId: actor.userId,
      volunteerSlotId:
        typeof body.volunteerSlotId === "string" ? body.volunteerSlotId : undefined,
      directTargetTurn:
        body.directTargetTurn != null ? Number(body.directTargetTurn) : undefined,
    });
    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
