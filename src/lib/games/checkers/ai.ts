import type { AIDifficulty } from './ai-types';
import { formatCheckersEval } from './ai-reasoning';
import type {
  AIReasoningFactor,
  AIReasoningReport,
} from './ai-reasoning';
import { applyMoveToBoard, getLegalCheckersMoves } from './engine';
import { getCheckersRuleset } from './rulesets';
import type {
  CheckersColor,
  CheckersGameState,
  CheckersMove,
  CheckersPiece,
  CheckersRulesetId,
} from './types';

export interface CheckersAIDecisionWithReasoning {
  move: CheckersMove | null;
  reasoning: AIReasoningReport | null;
}

/**
 * Evaluate board from `perspective` player's point of view.
 * Factors:
 * - Material (Men vs Kings; Flying kings valued higher in 10x10)
 * - Positional center control
 * - Advancement toward promotion
 * - Back-rank king-row defense
 * - King safety (avoiding edge traps unless protecting)
 * - Endgame king-chase distance when ahead in material
 */
export function evaluateCheckersBoard(
  board: Array<Array<CheckersPiece | null>>,
  perspective: CheckersColor,
  rulesetId: CheckersRulesetId
): number {
  const config = getCheckersRuleset(rulesetId);
  const size = config.boardSize;
  const kingValue = config.flyingKings ? 360 : 240;
  const manValue = 100;

  let myScore = 0;
  let oppScore = 0;
  let myCount = 0;
  let oppCount = 0;
  const myKings: Array<[number, number]> = [];
  const oppPieces: Array<[number, number]> = [];

  const centerLow = Math.floor(size / 2) - 2;
  const centerHigh = Math.ceil(size / 2) + 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const p = board[r][c];
      if (!p) continue;

      const isMine = p.color === perspective;
      let val = p.isKing ? kingValue : manValue;

      // Center control bonus
      if (r >= centerLow && r <= centerHigh && c >= centerLow && c <= centerHigh) {
        val += p.isKing ? 22 : 14;
      }

      // Edge protection for men (cannot be jumped from edge)
      if (!p.isKing && (c === 0 || c === size - 1)) {
        val += 6;
      }

      // Advancement bonus for men
      if (!p.isKing) {
        const advancement = p.color === 'dark' ? size - 1 - r : r;
        val += advancement * 5;
        // Back-rank home guard bonus (prevents easy opponent kings)
        const isHomeRank = (p.color === 'dark' && r === size - 1) || (p.color === 'light' && r === 0);
        if (isHomeRank) val += 16;
      } else {
        // Kings prefer active central diagonals rather than corner entrapment
        const distFromCenter = Math.abs(r - (size - 1) / 2) + Math.abs(c - (size - 1) / 2);
        val += Math.max(0, 18 - distFromCenter * 3);
      }

      if (isMine) {
        myScore += val;
        myCount++;
        if (p.isKing) myKings.push([r, c]);
      } else {
        oppScore += val;
        oppCount++;
        oppPieces.push([r, c]);
      }
    }
  }

  if (oppCount === 0) return 100000;
  if (myCount === 0) return -100000;

  // Endgame king chase: when ahead in material and total pieces <= 8, drive kings closer to enemy pieces
  if (myCount + oppCount <= 8 && myScore > oppScore + 80 && myKings.length > 0 && oppPieces.length > 0) {
    let totalDist = 0;
    for (const [kr, kc] of myKings) {
      for (const [er, ec] of oppPieces) {
        totalDist += Math.abs(kr - er) + Math.abs(kc - ec);
      }
    }
    const avgDist = totalDist / (myKings.length * oppPieces.length);
    myScore += Math.max(0, (size * 2 - avgDist) * 4);
  }

  return myScore - oppScore;
}

function orderMoves(moves: CheckersMove[]): CheckersMove[] {
  return [...moves].sort((a, b) => {
    const scoreA = a.captured.length * 100 + (a.promotes ? 60 : 0);
    const scoreB = b.captured.length * 100 + (b.promotes ? 60 : 0);
    return scoreB - scoreA;
  });
}

