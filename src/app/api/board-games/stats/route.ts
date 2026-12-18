import { NextResponse } from "next/server";
import { withBoard } from "@/lib/board-games/http";
import type { GameId } from "@/lib/board-games/model";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withBoard(request, {}, async (rt, user) => {
    const game = new URL(request.url).searchParams.get("game") === "checkers" ? "checkers" : "scrabble";
    const stats = await rt.games.playerStats(user.userId, game as GameId);
    return NextResponse.json({ ok: true, ...stats });
  });
}
