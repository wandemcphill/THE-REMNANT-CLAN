import { chooseMove, type Rng } from "./ai";
import { advanceTurn, cloneState, createInitialState, currentPlayer, finishedCount } from "./core";
import { rollDiceFromSeed } from "./rng";
import { createRulesetConfig, rulesEngineFor } from "./rulesets";
import { TOKENS_PER_PLAYER } from "./types";
import type {
  EngineError,
  LegalMove,
  LudoColor,
  LudoEvent,
  LudoState,
  PlayerConfig,
  RulesetConfig,
  RulesetId,
} from "./types";

export type LudoAction = { type: "roll" } | { type: "move"; tokenIndex: number; dieIndex: number };

export type ActionResult =
  | { ok: true; state: LudoState; events: LudoEvent[]; legalMoves: LegalMove[] }
  | { ok: false; error: EngineError };

export function createMatch(input: {
  matchId: string;
  rulesetId?: RulesetId;
  ruleset?: RulesetConfig;
  players: PlayerConfig[];
  startingPlayerIdx?: number;
  tournamentPlacementMode?: boolean;
}): LudoState {
  const ruleset = input.ruleset ?? createRulesetConfig(input.rulesetId ?? "classic");
  return createInitialState({
    matchId: input.matchId,
    ruleset,
    players: input.players,
    startingPlayerIdx: input.startingPlayerIdx,
    tournamentPlacementMode: input.tournamentPlacementMode,
  });
}

export function legalMovesFor(state: LudoState): LegalMove[] {
  return rulesEngineFor(state.ruleset.rulesetId).legalMoves(state);
}

/**
 * Applies one player action. For a roll, the dice come from the match seed (server authority);
 * a client can never supply dice. The caller is responsible for authenticating the actor and
 * checking that the actor owns the current turn.
 */
export function applyAction(state: LudoState, action: LudoAction, seed: string): ActionResult {
  const engine = rulesEngineFor(state.ruleset.rulesetId);
  if (action.type === "roll") {
    if (state.phase !== "waiting_roll") return { ok: false, error: state.phase === "game_over" ? "GAME_OVER" : "NOT_WAITING_ROLL" };
    const dice = rollDiceFromSeed(seed, state.matchId, state.actionSeq, state.ruleset.diceCount);
    return engine.roll(state, dice);
  }
  if (!Number.isInteger(action.tokenIndex) || !Number.isInteger(action.dieIndex)) return { ok: false, error: "ILLEGAL_MOVE" };
  return engine.applyMove(state, action.tokenIndex, action.dieIndex);
}

/** Colour of the seat whose turn it is (null once the match is over). */
export function activeColor(state: LudoState): LudoColor | null {
  return state.phase === "game_over" ? null : currentPlayer(state).color;
}

/**
 * Plays computer seats until a human must act (or the match ends). Uses the same dice authority and
 * the same legality checks as human actions, so it can neither cheat nor skip rules.
 */
export function runComputerTurns(
  start: LudoState,
  seed: string,
  rng: Rng,
  maxSteps = 600
): { state: LudoState; events: LudoEvent[]; steps: number } {
  let state = start;
  const events: LudoEvent[] = [];
  let steps = 0;
  while (state.phase !== "game_over" && currentPlayer(state).isAi && steps < maxSteps) {
    steps += 1;
    if (state.phase === "waiting_roll") {
      const r = applyAction(state, { type: "roll" }, seed);
      if (!r.ok) break;
      state = r.state;
      events.push(...r.events);
    } else {
      const mv = chooseMove(state, currentPlayer(state).aiDifficulty, rng);
      if (!mv) break;
      const r = applyAction(state, { type: "move", tokenIndex: mv.tokenIndex, dieIndex: mv.dieIndex }, seed);
      if (!r.ok) break;
      state = r.state;
      events.push(...r.events);
    }
  }
  return { state, events, steps };
}

/**
 * Removes a seat from the match (no-show, grace period expired, resignation). Its tokens leave the
 * board, turn order skips it, and if only one seat remains that seat wins by forfeit.
 */
export function forfeitSeat(input: LudoState, color: LudoColor, reason: string): { state: LudoState; events: LudoEvent[] } {
  const state = cloneState(input);
  const events: LudoEvent[] = [];
  if (
    state.phase === "game_over" ||
    state.forfeited.includes(color) ||
    !state.players.some((p) => p.color === color) ||
    (state.tournamentPlacementMode && finishedCount(state, color) === TOKENS_PER_PLAYER)
  ) {
    return { state, events };
  }
  state.actionSeq += 1;
  state.forfeited.push(color);
  state.tokens[color] = state.tokens[color].map(() => -1);
  events.push({ type: "PLAYER_FORFEITED", color, reason });

  const active = state.players.filter((p) =>
    !state.forfeited.includes(p.color) &&
    !(state.tournamentPlacementMode && finishedCount(state, p.color) === TOKENS_PER_PLAYER)
  );
  if (state.tournamentPlacementMode && active.length <= 1) {
    if (active[0] && !state.finishOrder.includes(active[0].color)) state.finishOrder.push(active[0].color);
    state.phase = "game_over";
    state.remainingDice = [];
    state.pendingExtraRoll = false;
    state.winnerColor = state.finishOrder[0] ?? null;
    const winner = state.players.find((p) => p.color === state.winnerColor);
    if (winner) events.push({ type: "GAME_OVER", winnerColor: winner.color, winnerName: winner.name, reason: "forfeit" });
    return { state, events };
  }
  if (!state.tournamentPlacementMode && active.length <= 1) {
    const winner = active[0];
    state.phase = "game_over";
    state.remainingDice = [];
    state.pendingExtraRoll = false;
    if (winner) {
      state.winnerColor = winner.color;
      state.finishOrder = [winner.color];
      events.push({ type: "GAME_OVER", winnerColor: winner.color, winnerName: winner.name, reason: "forfeit" });
    }
    return { state, events };
  }
  if (currentPlayer(state).color === color) advanceTurn(state, events);
  return { state, events };
}
