import { getOptionalAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import { ajoFeatureMeta, jsonOk, toAjoErrorResponse } from "../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    assertAjoFeatureEnabled();
    const { roomId } = await context.params;
    const actor = await getOptionalAjoActor();
    const cycleParam = new URL(request.url).searchParams.get("cycle");
    const cycleNumber = cycleParam ? Number(cycleParam) : undefined;

    const detail = await getAjoService().getRoomDetails(
      roomId,
      actor?.userId,
      Number.isFinite(cycleNumber) ? cycleNumber : undefined
    );

    return jsonOk({
      ...ajoFeatureMeta(),
      detail,
    });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
