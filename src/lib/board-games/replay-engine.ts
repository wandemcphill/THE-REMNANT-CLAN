import { createInitialCheckersBoard } from "@/lib/games/checkers/engine";
import { getCheckersRuleset } from "@/lib/games/checkers/rulesets";
import type {
  CheckersColor,
  CheckersMove,
  CheckersMoveRecord,
  CheckersPiece,
  CheckersRulesetId,
} from "@/lib/games/checkers/types";
import { createEmptyBoard } from "@/lib/games/scrabble/engine";
import type { ScrabbleBoardCell, ScrabbleMoveRecord } from "@/lib/games/scrabble/types";
import type { GameId, HistoryRow } from "./model";

export type ExportNotationFormat = "pdn_numeric" | "pgn_algebraic" | "scrabble_pgn" | "scrabble_gcg";

export interface ReplayPlayerSummary {
  id: string;
  name: string;
  role?: "dark" | "light";
  finalScore?: number;
}

export interface NormalizedCheckersMove {
  turn: number;
  playerColor: CheckersColor;
  playerName: string;
  from: { row: number; col: number };
  to: { row: number; col: number };
  path: Array<{ row: number; col: number }>;
  captured: Array<{ row: number; col: number }>;
  promoted: boolean;
  notation: string;
}

export interface NormalizedScrabbleMove {
  turn: number;
  playerName: string;
  action: "play" | "exchange" | "pass" | "challenge_success" | "challenge_failed" | "resign";
  words: string[];
  points: number;
  exchangedCount?: number;
  placements: Array<{
    row: number;
    col: number;
    letter: string;
    points: number;
    isBlank: boolean;
  }>;
}

export interface ReplayMatchPayload {
  matchId: string;
  game: GameId;
  ruleset: string;
  playedAt: string;
  players: ReplayPlayerSummary[];
  resultCode: "1-0" | "0-1" | "1/2-1/2" | "*";
  dictionaryVersion?: string;
  eventTitle?: string;
  rawMoves: Array<Record<string, unknown>>;
}

export interface CheckersReplayFrame {
  stepIndex: number;
  board: Array<Array<CheckersPiece | null>>;
  boardSize: 8 | 10;
  move: NormalizedCheckersMove | null;
  lastMove: CheckersMove | null;
  darkPieces: number;
  lightPieces: number;
  darkKings: number;
  lightKings: number;
  darkCaptures: number;
  lightCaptures: number;
}

export interface ScrabbleReplayFrame {
  stepIndex: number;
  board: ScrabbleBoardCell[][];
  move: NormalizedScrabbleMove | null;
  lastTurnPlacements: Array<{ row: number; col: number }>;
  scores: Record<string, number>;
}

const SCRABBLE_COLS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O"];

export function coordToPdnSquare(row: number, col: number, boardSize: number): number {
  const squaresPerRow = boardSize / 2;
  const colIndex = Math.floor(col / 2);
  return row * squaresPerRow + colIndex + 1;
}

export function coordToAlgebraic(row: number, col: number, boardSize: number): string {
  const file = String.fromCharCode("a".charCodeAt(0) + col);
  const rank = boardSize - row;
  return `${file}${rank}`;
}

function parseCoord(val: unknown): { row: number; col: number } | null {
  if (Array.isArray(val) && val.length >= 2) {
    const r = Number(val[0]);
    const c = Number(val[1]);
    if (Number.isFinite(r) && Number.isFinite(c)) return { row: r, col: c };
  }
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if (typeof obj.row === "number" && typeof obj.col === "number") {
      return { row: obj.row, col: obj.col };
    }
  }
  return null;
}

