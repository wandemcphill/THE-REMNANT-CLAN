import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    assertAjoFeatureEnabled();
    const { roomId } = await context.params;
    const cycleParam = new URL(request.url).searchParams.get("cycle");
    const cycleNumber = cycleParam ? Number(cycleParam) : undefined;

    const proof = await getAjoService().verifyCycleRotation(
      roomId,
      Number.isFinite(cycleNumber) ? cycleNumber : undefined
    );
    return jsonOk(proof);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
