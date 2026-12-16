import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { readLimited, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** The room that owns a match (for the play page). Private rooms are 404 for strangers. */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const limited = readLimited(request);
  if (limited) return limited;
  const { matchId } = await context.params;
  const auth = await resolveNextRequestArenaAuth();
  return withService(async (svc) => respond(await svc.getRoomViewByMatch(auth.userId, auth.isStaff, matchId)));
}
