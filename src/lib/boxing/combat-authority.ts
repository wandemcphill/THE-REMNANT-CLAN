import { EQUALISED_ATTRIBUTES } from "./rules";
import type {
  AuthoritativeBoutState,
  AuthoritativeBoxerCorner,
  MatchTimelineEvent,
} from "./ecosystem-types";
import type { LockedFighterSnapshot, MatchMethod, MatchOutcome } from "./types";

/**
 * Infrastructure Assessment Note (Continuous Online Combat Authority):
 * Next.js Serverless / Vercel API routes handle turn/snapshot durability in Postgres cleanly,
 * whereas real-time 20Hz punch/slip combat runs cleanly inside this fixed-timestep authoritative
 * state reducer. In production multi-instance clusters, this exact pure module can execute inside
 * a lightweight stateless Render Node/WebSocket worker backed by Supabase Auth & PostgreSQL
 * checkpoints (persisting only key combat events & round completions — never pushing 60 FPS frames
 * to Postgres!). Spectators strictly read sanitized snapshots and cannot invoke submitCombatInput().
 */
export const COMBAT_TICK_STEP_MS = 50;
export const RING_HALF_BOUND = 2.55;

export type AuthoritativeInputCommand =
  | { type: "move"; dx: number; dz: number; guard: boolean }
  | { type: "strike"; strikeKind: "jab" | "cross" | "hook" | "uppercut" | "body_hook" }
  | { type: "dodge"; dodgeKind: "slip_left" | "slip_right" | "bob_weave" | "shoulder_roll" }
  | { type: "advance_clock"; dtSec: number };

/** Parse untrusted JSON before it reaches the authoritative simulator. */
export function parseAuthoritativeInputCommand(value: unknown): AuthoritativeInputCommand | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const command = value as Record<string, unknown>;

  if (command.type === "move") {
    if (
      typeof command.dx !== "number" ||
      !Number.isFinite(command.dx) ||
      Math.abs(command.dx) > 1 ||
      typeof command.dz !== "number" ||
      !Number.isFinite(command.dz) ||
      Math.abs(command.dz) > 1 ||
      typeof command.guard !== "boolean"
    ) return null;
    return { type: "move", dx: command.dx, dz: command.dz, guard: command.guard };
  }

  if (command.type === "strike") {
    const allowed = ["jab", "cross", "hook", "uppercut", "body_hook"] as const;
    if (typeof command.strikeKind !== "string" || !allowed.includes(command.strikeKind as (typeof allowed)[number])) {
      return null;
    }
    return { type: "strike", strikeKind: command.strikeKind as (typeof allowed)[number] };
  }

  if (command.type === "dodge") {
    const allowed = ["slip_left", "slip_right", "bob_weave", "shoulder_roll"] as const;
    if (typeof command.dodgeKind !== "string" || !allowed.includes(command.dodgeKind as (typeof allowed)[number])) {
      return null;
    }
    return { type: "dodge", dodgeKind: command.dodgeKind as (typeof allowed)[number] };
  }

  if (command.type === "advance_clock") {
    if (
      typeof command.dtSec !== "number" ||
      !Number.isFinite(command.dtSec) ||
      command.dtSec < 0.01 ||
      command.dtSec > 5
    ) return null;
    return { type: "advance_clock", dtSec: command.dtSec };
  }

  return null;
}

const STRIKE_SPECS: Record<
  "jab" | "cross" | "hook" | "uppercut" | "body_hook",
  { stamina: number; cooldownMs: number; damage: number; stamDmg: number; reach: number }
> = {
  jab: { stamina: 6, cooldownMs: 320, damage: 5.5, stamDmg: 3.5, reach: 1.56 },
  cross: { stamina: 10, cooldownMs: 460, damage: 9.5, stamDmg: 6, reach: 1.62 },
  hook: { stamina: 12, cooldownMs: 520, damage: 11.4, stamDmg: 7.5, reach: 1.44 },
  uppercut: { stamina: 13, cooldownMs: 550, damage: 12.6, stamDmg: 8, reach: 1.38 },
  body_hook: { stamina: 11, cooldownMs: 490, damage: 8.4, stamDmg: 14.5, reach: 1.44 },
};

