import type { AIDifficulty } from './ai-types';
import { formatScrabbleEval } from './ai-reasoning';
import type {
  AIReasoningFactor,
  AIReasoningReport,
} from './ai-reasoning';
import { BOARD_SIZE, MIN_BAG_FOR_EXCHANGE } from './constants';
import {
  getEffectiveLetter,
  isBoardEmpty,
  validateAndScoreMove,
} from './engine';
import type {
  IDictionaryAdapter,
  PlacedTile,
  ScrabbleBoardCell,
  ScrabbleGameState,
  ScrabbleTile,
} from './types';

export interface ScrabbleAIDecision {
  action: 'play' | 'exchange' | 'pass';
  placements?: PlacedTile[];
  exchangeTileIds?: string[];
  estimatedScore?: number;
  words?: string[];
  reasoning?: AIReasoningReport;
}

interface CandidateMove {
  placements: PlacedTile[];
  rawScore: number;
  strategicScore: number;
  rackLeave: number;
  defensivePenalty: number;
  premiumHits: string[];
  isBingo: boolean;
  words: string[];
}

const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

const PREMIUM_NAMES: Record<string, string> = {
  TW: '3x Word',
  DW: '2x Word',
  TL: '3x Ltr',
  DL: '2x Ltr',
  CENTER: 'Center 2x',
};

/**
 * Evaluate rack leave quality for Expert AI:
 * - Rewards keeping S, blank tiles, balanced vowels/consonants, and smooth letters (E, R, T, N, A)
 * - Penalizes awkward duplicates, Q without U, and heavy vowel/consonant imbalance
 */
function evaluateRackLeave(remainingTiles: ScrabbleTile[]): number {
  if (remainingTiles.length === 0) return 6; // Emptying rack is strong
  let value = 0;
  let vowels = 0;
  let consonants = 0;
  let hasQ = false;
  let hasU = false;
  const counts = new Map<string, number>();

  for (const t of remainingTiles) {
    if (t.isBlank) {
      value += 14;
      continue;
    }
    const ch = t.letter.toUpperCase();
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
    if (VOWELS.has(ch)) vowels++;
    else consonants++;

    if (ch === 'S') value += 6.5;
    else if (ch === 'E' || ch === 'R' || ch === 'T' || ch === 'N') value += 2.2;
    else if (ch === 'Q') hasQ = true;
    else if (ch === 'U') hasU = true;
    else if (ch === 'V' || ch === 'W' || ch === 'K') value -= 1.8;
  }

  if (hasQ && !hasU) value -= 9;

  for (const [, count] of counts) {
    if (count >= 2) value -= (count - 1) * 2.8;
  }

  // Vowel/consonant balance bonus
  const diff = Math.abs(vowels - consonants);
  if (diff <= 1) value += 3;
  else if (diff >= 4) value -= diff * 1.5;

  return value;
}

/**
 * Estimate defensive board exposure: penalize leaving an adjacent open TW/DW square
 * immediately accessible to the opponent on the next turn.
 */
function evaluateDefensivePenalty(
  board: ScrabbleBoardCell[][],
  placements: PlacedTile[]
): number {
  const placedSet = new Set(placements.map((p) => `${p.row},${p.col}`));
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  let penalty = 0;

  for (const p of placements) {
    for (const [dr, dc] of dirs) {
      const nr = p.row + dr;
      const nc = p.col + dc;
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      if (board[nr][nc].tile !== null || placedSet.has(`${nr},${nc}`)) continue;
      const prem = board[nr][nc].premium;
      if (prem === 'TW') penalty += 8.5;
      else if (prem === 'DW') penalty += 3.5;
      else if (prem === 'TL' && VOWELS.has(getEffectiveLetter(p.tile))) penalty += 2.0;
    }
  }
  return penalty;
}

function collectPremiumHits(
  board: ScrabbleBoardCell[][],
  placements: PlacedTile[]
): string[] {
  const hits: string[] = [];
  for (const p of placements) {
    const prem = board[p.row][p.col].premium;
    if (prem !== 'NONE' && PREMIUM_NAMES[prem]) {
      hits.push(PREMIUM_NAMES[prem]);
    }
  }
  return hits;
}