function alphaBeta(
  board: Array<Array<CheckersPiece | null>>,
  depth: number,
  alpha: number,
  beta: number,
  maximizingColor: CheckersColor,
  turnColor: CheckersColor,
  rulesetId: CheckersRulesetId,
  nodeBudget: { remaining: number }
): number {
  nodeBudget.remaining--;
  const legal = getLegalCheckersMoves(board, turnColor, rulesetId);

  if (legal.length === 0) {
    return turnColor === maximizingColor ? -90000 - depth * 10 : 90000 + depth * 10;
  }

  if (depth === 0 || nodeBudget.remaining <= 0) {
    return evaluateCheckersBoard(board, maximizingColor, rulesetId);
  }

  const ordered = orderMoves(legal);
  const nextTurn: CheckersColor = turnColor === 'dark' ? 'light' : 'dark';

  if (turnColor === maximizingColor) {
    let best = -Infinity;
    for (const move of ordered) {
      const childBoard = applyMoveToBoard(board, move);
      // Extend depth by 1 on tactical capture sequences if budget permits (quiescence)
      const nextDepth = depth === 1 && move.captured.length > 0 && nodeBudget.remaining > 200 ? 1 : depth - 1;
      const val = alphaBeta(childBoard, nextDepth, alpha, beta, maximizingColor, nextTurn, rulesetId, nodeBudget);
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const move of ordered) {
      const childBoard = applyMoveToBoard(board, move);
      const nextDepth = depth === 1 && move.captured.length > 0 && nodeBudget.remaining > 200 ? 1 : depth - 1;
      const val = alphaBeta(childBoard, nextDepth, alpha, beta, maximizingColor, nextTurn, rulesetId, nodeBudget);
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

function buildCheckersReasoning(params: {
  state: CheckersGameState;
  difficulty: AIDifficulty;
  move: CheckersMove;
  evalScore: number;
  evalBefore: number;
  searchDepth: number;
  candidatesEvaluated: number;
  isForced: boolean;
  runnerUp?: { move: CheckersMove; score: number };
}): AIReasoningReport {
  const {
    state,
    difficulty,
    move,
    evalScore,
    evalBefore,
    searchDepth,
    candidatesEvaluated,
    isForced,
    runnerUp,
  } = params;

  const config = getCheckersRuleset(state.rulesetId);
  const size = config.boardSize;
  const color = state.currentTurn;
  const evalMeta = formatCheckersEval(evalScore);
  const movingPiece = state.board[move.from.row][move.from.col];
  const centerLow = Math.floor(size / 2) - 2;
  const centerHigh = Math.ceil(size / 2) + 1;

  const landsCenter =
    move.to.row >= centerLow &&
    move.to.row <= centerHigh &&
    move.to.col >= centerLow &&
    move.to.col <= centerHigh;
  const landsSafeEdge = !movingPiece?.isKing && (move.to.col === 0 || move.to.col === size - 1);
  const homeRow = color === 'dark' ? size - 1 : 0;
  const keptHomeGuard = move.from.row !== homeRow;

  const motifs: string[] = [];
  if (move.captured.length >= 2) {
    motifs.push(`executed a ${move.captured.length}-piece multi-jump capture`);
  } else if (move.captured.length === 1) {
    motifs.push('captured an opposing piece');
  }
  if (move.promotes) {
    motifs.push('crowned a new King on the back rank');
  }
  if (landsCenter && !move.promotes) {
    motifs.push('claimed central diagonal control');
  } else if (landsSafeEdge && move.captured.length === 0) {
    motifs.push('anchored safely on the side rail where it cannot be jumped');
  }

  let summary = '';
  if (isForced) {
    summary =
      move.captured.length > 0
        ? `Played ${move.notation} as the sole mandatory ${
            config.mandatoryMaxCapture && move.captured.length > 1 ? 'maximum-' : ''
          }capture sequence under ${config.shortLabel} rules${move.promotes ? ', earning a King promotion' : ''}.`
        : `Played ${move.notation} because it was the only legal move available in this position.`;
  } else if (motifs.length > 0) {
    const evalDelta = evalScore - evalBefore;
    const followUp =
      evalScore >= 80000
        ? 'The search confirms a forced winning continuation.'
        : keptHomeGuard
        ? `Preserved back-rank defense while looking ${searchDepth} ${searchDepth === 1 ? 'ply' : 'plies'} ahead.`
        : evalDelta >= 20
        ? `Improved positional evaluation across a ${searchDepth}-ply lookahead.`
        : `Selected as the strongest continuation at ${searchDepth}-ply depth.`;
    summary = `Played ${move.notation} — ${motifs.join(' and ')}. ${followUp}`;
  } else {
    summary = `Played ${move.notation} to advance formation${
      keptHomeGuard ? ' while keeping back-rank king-row defenders intact' : ''
    }, ranking best after evaluating ${candidatesEvaluated} legal lines at ${searchDepth}-ply depth.`;
  }

  const tacticalLabel =
    move.captured.length >= 2
      ? `${move.captured.length}x Multi-jump`
      : move.captured.length === 1
      ? 'Capture'
      : move.promotes
      ? 'King Promotion'
      : 'Positional';

  const positionLabel = move.promotes
    ? 'Back-rank King'
    : landsCenter
    ? 'Center Control'
    : landsSafeEdge
    ? 'Protected Edge'
    : keptHomeGuard
    ? 'Home Guard Held'
    : 'Advancement';

  const factors: AIReasoningFactor[] = [
    {
      label: 'Minimax Eval',
      value: `${evalMeta.value} (${evalMeta.label})`,
      tone:
        evalMeta.tone === 'positive'
          ? 'positive'
          : evalMeta.tone === 'caution'
          ? 'negative'
          : 'neutral',
    },
    {
      label: 'Search Depth',
      value: isForced ? 'Forced line' : `${searchDepth}-ply · ${candidatesEvaluated} lines`,
      tone: 'neutral',
    },
    {
      label: 'Tactics',
      value: move.promotes && move.captured.length > 0 ? `${tacticalLabel} + King` : tacticalLabel,
      tone: move.captured.length > 0 || move.promotes ? 'positive' : 'neutral',
    },
    {
      label: 'Positioning',
      value: positionLabel,
      tone: landsCenter || move.promotes || keptHomeGuard ? 'positive' : 'neutral',
    },
  ];

  const alternative = runnerUp
    ? `Runner-up: ${runnerUp.move.notation} (${formatCheckersEval(runnerUp.score).value})`
    : undefined;

  const actionVerb =
    move.captured.length >= 2
      ? `Multi-jump ${move.notation}`
      : move.captured.length === 1
      ? `Captured ${move.notation}`
      : `Played ${move.notation}`;

  return {
    turnNumber: state.turnNumber,
    game: 'checkers',
    difficulty,
    moveLabel: `${actionVerb}${move.promotes ? ' (King)' : ''}`,
    evalLabel: evalMeta.label,
    evalValue: evalMeta.value,
    evalTone: evalMeta.tone,
    summary,
    factors,
    alternative,
    candidatesEvaluated,
  };
}

/**
 * Strategic Checkers AI obeying EVERY rule of the active ruleset (8x8 or 10x10),
 * returning both the chosen move and its deterministic strategic reasoning report.
 */
export function computeCheckersAIMoveWithReasoning(
  state: CheckersGameState,
  difficulty: AIDifficulty
): CheckersAIDecisionWithReasoning {
  const legal = getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId);
  if (legal.length === 0) return { move: null, reasoning: null };

  const color = state.currentTurn;
  const opp: CheckersColor = color === 'dark' ? 'light' : 'dark';
  const searchDepth = difficulty === 'beginner' ? 1 : difficulty === 'intermediate' ? 3 : 5;
  const evalBefore = evaluateCheckersBoard(state.board, color, state.rulesetId);

  if (legal.length === 1) {
    const forced = legal[0];
    const childBoard = applyMoveToBoard(state.board, forced);
    const evalAfter = evaluateCheckersBoard(childBoard, color, state.rulesetId);
    return {
      move: forced,
      reasoning: buildCheckersReasoning({
        state,
        difficulty,
        move: forced,
        evalScore: evalAfter,
        evalBefore,
        searchDepth,
        candidatesEvaluated: 1,
        isForced: true,
      }),
    };
  }

  const ordered = orderMoves(legal);
  const budgetLimit = difficulty === 'beginner' ? 200 : difficulty === 'intermediate' ? 4000 : 18000;

  const scored: Array<{ move: CheckersMove; score: number }> = [];
  let alpha = -Infinity;

  for (const move of ordered) {
    const childBoard = applyMoveToBoard(state.board, move);
    const budget = { remaining: budgetLimit };
    const score = alphaBeta(
      childBoard,
      searchDepth - 1,
      difficulty === 'expert' ? alpha : -Infinity,
      Infinity,
      color,
      opp,
      state.rulesetId,
      budget
    );
    if (score > alpha) alpha = score;
    scored.push({ move, score });
  }

  scored.sort((a, b) => b.score - a.score);

  let chosenEntry = scored[0];
  if (difficulty === 'beginner') {
    // Preserve pieces (prefer top half over blunders) with light variety
    const topPool = Math.max(1, Math.min(3, Math.ceil(scored.length * 0.45)));
    chosenEntry = scored[Math.floor(Math.random() * topPool)];
  } else if (difficulty === 'intermediate') {
    // Pick among moves within 15 points of optimal
    const bestScore = scored[0].score;
    const nearBest = scored.filter((s) => bestScore - s.score <= 15);
    chosenEntry = nearBest[Math.floor(Math.random() * nearBest.length)];
  }

  const runnerUp = scored.find((s) => s.move !== chosenEntry.move);

  return {
    move: chosenEntry.move,
    reasoning: buildCheckersReasoning({
      state,
      difficulty,
      move: chosenEntry.move,
      evalScore: chosenEntry.score,
      evalBefore,
      searchDepth,
      candidatesEvaluated: scored.length,
      isForced: false,
      runnerUp,
    }),
  };
}

/**
 * Strategic Checkers AI obeying EVERY rule of the active ruleset (8x8 or 10x10).
 * - Beginner: 1-ply lookahead with basic piece preservation (avoids immediately giving away pieces when alternatives exist).
 * - Intermediate: 3-ply alpha-beta search evaluating captures, traps, king safety, and advancement.
 * - Expert: 5-ply alpha-beta minimax with capture quiescence, positional control, and endgame king-chase evaluation.
 */
export function computeCheckersAIMove(
  state: CheckersGameState,
  difficulty: AIDifficulty
): CheckersMove | null {
  return computeCheckersAIMoveWithReasoning(state, difficulty).move;
}
