import { getCheckersRuleset } from './rulesets';
import type {
  BoardCoord,
  CheckersColor,
  CheckersGameState,
  CheckersMove,
  CheckersPiece,
  CheckersPlayerState,
  CheckersRulesetConfig,
  CheckersRulesetId,
} from './types';

export function isDarkSquare(row: number, col: number): boolean {
  return (row + col) % 2 === 1;
}

export function formatCoordNotation(coord: BoardCoord, boardSize: number): string {
  const file = String.fromCharCode(97 + coord.col); // a-h or a-j
  const rank = boardSize - coord.row;
  return `${file}${rank}`;
}

export function formatMoveNotation(
  from: BoardCoord,
  path: BoardCoord[],
  isCapture: boolean,
  boardSize: number
): string {
  const sep = isCapture ? 'x' : '-';
  const stops = [from, ...path].map((c) => formatCoordNotation(c, boardSize));
  return stops.join(sep);
}

export function createInitialCheckersBoard(config: CheckersRulesetConfig): Array<Array<CheckersPiece | null>> {
  const size = config.boardSize;
  const rowsPerSide = size === 8 ? 3 : 4;
  const board: Array<Array<CheckersPiece | null>> = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => null)
  );

  let lightId = 1;
  let darkId = 1;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isDarkSquare(r, c)) continue;
      if (r < rowsPerSide) {
        board[r][c] = { id: `L${lightId++}`, color: 'light', isKing: false };
      } else if (r >= size - rowsPerSide) {
        board[r][c] = { id: `D${darkId++}`, color: 'dark', isKing: false };
      }
    }
  }
  return board;
}

export function serializeBoardPosition(
  board: Array<Array<CheckersPiece | null>>,
  currentTurn: CheckersColor
): string {
  let out = currentTurn === 'dark' ? 'D:' : 'L:';
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (!p) continue;
      const code = p.color === 'dark' ? (p.isKing ? 'D' : 'd') : p.isKing ? 'L' : 'l';
      out += `${r},${c}${code};`;
    }
  }
  return out;
}

export function createCheckersGame(params: {
  matchId: string;
  rulesetId: CheckersRulesetId;
  turnTimerSeconds?: number;
  allowUndo?: boolean;
  darkPlayer: {
    id: string;
    displayName: string;
    avatarInitials: string;
    avatarColor: string;
    rating: number;
    isBot?: boolean;
    botDifficulty?: 'beginner' | 'intermediate' | 'expert';
  };
  lightPlayer: {
    id: string;
    displayName: string;
    avatarInitials: string;
    avatarColor: string;
    rating: number;
    isBot?: boolean;
    botDifficulty?: 'beginner' | 'intermediate' | 'expert';
  };
}): CheckersGameState {
  const config = getCheckersRuleset(params.rulesetId);
  const board = createInitialCheckersBoard(config);
  const initialClock = (params.turnTimerSeconds ?? 60) * 10;

  const dark: CheckersPlayerState = {
    ...params.darkPlayer,
    color: 'dark',
    piecesRemaining: config.piecesPerPlayer,
    kingsCount: 0,
    capturesMade: 0,
    kingsCreated: 0,
    connected: true,
    timeRemainingSeconds: initialClock,
  };

  const light: CheckersPlayerState = {
    ...params.lightPlayer,
    color: 'light',
    piecesRemaining: config.piecesPerPlayer,
    kingsCount: 0,
    capturesMade: 0,
    kingsCreated: 0,
    connected: true,
    timeRemainingSeconds: initialClock,
  };

  const initPos = serializeBoardPosition(board, 'dark');

  return {
    matchId: params.matchId,
    rulesetId: config.id,
    boardSize: config.boardSize,
    board,
    players: [dark, light],
    currentTurn: 'dark',
    turnNumber: 1,
    quietMovesCount: 0,
    positionCounts: { [initPos]: 1 },
    status: 'active',
    winnerColor: null,
    winnerId: null,
    isDraw: false,
    drawOfferedBy: null,
    allowUndo: Boolean(params.allowUndo),
    history: [],
    lastMove: null,
  };
}

