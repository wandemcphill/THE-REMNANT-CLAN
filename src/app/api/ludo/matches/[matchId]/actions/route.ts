import { NextResponse } from "next/server";
import { readJson, respond, str, withLudo } from "@/lib/ludo/http";
import type { ClientAction } from "@/lib/ludo/match-service";

export const runtime = "nodejs";

/**
 * Godot/React send INTENTS only: { clientActionId, action: {type:"roll"} | {type:"move", tokenIndex, dieIndex} | {type:"resign"}, expectedSeq? }.
 * The actor is the authenticated user and the seat token proves the live session; dice are never accepted from the client.
 */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const a = body.action as Record<string, unknown> | undefined;
    if (!a || typeof a !== "object") return NextResponse.json({ ok: false, error: "Missing action" }, { status: 400 });
    // Rebuild the action from known fields only, so unexpected keys can never reach the engine.
    const action: ClientAction =
      a.type === "move"
        ? { type: "move", tokenIndex: Number(a.tokenIndex), dieIndex: Number(a.dieIndex) }
        : ({ type: String(a.type) } as ClientAction);
    const expectedSeq = typeof body.expectedSeq === "number" ? body.expectedSeq : undefined;
    const result = await rt.matches.act({
      matchId,
      userId: user.userId,
      token: str(body.seatToken) ?? request.headers.get("x-ludo-seat-token"),
      clientActionId: str(body.clientActionId) ?? "",
      action,
      expectedSeq,
    });
    if (!result.ok) return respond(result);
    // The events between the caller's last known sequence and the new state, so the client can animate the turn.
    const replay = await rt.matches.eventsSince(matchId, expectedSeq, result.snapshot.state.actionSeq);
    return NextResponse.json({ ...result, events: replay.events, resync: replay.resync });
  });
}
