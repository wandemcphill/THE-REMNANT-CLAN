import { NextResponse } from "next/server";
import { readJson, respond, str, withBoard } from "@/lib/board-games/http";
import type { MoveInput } from "@/lib/board-games/service";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withBoard(request, { optional: true }, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    return respond(await rt.games.snapshot(user.userId, matchId, { spectate: q.get("spectate") === "1", code: q.get("code") ?? undefined }));
  });
}

export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withBoard(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (str(body.kind) === "chat" || str(body.kind) === "emoji" || str(body.kind) === "sticker") {
      return respond(await rt.games.social(user.userId, matchId, { kind: str(body.kind) as "chat" | "emoji" | "sticker", body: str(body.body) ?? "" }));
    }
    if (str(body.kind) === "dispute") return respond(await rt.games.openDispute(user.userId, matchId, str(body.note) ?? ""));
    const move = body as unknown as MoveInput;
    if (!move.clientActionId || typeof move.expectedVersion !== "number" || !move.kind) {
      return NextResponse.json({ ok: false, error: "Missing move fields." }, { status: 400 });
    }
    return respond(await rt.games.act(user.userId, matchId, move));
  });
}