function inBounds(r: number, c: number, size: number): boolean {
  return r >= 0 && r < size && c >= 0 && c < size;
}

function isKingRow(row: number, color: CheckersColor, size: number): boolean {
  return color === 'dark' ? row === 0 : row === size - 1;
}

function forwardDir(color: CheckersColor): number {
  return color === 'dark' ? -1 : 1;
}

const ALL_DIAG: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/**
 * Recursive capture sequence explorer for a single piece.
 * Strictly respects English/American vs International Draughts rules!
 */
function findCaptureSequences(
  board: Array<Array<CheckersPiece | null>>,
  origin: BoardCoord,
  current: BoardCoord,
  piece: CheckersPiece,
  config: CheckersRulesetConfig,
  alreadyCaptured: BoardCoord[],
  pathSoFar: BoardCoord[]
): CheckersMove[] {
  const size = config.boardSize;
  const results: CheckersMove[] = [];
  const capturedSet = new Set(alreadyCaptured.map((c) => `${c.row},${c.col}`));

  const isEffectiveEmpty = (r: number, c: number): boolean => {
    if (r === origin.row && c === origin.col) return true; // Piece lifted from origin
    return board[r][c] === null;
  };

  if (piece.isKing && config.flyingKings) {
    // International Draughts flying king: slide along any diagonal until hitting a single opponent piece,
    // then land on any unobstructed square beyond it!
    for (const [dr, dc] of ALL_DIAG) {
      let r = current.row + dr;
      let c = current.col + dc;
      let enemyCoord: BoardCoord | null = null;

      while (inBounds(r, c, size)) {
        const key = `${r},${c}`;
        const cell = isEffectiveEmpty(r, c) ? null : board[r][c];

        if (!enemyCoord) {
          if (cell === null) {
            r += dr;
            c += dc;
            continue;
          }
          if (cell.color === piece.color || capturedSet.has(key)) {
            break; // Blocked by own piece or already-captured piece
          }
          enemyCoord = { row: r, col: c };
          r += dr;
          c += dc;
        } else {
          // After finding an opponent piece, every consecutive empty square is a candidate landing
          if (cell !== null) break;
          const nextCaptured = [...alreadyCaptured, enemyCoord];
          const nextPath = [...pathSoFar, { row: r, col: c }];
          const continuations = findCaptureSequences(
            board,
            origin,
            { row: r, col: c },
            piece,
            config,
            nextCaptured,
            nextPath
          );
          if (continuations.length > 0) {
            results.push(...continuations);
          } else {
            results.push({
              from: origin,
              to: { row: r, col: c },
              path: nextPath,
              captured: nextCaptured,
              promotes: false,
              notation: formatMoveNotation(origin, nextPath, true, size),
            });
          }
          r += dr;
          c += dc;
        }
      }
    }
  } else {
    // 1-step jump: English/American (men & 1-step kings) OR International Draughts men
    const dirs: ReadonlyArray<[number, number]> =
      piece.isKing || config.menCaptureBackward
        ? ALL_DIAG
        : [
            [forwardDir(piece.color), -1],
            [forwardDir(piece.color), 1],
          ];

    for (const [dr, dc] of dirs) {
      const midR = current.row + dr;
      const midC = current.col + dc;
      const landR = current.row + dr * 2;
      const landC = current.col + dc * 2;

      if (!inBounds(landR, landC, size)) continue;
      const midKey = `${midR},${midC}`;
      if (capturedSet.has(midKey)) continue;

      const midPiece = isEffectiveEmpty(midR, midC) ? null : board[midR][midC];
      if (!midPiece || midPiece.color === piece.color) continue;
      if (!isEffectiveEmpty(landR, landC)) continue;

      const nextCaptured = [...alreadyCaptured, { row: midR, col: midC }];
      const nextPath = [...pathSoFar, { row: landR, col: landC }];
      const landedOnKingRow = !piece.isKing && isKingRow(landR, piece.color, size);

      // English/American: reaching king row immediately promotes and stops the multi-jump sequence!
      if (landedOnKingRow && !config.promoteOnlyOnStop) {
        results.push({
          from: origin,
          to: { row: landR, col: landC },
          path: nextPath,
          captured: nextCaptured,
          promotes: true,
          notation: formatMoveNotation(origin, nextPath, true, size),
        });
        continue;
      }

      // Continue multi-jump exploration
      const continuations = findCaptureSequences(
        board,
        origin,
        { row: landR, col: landC },
        piece,
        config,
        nextCaptured,
        nextPath
      );

      if (continuations.length > 0) {
        results.push(...continuations);
      } else {
        results.push({
          from: origin,
          to: { row: landR, col: landC },
          path: nextPath,
          captured: nextCaptured,
          promotes: landedOnKingRow,
          notation: formatMoveNotation(origin, nextPath, true, size),
        });
      }
    }
  }

  return results;
}

