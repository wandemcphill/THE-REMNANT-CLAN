/**
 * TRC Arena — Penalty Clash: pure authoritative shootout engine.
 *
 * One `ShootoutState` models a COMPLETE match (many attempts, rosters of 1-5 shooters plus one
 * goalkeeper per side, substitutions, sudden death) as opposed to the legacy single-round engine.
 * It is deterministic, has no I/O and never trusts the client for outcomes: callers submit hidden
 * zone choices, the engine adjudicates with the versioned rules in `rules.ts`.
 *
 * Unrevealed choices live in `state.pending` and MUST be stripped by `projection.ts` before the
 * state leaves the server.
 */

import { chooseAiZone } from "./ai";
import type {
  AIDifficulty,
  BallSkinId,
  CharacterAppearance,
  GameModeType,
  OfficialOutcome,
  PenaltyZone,
  RunUpStyle,
  DominantFoot,
  ShotTechnique,
  StadiumEnvironmentConfig,
  TeamRoster,
} from "./game-types";
import { adjudicateZones, isValidZone, normalizeRules, type PcRulesConfig } from "./rules";

export type SeatId = "home" | "away";
export type DrillRole = "shooter" | "goalkeeper" | "complete";

export const SHOT_TECHNIQUE_IDS: readonly ShotTechnique[] = [
  "panenka",
  "power",
  "placed",
  "low_driven",
  "finesse",
  "delayed_chip",
];

export interface ShootoutSeat {
  seat: SeatId;
  /** TRC member id, or null when the seat is the computer. */
  userId: string | null;
  ai: AIDifficulty | null;
  displayName: string;
  roster: TeamRoster;
}

export interface SubstitutionRecord {
  attemptNo: number;
  seat: SeatId;
  previousShooterId: string;
  newShooterId: string;
  userId: string;
  atMs: number;
}

export interface ShootoutAttempt {
  attemptNo: number;
  seat: SeatId;
  phase: "regulation" | "sudden_death";
  shooterId: string;
  keeperId: string;
  shooterZone: PenaltyZone;
  keeperZone: PenaltyZone;
  outcome: OfficialOutcome;
  shotTechnique: ShotTechnique;
  dominantFoot: DominantFoot;
  runUpStyle: RunUpStyle;
  scoreAfter: { home: number; away: number };
  occurredAtMs: number;
  /** True when the server picked for a seat that missed its lock deadline. */
  autoSelected: boolean;
}

/** Hidden selections for the CURRENT attempt. Never projected to anybody but the owner. */
export interface PendingChoices {
  shooterZone: PenaltyZone | null;
  shotTechnique: ShotTechnique | null;
  keeperZone: PenaltyZone | null;
}

export interface ShootoutLinks {
  roomId?: string;
  tournamentId?: string;
  fixtureId?: string;
  careerSessionId?: string;
}

export interface ShootoutState {
  kind: "shootout";
  rulesVersion: string;
  rules: PcRulesConfig;
  matchId: string;
  mode: GameModeType;
  /** Only verified human-versus-human competitive matches may update ranked ratings. */
  ranked: boolean;
  /** Server-only RNG seed (AI decisions, auto-selection). Never projected. */
  seed: number;
  seats: Record<SeatId, ShootoutSeat>;
  firstSeat: SeatId;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  attempts: ShootoutAttempt[];
  score: { home: number; away: number };
  taken: { home: number; away: number };
  designated: { home: string; away: string };
  /** One-attempt shooter override created by a substitution in rotation/manual order modes. */
  override: { home: string | null; away: string | null };
  substitutions: SubstitutionRecord[];
  turn: SeatId;
  pending: PendingChoices;
  deadlineMs: number | null;
  suddenDeath: boolean;
  status: "live" | "completed";
  winner: SeatId | null;
  completedReason: "decided" | "forfeit" | "drill_finished" | null;
  drill: { role: DrillRole; targetAttempts: number | null } | null;
  links: ShootoutLinks;
  /**
   * Consecutive attempts in which a HUMAN seat never locked a choice and was auto-selected by the timeout.
   * Reaching `PC_AFK_FORFEIT_TIMEOUTS` forfeits that seat. Optional so states stored before this field existed load.
   */
  idleStreak?: Record<SeatId, number>;
}

