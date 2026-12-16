import { respond, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** GET: room state for a member, an invitee, the host or staff. Polling also acts as the seat heartbeat. */
export async function GET(request: Request, context: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await context.params;
  return withLudo(request, {}, async (rt, user) => {
    await rt.rooms.heartbeat(user.userId, roomId);
    return respond(await rt.rooms.view(roomId, user.userId, user.isStaff));
  });
}