export function normalizeCheckersMoves(
  rawMoves: Array<Record<string, unknown>>,
  darkName: string,
  lightName: string,
  boardSize: number,
): NormalizedCheckersMove[] {
  const out: NormalizedCheckersMove[] = [];
  rawMoves.forEach((raw, idx) => {
    const from = parseCoord(raw.from);
    const to = parseCoord(raw.to);
    if (!from || !to) return;

    const colorRaw = raw.color ?? raw.playerColor ?? raw.player;
    const playerColor: CheckersColor = colorRaw === "light" ? "light" : "dark";
    const playerName =
      typeof raw.playerName === "string" && raw.playerName.trim()
        ? raw.playerName
        : playerColor === "dark"
          ? darkName
          : lightName;

    const rawCaptured = Array.isArray(raw.captured)
      ? raw.captured
      : Array.isArray(raw.capturedCoords)
        ? raw.capturedCoords
        : [];
    const captured: Array<{ row: number; col: number }> = [];
    for (const c of rawCaptured) {
      const parsed = parseCoord(c);
      if (parsed) captured.push(parsed);
    }

    const rawPath = Array.isArray(raw.path) ? raw.path : [];
    const path: Array<{ row: number; col: number }> = [];
    for (const step of rawPath) {
      const parsed = parseCoord(step);
      if (parsed) path.push(parsed);
    }
    if (path.length === 0) path.push(to);

    const promoted = Boolean(raw.promoted);
    const sep = captured.length > 0 ? "x" : "-";
    const notation =
      typeof raw.notation === "string" && raw.notation.trim()
        ? raw.notation
        : `${coordToAlgebraic(from.row, from.col, boardSize)}${sep}${coordToAlgebraic(to.row, to.col, boardSize)}`;

    out.push({
      turn: typeof raw.turnNumber === "number" ? raw.turnNumber : typeof raw.turn === "number" ? raw.turn : idx + 1,
      playerColor,
      playerName,
      from,
      to,
      path,
      captured,
      promoted,
      notation,
    });
  });
  return out;
}

export function normalizeScrabbleMoves(rawMoves: Array<Record<string, unknown>>): NormalizedScrabbleMove[] {
  return rawMoves.map((raw, idx) => {
    let actionRaw = typeof raw.action === "string" ? raw.action : "play";
    if (actionRaw === "challenge_upheld") actionRaw = "challenge_success";
    const validActions = new Set(["play", "exchange", "pass", "challenge_success", "challenge_failed", "resign"]);
    const action = (validActions.has(actionRaw) ? actionRaw : "play") as NormalizedScrabbleMove["action"];

    const wordsRaw = Array.isArray(raw.words) ? raw.words : Array.isArray(raw.wordsFormed) ? raw.wordsFormed : [];
    const words = wordsRaw.map((w) => String(w).toUpperCase());

    const placementsRaw = Array.isArray(raw.placements) ? raw.placements : [];
    const placements = placementsRaw
      .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
      .map((p) => {
        // Support both flat {row, col, letter, points, isBlank} and engine PlacedTile {row, col, tile: {...}}
        const nested = (p.tile && typeof p.tile === "object" ? (p.tile as Record<string, unknown>) : null) ?? p;
        const rawLetter = String(nested.assignedLetter ?? nested.letter ?? p.letter ?? "?");
        const isBlank = Boolean(nested.isBlank ?? p.isBlank);
        return {
          row: Number(p.row ?? 0),
          col: Number(p.col ?? 0),
          letter: rawLetter === "BLANK" ? "?" : rawLetter.toUpperCase(),
          points: Number(nested.points ?? p.points ?? 0),
          isBlank,
        };
      });

    return {
      turn: typeof raw.turnNumber === "number" ? raw.turnNumber : typeof raw.turn === "number" ? raw.turn : idx + 1,
      playerName: String(raw.playerName ?? raw.player ?? `Player ${(idx % 2) + 1}`),
      action,
      words,
      points: Number(raw.pointsAwarded ?? raw.points ?? 0),
      exchangedCount: typeof raw.exchangedCount === "number" ? raw.exchangedCount : undefined,
      placements,
    };
  });
}

function cloneCheckersBoard(board: Array<Array<CheckersPiece | null>>): Array<Array<CheckersPiece | null>> {
  return board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}

function countCheckersStats(board: Array<Array<CheckersPiece | null>>) {
  let darkPieces = 0;
  let lightPieces = 0;
  let darkKings = 0;
  let lightKings = 0;
  for (const row of board) {
    for (const piece of row) {
      if (!piece) continue;
      if (piece.color === "dark") {
        darkPieces += 1;
        if (piece.isKing) darkKings += 1;
      } else {
        lightPieces += 1;
        if (piece.isKing) lightKings += 1;
      }
    }
  }
  return { darkPieces, lightPieces, darkKings, lightKings };
}