/** Consecutive missed (auto-selected) attempts after which an absent human forfeits. */
export const PC_AFK_FORFEIT_TIMEOUTS = 3;

export type ShootoutEventDraft =
  | {
      kind: "started";
      payload: Record<string, unknown>;
    }
  | {
      kind: "choice_locked";
      payload: { seat: SeatId; attemptNo: number; shooterLocked: boolean; keeperLocked: boolean };
    }
  | { kind: "attempt_resolved"; payload: { attempt: ShootoutAttempt; nextTurn: SeatId | null } }
  | { kind: "substitution"; payload: SubstitutionRecord }
  | {
      kind: "completed";
      payload: {
        winnerSeat: SeatId | null;
        winnerUserId: string | null;
        score: { home: number; away: number };
        reason: NonNullable<ShootoutState["completedReason"]>;
        attempts: number;
      };
    };

export interface ShootoutStep {
  state: ShootoutState;
  events: ShootoutEventDraft[];
  resolved?: ShootoutAttempt;
}

export class ShootoutError extends Error {
  constructor(
    readonly code:
      | "not_participant"
      | "match_completed"
      | "already_locked"
      | "invalid_zone"
      | "invalid_substitution"
      | "not_due"
      | "invalid_config",
    message: string,
  ) {
    super(message);
    this.name = "ShootoutError";
  }
}

const other = (seat: SeatId): SeatId => (seat === "home" ? "away" : "home");

function clone<T>(value: T): T {
  return structuredClone(value);
}

export interface CreateShootoutInput {
  matchId: string;
  mode: GameModeType;
  ranked: boolean;
  seed: number;
  home: Omit<ShootoutSeat, "seat">;
  away: Omit<ShootoutSeat, "seat">;
  environment: StadiumEnvironmentConfig;
  ballSkin: BallSkinId;
  rules?: Partial<PcRulesConfig>;
  /** Defaults to a seed-derived coin toss. */
  firstSeat?: SeatId;
  drill?: { role: DrillRole; targetAttempts: number | null } | null;
  links?: ShootoutLinks;
  nowMs: number;
}

export function createShootoutState(input: CreateShootoutInput): ShootoutState {
  const rules = normalizeRules(input.rules);
  const homeSeat: ShootoutSeat = { ...input.home, seat: "home" };
  const awaySeat: ShootoutSeat = { ...input.away, seat: "away" };
  if (homeSeat.userId === null && awaySeat.userId === null) {
    throw new ShootoutError("invalid_config", "A match needs at least one human participant");
  }
  if (homeSeat.userId !== null && homeSeat.userId === awaySeat.userId) {
    throw new ShootoutError("invalid_config", "A member cannot play both sides of a match");
  }
  const drill = input.drill ?? null;
  const firstSeat: SeatId = drill
    ? drill.role === "goalkeeper"
      ? "away"
      : "home"
    : (input.firstSeat ?? ((input.seed >>> 0) % 2 === 0 ? "home" : "away"));

  return {
    kind: "shootout",
    rulesVersion: rules.version,
    rules,
    matchId: input.matchId,
    mode: input.mode,
    ranked: input.ranked,
    seed: input.seed | 0,
    seats: { home: homeSeat, away: awaySeat },
    firstSeat,
    environment: { ...input.environment },
    ballSkin: input.ballSkin,
    attempts: [],
    score: { home: 0, away: 0 },
    taken: { home: 0, away: 0 },
    designated: {
      home: homeSeat.roster.designatedShooterId,
      away: awaySeat.roster.designatedShooterId,
    },
    override: { home: null, away: null },
    substitutions: [],
    turn: firstSeat,
    pending: { shooterZone: null, shotTechnique: null, keeperZone: null },
    deadlineMs: input.nowMs + rules.lockTimeoutMs,
    suddenDeath: false,
    status: "live",
    winner: null,
    completedReason: null,
    drill,
    links: { ...(input.links ?? {}) },
    idleStreak: { home: 0, away: 0 },
  };
}

