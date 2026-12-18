import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ listingId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { listingId } = await context.params;
    const body = await readJsonBody(request);

    const result = await getAjoService().acceptRescueSeatTakeover({
      listingId,
      incomingUserId: actor.userId,
      actorUserId: actor.userId,
      settlementCoins:
        body.settlementCoins != null ? Number(body.settlementCoins) : undefined,
      idempotencyKey:
        typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
