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

    const result = await getAjoService().cancelReservation({
      roomId,
      userId: actor.userId,
      reservationId:
        typeof body.reservationId === "string" ? body.reservationId : undefined,
      slotId: typeof body.slotId === "string" ? body.slotId : undefined,
      idempotencyKey:
        typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