export function seatForUser(state: ShootoutState, userId: string): SeatId | null {
  if (state.seats.home.userId === userId) return "home";
  if (state.seats.away.userId === userId) return "away";
  return null;
}

export function roleForSeat(state: ShootoutState, seat: SeatId): "shooter" | "goalkeeper" {
  return state.turn === seat ? "shooter" : "goalkeeper";
}

export function participantUserIds(state: ShootoutState): string[] {
  return [state.seats.home.userId, state.seats.away.userId].filter(
    (id): id is string => typeof id === "string",
  );
}

/** Shooter that will take (or has been set to take) the current attempt for `seat`. */
export function activeShooterId(state: ShootoutState, seat: SeatId): string {
  const roster = state.seats[seat].roster;
  const ov = state.override[seat];
  if (ov && roster.shooters.some((s) => s.id === ov)) return ov;
  if (roster.orderMode === "designated" || roster.shooters.length === 1) {
    const d = state.designated[seat];
    return roster.shooters.some((s) => s.id === d) ? d : roster.shooters[0].id;
  }
  return roster.shooters[state.taken[seat] % roster.shooters.length].id;
}

export function activeShooter(state: ShootoutState, seat: SeatId): CharacterAppearance {
  const id = activeShooterId(state, seat);
  return state.seats[seat].roster.shooters.find((s) => s.id === id) ?? state.seats[seat].roster.shooters[0];
}

export function activeKeeper(state: ShootoutState, shootingSeat: SeatId): CharacterAppearance {
  return state.seats[other(shootingSeat)].roster.goalkeeper;
}

function assertLive(state: ShootoutState): void {
  if (state.status === "completed") {
    throw new ShootoutError("match_completed", "Penalty Clash match is already completed");
  }
}

function revealedHumanShooterZones(state: ShootoutState, aiSeat: SeatId): PenaltyZone[] {
  // Only attempts already resolved (revealed) in which the opponent of the AI was shooting.
  return state.attempts.filter((a) => a.seat === other(aiSeat)).map((a) => a.shooterZone);
}

/** Pick for an AI-controlled seat. Reads revealed history only, never `state.pending`. */
function aiPickFor(state: ShootoutState, seat: SeatId, role: "shooter" | "goalkeeper"): PenaltyZone {
  const ai = state.seats[seat].ai ?? "normal";
  return chooseAiZone({
    seed: state.seed,
    attemptIndex: state.attempts.length,
    difficulty: ai,
    aiRole: role,
    revealedHumanShooterZones: revealedHumanShooterZones(state, seat),
  });
}

/** Seed-derived selection used for AFK humans so a stalled seat cannot freeze the match. */
function autoPickFor(state: ShootoutState, seat: SeatId, role: "shooter" | "goalkeeper"): PenaltyZone {
  return chooseAiZone({
    seed: state.seed ^ 0x5bd1e995,
    attemptIndex: state.attempts.length,
    difficulty: "normal",
    aiRole: role,
    revealedHumanShooterZones: [],
  });
}

function fillAiChoices(state: ShootoutState): void {
  const shooterSeat = state.turn;
  const keeperSeat = other(shooterSeat);
  if (state.seats[shooterSeat].userId === null && state.pending.shooterZone === null) {
    state.pending.shooterZone = aiPickFor(state, shooterSeat, "shooter");
    state.pending.shotTechnique = activeShooter(state, shooterSeat).shotTechnique;
  }
  if (state.seats[keeperSeat].userId === null && state.pending.keeperZone === null) {
    state.pending.keeperZone = aiPickFor(state, keeperSeat, "goalkeeper");
  }
}

