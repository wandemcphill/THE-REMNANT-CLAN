import { getOptionalAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import { AJO_ROOM_TEMPLATES } from "@/lib/ajo/templates";
import { ajoFeatureMeta, jsonOk, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    assertAjoFeatureEnabled();
    const actor = await getOptionalAjoActor();
    const service = getAjoService();

    if (!actor) {
      const marketplaceRooms = await service.listPublicRoomPreviews();
      return jsonOk({
        ...ajoFeatureMeta(),
        authenticated: false,
        actor: null,
        templates: AJO_ROOM_TEMPLATES,
        marketplaceRooms,
      });
    }

    const dashboard = await service.getHomeDashboard(actor.userId);
    return jsonOk({
      ...ajoFeatureMeta(),
      authenticated: true,
      actor,
      templates: AJO_ROOM_TEMPLATES,
      ...dashboard,
    });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
