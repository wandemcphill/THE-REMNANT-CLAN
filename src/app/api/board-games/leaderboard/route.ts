import { NextResponse } from "next/server";
import { withBoard } from "@/lib/board-games/http";
import type { GameId } from "@/lib/board-games/model";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withBoard(request, { optional: true }, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    const game = q.get("game") === "checkers" ? "checkers" : "scrabble";
    const period = (q.get("period") ?? "all_time") as "daily" | "weekly" | "monthly" | "seasonal" | "all_time";
    const rows = await rt.games.leaderboard({
      game: game as GameId,
      ruleset: q.get("ruleset") || undefined,
      period: ["daily", "weekly", "monthly", "seasonal", "all_time"].includes(period) ? period : "all_time",
      category: q.get("category") || undefined,
      friendsOf: q.get("friends") === "1" && user.userId !== "guest" ? user.userId : undefined,
    });
    return NextResponse.json({ ok: true, rows });
  });
}