export function evaluateCompletion(input: {
  rules: PcRulesConfig;
  firstSeat: SeatId;
  score: { home: number; away: number };
  taken: { home: number; away: number };
}): { completed: boolean; winner: SeatId | null; suddenDeath: boolean } {
  const { rules, firstSeat } = input;
  const n = rules.penaltiesPerTeam;
  const first = firstSeat;
  const second = other(first);
  const a = input.taken[first];
  const b = input.taken[second];
  const sa = input.score[first];
  const sb = input.score[second];

  if (a <= n && b <= n) {
    if (rules.earlyClinch) {
      if (sa > sb + (n - b)) return { completed: true, winner: first, suddenDeath: false };
      if (sb > sa + (n - a)) return { completed: true, winner: second, suddenDeath: false };
    }
    if (a === n && b === n) {
      if (sa !== sb) return { completed: true, winner: sa > sb ? first : second, suddenDeath: false };
      return { completed: false, winner: null, suddenDeath: true };
    }
    return { completed: false, winner: null, suddenDeath: false };
  }

  // Sudden death: only decide after BOTH teams have taken an equal number of attempts.
  if (a === b && sa !== sb) {
    return { completed: true, winner: sa > sb ? first : second, suddenDeath: true };
  }
  return { completed: false, winner: null, suddenDeath: true };
}

function resolveAttempt(state: ShootoutState, nowMs: number, autoSelectedSeats: Set<SeatId>): ShootoutStep {
  const shooterSeat = state.turn;
  const shooterZone = state.pending.shooterZone;
  const keeperZone = state.pending.keeperZone;
  if (shooterZone === null || keeperZone === null) {
    throw new ShootoutError("invalid_config", "Cannot resolve before both choices are locked");
  }
  const shooter = activeShooter(state, shooterSeat);
  const keeper = activeKeeper(state, shooterSeat);
  const outcome = adjudicateZones(shooterZone, keeperZone);
  const attemptNo = state.attempts.length + 1;
  const priorOfSeat = state.taken[shooterSeat];
  const phase: ShootoutAttempt["phase"] =
    priorOfSeat >= state.rules.penaltiesPerTeam && !state.drill ? "sudden_death" : "regulation";

  const nextScore = {
    home: state.score.home + (shooterSeat === "home" && outcome === "GOAL" ? 1 : 0),
    away: state.score.away + (shooterSeat === "away" && outcome === "GOAL" ? 1 : 0),
  };
  const attempt: ShootoutAttempt = {
    attemptNo,
    seat: shooterSeat,
    phase,
    shooterId: shooter.id,
    keeperId: keeper.id,
    shooterZone,
    keeperZone,
    outcome,
    shotTechnique: state.pending.shotTechnique ?? shooter.shotTechnique,
    dominantFoot: shooter.dominantFoot,
    runUpStyle: shooter.runUpStyle,
    scoreAfter: nextScore,
    occurredAtMs: nowMs,
    autoSelected: autoSelectedSeats.size > 0,
  };

  const next = clone(state);
  next.attempts.push(attempt);
  next.score = nextScore;
  next.taken[shooterSeat] += 1;
  next.override[shooterSeat] = null;
  next.pending = { shooterZone: null, shotTechnique: null, keeperZone: null };
  // Idle tracking: a human who locked in resets to 0; a human who was auto-selected adds one.
  const streak = next.idleStreak ?? { home: 0, away: 0 };
  for (const seatId of ["home", "away"] as const) {
    if (next.seats[seatId].userId === null) continue;
    streak[seatId] = autoSelectedSeats.has(seatId) ? streak[seatId] + 1 : 0;
  }
  next.idleStreak = streak;

  const events: ShootoutEventDraft[] = [];
  let nextTurn: SeatId | null;

  if (next.drill) {
    const target = next.drill.targetAttempts;
    const done = target !== null && next.attempts.length >= target;
    if (done) {
      next.status = "completed";
      next.completedReason = "drill_finished";
      nextTurn = null;
    } else {
      next.turn =
        next.drill.role === "shooter"
          ? "home"
          : next.drill.role === "goalkeeper"
            ? "away"
            : other(shooterSeat);
      nextTurn = next.turn;
    }
  } else {
    const verdict = evaluateCompletion({
      rules: next.rules,
      firstSeat: next.firstSeat,
      score: next.score,
      taken: next.taken,
    });
    next.suddenDeath = verdict.suddenDeath;
    if (verdict.completed) {
      next.status = "completed";
      next.winner = verdict.winner;
      next.completedReason = "decided";
      nextTurn = null;
    } else {
      next.turn = other(shooterSeat);
      nextTurn = next.turn;
    }
  }

  next.deadlineMs = next.status === "live" ? nowMs + next.rules.lockTimeoutMs : null;
  events.push({ kind: "attempt_resolved", payload: { attempt, nextTurn } });
  if (next.status === "completed") {
    events.push({
      kind: "completed",
      payload: {
        winnerSeat: next.winner,
        winnerUserId: next.winner ? next.seats[next.winner].userId : null,
        score: next.score,
        reason: next.completedReason ?? "decided",
        attempts: next.attempts.length,
      },
    });
  }
  return { state: next, events, resolved: attempt };
}

