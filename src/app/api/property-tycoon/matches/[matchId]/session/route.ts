import { readJson, requireUser, respond, str, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/**
 * POST { } => reconnect: issues a fresh seat session (revoking the previous token).
 * POST { heartbeat: true, seatToken } => liveness ping used for disconnect handling.
 */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async (svc) => {
    if (body.heartbeat === true) {
      return respond(await svc.heartbeat(user.userId, matchId, str(body.seatToken) ?? request.headers.get("x-ptt-seat-token")));
    }
    return respond(await svc.reconnect(user.userId, matchId));
  });
}