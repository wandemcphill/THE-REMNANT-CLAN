/**
 * Pure adapter from the server-projected shootout (`ProjectedShootoutView`) to the data contract of the 3D
 * `PenaltyClashVisual`. No THREE.js here so it is unit-testable.
 *
 * Privacy: the only hidden selection ever present in the view is the viewer's OWN pick (see projection.ts). A reveal
 * is built exclusively from a RESOLVED attempt, so unrevealed zones can never reach the renderer.
 */

import {
  appearanceToIdentity,
  buildDeterministicRevealPayload,
} from "@/games/trc-penalty-clash/fixtures/demoFixtures";
import type {
  AuthorisedRevealPayload,
  CharacterAppearance,
  PenaltyClashData,
  PlayerIdentity,
  ShotTechnique,
  TrophyCeremonyState,
} from "@/games/trc-penalty-clash/types";
import type { ProjectedShootoutView } from "./projection";
import type { SeatId, ShootoutAttempt } from "./shootout";

export function findCharacter(view: ProjectedShootoutView, id: string): CharacterAppearance | null {
  for (const seat of ["home", "away"] as const) {
    const roster = view.seats[seat].roster;
    const hit = [...roster.shooters, roster.goalkeeper].find((c) => c.id === id);
    if (hit) return hit;
  }
  return null;
}

function identityFor(view: ProjectedShootoutView, id: string, fallbackName: string): PlayerIdentity {
  const found = findCharacter(view, id);
  if (found) return appearanceToIdentity(found);
  return { id, displayName: fallbackName, shortTag: fallbackName.slice(0, 3).toUpperCase(), squadNumber: 0 };
}

export function revealForAttempt(attempt: ShootoutAttempt): AuthorisedRevealPayload {
  return buildDeterministicRevealPayload({
    revealId: `attempt-${attempt.attemptNo}`,
    shooterZone: attempt.shooterZone,
    goalkeeperZone: attempt.keeperZone,
    officialOutcome: attempt.outcome,
    dominantFoot: attempt.dominantFoot,
    runUpStyle: attempt.runUpStyle,
    shotTechnique: attempt.shotTechnique,
  });
}

/** How long the cinematic for one attempt runs before the next selection screen is shown. */
export function revealDurationMs(reveal: AuthorisedRevealPayload): number {
  const t = reveal.timing;
  const contactTime = t.approachDurationSec + t.kickSwingDurationSec * 0.55;
  const timelineEnd =
    contactTime +
    reveal.ballTrajectory.flightDurationSec +
    reveal.ballTrajectory.postImpactDurationSec +
    t.postImpactHoldSec;
  // ReplayController completes at timelineEnd; this small buffer keeps the official result visible.
  return Math.round((timelineEnd + 0.25) * 1000);
}

const MODE_LABEL: Record<string, string> = {
  quick_friendly: "QUICK MATCH",
  computer: "VS COMPUTER",
  friend_room: "FRIEND ROOM",
  career: "CAREER",
  tournament: "TOURNAMENT",
  practice: "PRACTICE",
};

export function kicksFor(attempts: readonly ShootoutAttempt[], seat: SeatId): ("G" | "S")[] {
  return attempts.filter((a) => a.seat === seat).map((a) => (a.outcome === "GOAL" ? "G" : "S"));
}

export interface VisualDataInput {
  view: ProjectedShootoutView;
  /** Attempts whose result the viewer has already watched (scoreboard counts only these). */
  playedCount: number;
  /** Attempt whose cinematic is currently playing, if any. */
  playing: ShootoutAttempt | null;
  nowMs: number;
  /** Shooter-only per-kick technique picked locally before locking. */
  techniqueOverride?: ShotTechnique | null;
  replayTriggerId?: number;
  playbackRate?: number;
  ceremony?: TrophyCeremonyState | null;
}

export function statusBanner(view: ProjectedShootoutView, role: "shooter" | "goalkeeper" | "spectator"): string {
  if (view.status === "completed") return "FULL TIME";
  const cur = view.current;
  if (!cur) return "";
  if (role === "shooter") return cur.myZone !== null ? "SHOT LOCKED - WAITING FOR THE GOALKEEPER" : "SELECT YOUR SHOT ZONE";
  if (role === "goalkeeper") return cur.myZone !== null ? "DIVE LOCKED - WAITING FOR THE SHOOTER" : "SELECT YOUR DIVE ZONE";
  return "SHOOTER AND KEEPER ARE CHOOSING";
}

