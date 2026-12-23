import { isFinished, isInBase, outerTrackIndex } from "./board";
import {
  advanceTurn,
  cloneState,
  currentPlayer,
  finishedCount,
  isBlockedForPlayer,
  opponentTokensAtOuter,
  validDie,
} from "./core";
import {
  HOME_FINISH_PROGRESS,
  HOME_LANE_START_PROGRESS,
  TOKENS_PER_PLAYER,
  type LegalMove,
  type LudoEvent,
  type LudoState,
  type MoveResult,
  type RollResult,
  type RulesEngine,
} from "./types";

/**
 * Classic Ludo (`classic-1.0`): one die, six to leave base, safe squares, blocks, extra roll on six,
 * three-sixes penalty, capturer stays on the landing square, exact roll to finish.
 * Independent of the Naija module by design.
 */

function evaluate(state: LudoState, tokenIndex: number, dieIndex: number, dieValue: number): LegalMove | null {
  const player = state.players[state.currentPlayerIdx];
  const color = player.color;
  const progress = state.tokens[color][tokenIndex];
  const rules = state.ruleset;
  if (isFinished(progress)) return null;

  const base: LegalMove = {
    color,
    tokenIndex,
    dieIndex,
    dieValue,
    fromProgress: progress,
    toProgress: 0,
    isRelease: false,
    isFinish: false,
    wouldCapture: false,
    capturedTargets: [],
  };

  if (isInBase(progress)) {
    if (!rules.releaseValues.includes(dieValue)) return null;
    const startOuter = outerTrackIndex(color, 0);
    if (rules.enableBlocks && isBlockedForPlayer(state, startOuter, color)) return null;
    base.toProgress = 0;
    base.isRelease = true;
    return base;
  }

  let target = progress + dieValue;
  if (target > HOME_FINISH_PROGRESS) {
    if (rules.exactHomeFinish) return null;
    target = HOME_FINISH_PROGRESS;
  }

  if (rules.enableBlocks) {
    const last = Math.min(target, HOME_LANE_START_PROGRESS - 1);
    for (let step = progress + 1; step <= last; step += 1) {
      if (isBlockedForPlayer(state, outerTrackIndex(color, step), color)) return null;
    }
  }

  base.toProgress = target;
  base.isFinish = target === HOME_FINISH_PROGRESS;

  if (target < HOME_LANE_START_PROGRESS) {
    const landOuter = outerTrackIndex(color, target);
    if (!rules.safeSquares.includes(landOuter)) {
      const opps = opponentTokensAtOuter(state, landOuter, color);
      if (opps.length > 0) {
        base.wouldCapture = true;
        base.capturedTargets = opps;
      }
    }
  }
  return base;
}

function legalMoves(state: LudoState): LegalMove[] {
  if (state.phase === "game_over" || state.remainingDice.length === 0) return [];
  const out: LegalMove[] = [];
  state.remainingDice.forEach((dieValue, dieIndex) => {
    for (let t = 0; t < TOKENS_PER_PLAYER; t += 1) {
      const mv = evaluate(state, t, dieIndex, dieValue);
      if (mv) out.push(mv);
    }
  });
  return out;
}

