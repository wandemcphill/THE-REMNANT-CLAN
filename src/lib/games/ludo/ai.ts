import { isInBase, isOnOuterTrack, outerTrackIndex } from "./board";
import { cloneState } from "./core";
import { rulesEngineFor } from "./rulesets";
import {
  HOME_LANE_START_PROGRESS,
  OUTER_TRACK_LENGTH,
  type Difficulty,
  type LegalMove,
  type LudoColor,
  type LudoState,
} from "./types";

/**
 * Local, deterministic computer opponents. No network, no model calls.
 *
 * Fairness: the AI is handed only the public board state and the moves the rules engine already
 * declared legal for the dice that were actually rolled. It never sees the match seed, future dice,
 * or any private information, and it can only return one of the supplied legal moves.
 * Randomness (Easy/Normal tie-breaking) comes from an injected seeded PRNG so behaviour is reproducible.
 */

export type Rng = () => number;

export function chooseMove(state: LudoState, difficulty: Difficulty, rng: Rng): LegalMove | null {
  const legal = rulesEngineFor(state.ruleset.rulesetId).legalMoves(state);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];
  switch (difficulty) {
    case "easy":
      return chooseEasy(legal, rng);
    case "hard":
      return chooseHard(state, legal);
    default:
      return chooseNormal(state, legal, rng);
  }
}

function chooseEasy(legal: LegalMove[], rng: Rng): LegalMove {
  const releases = legal.filter((m) => m.isRelease);
  if (releases.length > 0 && rng() < 0.75) return releases[Math.floor(rng() * releases.length)];
  return legal[Math.floor(rng() * legal.length)];
}

function chooseNormal(state: LudoState, legal: LegalMove[], rng: Rng): LegalMove {
  let best = legal[0];
  let bestScore = -Infinity;
  for (const mv of legal) {
    const score = scoreMove(state, mv, false) + (rng() * 3 - 1.5);
    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }
  return best;
}

function chooseHard(state: LudoState, legal: LegalMove[]): LegalMove {
  const engine = rulesEngineFor(state.ruleset.rulesetId);
  let best = legal[0];
  let bestScore = -Infinity;
  for (const mv of legal) {
    let score = scoreMove(state, mv, true);
    if (state.remainingDice.length > 1) {
      const sim = engine.applyMove(cloneState(state), mv.tokenIndex, mv.dieIndex);
      if (sim.ok) {
        if (sim.state.winnerColor === mv.color) {
          score += 500;
        } else if (sim.state.phase === "select_move") {
          const follow = sim.legalMoves;
          if (follow.length > 0) {
            let bestFollow = -25;
            for (const f of follow) bestFollow = Math.max(bestFollow, scoreMove(sim.state, f, true));
            score += bestFollow * 0.85;
          }
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = mv;
    }
  }
  return best;
}

export function scoreMove(state: LudoState, mv: LegalMove, strategic: boolean): number {
  const rules = state.ruleset;
  let score = 0;
  if (mv.wouldCapture) score += rules.captureSendsCapturerHome ? 140 : 85;
  if (mv.isFinish) score += 110;
  if (mv.isRelease) {
    const active = state.tokens[mv.color].filter((p) => !isInBase(p) && p !== 56).length;
    score += active < 2 ? 62 : 38;
  }
  if (mv.fromProgress < HOME_LANE_START_PROGRESS && mv.toProgress >= HOME_LANE_START_PROGRESS) score += 55;
  score += mv.toProgress * 0.65 + mv.dieValue * 1.4;

  if (mv.toProgress >= 0 && mv.toProgress < HOME_LANE_START_PROGRESS) {
    const dest = outerTrackIndex(mv.color, mv.toProgress);
    const safe = rules.safeSquares.includes(dest);
    if (safe) score += 28;
    if (rules.enableBlocks && strategic && alliesAt(state, mv.color, dest, mv.tokenIndex) === 1) score += 22;
    if (!safe && !(mv.wouldCapture && rules.captureSendsCapturerHome)) {
      score -= assessDanger(state, mv.color, dest) * (strategic ? 26 : 14);
    }
  }
  if (mv.fromProgress >= 0 && mv.fromProgress < HOME_LANE_START_PROGRESS) {
    const cur = outerTrackIndex(mv.color, mv.fromProgress);
    if (!rules.safeSquares.includes(cur)) score += assessDanger(state, mv.color, cur) * (strategic ? 24 : 12);
  }
  return score;
}

function alliesAt(state: LudoState, color: LudoColor, outerIdx: number, excludeToken: number): number {
  let n = 0;
  state.tokens[color].forEach((p, i) => {
    if (i !== excludeToken && isOnOuterTrack(p) && outerTrackIndex(color, p) === outerIdx) n += 1;
  });
  return n;
}

function assessDanger(state: LudoState, myColor: LudoColor, outerIdx: number): number {
  let threat = 0;
  const maxReach = state.ruleset.diceCount === 2 ? 12 : 6;
  for (const p of state.players) {
    if (p.color === myColor) continue;
    for (const progress of state.tokens[p.color]) {
      if (!isOnOuterTrack(progress)) continue;
      const opp = outerTrackIndex(p.color, progress);
      const dist = (outerIdx - opp + OUTER_TRACK_LENGTH) % OUTER_TRACK_LENGTH;
      if (dist >= 1 && dist <= maxReach && progress + dist < HOME_LANE_START_PROGRESS) {
        threat += dist <= 6 ? 1 : 0.45;
      }
    }
  }
  return threat;
}
