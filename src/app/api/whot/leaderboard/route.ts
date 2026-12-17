import { NextResponse } from "next/server";
import { getWhotRuntime, readLimited, unavailable } from "@/lib/whot/http";

export const runtime = "nodejs";

const CATEGORIES = new Set(["overall", "most_wins", "win_rate", "games_played", "competitive", "tournament_champions"]);
const PERIODS = new Set(["daily", "weekly", "monthly", "all_time"]);

/** Leaderboards are computed only from server-verified results (trc_whot_match_history / player_stats). Public read. */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  let rt;
  try {
    rt = getWhotRuntime();
  } catch (err) {
    return unavailable(err);
  }
  const q = new URL(request.url).searchParams;
  const category = q.get("category") ?? "overall";
  const period = q.get("period") ?? "all_time";
  if (!CATEGORIES.has(category) || !PERIODS.has(period)) return NextResponse.json({ ok: false, error: "Unknown category or period" }, { status: 400 });
  const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 25) || 25));
  try {
    const rows = await rt.store.leaderboard(category, period, limit);
    return NextResponse.json({
      ok: true,
      category,
      period,
      rows: rows.map((r, i) => ({ rank: i + 1, userId: r.userId, displayName: r.displayName, username: r.username, value: r.rankValue, gamesPlayed: r.gamesPlayed, wins: r.wins, winRate: r.winRate })),
    });
  } catch (err) {
    console.error("[whot] leaderboard", err);
    return NextResponse.json({ ok: false, error: "Leaderboard unavailable" }, { status: 500 });
  }
}
