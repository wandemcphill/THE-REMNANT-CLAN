/**
 * Penalty Clash shootout <-> unified Live Arena bridge.
 *
 * The Arena orchestrator stores ONE engine per match. For `penalty_clash` that engine is either the
 * legacy single-round engine (kept only so historical matches still load) or the full shootout
 * engine defined here. This module turns pure `ShootoutStep`s into ordered, idempotent Arena event
 * envelopes so the existing CAS commit (`trc_arena_commit_match`), reconnection (seq catch-up) and
 * spectator broadcast-delay machinery work unchanged.
 */

import { createArenaEvent, type ArenaEventEnvelope } from "@/lib/arena/events";
import type { ArenaCommandAction } from "@/lib/arena/match-orchestrator";
import {
  forceTimeout,
  forfeit,
  lockChoice,
  substituteShooter,
  type ShootoutEventDraft,
  type ShootoutState,
  type ShootoutStep,
} from "./shootout";

export interface ShootoutEngineState {
  gameType: "penalty_clash";
  format: "shootout";
  state: ShootoutState;
  seq: number;
}

export function isShootoutEngine(engine: { gameType: string; format?: string }): engine is ShootoutEngineState {
  return engine.gameType === "penalty_clash" && engine.format === "shootout";
}

export const SHOOTOUT_ACTION_TYPES = ["lock_choice", "substitute", "force_timeout", "forfeit"] as const;

type PenaltyAction = Extract<ArenaCommandAction, { gameType: "penalty_clash" }>;

function draftToEnvelope(input: {
  draft: ShootoutEventDraft;
  state: ShootoutState;
  seq: number;
  occurredAtMs: number;
  broadcastDelayMs: number;
}): ArenaEventEnvelope {
  const { draft, state, seq, occurredAtMs, broadcastDelayMs } = input;
  const base = {
    matchId: state.matchId,
    gameType: "penalty_clash" as const,
    seq,
    occurredAtMs,
    broadcastDelayMs,
    visibility: "public" as const,
  };

  switch (draft.kind) {
    case "started":
      return createArenaEvent({
        ...base,
        type: "match.started",
        idempotencyKey: `${state.matchId}:started`,
        payload: draft.payload,
      });
    case "choice_locked": {
      const p = draft.payload;
      return createArenaEvent({
        ...base,
        type: "penalty.choice_locked",
        idempotencyKey: `${state.matchId}:a${p.attemptNo}:lock:${p.seat}`,
        // Never include a zone, technique or role-specific selection: only "somebody locked".
        payload: {
          attemptNo: p.attemptNo,
          lockedSeat: p.seat,
          shooterLocked: p.shooterLocked,
          keeperLocked: p.keeperLocked,
        },
      });
    }
    case "attempt_resolved": {
      const a = draft.payload.attempt;
      const goal = a.outcome === "GOAL";
      return createArenaEvent({
        ...base,
        type: goal ? "goal.scored" : "shot.saved",
        idempotencyKey: `${state.matchId}:a${a.attemptNo}:resolved`,
        payload: {
          attemptNo: a.attemptNo,
          seat: a.seat,
          phase: a.phase,
          shooterId: a.shooterId,
          keeperId: a.keeperId,
          shooterZone: a.shooterZone,
          keeperZone: a.keeperZone,
          outcome: goal ? "goal" : "save",
          shotTechnique: a.shotTechnique,
          dominantFoot: a.dominantFoot,
          runUpStyle: a.runUpStyle,
          score: a.scoreAfter,
          nextTurn: draft.payload.nextTurn,
          autoSelected: a.autoSelected,
          revealed: true,
        },
        visualHints: {
          animationPreset: goal ? "pc-goal" : "pc-save",
          soundCue: goal ? "goal" : "save",
          confettiBurst: goal,
          cameraShake: goal,
        },
      });
    }
    case "substitution":
      return createArenaEvent({
        ...base,
        type: "penalty.substitution",
        idempotencyKey: `${state.matchId}:a${draft.payload.attemptNo}:sub:${state.substitutions.length}`,
        payload: {
          attemptNo: draft.payload.attemptNo,
          seat: draft.payload.seat,
          previousShooterId: draft.payload.previousShooterId,
          newShooterId: draft.payload.newShooterId,
        },
      });
    case "completed":
      return createArenaEvent({
        ...base,
        type: "winner.confirmed",
        idempotencyKey: `${state.matchId}:completed`,
        payload: {
          winnerId: draft.payload.winnerUserId,
          winnerSeat: draft.payload.winnerSeat,
          score: draft.payload.score,
          reason: draft.payload.reason,
          attempts: draft.payload.attempts,
          revealed: true,
        },
        visualHints: { confettiBurst: true, soundCue: "victory" },
      });
  }
}