function buildScrabblePlayReasoning(
  state: ScrabbleGameState,
  difficulty: AIDifficulty,
  chosen: CandidateMove,
  candidates: CandidateMove[]
): AIReasoningReport {
  const primaryWord = chosen.words[0] ?? 'Word';
  const crossWordsCount = Math.max(0, chosen.words.length - 1);
  const evalMeta = formatScrabbleEval(chosen.rawScore, chosen.strategicScore, difficulty);

  const highlights: string[] = [];
  if (chosen.isBingo) {
    highlights.push('cleared all 7 tiles for the +50 Bingo bonus');
  }
  if (chosen.premiumHits.length > 0) {
    const uniquePrem = Array.from(new Set(chosen.premiumHits)).slice(0, 2);
    highlights.push(`claimed ${uniquePrem.join(' & ')}`);
  }
  if (crossWordsCount > 0) {
    highlights.push(
      `created ${crossWordsCount} cross-word${crossWordsCount > 1 ? 's' : ''} (${chosen.words.slice(1).join(', ')})`
    );
  }

  let strategicClause = '';
  if (difficulty === 'beginner') {
    strategicClause = `Selected a reliable scoring word from ${candidates.length} legal candidate${candidates.length === 1 ? '' : 's'}.`;
  } else if (chosen.defensivePenalty === 0 && chosen.rackLeave >= 2.5) {
    strategicClause = 'Kept a balanced, flexible rack leave while avoiding open triple/double-word lanes.';
  } else if (chosen.defensivePenalty === 0) {
    strategicClause = 'Kept the board tight without opening adjacent premium multiplier squares.';
  } else if (chosen.rackLeave >= 3) {
    strategicClause = 'Accepted minor board exposure in exchange for a strong remaining rack leave.';
  } else {
    strategicClause = `Ranked highest on combined score, rack leave, and board control across ${candidates.length} candidates.`;
  }

  const lead =
    highlights.length > 0
      ? `Played "${primaryWord}" for ${chosen.rawScore} pts, as it ${highlights.join(' and ')}.`
      : `Played "${primaryWord}" for ${chosen.rawScore} pts across ${chosen.placements.length} tile${chosen.placements.length === 1 ? '' : 's'}.`;

  const factors: AIReasoningFactor[] = [
    {
      label: 'Raw Score',
      value: `+${chosen.rawScore} pts${chosen.isBingo ? ' (Bingo)' : ''}`,
      tone: chosen.rawScore >= 24 ? 'positive' : 'neutral',
    },
    {
      label: 'Board Bonus',
      value:
        chosen.premiumHits.length > 0
          ? Array.from(new Set(chosen.premiumHits)).slice(0, 2).join(', ')
          : crossWordsCount > 0
          ? `${crossWordsCount} Cross-word${crossWordsCount > 1 ? 's' : ''}`
          : 'Standard lane',
      tone: chosen.premiumHits.length > 0 || crossWordsCount > 0 ? 'positive' : 'neutral',
    },
    {
      label: 'Rack Leave',
      value:
        difficulty === 'beginner'
          ? 'Unweighted'
          : `${chosen.rackLeave >= 0 ? '+' : ''}${chosen.rackLeave.toFixed(1)} (${
              chosen.rackLeave >= 3 ? 'Flexible' : chosen.rackLeave >= 0 ? 'Balanced' : 'Heavy'
            })`,
      tone:
        difficulty === 'beginner'
          ? 'neutral'
          : chosen.rackLeave >= 2
          ? 'positive'
          : chosen.rackLeave < -2
          ? 'negative'
          : 'neutral',
    },
    {
      label: 'Defense',
      value:
        difficulty === 'beginner'
          ? 'Unweighted'
          : chosen.defensivePenalty === 0
          ? 'Safe (0 risk)'
          : `-${chosen.defensivePenalty.toFixed(1)} lane risk`,
      tone:
        difficulty === 'beginner'
          ? 'neutral'
          : chosen.defensivePenalty === 0
          ? 'positive'
          : chosen.defensivePenalty >= 7
          ? 'negative'
          : 'neutral',
    },
  ];

  const distinctWordRunnerUp = candidates.find(
    (c) => c !== chosen && c.words[0] !== chosen.words[0]
  );
  const runnerUp =
    distinctWordRunnerUp ??
    candidates.find((c) => c !== chosen && c.rawScore !== chosen.rawScore);
  const alternative = runnerUp
    ? `Runner-up: "${runnerUp.words[0]}" (+${runnerUp.rawScore} pts${
        difficulty !== 'beginner' ? `, ${runnerUp.strategicScore.toFixed(1)}` : ''
      })`
    : undefined;

  return {
    turnNumber: state.turnNumber,
    game: 'scrabble',
    difficulty,
    moveLabel: `Played "${primaryWord}" (+${chosen.rawScore} pts)`,
    evalLabel: evalMeta.label,
    evalValue: evalMeta.value,
    evalTone: evalMeta.tone,
    summary: `${lead} ${strategicClause}`,
    factors,
    alternative,
    candidatesEvaluated: candidates.length,
  };
}