export function buildCheckersReplayFrames(payload: ReplayMatchPayload): CheckersReplayFrame[] {
  const rulesetId: CheckersRulesetId = payload.ruleset === "international_draughts" ? "international_draughts" : "english_american";
  const rulesetConfig = getCheckersRuleset(rulesetId);
  const boardSize: 8 | 10 = rulesetConfig.boardSize;
  const darkName = payload.players.find((p) => p.role === "dark")?.name ?? payload.players[0]?.name ?? "Obsidian";
  const lightName = payload.players.find((p) => p.role === "light")?.name ?? payload.players[1]?.name ?? "Ivory";

  let currentBoard = createInitialCheckersBoard(rulesetConfig);
  let darkCaptures = 0;
  let lightCaptures = 0;

  const initCounts = countCheckersStats(currentBoard);
  const frames: CheckersReplayFrame[] = [
    {
      stepIndex: 0,
      board: cloneCheckersBoard(currentBoard),
      boardSize,
      move: null,
      lastMove: null,
      ...initCounts,
      darkCaptures: 0,
      lightCaptures: 0,
    },
  ];

  const moves = normalizeCheckersMoves(payload.rawMoves, darkName, lightName, boardSize);
  moves.forEach((mv, idx) => {
    const nextBoard = cloneCheckersBoard(currentBoard);
    if (
      mv.from.row >= 0 &&
      mv.from.row < boardSize &&
      mv.from.col >= 0 &&
      mv.from.col < boardSize &&
      mv.to.row >= 0 &&
      mv.to.row < boardSize &&
      mv.to.col >= 0 &&
      mv.to.col < boardSize
    ) {
      const movingPiece: CheckersPiece = nextBoard[mv.from.row][mv.from.col] ?? {
        id: `reconstructed_${mv.playerColor}_${idx}`,
        color: mv.playerColor,
        isKing: false,
      };
      nextBoard[mv.from.row][mv.from.col] = null;

      for (const cap of mv.captured) {
        if (cap.row >= 0 && cap.row < boardSize && cap.col >= 0 && cap.col < boardSize) {
          nextBoard[cap.row][cap.col] = null;
        }
      }
      if (mv.playerColor === "dark") darkCaptures += mv.captured.length;
      else lightCaptures += mv.captured.length;

      const reachedKingRow =
        (movingPiece.color === "dark" && mv.to.row === 0) || (movingPiece.color === "light" && mv.to.row === boardSize - 1);

      nextBoard[mv.to.row][mv.to.col] = {
        ...movingPiece,
        isKing: movingPiece.isKing || mv.promoted || reachedKingRow,
      };
    }

    currentBoard = nextBoard;
    const counts = countCheckersStats(currentBoard);
    frames.push({
      stepIndex: idx + 1,
      board: cloneCheckersBoard(currentBoard),
      boardSize,
      move: mv,
      lastMove: {
        from: mv.from,
        to: mv.to,
        path: mv.path,
        captured: mv.captured,
        promotes: mv.promoted,
        notation: mv.notation,
      },
      ...counts,
      darkCaptures,
      lightCaptures,
    });
  });

  return frames;
}

function cloneScrabbleBoard(board: ScrabbleBoardCell[][]): ScrabbleBoardCell[][] {
  return board.map((row) =>
    row.map((cell) => ({
      ...cell,
      tile: cell.tile ? { ...cell.tile } : null,
    })),
  );
}

export function buildScrabbleReplayFrames(payload: ReplayMatchPayload): ScrabbleReplayFrame[] {
  let currentBoard = createEmptyBoard();
  const runningScores: Record<string, number> = {};
  for (const p of payload.players) {
    runningScores[p.name] = 0;
  }

  const frames: ScrabbleReplayFrame[] = [
    {
      stepIndex: 0,
      board: cloneScrabbleBoard(currentBoard),
      move: null,
      lastTurnPlacements: [],
      scores: { ...runningScores },
    },
  ];

  const moves = normalizeScrabbleMoves(payload.rawMoves);
  moves.forEach((mv, idx) => {
    const nextBoard = cloneScrabbleBoard(currentBoard);
    const placedCoords: Array<{ row: number; col: number }> = [];

    if (mv.action === "play") {
      for (const p of mv.placements) {
        if (p.row >= 0 && p.row < 15 && p.col >= 0 && p.col < 15) {
          nextBoard[p.row][p.col].tile = {
            id: `replay_t_${idx}_${p.row}_${p.col}`,
            letter: p.isBlank ? "BLANK" : p.letter,
            points: p.isBlank ? 0 : p.points,
            isBlank: p.isBlank,
            assignedLetter: p.isBlank ? p.letter : undefined,
          };
          placedCoords.push({ row: p.row, col: p.col });
        }
      }
      runningScores[mv.playerName] = (runningScores[mv.playerName] ?? 0) + mv.points;
    } else if (mv.action === "challenge_success") {
      const prevMove = idx > 0 ? moves[idx - 1] : null;
      if (prevMove && prevMove.action === "play") {
        for (const p of prevMove.placements) {
          if (p.row >= 0 && p.row < 15 && p.col >= 0 && p.col < 15) {
            nextBoard[p.row][p.col].tile = null;
          }
        }
        runningScores[prevMove.playerName] = Math.max(0, (runningScores[prevMove.playerName] ?? 0) - prevMove.points);
      }
    }

    currentBoard = nextBoard;
    frames.push({
      stepIndex: idx + 1,
      board: cloneScrabbleBoard(currentBoard),
      move: mv,
      lastTurnPlacements: placedCoords,
      scores: { ...runningScores },
    });
  });

  return frames;
}

function formatPgnDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "????.??.??";
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

function escapePgnHeaderValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ").trim();
}

export function formatScrabbleCoordinate(placements: NormalizedScrabbleMove["placements"]): string {
  if (placements.length === 0) return "--";
  const sorted = [...placements].sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));
  const first = sorted[0];
  const isVertical = placements.length > 1 && placements.every((p) => p.col === first.col);
  const colLetter = SCRABBLE_COLS[first.col] ?? "A";
  const rowNum = first.row + 1;
  return isVertical ? `${colLetter}${rowNum}` : `${rowNum}${colLetter}`;
}

export function exportMatchNotation(
  payload: ReplayMatchPayload,
  format: ExportNotationFormat,
): { filename: string; mimeType: string; content: string; formatLabel: string } {
  const safeId = payload.matchId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const pgnDate = formatPgnDate(payload.playedAt);

  if (payload.game === "checkers") {
    const isIntl = payload.ruleset === "international_draughts";
    const boardSize = isIntl ? 10 : 8;
    const darkPlayer = payload.players.find((p) => p.role === "dark")?.name ?? payload.players[0]?.name ?? "Obsidian";
    const lightPlayer = payload.players.find((p) => p.role === "light")?.name ?? payload.players[1]?.name ?? "Ivory";
    const moves = normalizeCheckersMoves(payload.rawMoves, darkPlayer, lightPlayer, boardSize);
    const useNumericPdn = format === "pdn_numeric";

    const headers = [
      `[Event "${escapePgnHeaderValue(payload.eventTitle ?? "TRC Checkers / Draughts Match")}"]`,
      `[Site "THE REMNANT CLAN (TRC)"]`,
      `[Date "${pgnDate}"]`,
      `[Round "1"]`,
      `[Black "${escapePgnHeaderValue(darkPlayer)}"]`,
      `[White "${escapePgnHeaderValue(lightPlayer)}"]`,
      `[GameType "${isIntl ? "20" : "21"}"]`,
      `[Ruleset "${escapePgnHeaderValue(payload.ruleset)}"]`,
      `[Result "${payload.resultCode}"]`,
    ];

    const tokens: string[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      const moveNum = Math.floor(i / 2) + 1;
      const m1 = moves[i];
      const m2 = moves[i + 1];

      const fmt = (mv: NormalizedCheckersMove) => {
        const sep = mv.captured.length > 0 ? "x" : "-";
        if (useNumericPdn) {
          const fromNum = coordToPdnSquare(mv.from.row, mv.from.col, boardSize);
          const toNum = coordToPdnSquare(mv.to.row, mv.to.col, boardSize);
          return `${fromNum}${sep}${toNum}`;
        }
        return mv.notation;
      };

      const pair = m2 ? `${moveNum}. ${fmt(m1)} ${fmt(m2)}` : `${moveNum}. ${fmt(m1)}`;
      tokens.push(pair);
    }

    const moveText = tokens.length > 0 ? `${tokens.join(" ")} ${payload.resultCode}` : payload.resultCode;
    return {
      filename: `trc-checkers-${safeId}.${useNumericPdn ? "pdn" : "pgn"}`,
      mimeType: "text/plain;charset=utf-8",
      content: `${headers.join("\n")}\n\n${moveText}\n`,
      formatLabel: useNumericPdn ? "Standard PDN / PGN (Numeric)" : "Algebraic PGN",
    };
  }

  const moves = normalizeScrabbleMoves(payload.rawMoves);
  const p1 = payload.players[0]?.name ?? "Player 1";
  const p2 = payload.players[1]?.name ?? "Player 2";

  if (format === "scrabble_gcg") {
    const slug = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "") || "Player";
    const lines: string[] = [
      "#character-encoding UTF-8",
      `#title ${payload.eventTitle ?? "TRC Scrabble Match"} (${pgnDate})`,
      ...payload.players.map((p, i) => `#player${i + 1} ${slug(p.name)} ${p.name}`),
      `#note Ruleset: ${payload.ruleset} | Dictionary: ${payload.dictionaryVersion ?? "TRC-EN-2026.1"}`,
      "#note Private letter racks are redacted as ??????? per TRC competitive privacy rules",
    ];

    const cumScores: Record<string, number> = {};
    for (const mv of moves) {
      const pSlug = slug(mv.playerName);
      if (mv.action === "play") {
        cumScores[mv.playerName] = (cumScores[mv.playerName] ?? 0) + mv.points;
        const coord = formatScrabbleCoordinate(mv.placements);
        const primaryWord = mv.words[0] ?? mv.placements.map((p) => p.letter).join("");
        lines.push(`>${pSlug}: ??????? ${coord} ${primaryWord} +${mv.points} ${cumScores[mv.playerName]}`);
      } else if (mv.action === "exchange") {
        lines.push(`>${pSlug}: ??????? -${mv.exchangedCount ?? 1} +0 ${cumScores[mv.playerName] ?? 0}`);
      } else if (mv.action === "pass") {
        lines.push(`>${pSlug}: ??????? - +0 ${cumScores[mv.playerName] ?? 0}`);
      } else if (mv.action === "challenge_success") {
        lines.push(`>${pSlug}: ??????? -- (challenge upheld) +0 ${cumScores[mv.playerName] ?? 0}`);
      } else if (mv.action === "resign") {
        lines.push(`#note ${mv.playerName} resigned`);
      }
    }

    return {
      filename: `trc-scrabble-${safeId}.gcg`,
      mimeType: "text/plain;charset=utf-8",
      content: `${lines.join("\n")}\n`,
      formatLabel: "Standard Scrabble GCG",
    };
  }

  const scoreSummary = payload.players.map((p) => p.finalScore ?? 0).join("-");
  const headers = [
    `[Event "${escapePgnHeaderValue(payload.eventTitle ?? "TRC Scrabble Match")}"]`,
    `[Site "THE REMNANT CLAN (TRC)"]`,
    `[Date "${pgnDate}"]`,
    `[Player1 "${escapePgnHeaderValue(p1)}"]`,
    `[Player2 "${escapePgnHeaderValue(p2)}"]`,
    `[Ruleset "${escapePgnHeaderValue(payload.ruleset)}"]`,
    `[Dictionary "${escapePgnHeaderValue(payload.dictionaryVersion ?? "TRC-EN-2026.1")}"]`,
    `[Score "${scoreSummary}"]`,
    `[Result "${payload.resultCode}"]`,
  ];

  const cumScores: Record<string, number> = {};
  const moveLines: string[] = [];
  moves.forEach((mv, idx) => {
    const turnNum = Math.floor(idx / Math.max(1, payload.players.length)) + 1;
    if (mv.action === "play") {
      cumScores[mv.playerName] = (cumScores[mv.playerName] ?? 0) + mv.points;
      const coord = formatScrabbleCoordinate(mv.placements);
      const wordList = mv.words.length > 0 ? mv.words.join("/") : mv.placements.map((p) => p.letter).join("");
      moveLines.push(`${turnNum}. ${mv.playerName}: ${coord} ${wordList} +${mv.points} {Total ${cumScores[mv.playerName]}}`);
    } else if (mv.action === "exchange") {
      moveLines.push(`${turnNum}. ${mv.playerName}: EXCH(${mv.exchangedCount ?? 1}) +0`);
    } else if (mv.action === "pass") {
      moveLines.push(`${turnNum}. ${mv.playerName}: PASS +0`);
    } else if (mv.action === "challenge_success") {
      moveLines.push(`${turnNum}. ${mv.playerName}: CHALLENGE_UPHELD`);
    } else if (mv.action === "challenge_failed") {
      moveLines.push(`${turnNum}. ${mv.playerName}: CHALLENGE_FAILED`);
    } else if (mv.action === "resign") {
      moveLines.push(`${turnNum}. ${mv.playerName}: RESIGN`);
    }
  });

  return {
    filename: `trc-scrabble-${safeId}.pgn`,
    mimeType: "text/plain;charset=utf-8",
    content: `${headers.join("\n")}\n\n${moveLines.join("\n")}\n${payload.resultCode}\n`,
    formatLabel: "Standard Scrabble PGN",
  };
}

