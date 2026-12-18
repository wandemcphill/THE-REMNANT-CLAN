import { evaluateCheckersBoard } from "@/lib/games/checkers/ai";
import { applyMoveToBoard, createInitialCheckersBoard, getLegalCheckersMoves } from "@/lib/games/checkers/engine";
import { getCheckersRuleset } from "@/lib/games/checkers/rulesets";
import type { CheckersColor, CheckersMove, CheckersPiece, CheckersRulesetId } from "@/lib/games/checkers/types";
import { TILE_DISTRIBUTION } from "@/lib/games/scrabble/constants";
import { createEmptyBoard } from "@/lib/games/scrabble/engine";
import {
  buildCheckersReplayFrames,
  buildScrabbleReplayFrames,
  coordToAlgebraic,
  coordToPdnSquare,
  type ReplayMatchPayload,
} from "./replay-engine";

export type MoveQuality = "brilliant" | "best" | "strong" | "inaccuracy" | "blunder" | "forced";

export interface StepAnalysis {
  stepIndex: number;
  playerName: string;
  playedNotation: string;
  quality: MoveQuality;
  evalAfter: number;
  evalDelta: number;
  bestMoveNotation?: string;
  coachingNote: string;
}

export interface ReplayAnalysisSummary {
  steps: StepAnalysis[];
  playerAccuracy: Record<string, number>;
  blunderCount: number;
  inaccuracyCount: number;
  brilliantCount: number;
}

export type ParseNotationResult =
  | {
      ok: true;
      detectedFormat: "checkers_pdn" | "checkers_algebraic_pgn" | "scrabble_gcg" | "scrabble_pgn";
      payload: ReplayMatchPayload;
    }
  | {
      ok: false;
      error: string;
    };

const LETTER_POINTS: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (const item of TILE_DISTRIBUTION) {
    map[item.letter] = item.points;
  }
  return map;
})();

const SCRABBLE_COLS = "ABCDEFGHIJKLMNO";

export function pdnSquareToCoord(squareNum: number, boardSize: 8 | 10): { row: number; col: number } | null {
  const maxSquare = (boardSize * boardSize) / 2;
  if (!Number.isInteger(squareNum) || squareNum < 1 || squareNum > maxSquare) return null;
  const squaresPerRow = boardSize / 2;
  const zeroIdx = squareNum - 1;
  const row = Math.floor(zeroIdx / squaresPerRow);
  const posInRow = zeroIdx % squaresPerRow;
  const col = row % 2 === 0 ? posInRow * 2 + 1 : posInRow * 2;
  return { row, col };
}

export function algebraicToCoord(sq: string, boardSize: 8 | 10): { row: number; col: number } | null {
  const m = sq.trim().toLowerCase().match(/^([a-j])(\d{1,2})$/);
  if (!m) return null;
  const col = m[1].charCodeAt(0) - "a".charCodeAt(0);
  const rank = Number(m[2]);
  const row = boardSize - rank;
  if (col < 0 || col >= boardSize || row < 0 || row >= boardSize) return null;
  return { row, col };
}

function parsePgnHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const re = /\[([A-Za-z0-9_]+)\s+"([^"]*)"\]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    headers[match[1].toLowerCase()] = match[2];
  }
  return headers;
}

function normalizeResultCode(raw?: string): ReplayMatchPayload["resultCode"] {
  if (raw === "1-0" || raw === "0-1" || raw === "1/2-1/2" || raw === "*") return raw;
  return "*";
}

export function parseScrabbleCoordinate(coordStr: string): { row: number; col: number; direction: "H" | "V" } | null {
  const trimmed = coordStr.trim().toUpperCase();
  const horiz = trimmed.match(/^(\d{1,2})([A-O])$/);
  if (horiz) {
    const row = Number(horiz[1]) - 1;
    const col = SCRABBLE_COLS.indexOf(horiz[2]);
    if (row >= 0 && row < 15 && col >= 0 && col < 15) return { row, col, direction: "H" };
  }
  const vert = trimmed.match(/^([A-O])(\d{1,2})$/);
  if (vert) {
    const col = SCRABBLE_COLS.indexOf(vert[1]);
    const row = Number(vert[2]) - 1;
    if (row >= 0 && row < 15 && col >= 0 && col < 15) return { row, col, direction: "V" };
  }
  return null;
}