/** Public `match.started` event for registering a new shootout match. */
export function buildShootoutStartedEvent(input: {
  state: ShootoutState;
  occurredAtMs: number;
  broadcastDelayMs?: number;
}): ArenaEventEnvelope {
  const { state } = input;
  return draftToEnvelope({
    draft: {
      kind: "started",
      payload: {
        rulesVersion: state.rulesVersion,
        mode: state.mode,
        firstSeat: state.firstSeat,
        penaltiesPerTeam: state.rules.penaltiesPerTeam,
        seats: {
          home: { userId: state.seats.home.userId, ai: state.seats.home.ai },
          away: { userId: state.seats.away.userId, ai: state.seats.away.ai },
        },
      },
    },
    state,
    seq: 1,
    occurredAtMs: input.occurredAtMs,
    broadcastDelayMs: input.broadcastDelayMs ?? 0,
  });
}

export function initialShootoutEngine(state: ShootoutState): ShootoutEngineState {
  return { gameType: "penalty_clash", format: "shootout", state, seq: 1 };
}

export interface ShootoutDispatchResult {
  engine: ShootoutEngineState;
  events: ArenaEventEnvelope[];
}

function stepToResult(input: {
  engine: ShootoutEngineState;
  step: ShootoutStep;
  occurredAtMs: number;
  broadcastDelayMs: number;
}): ShootoutDispatchResult {
  const { engine, step } = input;
  let seq = engine.seq;
  const events: ArenaEventEnvelope[] = [];
  for (const draft of step.events) {
    seq += 1;
    events.push(
      draftToEnvelope({
        draft,
        state: step.state,
        seq,
        occurredAtMs: input.occurredAtMs + events.length,
        broadcastDelayMs: input.broadcastDelayMs,
      }),
    );
  }
  return {
    engine: { gameType: "penalty_clash", format: "shootout", state: step.state, seq },
    events,
  };
}

/** Apply one Arena command to a shootout engine. Throws `ShootoutError` on rule violations. */
export function dispatchShootoutAction(input: {
  engine: ShootoutEngineState;
  action: PenaltyAction;
  occurredAtMs: number;
  broadcastDelayMs: number;
}): ShootoutDispatchResult {
  const { engine, action, occurredAtMs } = input;
  const state = engine.state;
  let step: ShootoutStep;
  switch (action.type) {
    case "lock_choice":
      step = lockChoice(
        state,
        { userId: action.userId, zone: action.zone, technique: action.technique },
        occurredAtMs,
      );
      break;
    case "substitute":
      step = substituteShooter(state, { userId: action.userId, shooterId: action.shooterId }, occurredAtMs);
      break;
    case "force_timeout":
      step = forceTimeout(state, occurredAtMs);
      break;
    case "forfeit":
      step = forfeit(state, action.userId);
      break;
    default:
      throw new Error(`Action ${action.type} is not supported by Penalty Clash shootouts`);
  }
  return stepToResult({ engine, step, occurredAtMs, broadcastDelayMs: input.broadcastDelayMs });
}
