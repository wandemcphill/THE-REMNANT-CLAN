/**
 * Builds the exact JSON payload `trc_pc_finalize_match` expects from a COMPLETED authoritative shootout.
 * Pure and deterministic, so calling it twice (retries, reconciliation) yields an identical payload and the
 * database function's `ON CONFLICT (id) DO NOTHING` keeps finalisation idempotent.
 */

import { isRatedMatch, winnerUserId, type ShootoutState } from "./shootout";
import type { PcFinalizePayload } from "./types";

export function buildFinalizePayload(state: ShootoutState, createdAtMs: number): PcFinalizePayload {
  if (state.status !== "completed") throw new Error("Cannot finalise a live shootout");
  const home = state.seats.home;
  const away = state.seats.away;
  const iso = (ms: number) => new Date(ms).toISOString();
  const lastAt = state.attempts[state.attempts.length - 1]?.occurredAtMs ?? createdAtMs;

  return {
    match: {
      id: state.matchId,
      mode: state.mode,
      ranked: state.ranked,
      rated: isRatedMatch(state),
      rules_version: state.rulesVersion,
      home_user_id: home.userId,
      away_user_id: away.userId,
      home_ai: home.ai,
      away_ai: away.ai,
      home_team: home.roster.teamName,
      away_team: away.roster.teamName,
      home_score: state.score.home,
      away_score: state.score.away,
      winner_user_id: winnerUserId(state),
      winner_seat: state.winner,
      completed_reason: state.completedReason ?? "decided",
      penalties_per_team: state.rules.penaltiesPerTeam,
      sudden_death: state.suddenDeath,
      attempt_count: state.attempts.length,
      room_id: state.links.roomId ?? null,
      tournament_id: state.links.tournamentId ?? null,
      fixture_key: state.links.fixtureId ?? null,
      career_session_id: state.links.careerSessionId ?? null,
      environment: state.environment,
      ball_skin: state.ballSkin,
      created_at: iso(createdAtMs),
      completed_at: iso(lastAt),
    },
    attempts: state.attempts.map((a) => {
      const shootingSide = state.seats[a.seat];
      const keepingSide = state.seats[a.seat === "home" ? "away" : "home"];
      return {
        attempt_no: a.attemptNo,
        seat: a.seat,
        phase: a.phase,
        shooter_user_id: shootingSide.userId,
        keeper_user_id: keepingSide.userId,
        shooter_id: a.shooterId,
        keeper_id: a.keeperId,
        shooter_zone: a.shooterZone,
        keeper_zone: a.keeperZone,
        outcome: a.outcome,
        shot_technique: a.shotTechnique,
        dominant_foot: a.dominantFoot,
        run_up_style: a.runUpStyle,
        auto_selected: a.autoSelected,
        score_home: a.scoreAfter.home,
        score_away: a.scoreAfter.away,
        occurred_at: iso(a.occurredAtMs),
      };
    }),
    substitutions: state.substitutions.map((s) => ({
      attempt_no: s.attemptNo,
      seat: s.seat,
      previous_shooter_id: s.previousShooterId,
      new_shooter_id: s.newShooterId,
      user_id: s.userId,
    })),
  };
}