function resolveWordPlacementsOnBoard(
  board: ReturnType<typeof createEmptyBoard>,
  coord: { row: number; col: number; direction: "H" | "V" },
  wordToken: string,
): Array<{ row: number; col: number; letter: string; points: number; isBlank: boolean }> {
  const placements: Array<{ row: number; col: number; letter: string; points: number; isBlank: boolean }> = [];
  const cleanWord = wordToken.replace(/[()]/g, "");
  let r = coord.row;
  let c = coord.col;

  for (let i = 0; i < cleanWord.length; i++) {
    if (r < 0 || r >= 15 || c < 0 || c >= 15) break;
    const ch = cleanWord[i];
    if (ch === ".") {
      if (coord.direction === "H") c++;
      else r++;
      continue;
    }
    const isBlank = ch >= "a" && ch <= "z";
    const upper = ch.toUpperCase();
    if (!board[r][c].tile && upper >= "A" && upper <= "Z") {
      const pts = isBlank ? 0 : LETTER_POINTS[upper] ?? 1;
      placements.push({ row: r, col: c, letter: upper, points: pts, isBlank });
      board[r][c].tile = {
        id: `imp_${r}_${c}_${upper}`,
        letter: isBlank ? "BLANK" : upper,
        points: pts,
        isBlank,
        assignedLetter: isBlank ? upper : undefined,
      };
    }
    if (coord.direction === "H") c++;
    else r++;
  }
  return placements;
}

