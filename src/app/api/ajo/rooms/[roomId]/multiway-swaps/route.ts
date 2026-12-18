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

    if (!Array.isArray(body.legs)) {
      throw new AjoDomainError("LEGS_REQUIRED", "Multi-way swap legs required.", 400);
    }

    const legs = body.legs.map((l) => ({
      userId: String((l as Record<string, unknown>).userId),
      fromPeriod: Number((l as Record<string, unknown>).fromPeriod),
      toPeriod: Number((l as Record<string, unknown>).toPeriod),
    }));

    const swap = await getAjoService().proposeMultiWaySwap({
      roomId,
      initiatorUserId: actor.userId,
      legs,
    });

    return jsonOk({ swap }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
