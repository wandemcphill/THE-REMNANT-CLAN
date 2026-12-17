/**
 * Viewer-safe projection of a Penalty Clash shootout.
 *
 * Privacy contract:
 *  - `pending` (unrevealed zones/technique) is NEVER emitted except the viewer's OWN pick.
 *  - The server RNG `seed` and the raw rules secrets are never emitted.
 *  - Resolved attempts are public (their zones were revealed by resolution).
 *  - Spectators and the opponent only see lock booleans for the current attempt.
 */

import type {
  AIDifficulty,
  BallSkinId,
  GameModeType,
  PenaltyZone,
  ShotTechnique,
  StadiumEnvironmentConfig,
  TeamRoster,
} from "./game-types";
import {
  activeKeeper,
  activeShooterId,
  seatForUser,
  type SeatId,
  type ShootoutAttempt,
  type ShootoutState,
  type SubstitutionRecord,
} from "./shootout";

export interface ProjectedShootoutSeat {
  seat: SeatId;
  userId: string | null;
  isAi: boolean;
  aiDifficulty: AIDifficulty | null;
  displayName: string;
  /** Cosmetic roster used to render the opponent in 3D. Contains no hidden selections. */
  roster: TeamRoster;
}

export interface ProjectedShootoutView {
  kind: "shootout";
  rulesVersion: string;
  matchId: string;
  mode: GameModeType;
  ranked: boolean;
  status: "live" | "completed";
  mySeat: SeatId | null;
  /** The viewer's role for the CURRENT attempt, or "spectator". */
  myRole: "shooter" | "goalkeeper" | "spectator";
  seats: Record<SeatId, ProjectedShootoutSeat>;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  penaltiesPerTeam: number;
  allowSubstitutions: boolean;
  firstSeat: SeatId;
  score: { home: number; away: number };
  taken: { home: number; away: number };
  suddenDeath: boolean;
  winnerSeat: SeatId | null;
  completedReason: ShootoutState["completedReason"];
  attempts: ShootoutAttempt[];
  substitutions: SubstitutionRecord[];
  current: {
    attemptNo: number;
    shootingSeat: SeatId;
    shooterId: string;
    keeperId: string;
    shooterLocked: boolean;
    keeperLocked: boolean;
    deadlineMs: number | null;
    /** The viewer's own hidden selection, if they already locked. */
    myZone: PenaltyZone | null;
    myTechnique: ShotTechnique | null;
  } | null;
  drill: ShootoutState["drill"];
  links: ShootoutState["links"];
}

export function projectShootoutForViewer(
  state: ShootoutState,
  viewerUserId: string | undefined,
  opts: { spectatorDelayMs?: number; nowMs?: number } = {},
): ProjectedShootoutView {
  const mySeat = viewerUserId ? seatForUser(state, viewerUserId) : null;
  const live = state.status === "live";

  // Broadcast delay applies to spectators only; participants always see their own match in real time.
  const delay = mySeat === null ? Math.max(0, opts.spectatorDelayMs ?? 0) : 0;
  const nowMs = opts.nowMs ?? Date.now();
  const visibleAttempts =
    delay > 0 ? state.attempts.filter((a) => a.occurredAtMs + delay <= nowMs) : state.attempts;
  const delayed = visibleAttempts.length !== state.attempts.length;
  const lastVisible = visibleAttempts[visibleAttempts.length - 1];
  const score = delayed ? (lastVisible ? { ...lastVisible.scoreAfter } : { home: 0, away: 0 }) : { ...state.score };
  const taken = delayed
    ? {
        home: visibleAttempts.filter((a) => a.seat === "home").length,
        away: visibleAttempts.filter((a) => a.seat === "away").length,
      }
    : { ...state.taken };
  const myRole: ProjectedShootoutView["myRole"] =
    mySeat === null ? "spectator" : state.turn === mySeat ? "shooter" : "goalkeeper";

  const seatView = (seat: SeatId): ProjectedShootoutSeat => ({
    seat,
    userId: state.seats[seat].userId,
    isAi: state.seats[seat].userId === null,
    aiDifficulty: state.seats[seat].ai,
    displayName: state.seats[seat].displayName,
    roster: state.seats[seat].roster,
  });

  let current: ProjectedShootoutView["current"] = null;
  if (live) {
    const shooterLocked = state.pending.shooterZone !== null;
    const keeperLocked = state.pending.keeperZone !== null;
    let myZone: PenaltyZone | null = null;
    let myTechnique: ShotTechnique | null = null;
    if (mySeat && myRole === "shooter") {
      myZone = state.pending.shooterZone;
      myTechnique = state.pending.shotTechnique;
    } else if (mySeat && myRole === "goalkeeper") {
      myZone = state.pending.keeperZone;
    }
    current = {
      attemptNo: state.attempts.length + 1,
      shootingSeat: state.turn,
      shooterId: activeShooterId(state, state.turn),
      keeperId: activeKeeper(state, state.turn).id,
      shooterLocked,
      keeperLocked,
      deadlineMs: state.deadlineMs,
      myZone,
      myTechnique,
    };
  }

  return {
    kind: "shootout",
    rulesVersion: state.rulesVersion,
    matchId: state.matchId,
    mode: state.mode,
    ranked: state.ranked,
    status: delayed ? "live" : state.status,
    mySeat,
    myRole,
    seats: { home: seatView("home"), away: seatView("away") },
    environment: state.environment,
    ballSkin: state.ballSkin,
    penaltiesPerTeam: state.rules.penaltiesPerTeam,
    allowSubstitutions: state.rules.allowSubstitutions,
    firstSeat: state.firstSeat,
    score,
    taken,
    suddenDeath: state.suddenDeath,
    winnerSeat: delayed ? null : state.winner,
    completedReason: state.completedReason,
    attempts: visibleAttempts,
    substitutions: state.substitutions,
    current,
    drill: state.drill,
    links: state.links,
  };
}