/**
 * Generate ALL strictly legal moves for `color` under `rulesetId`.
 * - Enforces mandatory captures when any capture exists.
 * - Enforces mandatory maximum-capture law in International Draughts.
 */
/**
 * Deterministic timeout fallback. This deliberately selects the first legal
 * move in engine order; it performs no search, scoring, look-ahead or AI
 * evaluation, so running out of time does not grant players a strong helper.
 */
export function getBasicAutomaticCheckersMove(state: Pick<CheckersGameState, "board" | "currentTurn" | "rulesetId" | "status">): CheckersMove | null {
  if (state.status !== "active") return null;
  return getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId)[0] ?? null;
}

export function getLegalCheckersMoves(
  board: Array<Array<CheckersPiece | null>>,
  color: CheckersColor,
  rulesetId: CheckersRulesetId
): CheckersMove[] {
  const config = getCheckersRuleset(rulesetId);
  const size = config.boardSize;

  const captureMoves: CheckersMove[] = [];
  const quietMoves: CheckersMove[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;

      const captures = findCaptureSequences(board, { row: r, col: c }, { row: r, col: c }, piece, config, [], []);
      if (captures.length > 0) {
        captureMoves.push(...captures);
      }
    }
  }

  if (captureMoves.length > 0 && config.mandatoryCapture) {
    if (config.mandatoryMaxCapture) {
      const maxLen = Math.max(...captureMoves.map((m) => m.captured.length));
      return captureMoves.filter((m) => m.captured.length === maxLen);
    }
    return captureMoves;
  }

  // Generate non-capture quiet moves
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== color) continue;

      if (piece.isKing && config.flyingKings) {
        for (const [dr, dc] of ALL_DIAG) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc, size) && board[nr][nc] === null) {
            const path = [{ row: nr, col: nc }];
            quietMoves.push({
              from: { row: r, col: c },
              to: { row: nr, col: nc },
              path,
              captured: [],
              promotes: false,
              notation: formatMoveNotation({ row: r, col: c }, path, false, size),
            });
            nr += dr;
            nc += dc;
          }
        }
      } else {
        const dirs: ReadonlyArray<[number, number]> = piece.isKing
          ? ALL_DIAG
          : [
              [forwardDir(piece.color), -1],
              [forwardDir(piece.color), 1],
            ];

        for (const [dr, dc] of dirs) {
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc, size) && board[nr][nc] === null) {
            const path = [{ row: nr, col: nc }];
            quietMoves.push({
              from: { row: r, col: c },
              to: { row: nr, col: nc },
              path,
              captured: [],
              promotes: !piece.isKing && isKingRow(nr, piece.color, size),
              notation: formatMoveNotation({ row: r, col: c }, path, false, size),
            });
          }
        }
      }
    }
  }

  return captureMoves.length > 0 ? [...captureMoves, ...quietMoves] : quietMoves;
}

