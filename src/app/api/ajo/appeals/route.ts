import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const service = getAjoService();
    const [restrictions, appeals] = await Promise.all([
      service.store.listRestrictions({ userId: actor.userId }),
      service.store.listAppeals({ userId: actor.userId }),
    ]);
    return jsonOk({ restrictions, appeals });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const body = await readJsonBody(request);
    const restrictionId =
      typeof body.restrictionId === "string" ? body.restrictionId : "";
    const statement = typeof body.statement === "string" ? body.statement : "";
    const evidenceSummary =
      typeof body.evidenceSummary === "string" ? body.evidenceSummary : "";

    if (!restrictionId || statement.trim().length < 5) {
      throw new AjoDomainError(
        "INVALID_APPEAL",
        "Restriction ID and clear statement (>=5 chars) required.",
        400
      );
    }

    const appeal = await getAjoService().submitAppeal({
      userId: actor.userId,
      restrictionId,
      statement,
      evidenceSummary,
    });

    return jsonOk({ appeal }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
