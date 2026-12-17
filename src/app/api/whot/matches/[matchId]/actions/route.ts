import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot } from "@/lib/whot/http";
import type { ClientAction } from "@/lib/whot/match-service";

export const runtime = "nodejs";

const SHAPES = new Set(["ball", "angle", "cross", "carpet", "star"]);
const shape = (v: unknown) => (typeof v === "string" && SHAPES.has(v) ? (v as never) : undefined);

/**
 * The client sends INTENTS only: { clientActionId, seatToken, action: {type, cardId?, declaredShape?, shape?} }.
 * The actor is the authenticated user, the seat token proves the live session, and shuffles/draws are server-side.
 */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const a = body.action as Record<string, unknown> | undefined;
    if (!a || typeof a !== "object") return NextResponse.json({ ok: false, error: "Missing action" }, { status: 400 });
    const clientActionId = str(body.clientActionId) ?? "";
    // Rebuild from known fields only so nothing unexpected reaches the engine.
    let action: ClientAction;
    switch (a.type) {
      case "play_card":
        action = { type: "play_card", cardId: str(a.cardId) ?? "", declaredShape: shape(a.declaredShape), clientActionId };
        break;
      case "declare_whot_shape": {
        const s = shape(a.shape);
        if (!s) return NextResponse.json({ ok: false, error: "Unknown shape" }, { status: 400 });
        action = { type: "declare_whot_shape", shape: s, clientActionId };
        break;
      }
      case "draw_card":
      case "announce_last_card":
      case "start_next_round":
      case "resign":
        action = { type: a.type, clientActionId } as ClientAction;
        break;
      default:
        return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
    }
    return respond(await rt.matches.act({ matchId, userId: user.userId, token: str(body.seatToken) ?? request.headers.get("x-whot-seat-token"), action }));
  });
}
