import {
  requireAjoAdminForIntervention,
  requireAjoOpsAuditor,
} from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { RestrictionSeverity } from "@/lib/ajo/types";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAjoOpsAuditor();
    const data = await getAjoService().getOperationsConsoleData(actor.userId);
    return jsonOk(data);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAjoOpsAuditor();
    const body = await readJsonBody(request);
    const service = getAjoService();
    const action = typeof body.action === "string" ? body.action.toUpperCase() : "";

    switch (action) {
      case "RESOLVE_APPEAL": {
        requireAjoAdminForIntervention(actor);
        const appeal = await service.resolveAppealAsOps({
          opsUserId: actor.userId,
          appealId: String(body.appealId || ""),
          decision: body.decision === "APPROVED" ? "APPROVED" : "REJECTED",
          resolutionNotes: String(body.resolutionNotes || ""),
        });
        return jsonOk({ ok: true, appeal });
      }
      case "RESTRICT_USER": {
        requireAjoAdminForIntervention(actor);
        const severity =
          body.severity === "RED"
            ? RestrictionSeverity.RED
            : RestrictionSeverity.YELLOW;
        const restriction = await service.createDirectRestrictionAsOps({
          opsUserId: actor.userId,
          targetUserId: String(body.targetUserId || ""),
          severity,
          reason: String(body.reason || ""),
          previousCommitmentCoins:
            body.previousCommitmentCoins != null
              ? Number(body.previousCommitmentCoins)
              : undefined,
        });
        return jsonOk({ ok: true, restriction });
      }
      case "ROOM_INTERVENE": {
        requireAjoAdminForIntervention(actor);
        const res = await service.interveneRoomStatusAsOps({
          opsUserId: actor.userId,
          roomId: String(body.roomId || ""),
          action: body.mode === "RESUME" ? "RESUME" : "FREEZE",
          justification: String(body.justification || ""),
        });
        return jsonOk(res);
      }
      case "RESTRUCTURE_RESCUE": {
        requireAjoAdminForIntervention(actor);
        const res = await service.restructureRescueSeatAsOps({
          opsUserId: actor.userId,
          listingId: String(body.listingId || ""),
          justification: String(body.justification || ""),
          affectedMembersConsented: Boolean(body.affectedMembersConsented),
        });
        return jsonOk(res);
      }
      case "RELEASE_PAYOUT": {
        requireAjoAdminForIntervention(actor);
        const res = await service.releasePayoutForPeriod({
          roomId: String(body.roomId || ""),
          cycleNumber: Number(body.cycleNumber || 1),
          periodIndex: Number(body.periodIndex || 1),
          actorUserId: actor.userId,
          actorRole: actor.ajoRole,
          idempotencyKey:
            typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
        });
        return jsonOk(res);
      }
      case "ATTEST_VERIFICATION": {
        requireAjoAdminForIntervention(actor);
        const reason = String(body.reason || "").trim();
        if (!reason) {
          throw new AjoDomainError("VERIFICATION_REASON_REQUIRED", "A review reason is required.", 400);
        }
        const verification = await service.verificationAdapter.submitOpsAttestation({
          targetUserId: String(body.targetUserId || ""),
          actorOpsUserId: actor.userId,
          actorOpsRole: actor.clanRole,
          status: body.status === "REJECTED" ? "REJECTED" : "VERIFIED",
          source:
            body.source === "BVN_NIN_ATTESTED"
              ? "BVN_NIN_ATTESTED"
              : body.source === "TRC_ADMIN"
                ? "TRC_ADMIN"
                : "AJO_LIVENESS",
          reason,
          opaqueVaultRef:
            typeof body.opaqueVaultRef === "string" ? body.opaqueVaultRef : undefined,
        });
        return jsonOk({ ok: true, verification });
      }
      default:
        throw new AjoDomainError("INVALID_OPS_ACTION", "Unknown Ajo Ops action.", 400);
    }
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