/**
 * A member locks their hidden choice for the current attempt.
 * Shooter picks a zone (and optionally a technique); the goalkeeper picks a zone.
 */
export function lockChoice(
  state: ShootoutState,
  input: { userId: string; zone: unknown; technique?: unknown },
  nowMs: number,
): ShootoutStep {
  assertLive(state);
  const seat = seatForUser(state, input.userId);
  if (!seat) throw new ShootoutError("not_participant", "You are not a participant in this match");
  if (!isValidZone(input.zone)) throw new ShootoutError("invalid_zone", "Zone must be an integer 0-8");

  const role = roleForSeat(state, seat);
  if (state.drill) {
    // Drill: the human only ever acts in their drill role.
    const humanRole = state.turn === "home" ? "shooter" : "goalkeeper";
    if (seat !== "home" || role !== humanRole) {
      throw new ShootoutError("not_participant", "It is not your turn");
    }
  }

  const next = clone(state);
  if (role === "shooter") {
    if (next.pending.shooterZone !== null) throw new ShootoutError("already_locked", "Shot already locked");
    next.pending.shooterZone = input.zone;
    const shooter = activeShooter(next, seat);
    const technique =
      typeof input.technique === "string" &&
      (SHOT_TECHNIQUE_IDS as readonly string[]).includes(input.technique)
        ? (input.technique as ShotTechnique)
        : shooter.shotTechnique;
    next.pending.shotTechnique = technique;
  } else {
    if (next.pending.keeperZone !== null) throw new ShootoutError("already_locked", "Dive already locked");
    next.pending.keeperZone = input.zone;
  }

  const attemptNo = next.attempts.length + 1;
  const events: ShootoutEventDraft[] = [
    {
      kind: "choice_locked",
      payload: {
        seat,
        attemptNo,
        shooterLocked: next.pending.shooterZone !== null,
        keeperLocked: next.pending.keeperZone !== null,
      },
    },
  ];

  fillAiChoices(next);
  if (next.pending.shooterZone !== null && next.pending.keeperZone !== null) {
    const step = resolveAttempt(next, nowMs, new Set());
    return { state: step.state, events: [...events, ...step.events], resolved: step.resolved };
  }
  return { state: next, events };
}

/** Between-attempt shooter substitution for the team that is about to shoot. */
export function substituteShooter(
  state: ShootoutState,
  input: { userId: string; shooterId: string },
  nowMs: number,
): ShootoutStep {
  assertLive(state);
  const seat = seatForUser(state, input.userId);
  if (!seat) throw new ShootoutError("not_participant", "You are not a participant in this match");
  if (!state.rules.allowSubstitutions) {
    throw new ShootoutError("invalid_substitution", "Substitutions are disabled for this match");
  }
  if (state.turn !== seat) {
    throw new ShootoutError("invalid_substitution", "You can only substitute before your own attempt");
  }
  if (state.drill && state.drill.role === "goalkeeper") {
    throw new ShootoutError("invalid_substitution", "No shooter substitutions in goalkeeper drills");
  }
  if (state.pending.shooterZone !== null) {
    throw new ShootoutError("invalid_substitution", "The attempt is locked; substitution is no longer possible");
  }
  if (state.substitutions.length >= state.rules.maxSubstitutionsPerMatch) {
    throw new ShootoutError("invalid_substitution", "Substitution limit reached");
  }
  const roster = state.seats[seat].roster;
  if (!roster.shooters.some((s) => s.id === input.shooterId)) {
    throw new ShootoutError("invalid_substitution", "Selected shooter is not on your roster");
  }
  const previous = activeShooterId(state, seat);
  if (previous === input.shooterId) {
    throw new ShootoutError("invalid_substitution", "That shooter is already taking this attempt");
  }

  const next = clone(state);
  if (roster.orderMode === "designated") {
    next.designated[seat] = input.shooterId;
  } else {
    next.override[seat] = input.shooterId;
  }
  const record: SubstitutionRecord = {
    attemptNo: next.attempts.length + 1,
    seat,
    previousShooterId: previous,
    newShooterId: input.shooterId,
    userId: input.userId,
    atMs: nowMs,
  };
  next.substitutions.push(record);
  return { state: next, events: [{ kind: "substitution", payload: record }] };
}

