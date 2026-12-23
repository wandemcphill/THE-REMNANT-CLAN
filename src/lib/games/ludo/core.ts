import { isOnOuterTrack, outerTrackIndex } from "./board";
import {
  BASE_PROGRESS,
  HOME_FINISH_PROGRESS,
  TOKENS_PER_PLAYER,
  type LudoColor,
  type LudoEvent,
  type LudoState,
  type PlayerConfig,
  type RulesetConfig,
} from "./types";

/** Board-level primitives shared by the two (independent) ruleset modules. No rule decisions live here. */

export function cloneState(state: LudoState): LudoState {
  const tokens: Record<number, number[]> = {};
  for (const key of Object.keys(state.tokens)) tokens[Number(key)] = state.tokens[Number(key)].slice();
  return {
    ...state,
    ruleset: { ...state.ruleset, releaseValues: state.ruleset.releaseValues.slice(), safeSquares: state.ruleset.safeSquares.slice() },
    players: state.players.map((p) => ({ ...p })),
    tokens,
    rolledDice: state.rolledDice.slice(),
    remainingDice: state.remainingDice.slice(),
    finishOrder: state.finishOrder.slice(),
    forfeited: state.forfeited.slice(),
  };
}

export function createInitialState(input: {
  matchId: string;
  ruleset: RulesetConfig;
  players: PlayerConfig[];
  startingPlayerIdx?: number;
  tournamentPlacementMode?: boolean;
}): LudoState {
  const { players } = input;
  if (players.length < 2 || players.length > 4) throw new Error("A Ludo match needs 2-4 players");
  const colors = new Set(players.map((p) => p.color));
  if (colors.size !== players.length) throw new Error("Duplicate colours in match");
  const tokens: Record<number, number[]> = {};
  for (const p of players) tokens[p.color] = Array.from({ length: TOKENS_PER_PLAYER }, () => BASE_PROGRESS);
  const start = input.startingPlayerIdx ?? 0;
  if (!Number.isInteger(start) || start < 0 || start >= players.length) throw new Error("Invalid starting player");
  return {
    matchId: input.matchId,
    ruleset: { ...input.ruleset, releaseValues: input.ruleset.releaseValues.slice(), safeSquares: input.ruleset.safeSquares.slice() },
    players: players.map((p) => ({ ...p })),
    tokens,
    currentPlayerIdx: start,
    phase: "waiting_roll",
    rolledDice: [],
    remainingDice: [],
    consecutiveSixes: 0,
    pendingExtraRoll: false,
    winnerColor: null,
    tournamentPlacementMode: Boolean(input.tournamentPlacementMode),
    finishOrder: [],
    forfeited: [],
    turnNumber: 1,
    actionSeq: 0,
  };
}

export function currentPlayer(state: LudoState): PlayerConfig {
  return state.players[state.currentPlayerIdx];
}

export function finishedCount(state: LudoState, color: LudoColor): number {
  return (state.tokens[color] ?? []).filter((p) => p === HOME_FINISH_PROGRESS).length;
}

/** Opponent tokens sitting on a given outer-track square. */
export function opponentTokensAtOuter(
  state: LudoState,
  outerIdx: number,
  myColor: LudoColor
): { color: LudoColor; tokenIndex: number }[] {
  const out: { color: LudoColor; tokenIndex: number }[] = [];
  for (const p of state.players) {
    if (p.color === myColor) continue;
    state.tokens[p.color].forEach((progress, tokenIndex) => {
      if (isOnOuterTrack(progress) && outerTrackIndex(p.color, progress) === outerIdx) {
        out.push({ color: p.color, tokenIndex });
      }
    });
  }
  return out;
}

/** True when a single opponent colour has two or more tokens on the square (a Classic block). */
export function isBlockedForPlayer(state: LudoState, outerIdx: number, myColor: LudoColor): boolean {
  for (const p of state.players) {
    if (p.color === myColor) continue;
    let n = 0;
    for (const progress of state.tokens[p.color]) {
      if (isOnOuterTrack(progress) && outerTrackIndex(p.color, progress) === outerIdx) n += 1;
    }
    if (n >= 2) return true;
  }
  return false;
}

export function advanceTurn(state: LudoState, events: LudoEvent[]): void {
  state.consecutiveSixes = 0;
  state.pendingExtraRoll = false;
  state.rolledDice = [];
  state.remainingDice = [];
  let next = (state.currentPlayerIdx + 1) % state.players.length;
  for (let i = 0; i < state.players.length; i += 1) {
    const color = state.players[next].color;
    const finished = state.tournamentPlacementMode && finishedCount(state, color) === TOKENS_PER_PLAYER;
    if (!state.forfeited.includes(color) && !finished) break;
    next = (next + 1) % state.players.length;
  }
  state.currentPlayerIdx = next;
  state.turnNumber += 1;
  state.phase = "waiting_roll";
  events.push({ type: "TURN_CHANGED", color: state.players[state.currentPlayerIdx].color, turnNumber: state.turnNumber });
}

export function validDie(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 6;
}

/** Skips colours that have already finished (only relevant if play continues after a winner; kept for future use). */
export function playerByColor(state: LudoState, color: LudoColor): PlayerConfig | undefined {
  return state.players.find((p) => p.color === color);
}
