import { isFinished, isInBase, outerTrackIndex } from "./board";
import { advanceTurn, cloneState, currentPlayer, finishedCount, opponentTokensAtOuter, validDie } from "./core";
import {
  BASE_PROGRESS,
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
 * Naija Ludo (`naija-1.0`): two dice, each die usable on any token (the same token may use both),
 * a six on either die releases a token, no safe squares, no blocks, exact landing captures,
 * the capturing token goes straight home, passing never captures, double six rolls again,
 * unusable dice are forfeited, and both dice must be used whenever a legal sequence uses them.
 * Independent of the Classic module by design.
 */

function evaluate(state: LudoState, tokenIndex: number, dieIndex: number, dieValue: number): LegalMove | null {
  const color = currentPlayer(state).color;
  const progress = state.tokens[color][tokenIndex];
  const rules = state.ruleset;
  if (isFinished(progress)) return null;

  const mv: LegalMove = {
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
    mv.isRelease = true;
    mv.toProgress = 0;
    if (rules.captureOnStartEntry) {
      const opps = opponentTokensAtOuter(state, outerTrackIndex(color, 0), color);
      if (opps.length > 0) {
        mv.wouldCapture = true;
        mv.capturedTargets = opps;
        if (rules.captureSendsCapturerHome) mv.isFinish = true;
      }
    }
    return mv;
  }

  const target = progress + dieValue;
  if (target > HOME_FINISH_PROGRESS) return null; // exact roll required to finish
  mv.toProgress = target;
  mv.isFinish = target === HOME_FINISH_PROGRESS;
  if (target < HOME_LANE_START_PROGRESS) {
    const opps = opponentTokensAtOuter(state, outerTrackIndex(color, target), color);
    if (opps.length > 0) {
      mv.wouldCapture = true;
      mv.capturedTargets = opps;
      if (rules.captureSendsCapturerHome) mv.isFinish = true;
    }
  }
  return mv;
}

function rawMoves(state: LudoState): LegalMove[] {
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

/** Mutates `state`: moves the token, resolves captures at this landing, consumes the die. */
function commitMove(state: LudoState, mv: LegalMove, events: LudoEvent[] | null): void {
  const color = mv.color;
  state.remainingDice.splice(mv.dieIndex, 1);
  const from = state.tokens[color][mv.tokenIndex];
  state.tokens[color][mv.tokenIndex] = mv.toProgress;
  events?.push({
    type: "TOKEN_MOVED",
    color,
    tokenIndex: mv.tokenIndex,
    dieValue: mv.dieValue,
    fromProgress: from,
    toProgress: mv.toProgress,
    isRelease: mv.isRelease,
  });
  let capturedAny = false;
  if (mv.wouldCapture) {
    capturedAny = true;
    const captured = mv.capturedTargets.map((t) => {
      const fromProgress = state.tokens[t.color][t.tokenIndex];
      state.tokens[t.color][t.tokenIndex] = BASE_PROGRESS;
      return { color: t.color, tokenIndex: t.tokenIndex, fromProgress };
    });
    const goesHome = state.ruleset.captureSendsCapturerHome;
    events?.push({
      type: "TOKEN_CAPTURED",
      capturerColor: color,
      capturerToken: mv.tokenIndex,
      captured,
      capturerGoesHome: goesHome,
    });
    if (goesHome) {
      const viaFrom = state.tokens[color][mv.tokenIndex];
      state.tokens[color][mv.tokenIndex] = HOME_FINISH_PROGRESS;
      events?.push({ type: "TOKEN_FINISHED", color, tokenIndex: mv.tokenIndex, fromProgress: viaFrom, viaCapture: true });
    }
    if (state.ruleset.extraRollOnCapture) state.pendingExtraRoll = true;
  }
  if (state.tokens[color][mv.tokenIndex] === HOME_FINISH_PROGRESS && !(capturedAny && state.ruleset.captureSendsCapturerHome)) {
    events?.push({ type: "TOKEN_FINISHED", color, tokenIndex: mv.tokenIndex, fromProgress: from, viaCapture: false });
  }
}

/** Most dice that can still be used from `state` (depth-first over the at most two remaining dice). */
function maxUsable(state: LudoState): number {
  if (state.remainingDice.length === 0) return 0;
  const moves = rawMoves(state);
  if (moves.length === 0) return 0;
  let best = 0;
  for (const mv of moves) {
    const next = cloneState(state);
    commitMove(next, mv, null);
    const won = finishedCount(next, mv.color) === TOKENS_PER_PLAYER;
    const total = won ? state.remainingDice.length : 1 + maxUsable(next);
    if (total > best) best = total;
    if (best === state.remainingDice.length) break;
  }
  return best;
}

function legalMoves(state: LudoState): LegalMove[] {
  const moves = rawMoves(state);
  if (!state.ruleset.mustUseAllDice || state.remainingDice.length < 2 || moves.length <= 1) return moves;
  const scored = moves.map((mv) => {
    const next = cloneState(state);
    commitMove(next, mv, null);
    const won = finishedCount(next, mv.color) === TOKENS_PER_PLAYER;
    return { mv, total: won ? state.remainingDice.length : 1 + maxUsable(next) };
  });
  const best = Math.max(...scored.map((s) => s.total));
  return scored.filter((s) => s.total === best).map((s) => s.mv);
}

function roll(input: LudoState, dice: number[]): RollResult {
  if (input.phase === "game_over") return { ok: false, error: "GAME_OVER" };
  if (input.phase !== "waiting_roll") return { ok: false, error: "NOT_WAITING_ROLL" };
  if (dice.length !== 2 || !validDie(dice[0]) || !validDie(dice[1])) return { ok: false, error: "INVALID_DICE" };

  const state = cloneState(input);
  const player = currentPlayer(state);
  const events: LudoEvent[] = [{ type: "DICE_ROLLED", color: player.color, dice: dice.slice() }];
  state.rolledDice = dice.slice();
  state.remainingDice = dice.slice();
  state.pendingExtraRoll = false;
  state.actionSeq += 1;

  if (dice[0] === 6 && dice[1] === 6 && state.ruleset.extraRollOnDoubleSix) {
    state.pendingExtraRoll = true;
    events.push({ type: "DOUBLE_SIX_BONUS", color: player.color });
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
  commitMove(state, chosen, events);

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

  if (state.remainingDice.length > 0) {
    const next = legalMoves(state);
    if (next.length > 0) {
      state.phase = "select_move";
      return { ok: true, state, events, legalMoves: next };
    }
    events.push({ type: "DICE_FORFEITED", color: player.color, forfeitedDice: state.remainingDice.slice() });
    state.remainingDice = [];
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

export const naijaEngine: RulesEngine = { rulesetId: "naija", roll, legalMoves, applyMove };