export function cloneCheckersBoard(
  board: Array<Array<CheckersPiece | null>>
): Array<Array<CheckersPiece | null>> {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

/**
 * Apply a validated CheckersMove to a board (pure helper used by engine & minimax AI).
 */
export function applyMoveToBoard(
  board: Array<Array<CheckersPiece | null>>,
  move: CheckersMove
): Array<Array<CheckersPiece | null>> {
  const next = cloneCheckersBoard(board);
  const moving = next[move.from.row][move.from.col];
  if (!moving) return next;

  next[move.from.row][move.from.col] = null;
  for (const cap of move.captured) {
    next[cap.row][cap.col] = null;
  }

  next[move.to.row][move.to.col] = {
    ...moving,
    isKing: moving.isKing || move.promotes,
  };
  return next;
}

function countPieces(board: Array<Array<CheckersPiece | null>>, color: CheckersColor): { total: number; kings: number } {
  let total = 0;
  let kings = 0;
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      const p = board[r][c];
      if (p && p.color === color) {
        total++;
        if (p.isKing) kings++;
      }
    }
  }
  return { total, kings };
}

/**
 * Authoritative move execution: rejects any illegal or out-of-turn move, updates stats,
 * checks victory (no opponent pieces or no legal moves) and draws (40-move / threefold repetition).
 */
export function applyCheckersMove(
  state: CheckersGameState,
  playerId: string,
  requestedMove: { from: BoardCoord; to: BoardCoord; path?: BoardCoord[] }
): { ok: true; state: CheckersGameState; move: CheckersMove } | { ok: false; error: string } {
  if (state.status !== 'active') {
    return { ok: false, error: 'Match has already completed.' };
  }

  const activePlayer = state.players.find((p) => p.color === state.currentTurn)!;
  if (activePlayer.id !== playerId) {
    return { ok: false, error: 'It is not your turn.' };
  }

  const legalMoves = getLegalCheckersMoves(state.board, state.currentTurn, state.rulesetId);

  // Match exact move (including path disambiguation if two multi-jumps share from & to)
  const matched = legalMoves.find((m) => {
    if (
      m.from.row !== requestedMove.from.row ||
      m.from.col !== requestedMove.from.col ||
      m.to.row !== requestedMove.to.row ||
      m.to.col !== requestedMove.to.col
    ) {
      return false;
    }
    if (requestedMove.path && requestedMove.path.length > 0) {
      if (m.path.length !== requestedMove.path.length) return false;
      return m.path.every((pt, i) => pt.row === requestedMove.path![i].row && pt.col === requestedMove.path![i].col);
    }
    return true;
  });

  if (!matched) {
    const hasMandatory = legalMoves.some((m) => m.captured.length > 0);
    return {
      ok: false,
      error: hasMandatory
        ? 'Illegal move: a mandatory capture must be completed.'
        : 'Illegal move for the active ruleset.',
    };
  }

  const movingPiece = state.board[matched.from.row][matched.from.col]!;
  const nextBoard = applyMoveToBoard(state.board, matched);
  const nextTurn: CheckersColor = state.currentTurn === 'dark' ? 'light' : 'dark';

  const darkCounts = countPieces(nextBoard, 'dark');
  const lightCounts = countPieces(nextBoard, 'light');

  const players: [CheckersPlayerState, CheckersPlayerState] = [
    {
      ...state.players[0],
      piecesRemaining: darkCounts.total,
      kingsCount: darkCounts.kings,
      capturesMade:
        state.players[0].capturesMade + (state.currentTurn === 'dark' ? matched.captured.length : 0),
      kingsCreated:
        state.players[0].kingsCreated + (state.currentTurn === 'dark' && matched.promotes ? 1 : 0),
    },
    {
      ...state.players[1],
      piecesRemaining: lightCounts.total,
      kingsCount: lightCounts.kings,
      capturesMade:
        state.players[1].capturesMade + (state.currentTurn === 'light' ? matched.captured.length : 0),
      kingsCreated:
        state.players[1].kingsCreated + (state.currentTurn === 'light' && matched.promotes ? 1 : 0),
    },
  ];

  const isQuiet = matched.captured.length === 0 && movingPiece.isKing;
  const quietMovesCount = isQuiet ? state.quietMovesCount + 1 : 0;

  const posKey = serializeBoardPosition(nextBoard, nextTurn);
  const nextCounts = { ...state.positionCounts, [posKey]: (state.positionCounts[posKey] ?? 0) + 1 };

  const nextState: CheckersGameState = {
    ...state,
    board: nextBoard,
    players,
    currentTurn: nextTurn,
    turnNumber: state.turnNumber + 1,
    quietMovesCount,
    positionCounts: nextCounts,
    drawOfferedBy: null,
    lastMove: matched,
    history: [
      ...state.history,
      {
        turnNumber: state.turnNumber,
        color: state.currentTurn,
        playerId: activePlayer.id,
        playerName: activePlayer.displayName,
        from: matched.from,
        to: matched.to,
        path: matched.path,
        captured: matched.captured,
        promoted: matched.promotes,
        notation: matched.notation,
        timestamp: new Date().toISOString(),
      },
    ],
  };

  // Victory detection: opponent has 0 pieces or 0 legal moves
  const oppLegalMoves = getLegalCheckersMoves(nextBoard, nextTurn, state.rulesetId);
  const oppCount = nextTurn === 'dark' ? darkCounts.total : lightCounts.total;

  if (oppCount === 0 || oppLegalMoves.length === 0) {
    nextState.status = 'completed';
    nextState.winnerColor = state.currentTurn;
    nextState.winnerId = activePlayer.id;
    nextState.isDraw = false;
    nextState.endReason =
      oppCount === 0
        ? `${activePlayer.displayName} captured all opposing pieces.`
        : `${activePlayer.displayName} immobilized the opponent.`;
  } else if (nextCounts[posKey] >= 3) {
    nextState.status = 'completed';
    nextState.winnerColor = null;
    nextState.winnerId = null;
    nextState.isDraw = true;
    nextState.endReason = 'Draw by threefold position repetition.';
  } else if (quietMovesCount >= 40) {
    nextState.status = 'completed';
    nextState.winnerColor = null;
    nextState.winnerId = null;
    nextState.isDraw = true;
    nextState.endReason = 'Draw by 40-move quiet-play rule.';
  }

  return { ok: true, state: nextState, move: matched };
}

