import { respond, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await context.params;
  return withWhot(request, {}, async (rt, user) => respond(await rt.tournaments.detail(tournamentId, user.userId, new URL(request.url).searchParams.get("code") ?? undefined)));
}
