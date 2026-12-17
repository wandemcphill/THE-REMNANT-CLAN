import { NextResponse } from "next/server";
import { readJson, respond, str, strList, withLudo } from "@/lib/ludo/http";
import type { Difficulty } from "@/lib/games/ludo/types";

export const runtime = "nodejs";

const ACTIONS = new Set(["invite", "respond", "ready", "leave", "kick", "start", "cancel", "ai-fill", "rematch"]);

export async function POST(request: Request, context: { params: Promise<{ roomId: string; action: string }> }) {
  const { roomId, action } = await context.params;
  if (!ACTIONS.has(action)) return NextResponse.json({ ok: false, error: "Unknown room action" }, { status: 404 });
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const rooms = rt.rooms;
    switch (action) {
      case "invite":
        return respond(await rooms.invite(user.userId, roomId, strList(body.identifiers)));
      case "respond":
        return respond(await rooms.respond(user.userId, roomId, body.accept !== false));
      case "ready":
        return respond(await rooms.setReady(user.userId, roomId, body.ready !== false));
      case "leave":
        return respond(await rooms.leave(user.userId, roomId));
      case "kick":
        return respond(await rooms.kick(user.userId, roomId, str(body.userId) ?? ""));
      case "start":
        return respond(await rooms.start(user.userId, roomId));
      case "cancel":
        return respond(await rooms.cancel(user.userId, roomId));
      case "ai-fill":
        return respond(await rooms.setAiFill(user.userId, roomId, body.aiFill === true, str(body.aiDifficulty) as Difficulty | undefined));
      default:
        return respond(await rooms.rematch(user.userId, roomId));
    }
  });
}
