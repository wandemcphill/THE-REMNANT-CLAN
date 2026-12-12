import crypto from "node:crypto";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  computeAntiBoostWeight,
  computeMultiplayerPairwiseUpdates,
  DEFAULT_GLICKO_RD,
  DEFAULT_GLICKO_RATING,
  DEFAULT_GLICKO_VOLATILITY,
  RATING_ALGORITHM_VERSION,
  type MultiplayerStandingInput,
} from "@/lib/progression/glicko2";
import {
  computeCrossGamePlayerLevel,
  DEFAULT_PLAYER_LEVEL_CONFIG,
  type GameCompetitiveEvidence,
} from "@/lib/progression/player-level";

export const SUPPORTED_LEADERBOARD_GAMES = [
  "chase",
  "quiz_arena",
  "box_battle",
  "penalty_clash",
  "dice_race",
  "drop_zone",
  "roll_and_drop",
  "quiz_game_show",
] as const;

export type LeaderboardGameType = (typeof SUPPORTED_LEADERBOARD_GAMES)[number];

export function isSupportedLeaderboardGame(value: string): value is LeaderboardGameType {
  return (SUPPORTED_LEADERBOARD_GAMES as readonly string[]).includes(value);
}

export function getIsoWeekKey(nowMs: number): string {
  const date = new Date(nowMs);
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export interface VerifiedMatchParticipantOutcome {
  userId: string;
  placement: number; // 1 = winner
  performanceScore: number;
}

export interface VerifiedMatchOutcomeInput {
  matchId: string;
  gameType: string;
  isRanked: boolean;
  participants: ReadonlyArray<VerifiedMatchParticipantOutcome>;
  completedAtMs: number;
  summaryTitle?: string;
}

/**
 * Persists verified competitive match outcomes to per-game Glicko-2 ratings,
 * weekly/seasonal/all-time leaderboards, anti-boosting pair history, cross-game
 * Player Level (0..70), public activity feed, and verified accomplishments.
 *
 * Idempotent on (match_id, user_id, game_type). Never called for unranked practice.
 */
export async function recordVerifiedMatchOutcome(
  input: VerifiedMatchOutcomeInput,
): Promise<{ processed: boolean; updatedUsers: number }> {
  if (!input.isRanked || input.participants.length < 2) {
    return { processed: false, updatedUsers: 0 };
  }

  const db = createServiceRoleClient();
  if (!db) {
    return { processed: false, updatedUsers: 0 };
  }

  const userIds = Array.from(new Set(input.participants.map((p) => p.userId)));
  if (userIds.length < 2) {
    return { processed: false, updatedUsers: 0 };
  }

  // Idempotency guard: if rating history already recorded for this match, skip duplicate apply
  const { data: existingHistory } = await db
    .from("trc_game_rating_history")
    .select("user_id")
    .eq("match_id", input.matchId)
    .eq("game_type", input.gameType);

  const alreadyRecordedUsers = new Set(
    ((existingHistory ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
  );
  if (alreadyRecordedUsers.size >= userIds.length) {
    return { processed: false, updatedUsers: 0 };
  }

  const [{ data: configRow }, { data: activeSeason }, { data: existingRatings }] =
    await Promise.all([
      db.from("trc_progression_config").select("*").eq("id", "default").maybeSingle(),
      db.from("trc_seasons").select("id, slug, title").eq("is_active", true).maybeSingle(),
      db
        .from("trc_game_player_ratings")
        .select("*")
        .eq("game_type", input.gameType)
        .in("user_id", userIds),
    ]);

  const windowHours = Number(configRow?.repeat_opponent_window_hours ?? 24);
  const fullWeightCap = Number(configRow?.repeat_opponent_full_weight_cap ?? 2);
  const minForLevel1 = Number(
    configRow?.min_ranked_matches_for_level_1 ?? DEFAULT_PLAYER_LEVEL_CONFIG.minRankedMatchesForLevel1,
  );
  const singleGameCap = Number(
    configRow?.single_game_level_cap ?? DEFAULT_PLAYER_LEVEL_CONFIG.singleGameLevelCap,
  );
  const seasonId = activeSeason?.id ?? null;
  const seasonPeriodKey = activeSeason?.slug ?? "season-1";
  const weekKey = getIsoWeekKey(input.completedAtMs);

  const ratingMap = new Map<
    string,
    {
      rating: number;
      rd: number;
      volatility: number;
      matches_completed: number;
      wins: number;
      losses: number;
      draws: number;
      current_streak: number;
      best_streak: number;
      total_performance: number;
      distinct_opponents: number;
    }
  >();

  for (const row of (existingRatings ?? []) as Array<Record<string, unknown>>) {
    ratingMap.set(String(row.user_id), {
      rating: Number(row.rating ?? DEFAULT_GLICKO_RATING),
      rd: Number(row.rd ?? DEFAULT_GLICKO_RD),
      volatility: Number(row.volatility ?? DEFAULT_GLICKO_VOLATILITY),
      matches_completed: Number(row.matches_completed ?? 0),
      wins: Number(row.wins ?? 0),
      losses: Number(row.losses ?? 0),
      draws: Number(row.draws ?? 0),
      current_streak: Number(row.current_streak ?? 0),
      best_streak: Number(row.best_streak ?? 0),
      total_performance: Number(row.total_performance ?? 0),
      distinct_opponents: Number(row.distinct_opponents ?? 0),
    });
  }

  // Query recent pair matches for anti-boosting weight decay
  const cutoffIso = new Date(input.completedAtMs - windowHours * 3600_000).toISOString();
  const { data: recentPairs } = await db
    .from("trc_rating_pair_history")
    .select("user_a, user_b")
    .eq("game_type", input.gameType)
    .gte("played_at", cutoffIso)
    .or(userIds.map((id) => `user_a.eq.${id},user_b.eq.${id}`).join(","));

  const pairCounts = new Map<string, number>();
  for (const pair of (recentPairs ?? []) as Array<{ user_a: string; user_b: string }>) {
    const key = `${pair.user_a}|${pair.user_b}`;
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  }

  const standings: MultiplayerStandingInput[] = input.participants.map((p) => {
    const cur = ratingMap.get(p.userId);
    return {
      userId: p.userId,
      placement: p.placement,
      snapshot: {
        rating: cur?.rating ?? DEFAULT_GLICKO_RATING,
        rd: cur?.rd ?? DEFAULT_GLICKO_RD,
        volatility: cur?.volatility ?? DEFAULT_GLICKO_VOLATILITY,
      },
    };
  });

  const computed = computeMultiplayerPairwiseUpdates({
    standings,
    pairRecentCounts: pairCounts,
    fullWeightCap,
  });

  const topPlacementCount = input.participants.filter((p) => p.placement === 1).length;
  const nowIso = new Date(input.completedAtMs).toISOString();
  let updatedUsers = 0;

  // Record pair history & detect repeat-match anomalies
  for (let i = 0; i < userIds.length; i += 1) {
    for (let j = i + 1; j < userIds.length; j += 1) {
      const a = userIds[i] < userIds[j] ? userIds[i] : userIds[j];
      const b = userIds[i] < userIds[j] ? userIds[j] : userIds[i];
      const key = `${a}|${b}`;
      const priorCount = pairCounts.get(key) ?? 0;

      await db.from("trc_rating_pair_history").upsert(
        {
          user_a: a,
          user_b: b,
          game_type: input.gameType,
          match_id: input.matchId,
          played_at: nowIso,
        },
        { onConflict: "user_a,user_b,game_type,match_id", ignoreDuplicates: true },
      );

      if (computeAntiBoostWeight(priorCount, fullWeightCap) <= 0.4) {
        await db.from("trc_rating_anomalies").insert({
          user_id: a,
          counterparty_user_id: b,
          game_type: input.gameType,
          match_id: input.matchId,
          anomaly_type: "repeat_opponent_farming",
          details: { recent_matches_in_window: priorCount + 1, window_hours: windowHours },
        });
      }
    }
  }

  // Persist per-user ratings, history, periods, and cross-game Player Level
  for (const p of input.participants) {
    if (alreadyRecordedUsers.has(p.userId)) continue;
    const prev = ratingMap.get(p.userId) ?? {
      rating: DEFAULT_GLICKO_RATING,
      rd: DEFAULT_GLICKO_RD,
      volatility: DEFAULT_GLICKO_VOLATILITY,
      matches_completed: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      current_streak: 0,
      best_streak: 0,
      total_performance: 0,
      distinct_opponents: 0,
    };

    const glickoRes = computed.get(p.userId);
    if (!glickoRes) continue;

    const isWin = p.placement === 1 && topPlacementCount === 1;
    const isDraw = p.placement === 1 && topPlacementCount > 1;
    const nextStreak = isWin ? prev.current_streak + 1 : 0;
    const nextBestStreak = Math.max(prev.best_streak, nextStreak);

    // Count distinct opponents played across trc_rating_pair_history for this user & game
    const { data: oppPairs } = await db
      .from("trc_rating_pair_history")
      .select("user_a, user_b")
      .eq("game_type", input.gameType)
      .or(`user_a.eq.${p.userId},user_b.eq.${p.userId}`);

    const distinctOppSet = new Set<string>();
    for (const op of (oppPairs ?? []) as Array<{ user_a: string; user_b: string }>) {
      distinctOppSet.add(op.user_a === p.userId ? op.user_b : op.user_a);
    }

    // 1. Insert immutable audit history row first (guards idempotency via unique key)
    const { error: histErr } = await db.from("trc_game_rating_history").insert({
      match_id: input.matchId,
      user_id: p.userId,
      game_type: input.gameType,
      season_id: seasonId,
      rating_before: prev.rating,
      rating_after: glickoRes.next.rating,
      rd_before: prev.rd,
      rd_after: glickoRes.next.rd,
      placement: p.placement,
      performance_score: p.performanceScore,
      weight_applied: glickoRes.appliedWeight,
      algorithm_version: RATING_ALGORITHM_VERSION,
    });

    if (histErr) continue;

    // 2. Upsert per-game current rating
    await db.from("trc_game_player_ratings").upsert(
      {
        user_id: p.userId,
        game_type: input.gameType,
        rating: glickoRes.next.rating,
        rd: glickoRes.next.rd,
        volatility: glickoRes.next.volatility,
        matches_completed: prev.matches_completed + 1,
        wins: prev.wins + (isWin ? 1 : 0),
        losses: prev.losses + (!isWin && !isDraw ? 1 : 0),
        draws: prev.draws + (isDraw ? 1 : 0),
        current_streak: nextStreak,
        best_streak: nextBestStreak,
        total_performance: Number((prev.total_performance + p.performanceScore).toFixed(2)),
        distinct_opponents: distinctOppSet.size,
        algorithm_version: RATING_ALGORITHM_VERSION,
        last_match_at: nowIso,
        updated_at: nowIso,
      },
      { onConflict: "user_id,game_type" },
    );

    // 3. Upsert separate leaderboard periods (weekly, seasonal, all_time)
    const periodTuples: Array<{ type: "weekly" | "seasonal" | "all_time"; key: string }> = [
      { type: "weekly", key: weekKey },
      { type: "seasonal", key: seasonPeriodKey },
      { type: "all_time", key: "all_time" },
    ];
    const seasonPointsDelta = (isWin ? 30 : isDraw ? 15 : 10) * Math.max(0.2, glickoRes.appliedWeight);

    for (const period of periodTuples) {
      const { data: existingPeriod } = await db
        .from("trc_game_leaderboard_periods")
        .select("*")
        .eq("game_type", input.gameType)
        .eq("period_type", period.type)
        .eq("period_key", period.key)
        .eq("user_id", p.userId)
        .maybeSingle();

      const pMatches = Number(existingPeriod?.matches_completed ?? 0) + 1;
      const pWins = Number(existingPeriod?.wins ?? 0) + (isWin ? 1 : 0);
      const pStreak = isWin ? Number(existingPeriod?.current_streak ?? 0) + 1 : 0;
      const pBest = Math.max(Number(existingPeriod?.best_streak ?? 0), pStreak);
      const pSeasonPts = Number(existingPeriod?.season_points ?? 0) + seasonPointsDelta;
      const pPerf = Number(existingPeriod?.total_performance ?? 0) + p.performanceScore;

      await db.from("trc_game_leaderboard_periods").upsert(
        {
          game_type: input.gameType,
          period_type: period.type,
          period_key: period.key,
          user_id: p.userId,
          rating: glickoRes.next.rating,
          season_points: Number(pSeasonPts.toFixed(2)),
          matches_completed: pMatches,
          wins: pWins,
          current_streak: pStreak,
          best_streak: pBest,
          total_performance: Number(pPerf.toFixed(2)),
          updated_at: nowIso,
        },
        { onConflict: "game_type,period_type,period_key,user_id" },
      );
    }

    // 4. Recompute cross-game Player Level (0..70) strictly from all verified ratings
    const { data: allUserRatings } = await db
      .from("trc_game_player_ratings")
      .select("game_type, rating, rd, matches_completed, distinct_opponents")
      .eq("user_id", p.userId);

    const evidences: GameCompetitiveEvidence[] = (
      (allUserRatings ?? []) as Array<Record<string, unknown>>
    ).map((r) => ({
      gameType: String(r.game_type),
      rating: Number(r.rating),
      rd: Number(r.rd),
      matchesCompleted: Number(r.matches_completed),
      distinctOpponents: Number(r.distinct_opponents),
    }));

    const levelEval = computeCrossGamePlayerLevel(evidences, {
      minRankedMatchesForLevel1: minForLevel1,
      singleGameLevelCap: singleGameCap,
    });

    await db.rpc("trc_set_verified_player_level", {
      p_user_id: p.userId,
      p_level: levelEval.level,
    });

    // 5. Public activity & verified accomplishment on win
    if (isWin) {
      const title =
        input.summaryTitle ??
        `Won ${input.gameType.replace(/_/g, " ").toUpperCase()} match`;
      await db.rpc("trc_record_public_activity", {
        p_actor_user_id: p.userId,
        p_activity_type: input.gameType === "chase" ? "chase_match" : "competition_result",
        p_title: title,
        p_summary: `Score: ${p.performanceScore} · New rating: ${Math.round(glickoRes.next.rating)}`,
        p_game_type: input.gameType,
        p_payload: {
          match_id: input.matchId,
          rating_after: glickoRes.next.rating,
          streak: nextStreak,
        },
        p_reference_id: `win:${input.matchId}`,
        p_visibility: "public",
      });

      // Best-effort verified accomplishment record (if 20261299 table exists)
      const slug = `win-${input.gameType}-${crypto.randomBytes(6).toString("hex")}`;
      await db
        .from("trc_accomplishments")
        .upsert(
          {
            share_slug: slug,
            user_id: p.userId,
            game_type: input.gameType,
            accomplishment_type: "match_win",
            title,
            subtitle: `Rating ${Math.round(glickoRes.next.rating)} · Player Level ${levelEval.level}`,
            stats_snapshot: {
              score: p.performanceScore,
              rating: Math.round(glickoRes.next.rating),
              player_level: levelEval.level,
              streak: nextStreak,
              season: seasonPeriodKey,
            },
            verified_source_type: "arena_match",
            verified_source_id: input.matchId,
            achieved_at: nowIso,
          },
          {
            onConflict: "user_id,verified_source_type,verified_source_id,accomplishment_type",
            ignoreDuplicates: true,
          },
        )
        .then(
          () => undefined,
          () => undefined,
        );
    }

    updatedUsers += 1;
  }

  return { processed: true, updatedUsers };
}