export function historyRowToReplayPayload(row: HistoryRow, currentUserName: string): ReplayMatchPayload {
  const opp = row.opponents[0];
  const oppName = opp?.displayName ?? "Opponent";
  const resultCode: ReplayMatchPayload["resultCode"] =
    row.result === "win" ? "1-0" : row.result === "loss" ? "0-1" : "1/2-1/2";
  const playedAt = new Date(row.finishedAt).toISOString();

  if (row.game === "checkers") {
    return {
      matchId: row.matchId,
      game: "checkers",
      ruleset: row.ruleset,
      playedAt,
      eventTitle: `TRC Checkers (${row.ruleset.replace(/_/g, " ")})`,
      players: [
        { id: row.userId, name: currentUserName, role: "dark", finalScore: row.score },
        { id: opp?.userId ?? "opp", name: oppName, role: "light", finalScore: opp?.score ?? 0 },
      ],
      resultCode,
      rawMoves: row.replayMoves,
    };
  }

  return {
    matchId: row.matchId,
    game: "scrabble",
    ruleset: row.ruleset,
    playedAt,
    eventTitle: `TRC Scrabble (${row.ruleset.replace(/_/g, " ")})`,
    players: [
      { id: row.userId, name: currentUserName, finalScore: row.score },
      ...row.opponents.map((o) => ({
        id: o.userId,
        name: o.displayName,
        finalScore: o.score,
      })),
    ],
    resultCode,
    rawMoves: row.replayMoves,
  };
}