export function createInitialAuthoritativeBoutState(params: {
  red: LockedFighterSnapshot;
  blue: LockedFighterSnapshot;
  roundsScheduled?: number;
  roundDurationSec?: number;
}): AuthoritativeBoutState {
  const mkCorner = (
    snap: LockedFighterSnapshot,
    x: number,
    z: number,
  ): AuthoritativeBoxerCorner => ({
    fighterId: snap.fighterId,
    name: snap.name,
    style: snap.fightingStyle,
    stance: snap.stance,
    hp: 100,
    stamina: 100,
    guard: 100,
    x,
    z,
    knockdownsTotal: 0,
    knockdownsRound: 0,
    thrownTotal: 0,
    landedTotal: 0,
    lastAction: "idle",
    actionCooldownUntilMs: 0,
    invulnerableUntilMs: 0,
    counterWindowUntilMs: 0,
  });

  const roundDurationSec = params.roundDurationSec ?? 90;
  return {
    phase: "live",
    round: 1,
    roundsScheduled: params.roundsScheduled ?? 3,
    roundDurationSec,
    clockSec: roundDurationSec,
    tickSeq: 0,
    red: mkCorner(params.red, -0.7, 0.8),
    blue: mkCorner(params.blue, 0.7, -0.8),
    countNumber: 0,
    whoIsDown: null,
    events: [],
  };
}

function clampPos(v: number): number {
  return Math.max(-RING_HALF_BOUND, Math.min(RING_HALF_BOUND, v));
}

function pushEvent(
  state: AuthoritativeBoutState,
  eventType: MatchTimelineEvent["eventType"],
  actorCorner: "red" | "blue",
  summary: string,
): void {
  state.events.push({
    id: state.events.length + 1,
    roundNumber: state.round,
    timestampSec: Math.max(0, Math.round(state.roundDurationSec - state.clockSec)),
    eventType,
    actorCorner,
    summary,
  });
}

function concludeBout(
  state: AuthoritativeBoutState,
  winnerCorner: "red" | "blue" | "draw",
  method: MatchMethod,
): void {
  state.phase = "completed";
  const outcomeForRed: MatchOutcome =
    winnerCorner === "red" ? "win" : winnerCorner === "blue" ? "loss" : "draw";
  const rScore =
    winnerCorner === "red" ? 10 * state.round : 9 * state.round;
  const bScore =
    winnerCorner === "blue" ? 10 * state.round : 9 * state.round;
  state.outcome = {
    winnerCorner,
    outcomeForRed,
    method,
    judgeScores: [`${rScore}-${bScore}`, `${rScore}-${bScore}`, `${rScore}-${bScore}`],
  };
}

/**
 * Pure server-authoritative combat transition.
 * Validates stamina, cooldowns, bounds, reach, block/evasion, knockdowns & completion strictly.
 */