/** Server-driven timeout: auto-selects missing hidden choices once the lock deadline has passed. */
export function forceTimeout(state: ShootoutState, nowMs: number): ShootoutStep {
  assertLive(state);
  if (state.deadlineMs === null || nowMs < state.deadlineMs) {
    throw new ShootoutError("not_due", "The lock deadline has not passed");
  }
  const next = clone(state);
  const shooterSeat = next.turn;
  const keeperSeat = other(shooterSeat);
  const auto = new Set<SeatId>();
  fillAiChoices(next);
  if (next.pending.shooterZone === null) {
    next.pending.shooterZone = autoPickFor(next, shooterSeat, "shooter");
    next.pending.shotTechnique = activeShooter(next, shooterSeat).shotTechnique;
    auto.add(shooterSeat);
  }
  if (next.pending.keeperZone === null) {
    next.pending.keeperZone = autoPickFor(next, keeperSeat, "goalkeeper");
    auto.add(keeperSeat);
  }
  const step = resolveAttempt(next, nowMs, auto);
  if (step.state.status !== "live" || step.state.drill) return step;
  // Repeated absence: the idle human forfeits (the shooter seat first if both have reached the limit).
  const streak = step.state.idleStreak ?? { home: 0, away: 0 };
  const idleSeat = [shooterSeat, keeperSeat].find(
    (s) => step.state.seats[s].userId !== null && streak[s] >= PC_AFK_FORFEIT_TIMEOUTS,
  );
  if (!idleSeat) return step;
  const out = forfeit(step.state, step.state.seats[idleSeat].userId!);
  return { state: out.state, events: [...step.events, ...out.events], resolved: step.resolved };
}

/** A participant leaves the match: the opponent wins (drills simply finish). */
export function forfeit(state: ShootoutState, userId: string): ShootoutStep {
  assertLive(state);
  const seat = seatForUser(state, userId);
  if (!seat) throw new ShootoutError("not_participant", "You are not a participant in this match");
  const next = clone(state);
  next.status = "completed";
  next.deadlineMs = null;
  next.pending = { shooterZone: null, shotTechnique: null, keeperZone: null };
  if (next.drill) {
    next.completedReason = "drill_finished";
    next.winner = null;
  } else {
    next.completedReason = "forfeit";
    next.winner = other(seat);
  }
  return {
    state: next,
    events: [
      {
        kind: "completed",
        payload: {
          winnerSeat: next.winner,
          winnerUserId: next.winner ? next.seats[next.winner].userId : null,
          score: next.score,
          reason: next.completedReason,
          attempts: next.attempts.length,
        },
      },
    ],
  };
}

export function winnerUserId(state: ShootoutState): string | null {
  return state.winner ? state.seats[state.winner].userId : null;
}

/** Per-user score map used by generic Arena progression (AI seats are excluded). */
export function scoresByUser(state: ShootoutState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const seat of ["home", "away"] as const) {
    const uid = state.seats[seat].userId;
    if (uid) out[uid] = state.score[seat];
  }
  return out;
}

/** True when this finished match is eligible for the competitive rating system. */
export function isRatedMatch(state: ShootoutState): boolean {
  return (
    state.ranked &&
    !state.drill &&
    state.status === "completed" &&
    state.completedReason === "decided" &&
    state.seats.home.userId !== null &&
    state.seats.away.userId !== null &&
    state.seats.home.userId !== state.seats.away.userId &&
    state.mode !== "practice" &&
    state.mode !== "career" &&
    state.mode !== "computer"
  );
}