export function liveCheckersToReplayPayload(params: {
  matchId: string;
  ruleset: string;
  eventTitle: string;
  darkName: string;
  lightName: string;
  winnerColor?: CheckersColor | null;
  isDraw?: boolean;
  status: "active" | "completed";
  history: CheckersMoveRecord[];
}): ReplayMatchPayload {
  const resultCode: ReplayMatchPayload["resultCode"] =
    params.status !== "completed" ? "*" : params.isDraw ? "1/2-1/2" : params.winnerColor === "dark" ? "1-0" : "0-1";

  return {
    matchId: params.matchId,
    game: "checkers",
    ruleset: params.ruleset,
    playedAt: new Date().toISOString(),
    eventTitle: params.eventTitle,
    players: [
      { id: "dark", name: params.darkName, role: "dark" },
      { id: "light", name: params.lightName, role: "light" },
    ],
    resultCode,
    rawMoves: params.history.map((h) => ({ ...h })),
  };
}

export function liveScrabbleToReplayPayload(params: {
  matchId: string;
  ruleset: string;
  dictionaryVersion: string;
  eventTitle: string;
  players: Array<{ id: string; displayName: string; score: number }>;
  winnerIds: string[];
  isDraw: boolean;
  status: "active" | "completed";
  history: ScrabbleMoveRecord[];
}): ReplayMatchPayload {
  let resultCode: ReplayMatchPayload["resultCode"] = "*";
  if (params.status === "completed") {
    if (params.isDraw) resultCode = "1/2-1/2";
    else if (params.players[0] && params.winnerIds.includes(params.players[0].id)) resultCode = "1-0";
    else resultCode = "0-1";
  }

  return {
    matchId: params.matchId,
    game: "scrabble",
    ruleset: params.ruleset,
    dictionaryVersion: params.dictionaryVersion,
    playedAt: new Date().toISOString(),
    eventTitle: params.eventTitle,
    players: params.players.map((p) => ({
      id: p.id,
      name: p.displayName,
      finalScore: p.score,
    })),
    resultCode,
    rawMoves: params.history.map((h) => ({ ...h })),
  };
}

export function downloadTextFile(filename: string, content: string, mimeType = "text/plain;charset=utf-8"): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
