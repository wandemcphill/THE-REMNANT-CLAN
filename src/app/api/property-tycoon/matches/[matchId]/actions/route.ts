import { readJson, requireUser, respond, str, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** Godot/React send INTENTS only. The actor is the authenticated user, never a body field. */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async (svc) =>
    respond(
      await svc.submitIntent(user.userId, matchId, {
        type: body.type,
        payload: body.payload,
        clientActionId: body.clientActionId,
        expectedVersion: body.expectedVersion,
        seatToken: str(body.seatToken) ?? request.headers.get("x-ptt-seat-token"),
      })
    )
  );
}