function roll(input: LudoState, dice: number[]): RollResult {
  if (input.phase === "game_over") return { ok: false, error: "GAME_OVER" };
  if (input.phase !== "waiting_roll") return { ok: false, error: "NOT_WAITING_ROLL" };
  if (dice.length !== 1 || !validDie(dice[0])) return { ok: false, error: "INVALID_DICE" };

  const state = cloneState(input);
  const player = currentPlayer(state);
  const events: LudoEvent[] = [{ type: "DICE_ROLLED", color: player.color, dice: dice.slice() }];
  state.rolledDice = dice.slice();
  state.remainingDice = dice.slice();
  state.pendingExtraRoll = false;
  state.actionSeq += 1;

  if (dice[0] === 6) {
    state.consecutiveSixes += 1;
    if (state.ruleset.threeSixesPenalty && state.consecutiveSixes >= 3) {
      events.push({ type: "THREE_SIXES_PENALTY", color: player.color });
      advanceTurn(state, events);
      return { ok: true, state, events, legalMoves: [] };
    }
    if (state.ruleset.extraRollOnSix) state.pendingExtraRoll = true;
  } else {
    state.consecutiveSixes = 0;
  }

  const legal = legalMoves(state);
  if (legal.length === 0) {
    events.push({ type: "NO_LEGAL_MOVES", color: player.color, forfeitedDice: state.remainingDice.slice() });
    state.remainingDice = [];
    if (state.pendingExtraRoll) {
      state.pendingExtraRoll = false;
      state.phase = "waiting_roll";
      events.push({ type: "EXTRA_ROLL_GRANTED", color: player.color });
    } else {
      advanceTurn(state, events);
    }
    return { ok: true, state, events, legalMoves: [] };
  }
  state.phase = "select_move";
  return { ok: true, state, events, legalMoves: legal };
}

function applyMove(input: LudoState, tokenIndex: number, dieIndex: number): MoveResult {
  if (input.phase === "game_over") return { ok: false, error: "GAME_OVER" };
  if (input.phase !== "select_move") return { ok: false, error: "NOT_SELECT_MOVE" };
  const chosen = legalMoves(input).find((m) => m.tokenIndex === tokenIndex && m.dieIndex === dieIndex);
  if (!chosen) return { ok: false, error: "ILLEGAL_MOVE" };

  const state = cloneState(input);
  const player = currentPlayer(state);
  const events: LudoEvent[] = [];
  state.actionSeq += 1;
  state.remainingDice.splice(dieIndex, 1);

  const from = state.tokens[player.color][tokenIndex];
  state.tokens[player.color][tokenIndex] = chosen.toProgress;
  events.push({
    type: "TOKEN_MOVED",
    color: player.color,
    tokenIndex,
    dieValue: chosen.dieValue,
    fromProgress: from,
    toProgress: chosen.toProgress,
    isRelease: chosen.isRelease,
  });

  if (chosen.wouldCapture) {
    const captured = chosen.capturedTargets.map((t) => {
      const fromProgress = state.tokens[t.color][t.tokenIndex];
      state.tokens[t.color][t.tokenIndex] = -1;
      return { color: t.color, tokenIndex: t.tokenIndex, fromProgress };
    });
    events.push({
      type: "TOKEN_CAPTURED",
      capturerColor: player.color,
      capturerToken: tokenIndex,
      captured,
      capturerGoesHome: false,
    });
    if (state.ruleset.extraRollOnCapture) state.pendingExtraRoll = true;
  }

  if (state.tokens[player.color][tokenIndex] === HOME_FINISH_PROGRESS) {
    events.push({ type: "TOKEN_FINISHED", color: player.color, tokenIndex, fromProgress: from, viaCapture: false });
  }

  if (finishedCount(state, player.color) === TOKENS_PER_PLAYER) {
    if (!state.finishOrder.includes(player.color)) state.finishOrder.push(player.color);
    if (!state.tournamentPlacementMode || state.finishOrder.length >= state.players.length - state.forfeited.length) {
      state.winnerColor = state.finishOrder[0] ?? player.color;
      state.phase = "game_over";
      state.remainingDice = [];
      state.pendingExtraRoll = false;
      events.push({ type: "GAME_OVER", winnerColor: state.winnerColor, winnerName: state.players.find((p) => p.color === state.winnerColor)?.name ?? player.name });
      return { ok: true, state, events, legalMoves: [] };
    }
  }

  if (state.pendingExtraRoll) {
    state.pendingExtraRoll = false;
    state.rolledDice = [];
    state.phase = "waiting_roll";
    events.push({ type: "EXTRA_ROLL_GRANTED", color: player.color });
  } else {
    advanceTurn(state, events);
  }
  return { ok: true, state, events, legalMoves: [] };
}

export const classicEngine: RulesEngine = { rulesetId: "classic", roll, legalMoves, applyMove };