/**
 * Attempt to construct a target word across a board slice starting at (startR, startC)
 * in direction (dr, dc) using tiles from `rack` plus already-present board tiles.
 */
function tryBuildWordAt(
  board: ScrabbleBoardCell[][],
  rack: ScrabbleTile[],
  word: string,
  startR: number,
  startC: number,
  dr: number,
  dc: number
): PlacedTile[] | null {
  const len = word.length;
  const endR = startR + dr * (len - 1);
  const endC = startC + dc * (len - 1);
  if (startR < 0 || startC < 0 || endR >= BOARD_SIZE || endC >= BOARD_SIZE) return null;

  // Avoid extending directly into an occupied cell immediately before or after
  const beforeR = startR - dr;
  const beforeC = startC - dc;
  if (beforeR >= 0 && beforeC >= 0 && board[beforeR][beforeC].tile !== null) return null;
  const afterR = endR + dr;
  const afterC = endC + dc;
  if (afterR < BOARD_SIZE && afterC < BOARD_SIZE && board[afterR][afterC].tile !== null) return null;

  const available = [...rack];
  const placements: PlacedTile[] = [];

  for (let i = 0; i < len; i++) {
    const r = startR + dr * i;
    const c = startC + dc * i;
    const needed = word[i];
    const existing = board[r][c].tile;

    if (existing) {
      if (getEffectiveLetter(existing) !== needed) return null;
    } else {
      // Exact letter first, then blank tile
      let idx = available.findIndex((t) => !t.isBlank && t.letter === needed);
      if (idx === -1) {
        idx = available.findIndex((t) => t.isBlank);
      }
      if (idx === -1) return null;
      const [chosen] = available.splice(idx, 1);
      placements.push({
        row: r,
        col: c,
        tile: chosen.isBlank ? { ...chosen, assignedLetter: needed } : chosen,
      });
    }
  }

  return placements.length > 0 ? placements : null;
}

/**
 * Fast rack-letter multiset check: can `word` be formed using `rack` plus at most 1 board anchor letter?
 */
function buildRackProfile(rack: ScrabbleTile[]): { counts: Int8Array; blanks: number } {
  const counts = new Int8Array(26);
  let blanks = 0;
  for (const t of rack) {
    if (t.isBlank) blanks++;
    else {
      const code = t.letter.charCodeAt(0) - 65;
      if (code >= 0 && code < 26) counts[code]++;
    }
  }
  return { counts, blanks };
}

function canFormWithAnchor(
  word: string,
  rackCounts: Int8Array,
  blanks: number,
  anchorCharCode: number // -1 if no anchor letter (opening move)
): boolean {
  let blanksLeft = blanks;
  let anchorUsed = anchorCharCode === -1;

  // Quick frequency check with small stack array
  const needed = new Int8Array(26);
  for (let i = 0; i < word.length; i++) {
    const code = word.charCodeAt(i) - 65;
    if (code < 0 || code >= 26) return false;
    needed[code]++;
    if (needed[code] > rackCounts[code]) {
      if (!anchorUsed && code === anchorCharCode) {
        anchorUsed = true;
      } else if (blanksLeft > 0) {
        blanksLeft--;
      } else {
        return false;
      }
    }
  }
  return true;
}

/**
 * Strategic Scrabble AI Move Generator (Beginner / Intermediate / Expert).
 * Strictly uses the exact same `IDictionaryAdapter` and `validateAndScoreMove`
 * engine as human players.
 */
