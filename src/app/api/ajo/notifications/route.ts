import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const service = getAjoService();
    const [notifications, preferences] = await Promise.all([
      service.notificationAdapter.listForUser(actor.userId),
      service.notificationAdapter.getPreferences(actor.userId),
    ]);
    return jsonOk({ notifications, preferences });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const body = await readJsonBody(request);
    const service = getAjoService();

    if (body.markAllRead === true) {
      await service.notificationAdapter.markAllRead(actor.userId);
      return jsonOk({ ok: true });
    }
    if (typeof body.notificationId === "string") {
      await service.notificationAdapter.markRead(actor.userId, body.notificationId);
      return jsonOk({ ok: true });
    }
    if (body.preferences && typeof body.preferences === "object") {
      const updated = await service.notificationAdapter.updatePreferences(
        actor.userId,
        body.preferences as Record<string, boolean>
      );
      return jsonOk({ preferences: updated });
    }

    return jsonOk({ ok: true });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
