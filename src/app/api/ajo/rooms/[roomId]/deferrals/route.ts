import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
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

    const deferral = await getAjoService().requestPayoutDeferral({
      roomId,
      userId: actor.userId,
      slotId: typeof body.slotId === "string" ? body.slotId : undefined,
      preferredLaterPeriodIndex:
        body.preferredLaterPeriodIndex != null
          ? Number(body.preferredLaterPeriodIndex)
          : null,
      note: typeof body.note === "string" ? body.note : undefined,
    });

    return jsonOk({ deferral }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
