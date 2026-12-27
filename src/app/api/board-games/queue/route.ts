import { NextResponse } from "next/server";
import { num, readJson, respond, str, withBoard } from "@/lib/board-games/http";
import type { GameId } from "@/lib/board-games/model";

export const runtime = "nodejs";

function gameOf(value: unknown): GameId | null {
  return value === "scrabble" || value === "checkers" ? value : null;
}

export async function GET(request: Request) {
  return withBoard(request, {}, async (rt, user) => {
    const ticketId = new URL(request.url).searchParams.get("ticketId") ?? undefined;
    return respond(await rt.games.queueStatus(user.userId, ticketId));
  });
}

export async function POST(request: Request) {
  return withBoard(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (str(body.action) === "cancel") return respond(await rt.games.cancelQueue(user.userId));
    const game = gameOf(body.game);
    const ruleset = str(body.ruleset);
    if (!game || !ruleset) return NextResponse.json({ ok: false, error: "Choose a game and a ruleset." }, { status: 400 });
    return respond(await rt.games.enqueue(user.userId, {
      game,
      ruleset,
      entryFee: num(body.entryFee) ?? 0,
      termsAccepted: body.termsAccepted === true,
      playerCount: num(body.playerCount),
      ratingMin: num(body.ratingMin) ?? null,
      ratingMax: num(body.ratingMax) ?? null,
      quickMatch: body.quickMatch !== false,
    }));
  });
}
