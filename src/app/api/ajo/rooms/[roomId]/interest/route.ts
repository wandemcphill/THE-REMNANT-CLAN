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

    const result = await getAjoService().expressInterest({
      roomId,
      userId: actor.userId,
      recurringDebitAuthorized: Boolean(body.recurringDebitAuthorized),
      idempotencyKey:
        typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
      clientEntropy:
        typeof body.clientEntropy === "string" ? body.clientEntropy : undefined,
    });

    return jsonOk(result, 200);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
