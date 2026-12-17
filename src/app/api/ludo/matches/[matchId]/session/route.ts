import { NextResponse } from "next/server";
import { readJson, respond, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/**
 * POST {}                  => reconnect: issues a fresh seat session (revoking the previous token).
 * POST { heartbeat: true } => liveness ping used for disconnect handling.
 * POST { disconnect: true } => explicit leave of the page (starts the grace timer sooner).
 */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (body.heartbeat === true) return respond(await rt.matches.heartbeat(matchId, user.userId));
    if (body.disconnect === true) {
      await rt.matches.disconnect(matchId, user.userId);
      return NextResponse.json({ ok: true });
    }
    return respond(await rt.matches.issueSession(matchId, user.userId));
  });
}