export function applyCheckersResign(
  state: CheckersGameState,
  playerId: string
): { ok: true; state: CheckersGameState } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match already completed.' };
  const resigning = state.players.find((p) => p.id === playerId);
  if (!resigning) return { ok: false, error: 'Player is not part of this match.' };
  const winner = state.players.find((p) => p.id !== playerId)!;

  return {
    ok: true,
    state: {
      ...state,
      status: 'completed',
      winnerColor: winner.color,
      winnerId: winner.id,
      isDraw: false,
      drawOfferedBy: null,
      endReason: `${resigning.displayName} resigned.`,
    },
  };
}

export function applyCheckersDrawOffer(
  state: CheckersGameState,
  playerId: string,
  action: 'offer' | 'accept' | 'decline'
): { ok: true; state: CheckersGameState } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match already completed.' };
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return { ok: false, error: 'Player not found.' };

  if (action === 'offer') {
    return { ok: true, state: { ...state, drawOfferedBy: player.color } };
  }
  if (action === 'decline') {
    return { ok: true, state: { ...state, drawOfferedBy: null } };
  }
  if (action === 'accept') {
    if (!state.drawOfferedBy || state.drawOfferedBy === player.color) {
      return { ok: false, error: 'No opposing draw offer to accept.' };
    }
    return {
      ok: true,
      state: {
        ...state,
        status: 'completed',
        winnerColor: null,
        winnerId: null,
        isDraw: true,
        drawOfferedBy: null,
        endReason: 'Draw agreed by both players.',
      },
    };
  }
  return { ok: false, error: 'Invalid draw action.' };
}