export function buildVisualData(input: VisualDataInput): PenaltyClashData {
  const { view, playedCount, playing, nowMs } = input;
  const shown = view.attempts.slice(0, playedCount);
  const lastShown = shown[shown.length - 1];
  const score = lastShown ? lastShown.scoreAfter : { home: 0, away: 0 };

  const scoreSummary = {
    homeName: view.seats.home.displayName,
    awayName: view.seats.away.displayName,
    homeGoals: score.home,
    awayGoals: score.away,
    homeKicks: kicksFor(shown, "home"),
    awayKicks: kicksFor(shown, "away"),
  };

  const cameraAttemptNo =
    playing?.attemptNo ??
    view.current?.attemptNo ??
    view.attempts[view.attempts.length - 1]?.attemptNo ??
    1;
  const base = {
    matchId: view.matchId,
    environment: view.environment,
    ballSkin: view.ballSkin,
    cameraVariant: Math.max(0, cameraAttemptNo - 1) % 3,
    scoreSummary,
    ceremony: input.ceremony ?? null,
    replay: {
      replayTriggerId: input.replayTriggerId ?? 0,
      playbackRate: input.playbackRate ?? 1,
      requestedCamera: null,
    },
  };

  const modeLabel = MODE_LABEL[view.mode] ?? "PENALTY CLASH";

  if (playing) {
    const reveal = revealForAttempt(playing);
    const shooterSeat = view.seats[playing.seat];
    const keeperSeat = view.seats[playing.seat === "home" ? "away" : "home"];
    const role: PenaltyClashData["participantRole"] = view.mySeat
      ? playing.seat === view.mySeat
        ? "shooter"
        : "goalkeeper"
      : "spectator";
    return {
      ...base,
      roundLabel: `${modeLabel} · ${playing.phase === "sudden_death" ? "SUDDEN DEATH" : `KICK ${playing.attemptNo}`}`,
      shooter: identityFor(view, playing.shooterId, shooterSeat.displayName),
      goalkeeper: identityFor(view, playing.keeperId, keeperSeat.displayName),
      participantRole: role,
      localSelectedZone: null,
      shooterLocked: true,
      goalkeeperLocked: true,
      statusBannerText: playing.outcome === "GOAL" ? "GOAL" : "SAVED",
      countdownSeconds: null,
      revealAuthorised: true,
      reveal,
    };
  }

  const cur = view.current;
  if (cur) {
    const shooterSeat = view.seats[cur.shootingSeat];
    const keeperSeat = view.seats[cur.shootingSeat === "home" ? "away" : "home"];
    let shooter = identityFor(view, cur.shooterId, shooterSeat.displayName);
    if (input.techniqueOverride && view.myRole === "shooter" && shooter.appearance) {
      shooter = appearanceToIdentity({ ...shooter.appearance, shotTechnique: input.techniqueOverride });
    }
    const countdown = cur.deadlineMs ? Math.max(0, Math.ceil((cur.deadlineMs - nowMs) / 1000)) : null;
    return {
      ...base,
      roundLabel: `${modeLabel} · ${view.suddenDeath ? "SUDDEN DEATH" : `KICK ${cur.attemptNo}`}`,
      shooter,
      goalkeeper: identityFor(view, cur.keeperId, keeperSeat.displayName),
      participantRole: view.myRole,
      localSelectedZone: cur.myZone,
      shooterLocked: cur.shooterLocked,
      goalkeeperLocked: cur.keeperLocked,
      statusBannerText: statusBanner(view, view.myRole),
      countdownSeconds: countdown,
      revealAuthorised: false,
      reveal: null,
    };
  }

  // Completed (or drill finished): rest on the final kick without any selection UI.
  const last = view.attempts[view.attempts.length - 1];
  const seatId: SeatId = last?.seat ?? "home";
  const homeFirst = view.seats[seatId];
  const other = view.seats[seatId === "home" ? "away" : "home"];
  return {
    ...base,
    roundLabel: `${modeLabel} · FULL TIME`,
    shooter: last ? identityFor(view, last.shooterId, homeFirst.displayName) : appearanceToIdentity(homeFirst.roster.shooters[0]),
    goalkeeper: last ? identityFor(view, last.keeperId, other.displayName) : appearanceToIdentity(other.roster.goalkeeper),
    participantRole: "spectator",
    localSelectedZone: null,
    shooterLocked: true,
    goalkeeperLocked: true,
    statusBannerText: statusBanner(view, "spectator"),
    countdownSeconds: null,
    revealAuthorised: false,
    reveal: null,
  };
}

export interface CeremonyInput {
  matchId: string;
  tournamentName: string;
  edition: string;
  championName: string;
  runnerUpName: string;
  finalScore: string;
  participantsCount: number;
  wonAtIso: string;
  championAppearance: CharacterAppearance;
  environment: PenaltyClashData["environment"];
  ballSkin: PenaltyClashData["ballSkin"];
}

/** Trophy ceremony scene driven entirely by persisted tournament results (no client-invented winners). */
export function buildCeremonyData(c: CeremonyInput): PenaltyClashData {
  const champion = appearanceToIdentity(c.championAppearance);
  return {
    matchId: c.matchId,
    roundLabel: `${c.tournamentName.toUpperCase()} · CHAMPIONS`,
    shooter: champion,
    goalkeeper: champion,
    participantRole: "spectator",
    localSelectedZone: null,
    shooterLocked: true,
    goalkeeperLocked: true,
    statusBannerText: "TROPHY CEREMONY",
    countdownSeconds: null,
    environment: c.environment,
    ballSkin: c.ballSkin,
    scoreSummary: null,
    ceremony: {
      active: true,
      tournamentName: c.tournamentName,
      edition: c.edition,
      championName: c.championName,
      runnerUpName: c.runnerUpName,
      finalScore: c.finalScore,
      participantsCount: c.participantsCount,
      wonAtIso: c.wonAtIso,
      championAppearance: c.championAppearance,
    },
    revealAuthorised: false,
    reveal: null,
    replay: { replayTriggerId: 0, playbackRate: 1, requestedCamera: null },
  };
}

/** Next unplayed attempt (the match room plays them in order, once each). */
export function nextUnplayed(view: ProjectedShootoutView, playedCount: number): ShootoutAttempt | null {
  return view.attempts[playedCount] ?? null;
}
