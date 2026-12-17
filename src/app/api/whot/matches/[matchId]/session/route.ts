import { respond, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Issues the short-lived seat token that must accompany every action. Only seated players get one. */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, { write: true }, async (rt, user) => respond(await rt.matches.issueSession(matchId, user.userId)));
}