function parseScrabbleGcg(rawText: string): ParseNotationResult {
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const playerSlugToName = new Map<string, string>();
  const playersOrder: Array<{ id: string; name: string }> = [];
  let title = "Imported Scrabble Match (GCG)";
  let ruleset = "standard_english";
  const dictionaryVersion = "Imported-GCG";

  for (const line of lines) {
    const pm = line.match(/^#player(\d+)\s+(\S+)\s+(.+)$/i);
    if (pm) {
      const slug = pm[2].trim();
      const name = pm[3].trim();
      playerSlugToName.set(slug, name);
      playersOrder.push({ id: `p_${pm[1]}`, name });
      continue;
    }
    const tm = line.match(/^#title\s+(.+)$/i);
    if (tm) title = tm[1].trim();
    const nm = line.match(/^#note\s+Ruleset:\s*(\S+)/i);
    if (nm) ruleset = nm[1].trim();
  }

  const board = createEmptyBoard();
  const rawMoves: Array<Record<string, unknown>> = [];
  const finalScores: Record<string, number> = {};
  let turnNumber = 0;

  for (const line of lines) {
    if (!line.startsWith(">")) continue;
    const m = line.match(/^>([^:]+):\s+\S+\s+(.+)$/);
    if (!m) continue;
    const slug = m[1].trim();
    const rest = m[2].trim();
    const playerName = playerSlugToName.get(slug) ?? slug.replace(/_/g, " ");
    if (!playersOrder.some((p) => p.name === playerName)) {
      playersOrder.push({ id: `p_${playersOrder.length + 1}`, name: playerName });
    }

    const parts = rest.split(/\s+/);
    if (parts.length === 0) continue;
    turnNumber++;

    if (parts[0] === "--") {
      rawMoves.push({ turnNumber, playerName, action: "challenge_success", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    if (parts[0] === "-") {
      rawMoves.push({ turnNumber, playerName, action: "pass", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    if (/^-[0-9A-Za-z?]+$/.test(parts[0])) {
      const countStr = parts[0].slice(1);
      const exchangedCount = /^\d+$/.test(countStr) ? Number(countStr) : countStr.length;
      rawMoves.push({ turnNumber, playerName, action: "exchange", exchangedCount, wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }

    const coord = parseScrabbleCoordinate(parts[0]);
    if (!coord || parts.length < 3) continue;

    const wordToken = parts[1];
    const ptsToken = parts[2].replace(/^\+/, "");
    const pointsAwarded = Number.isFinite(Number(ptsToken)) ? Number(ptsToken) : 0;
    const cumToken = parts[3] ? Number(parts[3]) : undefined;
    const placements = resolveWordPlacementsOnBoard(board, coord, wordToken);
    const displayWord = wordToken.replace(/[().]/g, "").toUpperCase();

    finalScores[playerName] = Number.isFinite(cumToken)
      ? (cumToken as number)
      : (finalScores[playerName] ?? 0) + pointsAwarded;

    rawMoves.push({ turnNumber, playerName, action: "play", wordsFormed: [displayWord], pointsAwarded, placements });
  }

  if (rawMoves.length === 0) {
    return { ok: false, error: 'No valid Scrabble GCG moves found (expected lines starting with ">Player: ...").' };
  }

  const players = playersOrder.map((p) => ({ ...p, finalScore: finalScores[p.name] ?? 0 }));
  let resultCode: ReplayMatchPayload["resultCode"] = "*";
  if (players.length >= 2) {
    if ((players[0].finalScore ?? 0) > (players[1].finalScore ?? 0)) resultCode = "1-0";
    else if ((players[0].finalScore ?? 0) < (players[1].finalScore ?? 0)) resultCode = "0-1";
    else resultCode = "1/2-1/2";
  }

  return {
    ok: true,
    detectedFormat: "scrabble_gcg",
    payload: {
      matchId: `imp_gcg_${Date.now()}`,
      game: "scrabble",
      ruleset,
      dictionaryVersion,
      playedAt: new Date().toISOString(),
      eventTitle: title,
      players,
      resultCode,
      rawMoves,
    },
  };
}

function parseScrabblePgn(rawText: string): ParseNotationResult {
  const headers = parsePgnHeaders(rawText);
  const p1 = headers.player1 ?? "Player 1";
  const p2 = headers.player2 ?? "Player 2";
  const playersOrder = [
    { id: "p_1", name: p1 },
    { id: "p_2", name: p2 },
  ];

  const board = createEmptyBoard();
  const rawMoves: Array<Record<string, unknown>> = [];
  const finalScores: Record<string, number> = { [p1]: 0, [p2]: 0 };

  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("["));
  let turnNumber = 0;

  for (const line of lines) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(line)) continue;
    const m = line.match(/^(?:\d+\.\s*)?([^:]+):\s+(.+)$/);
    if (!m) continue;
    const playerName = m[1].trim();
    const rest = m[2].replace(/\{[^}]*\}/g, "").trim();

    if (!playersOrder.some((p) => p.name === playerName)) {
      playersOrder.push({ id: `p_${playersOrder.length + 1}`, name: playerName });
    }
    turnNumber++;

    if (/^PASS/i.test(rest)) {
      rawMoves.push({ turnNumber, playerName, action: "pass", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    const exchMatch = rest.match(/^EXCH\((\d+)\)/i);
    if (exchMatch) {
      rawMoves.push({ turnNumber, playerName, action: "exchange", exchangedCount: Number(exchMatch[1]), wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    if (/^CHALLENGE_UPHELD/i.test(rest)) {
      rawMoves.push({ turnNumber, playerName, action: "challenge_success", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    if (/^CHALLENGE_FAILED/i.test(rest)) {
      rawMoves.push({ turnNumber, playerName, action: "challenge_failed", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }
    if (/^RESIGN/i.test(rest)) {
      rawMoves.push({ turnNumber, playerName, action: "resign", wordsFormed: [], pointsAwarded: 0, placements: [] });
      continue;
    }

    const parts = rest.split(/\s+/);
    const coord = parseScrabbleCoordinate(parts[0] ?? "");
    if (!coord || !parts[1]) continue;

    const words = parts[1].split("/").map((w) => w.trim()).filter(Boolean);
    const primaryWord = words[0];
    const ptsMatch = (parts[2] ?? "0").match(/^\+?(-?\d+)$/);
    const pointsAwarded = ptsMatch ? Number(ptsMatch[1]) : 0;
    const placements = resolveWordPlacementsOnBoard(board, coord, primaryWord);
    finalScores[playerName] = (finalScores[playerName] ?? 0) + pointsAwarded;

    rawMoves.push({ turnNumber, playerName, action: "play", wordsFormed: words.map((w) => w.toUpperCase()), pointsAwarded, placements });
  }

  if (rawMoves.length === 0) {
    return { ok: false, error: 'No valid Scrabble PGN moves found (expected format like "1. Player: 8E QUARTZ +52").' };
  }

  return {
    ok: true,
    detectedFormat: "scrabble_pgn",
    payload: {
      matchId: `imp_spgn_${Date.now()}`,
      game: "scrabble",
      ruleset: headers.ruleset ?? "standard_english",
      dictionaryVersion: headers.dictionary ?? "Imported-PGN",
      playedAt: new Date().toISOString(),
      eventTitle: headers.event ?? "Imported Scrabble Match (PGN)",
      players: playersOrder.map((p) => ({ ...p, finalScore: finalScores[p.name] ?? 0 })),
      resultCode: normalizeResultCode(headers.result),
      rawMoves,
    },
  };
}

function parseCheckersNotation(rawText: string): ParseNotationResult {
  const headers = parsePgnHeaders(rawText);
  const isIntl = headers.gametype === "20" || headers.ruleset === "international_draughts";
  const rulesetId: CheckersRulesetId = isIntl ? "international_draughts" : "english_american";
  const rulesetConfig = getCheckersRuleset(rulesetId);
  const boardSize: 8 | 10 = rulesetConfig.boardSize;

  const darkName = headers.black ?? "Obsidian (Black)";
  const lightName = headers.white ?? "Ivory (White)";

  const body = rawText
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\b\d+\.(?:\.\.)?/g, " ")
    .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, " ")
    .trim();

  const tokens = body.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { ok: false, error: "No moves found in Checkers PDN/PGN text." };
  }

  const isNumericPdn = tokens.some((t) => /^\d{1,2}[-x]\d{1,2}(?:x\d{1,2})*$/i.test(t));
  const isAlgebraic = tokens.some((t) => /^[a-j]\d{1,2}[-x][a-j]\d{1,2}/i.test(t));

  if (!isNumericPdn && !isAlgebraic) {
    return {
      ok: false,
      error: 'Unrecognized Checkers notation. Expected PDN moves like "21-17" or Algebraic moves like "a3-b4".',
    };
  }

  let board = createInitialCheckersBoard(rulesetConfig);
  let turnColor: CheckersColor = "dark";
  const rawMoves: Array<Record<string, unknown>> = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const parts = token.split(/[-x]/i).filter(Boolean);
    if (parts.length < 2) continue;

    const fromCoord = isNumericPdn ? pdnSquareToCoord(Number(parts[0]), boardSize) : algebraicToCoord(parts[0], boardSize);
    const toCoord = isNumericPdn
      ? pdnSquareToCoord(Number(parts[parts.length - 1]), boardSize)
      : algebraicToCoord(parts[parts.length - 1], boardSize);

    if (!fromCoord || !toCoord) {
      return { ok: false, error: `Invalid square coordinate in move "${token}" for ${boardSize}x${boardSize} board.` };
    }

    const legal = getLegalCheckersMoves(board, turnColor, rulesetId);
    const matched = legal.find(
      (m) => m.from.row === fromCoord.row && m.from.col === fromCoord.col && m.to.row === toCoord.row && m.to.col === toCoord.col,
    );

    let moveToApply: CheckersMove;
    if (matched) {
      moveToApply = matched;
    } else {
      const isCapture = /x/i.test(token);
      const captured: Array<{ row: number; col: number }> = [];
      if (isCapture && Math.abs(toCoord.row - fromCoord.row) === 2 && Math.abs(toCoord.col - fromCoord.col) === 2) {
        captured.push({ row: (fromCoord.row + toCoord.row) / 2, col: (fromCoord.col + toCoord.col) / 2 });
      }
      const sep = captured.length > 0 ? "x" : "-";
      moveToApply = {
        from: fromCoord,
        to: toCoord,
        path: [toCoord],
        captured,
        promotes: (turnColor === "dark" && toCoord.row === 0) || (turnColor === "light" && toCoord.row === boardSize - 1),
        notation: `${coordToAlgebraic(fromCoord.row, fromCoord.col, boardSize)}${sep}${coordToAlgebraic(toCoord.row, toCoord.col, boardSize)}`,
      };
    }

    board = applyMoveToBoard(board, moveToApply);
    rawMoves.push({
      turnNumber: i + 1,
      color: turnColor,
      playerName: turnColor === "dark" ? darkName : lightName,
      from: moveToApply.from,
      to: moveToApply.to,
      path: moveToApply.path,
      captured: moveToApply.captured,
      promoted: moveToApply.promotes,
      notation: moveToApply.notation,
    });

    turnColor = turnColor === "dark" ? "light" : "dark";
  }

  if (rawMoves.length === 0) {
    return { ok: false, error: "Could not parse any legal Checkers moves from input." };
  }

  return {
    ok: true,
    detectedFormat: isNumericPdn ? "checkers_pdn" : "checkers_algebraic_pgn",
    payload: {
      matchId: `imp_chk_${Date.now()}`,
      game: "checkers",
      ruleset: rulesetId,
      playedAt: new Date().toISOString(),
      eventTitle: headers.event ?? `Imported Checkers Match (${isNumericPdn ? "PDN" : "PGN"})`,
      players: [
        { id: "dark", name: darkName, role: "dark" },
        { id: "light", name: lightName, role: "light" },
      ],
      resultCode: normalizeResultCode(headers.result),
      rawMoves,
    },
  };
}

export function parseExternalNotation(rawText: string): ParseNotationResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: "Please paste notation text or upload a .pdn, .pgn, or .gcg file." };
  }
  if (/^#player\d+/im.test(trimmed) || /^>[^:]+:\s+\S+/m.test(trimmed)) {
    return parseScrabbleGcg(trimmed);
  }
  if (
    /\[Player1\s+"/i.test(trimmed) ||
    /\[Dictionary\s+"/i.test(trimmed) ||
    /:\s+(?:\d{1,2}[A-O]|[A-O]\d{1,2})\s+[A-Za-z]+/m.test(trimmed)
  ) {
    return parseScrabblePgn(trimmed);
  }
  return parseCheckersNotation(trimmed);
}

function clampEval(raw: number): number {
  const clamped = Math.max(-600, Math.min(600, raw));
  return Math.round((clamped / 600) * 100);
}

function quickLookaheadEval(
  board: Array<Array<CheckersPiece | null>>,
  moverColor: CheckersColor,
  rulesetId: CheckersRulesetId,
): number {
  const opp: CheckersColor = moverColor === "dark" ? "light" : "dark";
  const oppMoves = getLegalCheckersMoves(board, opp, rulesetId);
  if (oppMoves.length === 0) return 900;
  let worstForMover = Infinity;
  for (const reply of oppMoves.slice(0, 12)) {
    const afterReply = applyMoveToBoard(board, reply);
    const val = evaluateCheckersBoard(afterReply, moverColor, rulesetId);
    if (val < worstForMover) worstForMover = val;
  }
  return worstForMover;
}

export function analyzeCheckersReplay(payload: ReplayMatchPayload): ReplayAnalysisSummary {
  const frames = buildCheckersReplayFrames(payload);
  const rulesetId: CheckersRulesetId = payload.ruleset === "international_draughts" ? "international_draughts" : "english_american";
  const boardSize = getCheckersRuleset(rulesetId).boardSize;

  const steps: StepAnalysis[] = [];
  const accTotals: Record<string, { sum: number; count: number }> = {};
  let blunderCount = 0;
  let inaccuracyCount = 0;
  let brilliantCount = 0;

  for (let i = 1; i < frames.length; i++) {
    const prevBoard = frames[i - 1].board;
    const currFrame = frames[i];
    const mv = currFrame.move;
    if (!mv) continue;

    const legal = getLegalCheckersMoves(prevBoard, mv.playerColor, rulesetId);
    let bestMove: CheckersMove | null = null;
    let bestScore = -Infinity;
    let playedScore = -Infinity;

    for (const cand of legal) {
      const childBoard = applyMoveToBoard(prevBoard, cand);
      const score = quickLookaheadEval(childBoard, mv.playerColor, rulesetId);
      if (score > bestScore) {
        bestScore = score;
        bestMove = cand;
      }
      if (cand.from.row === mv.from.row && cand.from.col === mv.from.col && cand.to.row === mv.to.row && cand.to.col === mv.to.col) {
        playedScore = score;
      }
    }

    if (playedScore === -Infinity) {
      playedScore = quickLookaheadEval(currFrame.board, mv.playerColor, rulesetId);
      if (bestScore === -Infinity) bestScore = playedScore;
    }

    const loss = Math.max(0, bestScore - playedScore);
    const evalDarkRaw = evaluateCheckersBoard(currFrame.board, "dark", rulesetId);
    const evalAfter = clampEval(evalDarkRaw);

    let quality: MoveQuality;
    let moveAcc = 100;
    let note: string;

    if (legal.length <= 1) {
      quality = "forced";
      moveAcc = 100;
      note = mv.captured.length > 0 ? `Forced mandatory capture (${mv.notation}).` : `Only legal reply (${mv.notation}).`;
    } else if (loss <= 8) {
      if (mv.captured.length >= 2 || mv.promoted) {
        quality = "brilliant";
        brilliantCount++;
        note = mv.promoted
          ? `Key promotion to King (${mv.notation}) matching engine top choice.`
          : `Multi-jump tactical sequence (${mv.notation}) capturing ${mv.captured.length} pieces.`;
      } else {
        quality = "best";
        note = `Matches engine top choice (${mv.notation}) for strong board control.`;
      }
      moveAcc = 98;
    } else if (loss <= 35) {
      quality = "strong";
      moveAcc = 86;
      note = bestMove
        ? `Solid move. Engine slightly preferred ${bestMove.notation} (PDN ${coordToPdnSquare(
            bestMove.from.row,
            bestMove.from.col,
            boardSize,
          )}${bestMove.captured.length > 0 ? "x" : "-"}${coordToPdnSquare(bestMove.to.row, bestMove.to.col, boardSize)}).`
        : "Solid positional continuation.";
    } else if (loss <= 85) {
      quality = "inaccuracy";
      inaccuracyCount++;
      moveAcc = 62;
      note = bestMove
        ? `Inaccuracy (-${Math.round(loss)} eval). Stronger was ${bestMove.notation} to protect key diagonals.`
        : `Inaccuracy (-${Math.round(loss)} eval) conceding positional initiative.`;
    } else {
      quality = "blunder";
      blunderCount++;
      moveAcc = 28;
      note = bestMove
        ? `Tactical blunder (-${Math.round(loss)} eval) allowing counter-capture. Engine recommended ${bestMove.notation}.`
        : `Tactical blunder (-${Math.round(loss)} eval) dropping material.`;
    }

    if (!accTotals[mv.playerName]) accTotals[mv.playerName] = { sum: 0, count: 0 };
    accTotals[mv.playerName].sum += moveAcc;
    accTotals[mv.playerName].count += 1;

    steps.push({
      stepIndex: i,
      playerName: mv.playerName,
      playedNotation: mv.notation,
      quality,
      evalAfter,
      evalDelta: -Math.round(loss),
      bestMoveNotation: bestMove?.notation,
      coachingNote: note,
    });
  }

  const playerAccuracy: Record<string, number> = {};
  for (const [name, stat] of Object.entries(accTotals)) {
    playerAccuracy[name] = stat.count > 0 ? Math.round(stat.sum / stat.count) : 100;
  }

  return { steps, playerAccuracy, blunderCount, inaccuracyCount, brilliantCount };
}

export function analyzeScrabbleReplay(payload: ReplayMatchPayload): ReplayAnalysisSummary {
  const frames = buildScrabbleReplayFrames(payload);
  const p1Name = payload.players[0]?.name ?? "Player 1";
  const p2Name = payload.players[1]?.name ?? "Player 2";

  const steps: StepAnalysis[] = [];
  const accTotals: Record<string, { sum: number; count: number }> = {};
  let blunderCount = 0;
  let inaccuracyCount = 0;
  let brilliantCount = 0;

  for (let i = 1; i < frames.length; i++) {
    const prevBoard = frames[i - 1].board;
    const currFrame = frames[i];
    const mv = currFrame.move;
    if (!mv) continue;

    const p1Score = currFrame.scores[p1Name] ?? 0;
    const p2Score = currFrame.scores[p2Name] ?? 0;
    const evalAfter = clampEval((p1Score - p2Score) * 3);

    let quality: MoveQuality = "strong";
    let moveAcc = 85;
    let note = "";
    let evalDelta = mv.points;

    if (mv.action === "play") {
      const premiumsHit: string[] = [];
      for (const pl of mv.placements) {
        const prem = prevBoard[pl.row]?.[pl.col]?.premium;
        if (prem && prem !== "NONE") premiumsHit.push(prem);
      }
      const isBingo = mv.placements.length >= 7;
      const wordSummary = mv.words.join(", ") || mv.placements.map((p) => p.letter).join("");

      if (isBingo || mv.points >= 48) {
        quality = "brilliant";
        brilliantCount++;
        moveAcc = 99;
        note = isBingo
          ? `7-tile Bingo play (${wordSummary}) for +${mv.points} pts! High-impact board dominance.`
          : `Explosive ${mv.points}-point play (${wordSummary})${premiumsHit.length > 0 ? ` leveraging ${premiumsHit.join(" + ")}` : ""}.`;
      } else if (mv.points >= 28 || premiumsHit.includes("TW") || premiumsHit.includes("DW")) {
        quality = "best";
        moveAcc = 94;
        note = `High-efficiency play (${wordSummary}, +${mv.points} pts)${
          premiumsHit.length > 0 ? ` capitalizing on ${premiumsHit.join(", ")}` : ""
        }.`;
      } else if (mv.points >= 14) {
        quality = "strong";
        moveAcc = 82;
        note = `Balanced scoring turn (${wordSummary}, +${mv.points} pts) keeping board lanes active.`;
      } else {
        quality = "inaccuracy";
        inaccuracyCount++;
        moveAcc = 64;
        evalDelta = mv.points - 20;
        note = `Low-yield play (${wordSummary}, +${mv.points} pts). Consider targeting DW/TL hooks or parallel cross-words.`;
      }
    } else if (mv.action === "challenge_success") {
      quality = "brilliant";
      brilliantCount++;
      moveAcc = 100;
      note = "Successful tournament challenge — overturned opponent play and erased their points.";
    } else if (mv.action === "challenge_failed") {
      quality = "blunder";
      blunderCount++;
      moveAcc = 35;
      evalDelta = -25;
      note = "Failed challenge — forfeited turn tempo without invalidating opponent word.";
    } else if (mv.action === "pass") {
      quality = "inaccuracy";
      inaccuracyCount++;
      moveAcc = 55;
      evalDelta = -18;
      note = "Zero-point pass concedes momentum; exchanging poor tiles is usually stronger when bag permits.";
    } else if (mv.action === "exchange") {
      quality = "strong";
      moveAcc = 78;
      note = `Tactical tile exchange (${mv.exchangedCount ?? 1} tiles) to reset rack balance for higher-scoring turns.`;
    } else {
      quality = "blunder";
      blunderCount++;
      moveAcc = 40;
      note = `${mv.playerName} resigned the match.`;
    }

    if (!accTotals[mv.playerName]) accTotals[mv.playerName] = { sum: 0, count: 0 };
    accTotals[mv.playerName].sum += moveAcc;
    accTotals[mv.playerName].count += 1;

    steps.push({
      stepIndex: i,
      playerName: mv.playerName,
      playedNotation: mv.action === "play" ? `${mv.words.join("/")} (+${mv.points})` : mv.action.replace(/_/g, " ").toUpperCase(),
      quality,
      evalAfter,
      evalDelta,
      coachingNote: note,
    });
  }

  const playerAccuracy: Record<string, number> = {};
  for (const [name, stat] of Object.entries(accTotals)) {
    playerAccuracy[name] = stat.count > 0 ? Math.round(stat.sum / stat.count) : 100;
  }

  return { steps, playerAccuracy, blunderCount, inaccuracyCount, brilliantCount };
}

export function analyzeReplayPayload(payload: ReplayMatchPayload): ReplayAnalysisSummary {
  return payload.game === "checkers" ? analyzeCheckersReplay(payload) : analyzeScrabbleReplay(payload);
}

export const SAMPLE_IMPORT_PDN = `[Event "TRC Clan Classic 8x8"]
[Site "THE REMNANT CLAN (TRC)"]
[Date "2026.12.17"]
[Black "Adebayo K."]
[White "Kwame Mensah"]
[GameType "21"]
[Result "1-0"]

1. 21-17 10-14 2. 17x10 7x14 3. 22-18 11-15 1-0`;

export const SAMPLE_IMPORT_GCG = `#character-encoding UTF-8
#title TRC Lagos Wordsmith Open
#player1 Adebayo_K Adebayo K.
#player2 Chidinma_O Chidinma Okafor
>Adebayo_K: ??????? 8E QUARTZ +52 52
>Chidinma_O: ??????? J8 ZENITH +44 44
>Adebayo_K: ??????? 13J HEART +42 94`;
