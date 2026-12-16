import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { arenaReadKey } from "@/lib/arena/read-rate-limit";
import { readLimited, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/**
 * Viewer-specific snapshot + event feed. The viewer role is derived from the authoritative seat
 * list on the server; query parameters can never select a role or another user.
 */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const limited = readLimited(request);
  if (limited) return limited;
  const { matchId } = await context.params;
  const since = Number(new URL(request.url).searchParams.get("since") ?? "0");
  const sinceSeq = Number.isInteger(since) && since >= 0 ? since : 0;
  const auth = await resolveNextRequestArenaAuth();
  return withService(async (svc) => respond(await svc.snapshotFor(matchId, auth.userId, sinceSeq, { isStaff: auth.isStaff, viewerKey: auth.userId ?? arenaReadKey(request) })));
}