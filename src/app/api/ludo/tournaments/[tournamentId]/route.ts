import { respond, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** GET: bracket, entrants, tables, countdown. Members, the organiser and staff only. */
export async function GET(request: Request, context: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await context.params;
  return withLudo(request, {}, async (rt, user) => respond(await rt.tournaments.view(tournamentId, user.userId, user.isStaff)));
}
