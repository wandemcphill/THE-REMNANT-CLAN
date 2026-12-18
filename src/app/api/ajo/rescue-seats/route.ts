import { getOptionalAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    assertAjoFeatureEnabled();
    const actor = await getOptionalAjoActor();
    const items = await getAjoService().listRescueSeatMarketplace(actor?.userId);
    return jsonOk({ items });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
