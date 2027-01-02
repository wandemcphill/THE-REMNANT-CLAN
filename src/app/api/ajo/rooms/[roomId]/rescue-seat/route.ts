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

    const listing = await getAjoService().createRescueSeatListing({
      roomId,
      outgoingUserId: actor.userId,
      slotId: typeof body.slotId === "string" ? body.slotId : undefined,
      proposedSettlementCoins:
        body.proposedSettlementCoins != null
          ? Number(body.proposedSettlementCoins)
          : undefined,
    });

    return jsonOk({ listing }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
