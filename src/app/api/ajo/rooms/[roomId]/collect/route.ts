import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  _context: { params: Promise<{ roomId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const body = await readJsonBody(request);
    const obligationId =
      typeof body.obligationId === "string" ? body.obligationId : "";
    if (!obligationId) {
      throw new AjoDomainError("OBLIGATION_ID_REQUIRED", "obligationId required.", 400);
    }

    const result = await getAjoService().attemptScheduledContribution({
      obligationId,
      actorUserId: actor.userId,
      actorRole: actor.ajoRole,
      idempotencyKey:
        typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
    });

    return jsonOk(result);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