export function applyAuthoritativeCombatInput(params: {
  state: AuthoritativeBoutState;
  actorCorner: "red" | "blue";
  actorSnapshot: LockedFighterSnapshot;
  defenderSnapshot: LockedFighterSnapshot;
  command: AuthoritativeInputCommand;
  nowMs: number;
}): AuthoritativeBoutState {
  const next = structuredClone(params.state);
  if (next.phase === "completed") return next;

  const actor = params.actorCorner === "red" ? next.red : next.blue;
  const defender = params.actorCorner === "red" ? next.blue : next.red;
  const actorAttrs = params.actorSnapshot.equalised
    ? EQUALISED_ATTRIBUTES
    : params.actorSnapshot.attributes;
  const defAttrs = params.defenderSnapshot.equalised
    ? EQUALISED_ATTRIBUTES
    : params.defenderSnapshot.attributes;

  next.tickSeq += 1;

  if (params.command.type === "advance_clock") {
    const dt = Math.max(0.01, Math.min(5, params.command.dtSec));
    next.clockSec = Math.max(0, next.clockSec - dt);
    const recScalar = 1 + (actorAttrs.recoveryRate - 50) * 0.008;
    for (const c of [next.red, next.blue]) {
      c.stamina = Math.min(100, c.stamina + 9 * recScalar * dt);
      c.guard = Math.min(100, c.guard + 7 * dt);
    }
    if (next.clockSec <= 0) {
      pushEvent(next, "round_end", "red", `End of Round ${next.round}`);
      if (next.round >= next.roundsScheduled) {
        const redPts = next.red.landedTotal * 1.2 + next.blue.knockdownsTotal * 25;
        const bluePts = next.blue.landedTotal * 1.2 + next.red.knockdownsTotal * 25;
        const win =
          Math.abs(redPts - bluePts) < 2
            ? "draw"
            : redPts > bluePts
              ? "red"
              : "blue";
        concludeBout(next, win, win === "draw" ? "DRAW" : "UD");
      } else {
        next.round += 1;
        next.clockSec = next.roundDurationSec;
        next.red.knockdownsRound = 0;
        next.blue.knockdownsRound = 0;
      }
    }
    return next;
  }

  if (params.nowMs < actor.actionCooldownUntilMs) {
    return next;
  }

  if (params.command.type === "move") {
    const spd = 2.0 + (actorAttrs.footwork / 100) * 0.85;
    const dx = Math.max(-1, Math.min(1, params.command.dx));
    const dz = Math.max(-1, Math.min(1, params.command.dz));
    actor.x = clampPos(actor.x + dx * spd * 0.12);
    actor.z = clampPos(actor.z + dz * spd * 0.12);
    actor.lastAction = params.command.guard ? "guard" : Math.hypot(dx, dz) > 0.1 ? "move" : "idle";
    return next;
  }

  if (params.command.type === "dodge") {
    if (actor.stamina < 6) return next;
    actor.stamina = Math.max(0, actor.stamina - 6);
    actor.actionCooldownUntilMs = params.nowMs + 420;
    actor.invulnerableUntilMs = params.nowMs + 380 + (actorAttrs.evasionSlip / 100) * 120;
    actor.lastAction = params.command.dodgeKind;
    return next;
  }

  // Server-authoritative strike verification
  const spec = STRIKE_SPECS[params.command.strikeKind];
  if (actor.stamina < spec.stamina * 0.6) return next;

  actor.stamina = Math.max(0, actor.stamina - spec.stamina);
  actor.thrownTotal += 1;
  actor.lastAction = params.command.strikeKind;

  const speedFactor = 0.88 + (actorAttrs.handSpeed / 100) * 0.28;
  actor.actionCooldownUntilMs = params.nowMs + Math.round(spec.cooldownMs / speedFactor);

  const dist = Math.hypot(defender.x - actor.x, defender.z - actor.z);
  if (dist > spec.reach) {
    return next;
  }

  if (params.nowMs <= defender.invulnerableUntilMs) {
    defender.counterWindowUntilMs = params.nowMs + 1100;
    pushEvent(
      next,
      "clean_slip",
      params.actorCorner === "red" ? "blue" : "red",
      `${defender.name} slipped incoming ${params.command.strikeKind}`,
    );
    return next;
  }

  const counterMult = params.nowMs <= actor.counterWindowUntilMs ? 1.3 : 1.0;
  actor.counterWindowUntilMs = 0;

  const powerMult = 0.72 + (actorAttrs.power / 100) * 0.54;
  const chinMult = 0.74 + ((100 - defAttrs.chinResistance) / 100) * 0.42;
  const blocked = defender.lastAction === "guard" && params.command.strikeKind !== "body_hook" && defender.guard > 12;

  const damage = spec.damage * powerMult * chinMult * counterMult * (blocked ? 0.24 : 1.0);
  if (blocked) {
    defender.guard = Math.max(0, defender.guard - damage * 1.4);
  } else {
    actor.landedTotal += 1;
    if (params.command.strikeKind === "body_hook") {
      defender.stamina = Math.max(0, defender.stamina - spec.stamDmg);
      pushEvent(next, "body_rip", params.actorCorner, `${actor.name} lands heavy body shot`);
    }
    if (counterMult > 1.1) {
      pushEvent(next, "combo_exchange", params.actorCorner, `${actor.name} sparks counter combo`);
    }
  }

  defender.hp = Math.max(0, Number((defender.hp - damage).toFixed(2)));
  if (defender.hp <= 0) {
    defender.knockdownsTotal += 1;
    defender.knockdownsRound += 1;
    pushEvent(next, "knockdown", params.actorCorner, `${actor.name} drops ${defender.name}!`);
    if (defender.knockdownsRound >= 3 || defender.knockdownsTotal >= 4) {
      pushEvent(next, "knockout", params.actorCorner, `${actor.name} wins by stoppage!`);
      concludeBout(
        next,
        params.actorCorner,
        defender.knockdownsRound >= 3 ? "TKO" : "KO",
      );
    } else {
      defender.hp = Math.max(25, 36 - defender.knockdownsTotal * 5);
    }
  }

  return next;
}