export function computeScrabbleAIMove(
  state: ScrabbleGameState,
  difficulty: AIDifficulty,
  dictionary: IDictionaryAdapter
): ScrabbleAIDecision {
  const player = state.players[state.currentTurnIndex];
  const rack = player.rack;
  if (rack.length === 0) {
    return {
      action: 'pass',
      reasoning: {
        turnNumber: state.turnNumber,
        game: 'scrabble',
        difficulty,
        moveLabel: 'Passed turn',
        evalLabel: 'No Tiles Left',
        evalValue: '0 pts',
        evalTone: 'neutral',
        summary: 'No tiles remain on the rack, so passing is the only legal action.',
        factors: [
          { label: 'Action', value: 'Pass', tone: 'neutral' },
          { label: 'Tiles in Bag', value: `${state.tileBag.length}`, tone: 'neutral' },
        ],
        candidatesEvaluated: 0,
      },
    };
  }

  const { counts: rackCounts, blanks } = buildRackProfile(rack);
  const candidates: CandidateMove[] = [];
  const maxWordLen = difficulty === 'beginner' ? 5 : difficulty === 'intermediate' ? 7 : 8;
  const wordPool = dictionary.getWordsByLength(2, maxWordLen);

  const firstMove = isBoardEmpty(state.board);

  const evaluateAndPush = (placements: PlacedTile[]) => {
    const res = validateAndScoreMove(state.board, placements, dictionary);
    if (!res.valid) return;

    const usedIds = new Set(placements.map((p) => p.tile.id));
    const remaining = rack.filter((t) => !usedIds.has(t.id));
    const rackLeave = evaluateRackLeave(remaining);
    const defensivePenalty = evaluateDefensivePenalty(state.board, placements);
    const premiumHits = collectPremiumHits(state.board, placements);

    let strategicScore = res.totalScore;
    if (difficulty === 'intermediate') {
      strategicScore += rackLeave * 0.35 - defensivePenalty * 0.4;
    } else if (difficulty === 'expert') {
      strategicScore += rackLeave * 0.85 - defensivePenalty * 0.9;
    }

    candidates.push({
      placements,
      rawScore: res.totalScore,
      strategicScore,
      rackLeave,
      defensivePenalty,
      premiumHits,
      isBingo: res.isBingo,
      words: res.formedWords.map((w) => w.word),
    });
  };

  if (firstMove) {
    // Filter words buildable strictly from rack
    const playable: string[] = [];
    for (let i = 0; i < wordPool.length; i++) {
      const w = wordPool[i];
      if (canFormWithAnchor(w, rackCounts, blanks, -1)) {
        playable.push(w);
        if (playable.length >= (difficulty === 'expert' ? 450 : 180)) break;
      }
    }

    // Prioritize longer/higher-potential words for expert
    playable.sort((a, b) => b.length - a.length);
    const sample = playable.slice(0, difficulty === 'expert' ? 140 : 60);

    for (const w of sample) {
      // Try horizontal offsets covering (7,7) — especially hitting DL at (7,3) or (7,11)
      for (let offset = 0; offset < w.length; offset++) {
        const startC = 7 - offset;
        const placements = tryBuildWordAt(state.board, rack, w, 7, startC, 0, 1);
        if (placements) evaluateAndPush(placements);
      }
    }
  } else {
    // Collect existing occupied board anchors (prioritize exposed tiles)
    const anchors: Array<{ row: number; col: number; letter: string; code: number }> = [];
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const tile = state.board[r][c].tile;
        if (!tile) continue;
        // Only need anchors that have at least one open neighbor
        const hasOpenNeighbor =
          (r > 0 && !state.board[r - 1][c].tile) ||
          (r < BOARD_SIZE - 1 && !state.board[r + 1][c].tile) ||
          (c > 0 && !state.board[r][c - 1].tile) ||
          (c < BOARD_SIZE - 1 && !state.board[r][c + 1].tile);
        if (hasOpenNeighbor) {
          const letter = getEffectiveLetter(tile);
          anchors.push({ row: r, col: c, letter, code: letter.charCodeAt(0) - 65 });
        }
      }
    }

    const maxAnchors = difficulty === 'beginner' ? 10 : difficulty === 'intermediate' ? 22 : 36;
    const selectedAnchors = anchors.slice(0, maxAnchors);
    const maxWordsPerAnchor = difficulty === 'beginner' ? 45 : difficulty === 'intermediate' ? 95 : 160;

    // Group candidate words per unique anchor letter to avoid rescanning dictionary
    const wordsByLetter = new Map<number, string[]>();
    for (const a of selectedAnchors) {
      if (wordsByLetter.has(a.code)) continue;
      const list: string[] = [];
      for (let i = 0; i < wordPool.length; i++) {
        const w = wordPool[i];
        if (w.includes(a.letter) && canFormWithAnchor(w, rackCounts, blanks, a.code)) {
          list.push(w);
          if (list.length >= maxWordsPerAnchor) break;
        }
      }
      wordsByLetter.set(a.code, list);
    }

    for (const a of selectedAnchors) {
      const words = wordsByLetter.get(a.code) ?? [];
      for (const w of words) {
        for (let idx = 0; idx < w.length; idx++) {
          if (w[idx] !== a.letter) continue;

          // Horizontal through anchor
          const hPlacements = tryBuildWordAt(state.board, rack, w, a.row, a.col - idx, 0, 1);
          if (hPlacements) evaluateAndPush(hPlacements);

          // Vertical through anchor
          const vPlacements = tryBuildWordAt(state.board, rack, w, a.row - idx, a.col, 1, 0);
          if (vPlacements) evaluateAndPush(vPlacements);
        }
        if (candidates.length > (difficulty === 'expert' ? 420 : 140)) break;
      }
    }
  }

  if (candidates.length === 0) {
    // Strategic exchange if bag has enough tiles and rack is poor
    if (state.tileBag.length >= MIN_BAG_FOR_EXCHANGE) {
      const toExchange = rack
        .filter((t) => !t.isBlank && t.letter !== 'S' && t.letter !== 'E')
        .slice(0, Math.min(4, rack.length))
        .map((t) => t.id);
      if (toExchange.length > 0) {
        return {
          action: 'exchange',
          exchangeTileIds: toExchange,
          reasoning: {
            turnNumber: state.turnNumber,
            game: 'scrabble',
            difficulty,
            moveLabel: `Exchanged ${toExchange.length} tile${toExchange.length === 1 ? '' : 's'}`,
            evalLabel: 'Rack Reset',
            evalValue: '0 pts',
            evalTone: 'caution',
            summary: `No productive word placement was available on the current anchors, so the AI swapped ${toExchange.length} lower-synergy tiles while protecting high-utility letters.`,
            factors: [
              { label: 'Tiles Swapped', value: `${toExchange.length} tiles`, tone: 'neutral' },
              { label: 'Bag Remaining', value: `${state.tileBag.length} tiles`, tone: 'neutral' },
              { label: 'Board Exposure', value: 'Zero added', tone: 'positive' },
              { label: 'Objective', value: 'Improve leave', tone: 'positive' },
            ],
            candidatesEvaluated: 0,
          },
        };
      }
    }
    return {
      action: 'pass',
      reasoning: {
        turnNumber: state.turnNumber,
        game: 'scrabble',
        difficulty,
        moveLabel: 'Passed turn',
        evalLabel: 'No Legal Play',
        evalValue: '0 pts',
        evalTone: 'caution',
        summary: `No valid anchor word could be placed from the current rack, and ${
          state.tileBag.length < MIN_BAG_FOR_EXCHANGE
            ? `the tile bag has fewer than ${MIN_BAG_FOR_EXCHANGE} tiles to allow an exchange.`
            : 'retaining key rack tiles was preferable to swapping.'
        }`,
        factors: [
          { label: 'Candidates', value: '0 playable', tone: 'negative' },
          { label: 'Bag Remaining', value: `${state.tileBag.length} tiles`, tone: 'neutral' },
        ],
        candidatesEvaluated: 0,
      },
    };
  }

  candidates.sort((a, b) => b.strategicScore - a.strategicScore);

  let chosen: CandidateMove;
  if (difficulty === 'beginner') {
    // Beginner picks a modest valid word rather than always picking the optimal play
    const idx = Math.min(candidates.length - 1, Math.floor(candidates.length * 0.45));
    chosen = candidates[idx];
  } else if (difficulty === 'intermediate') {
    // Intermediate picks from the top 3 plays
    const pool = Math.min(3, candidates.length);
    chosen = candidates[Math.floor(Math.random() * pool)];
  } else {
    // Expert always plays the top strategically evaluated move
    chosen = candidates[0];
  }

  return {
    action: 'play',
    placements: chosen.placements,
    estimatedScore: chosen.rawScore,
    words: chosen.words,
    reasoning: buildScrabblePlayReasoning(state, difficulty, chosen, candidates),
  };
}
