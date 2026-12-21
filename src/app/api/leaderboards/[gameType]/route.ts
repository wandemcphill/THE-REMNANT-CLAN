import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { withPublicProfileColumns } from "@/lib/public-profile";
import {
  getIsoWeekKey,
  isSupportedLeaderboardGame,
} from "@/lib/progression/progression-service";

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ gameType: string }> },
) {
  const { gameType } = await ctx.params;
  if (!isSupportedLeaderboardGame(gameType)) {
    return NextResponse.json(
      {
        error:
          "Each TRC game has its own separate leaderboard. Select a specific game such as chase, quiz_arena, or box_battle.",
      },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const periodRaw = searchParams.get("period") || "seasonal";
  const periodType =
    periodRaw === "weekly" || periodRaw === "seasonal" || periodRaw === "all_time"
      ? periodRaw
      : "seasonal";
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 50)));

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [{ data: activeSeason }, { data: configRow }] = await Promise.all([
    supabase
      .from("trc_seasons")
      .select("id, slug, title, starts_at, ends_at")
      .eq("is_active", true)
      .maybeSingle()
      .then((res) => (res.error ? { data: null } : res)),
    supabase
      .from("trc_progression_config")
      .select("algorithm_version, min_matches_for_leaderboard")
      .eq("id", "default")
      .maybeSingle()
      .then((res) => (res.error ? { data: null } : res)),
  ]);

  const periodKey =
    periodType === "weekly"
      ? getIsoWeekKey(Date.now())
      : periodType === "seasonal"
        ? (activeSeason?.slug ?? "season-1")
        : "all_time";

  const minMatches = Number(configRow?.min_matches_for_leaderboard ?? 3);

  const [{ data: qualRaw, error: qualErr }, { data: provRaw, error: provErr }] =
    await Promise.all([
      withPublicProfileColumns((cols) =>
        supabase
          .from("trc_game_leaderboard_periods")
          .select(
            `user_id, rating, season_points, matches_completed, wins, current_streak, best_streak, total_performance, updated_at, player:profiles!trc_game_leaderboard_periods_user_id_fkey(${cols})`,
          )
          .eq("game_type", gameType)
          .eq("period_type", periodType)
          .eq("period_key", periodKey)
          .gte("matches_completed", minMatches)
          .order("rating", { ascending: false })
          .order("season_points", { ascending: false })
          .order("wins", { ascending: false })
          .limit(Math.min(limit * 5, 500)),
      ),
      withPublicProfileColumns((cols) =>
        supabase
          .from("trc_game_leaderboard_periods")
          .select(
            `user_id, rating, season_points, matches_completed, wins, current_streak, best_streak, total_performance, updated_at, player:profiles!trc_game_leaderboard_periods_user_id_fkey(${cols})`,
          )
          .eq("game_type", gameType)
          .eq("period_type", periodType)
          .eq("period_key", periodKey)
          .lt("matches_completed", minMatches)
          .order("rating", { ascending: false })
          .order("season_points", { ascending: false })
          .order("wins", { ascending: false })
          .limit(limit),
      ),
    ]);

  const error = qualErr ?? provErr;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const combinedRaw = [
    ...((qualRaw ?? []) as Array<Record<string, unknown>>),
    ...((provRaw ?? []) as Array<Record<string, unknown>>),
  ]
    .filter((row) => !Boolean((row.player as { hide_from_leaderboards?: boolean } | null)?.hide_from_leaderboards))
    .slice(0, limit);

  const rows = combinedRaw.map((r, index) => {
    const matchesCompleted = Number(r.matches_completed ?? 0);
    const wins = Number(r.wins ?? 0);
    const totalPerf = Number(r.total_performance ?? 0);
    return {
      rank: index + 1,
      user_id: String(r.user_id),
      rating: Number(r.rating ?? 1500),
      season_points: Number(r.season_points ?? 0),
      matches_completed: matchesCompleted,
      wins,
      win_rate: matchesCompleted > 0 ? Number((wins / matchesCompleted).toFixed(3)) : 0,
      avg_performance:
        matchesCompleted > 0 ? Number((totalPerf / matchesCompleted).toFixed(1)) : 0,
      current_streak: Number(r.current_streak ?? 0),
      best_streak: Number(r.best_streak ?? 0),
      is_qualified: matchesCompleted >= minMatches,
      player: r.player ?? null,
    };
  });

  // Ensure qualified competitors sort cleanly ahead of unqualified provisional entries
  const sorted = [...rows].sort((a, b) => {
    if (a.is_qualified !== b.is_qualified) return a.is_qualified ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.season_points !== a.season_points) return b.season_points - a.season_points;
    return b.wins - a.wins;
  });

  const ranked = sorted.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const viewerEntry = user
    ? ranked.find((e) => e.user_id === user.id) ?? null
    : null;

  return NextResponse.json({
    gameType,
    periodType,
    periodKey,
    season: activeSeason,
    algorithmVersion: configRow?.algorithm_version ?? "trc_glicko2_v1",
    minMatchesForQualification: minMatches,
    entries: ranked,
    viewerEntry,
  });
}
