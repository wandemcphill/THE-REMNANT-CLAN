import { respond, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Per-viewer projection: seated players get their own hand; everyone else gets the spectator-safe view. */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, {}, async (rt, user) => {
    const code = new URL(request.url).searchParams.get("code") ?? undefined;
    return respond(await rt.matches.snapshot(matchId, user.userId, { code }));
  });
}
