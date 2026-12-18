import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { sanitizeVerificationForUi } from "@/lib/ajo/rules";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const status = await getAjoService().verificationAdapter.getVerificationStatus(
      actor.userId
    );
    return jsonOk({ verification: sanitizeVerificationForUi(status) });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

/**
 * Starts a server-issued Didit v2 live identity check or re-syncs trusted TRC status.
 * Client-submitted liveness booleans or raw BVN/NIN inputs are strictly rejected.
 */
export async function POST(request: Request) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const body = await readJsonBody(request);

    if ("livenessConfirmed" in body || "bvn" in body || "nin" in body) {
      throw new AjoDomainError(
        "DIRECT_ATTESTATION_REJECTED",
        "Client-provided liveness or raw ID fields are not accepted. Use Didit verification or existing TRC verification.",
        400
      );
    }

    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      new URL(request.url).origin;

    const session = await getAjoService().verificationAdapter.startDiditVerification({
      userId: actor.userId,
      callbackUrl: `${origin.replace(/\/$/, "")}/ajo?verification=complete`,
    });

    return jsonOk({ ok: true, url: session.url, sessionId: session.sessionId });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
