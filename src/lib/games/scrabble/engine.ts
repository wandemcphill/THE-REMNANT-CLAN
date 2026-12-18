import {
  BINGO_BONUS,
  BOARD_SIZE,
  MIN_BAG_FOR_EXCHANGE,
  PREMIUM_LAYOUT,
  RACK_SIZE,
  TILE_DISTRIBUTION,
} from './constants';
import type {
  FormedWord,
  IDictionaryAdapter,
  MoveValidationResult,
  PlacedTile,
  ScrabbleBoardCell,
  ScrabbleGameState,
  ScrabblePlayerState,
  ScrabbleTile,
  ScrabbleValidationMode,
} from './types';

export function createTileBag(rng: () => number = Math.random): ScrabbleTile[] {
  const bag: ScrabbleTile[] = [];
  let seq = 1;
  for (const spec of TILE_DISTRIBUTION) {
    for (let i = 0; i < spec.count; i++) {
      bag.push({
        id: `t_${seq++}_${spec.isBlank ? 'BLK' : spec.letter}`,
        letter: spec.letter,
        points: spec.points,
        isBlank: Boolean(spec.isBlank),
      });
    }
  }
  // Fisher-Yates shuffle
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return bag;
}

export function createEmptyBoard(): ScrabbleBoardCell[][] {
  return Array.from({ length: BOARD_SIZE }, (_, row) =>
    Array.from({ length: BOARD_SIZE }, (_, col) => ({
      row,
      col,
      premium: PREMIUM_LAYOUT[row][col],
      tile: null,
      locked: false,
    }))
  );
}

export function getEffectiveLetter(tile: ScrabbleTile): string {
  if (tile.isBlank) {
    return (tile.assignedLetter ?? '').toUpperCase();
  }
  return tile.letter.toUpperCase();
}

export function createScrabbleGame(params: {
  matchId: string;
  ruleset: string;
  dictionaryVersion: string;
  validationMode?: ScrabbleValidationMode;
  turnTimerSeconds?: number;
  players: Array<{
    id: string;
    displayName: string;
    avatarInitials: string;
    avatarColor: string;
    rating: number;
    isBot?: boolean;
    botDifficulty?: 'beginner' | 'intermediate' | 'expert';
  }>;
  rng?: () => number;
}): ScrabbleGameState {
  const bag = createTileBag(params.rng);
  const initialTimer = (params.turnTimerSeconds ?? 90) * 10;

  const players: ScrabblePlayerState[] = params.players.map((p) => {
    const rack = bag.splice(0, RACK_SIZE);
    return {
      id: p.id,
      displayName: p.displayName,
      avatarInitials: p.avatarInitials,
      avatarColor: p.avatarColor,
      rating: p.rating,
      score: 0,
      rack,
      rackCount: rack.length,
      isBot: p.isBot,
      botDifficulty: p.botDifficulty,
      connected: true,
      timeRemainingSeconds: initialTimer,
    };
  });

  return {
    matchId: params.matchId,
    ruleset: params.ruleset,
    dictionaryVersion: params.dictionaryVersion,
    validationMode: params.validationMode ?? 'strict_auto',
    board: createEmptyBoard(),
    tileBag: bag,
    tileBagCount: bag.length,
    players,
    currentTurnIndex: 0,
    turnNumber: 1,
    consecutivePasses: 0,
    status: 'active',
    winnerIds: [],
    isDraw: false,
    history: [],
    lastTurnPlacements: [],
    pendingChallenge: null,
  };
}

export function isBoardEmpty(board: ScrabbleBoardCell[][]): boolean {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (board[r][c].tile !== null) return false;
    }
  }
  return true;
}

/**
 * Pure validation and scoring of a candidate set of tile placements.
 * Enforces:
 * - Coordinates within 15x15 bounds and empty squares
 * - Blank tiles must have an assigned letter A-Z (scoring 0 points)
 * - Straight line (all same row or all same col) with no gaps between endpoints
 * - Opening move must cover (7,7) and form a word of length >= 2
 * - Subsequent moves must connect orthogonally to at least one existing locked tile
 * - Accurate DL/TL/DW/TW/CENTER multipliers (applied ONLY to newly placed tiles)
 * - Cross-word scoring for every orthogonal word formed
 * - 50-point Bingo bonus when 7 tiles are placed in one turn
 * - Dictionary check against all formed words
 */
export function validateAndScoreMove(
  board: ScrabbleBoardCell[][],
  placements: PlacedTile[],
  dictionary: IDictionaryAdapter,
  options?: { skipDictionaryCheck?: boolean }
): MoveValidationResult {
  const emptyFail = (error: string): MoveValidationResult => ({
    valid: false,
    error,
    formedWords: [],
    totalScore: 0,
    isBingo: false,
    invalidWords: [],
  });

  if (placements.length === 0) {
    return emptyFail('Place at least one tile on the board.');
  }

  // Check bounds, uniqueness, empty target squares, blank letter assignment
  const coordMap = new Map<string, PlacedTile>();
  for (const p of placements) {
    if (p.row < 0 || p.row >= BOARD_SIZE || p.col < 0 || p.col >= BOARD_SIZE) {
      return emptyFail('Tile placement is outside the 15×15 board.');
    }
    const key = `${p.row},${p.col}`;
    if (coordMap.has(key)) {
      return emptyFail('Cannot place two tiles on the same square.');
    }
    if (board[p.row][p.col].tile !== null) {
      return emptyFail('Cannot place a tile onto an occupied square.');
    }
    const letter = getEffectiveLetter(p.tile);
    if (!/^[A-Z]$/.test(letter)) {
      return emptyFail('Blank tiles must be assigned a letter from A to Z.');
    }
    coordMap.set(key, p);
  }

  const allSameRow = placements.every((p) => p.row === placements[0].row);
  const allSameCol = placements.every((p) => p.col === placements[0].col);

  if (!allSameRow && !allSameCol) {
    return emptyFail('All placed tiles must lie in a single horizontal or vertical line.');
  }

  const getTileAt = (r: number, c: number): { tile: ScrabbleTile; isNew: boolean } | null => {
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return null;
    const placed = coordMap.get(`${r},${c}`);
    if (placed) return { tile: placed.tile, isNew: true };
    const existing = board[r][c].tile;
    if (existing) return { tile: existing, isNew: false };
    return null;
  };

  const firstMove = isBoardEmpty(board);
  if (firstMove) {
    const coversCenter = placements.some((p) => p.row === 7 && p.col === 7);
    if (!coversCenter) {
      return emptyFail('The opening word must cover the center star square (H8).');
    }
    if (placements.length < 2) {
      return emptyFail('The opening word must be at least two letters long.');
    }
  }

  // Determine main orientation
  let mainDir: 'H' | 'V' = 'H';
  if (placements.length === 1) {
    const { row, col } = placements[0];
    const hasHoriz = getTileAt(row, col - 1) !== null || getTileAt(row, col + 1) !== null;
    const hasVert = getTileAt(row - 1, col) !== null || getTileAt(row + 1, col) !== null;
    mainDir = hasHoriz ? 'H' : hasVert ? 'V' : 'H';
  } else {
    mainDir = allSameRow ? 'H' : 'V';
  }

  // Verify contiguity (no gaps between first and last placed tile)
  if (mainDir === 'H') {
    const row = placements[0].row;
    const cols = placements.map((p) => p.col);
    const minC = Math.min(...cols);
    const maxC = Math.max(...cols);
    for (let c = minC; c <= maxC; c++) {
      if (!getTileAt(row, c)) {
        return emptyFail('Placed tiles must form a contiguous word without empty gaps.');
      }
    }
  } else {
    const col = placements[0].col;
    const rows = placements.map((p) => p.row);
    const minR = Math.min(...rows);
    const maxR = Math.max(...rows);
    for (let r = minR; r <= maxR; r++) {
      if (!getTileAt(r, col)) {
        return emptyFail('Placed tiles must form a contiguous word without empty gaps.');
      }
    }
  }

  // Verify connectivity to existing tiles after first move
  if (!firstMove) {
    let touchesExisting = false;
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const p of placements) {
      for (const [dr, dc] of dirs) {
        const nr = p.row + dr;
        const nc = p.col + dc;
        if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE && board[nr][nc].tile !== null) {
          touchesExisting = true;
          break;
        }
      }
      if (touchesExisting) break;
    }
    if (!touchesExisting) {
      return emptyFail('New tiles must connect to existing words on the board.');
    }
  }

  // Helper to scan and score a word in a given direction starting from (r, c)
  const extractWord = (startR: number, startC: number, dir: 'H' | 'V'): FormedWord | null => {
    const dr = dir === 'V' ? 1 : 0;
    const dc = dir === 'H' ? 1 : 0;

    let r = startR;
    let c = startC;
    while (getTileAt(r - dr, c - dc) !== null) {
      r -= dr;
      c -= dc;
    }

    const cells: Array<{ row: number; col: number; letter: string }> = [];
    let wordLetters = '';
    let baseScore = 0;
    let wordMultiplier = 1;

    while (true) {
      const entry = getTileAt(r, c);
      if (!entry) break;
      const letter = getEffectiveLetter(entry.tile);
      let tileScore = entry.tile.isBlank ? 0 : entry.tile.points;

      if (entry.isNew) {
        const prem = board[r][c].premium;
        if (prem === 'DL') tileScore *= 2;
        else if (prem === 'TL') tileScore *= 3;
        else if (prem === 'DW' || prem === 'CENTER') wordMultiplier *= 2;
        else if (prem === 'TW') wordMultiplier *= 3;
      }

      baseScore += tileScore;
      wordLetters += letter;
      cells.push({ row: r, col: c, letter });
      r += dr;
      c += dc;
    }

    if (cells.length < 2) return null;

    return {
      word: wordLetters,
      score: baseScore * wordMultiplier,
      direction: dir,
      cells,
    };
  };

  const formedWords: FormedWord[] = [];
  const mainWord = extractWord(placements[0].row, placements[0].col, mainDir);
  if (mainWord) {
    formedWords.push(mainWord);
  }

  // Extract perpendicular cross-words for each newly placed tile
  const crossDir: 'H' | 'V' = mainDir === 'H' ? 'V' : 'H';
  for (const p of placements) {
    const cross = extractWord(p.row, p.col, crossDir);
    if (cross) {
      formedWords.push(cross);
    }
  }

  if (formedWords.length === 0) {
    return emptyFail('Placement must form a word of at least two letters.');
  }

  const invalidWords: string[] = [];
  if (!options?.skipDictionaryCheck) {
    for (const fw of formedWords) {
      if (!dictionary.isValidWord(fw.word)) {
        invalidWords.push(fw.word);
      }
    }
  }

  const isBingo = placements.length === RACK_SIZE;
  const totalScore =
    formedWords.reduce((sum, fw) => sum + fw.score, 0) + (isBingo ? BINGO_BONUS : 0);

  if (invalidWords.length > 0) {
    return {
      valid: false,
      error: `Not in dictionary: ${invalidWords.join(', ')}`,
      formedWords,
      totalScore,
      isBingo,
      invalidWords,
    };
  }

  return {
    valid: true,
    formedWords,
    totalScore,
    isBingo,
    invalidWords: [],
  };
}

function cloneState(state: ScrabbleGameState): ScrabbleGameState {
  return {
    ...state,
    board: state.board.map((row) =>
      row.map((cell) => ({ ...cell, tile: cell.tile ? { ...cell.tile } : null }))
    ),
    tileBag: state.tileBag.map((t) => ({ ...t })),
    players: state.players.map((p) => ({
      ...p,
      rack: p.rack.map((t) => ({ ...t })),
    })),
    winnerIds: [...state.winnerIds],
    history: [...state.history],
    lastTurnPlacements: [...state.lastTurnPlacements],
    pendingChallenge: state.pendingChallenge
      ? {
          ...state.pendingChallenge,
          placements: state.pendingChallenge.placements.map((pl) => ({
            ...pl,
            tile: { ...pl.tile },
          })),
          drawnTileIds: [...state.pendingChallenge.drawnTileIds],
          formedWords: [...state.pendingChallenge.formedWords],
        }
      : null,
  };
}

/**
 * Compute final Scrabble end-game rack adjustments:
 * - Each player with remaining tiles loses the sum of their remaining rack values.
 * - If a player went out (emptied their rack when the bag is empty), they gain the sum
 *   of all opponents' remaining rack values.
 */
export function finalizeScrabbleGame(
  state: ScrabbleGameState,
  reason: string,
  outPlayerId?: string
): ScrabbleGameState {
  let totalRemainingPoints = 0;

  for (const player of state.players) {
    const rackPenalty = player.rack.reduce((sum, t) => sum + (t.isBlank ? 0 : t.points), 0);
    if (player.id !== outPlayerId) {
      player.score = Math.max(0, player.score - rackPenalty);
      totalRemainingPoints += rackPenalty;
    }
  }

  if (outPlayerId) {
    const finisher = state.players.find((p) => p.id === outPlayerId);
    if (finisher) {
      finisher.score += totalRemainingPoints;
    }
  }

  const maxScore = Math.max(...state.players.map((p) => p.score));
  const winners = state.players.filter((p) => p.score === maxScore).map((p) => p.id);

  state.status = 'completed';
  state.winnerIds = winners;
  state.isDraw = winners.length > 1;
  state.endReason = reason;
  state.pendingChallenge = null;

  return state;
}

/**
 * Commit a player's tile placements to the authoritative Scrabble state.
 */
export function applyScrabblePlayMove(
  state: ScrabbleGameState,
  playerId: string,
  placements: PlacedTile[],
  dictionary: IDictionaryAdapter
): { ok: true; state: ScrabbleGameState; validation: MoveValidationResult } | { ok: false; error: string } {
  if (state.status !== 'active') {
    return { ok: false, error: 'Match has already completed.' };
  }

  const currentPlayer = state.players[state.currentTurnIndex];
  if (currentPlayer.id !== playerId) {
    return { ok: false, error: 'It is not your turn.' };
  }

  // Verify player actually owns every placed tile in their authoritative rack
  const rackById = new Map(currentPlayer.rack.map((t) => [t.id, t]));
  const usedIds = new Set<string>();
  const resolvedPlacements: PlacedTile[] = [];

  for (const p of placements) {
    if (usedIds.has(p.tile.id)) {
      return { ok: false, error: 'Duplicate tile ID in move.' };
    }
    const owned = rackById.get(p.tile.id);
    if (!owned) {
      return { ok: false, error: 'Attempted to play a tile not in player rack.' };
    }
    usedIds.add(p.tile.id);
    resolvedPlacements.push({
      row: p.row,
      col: p.col,
      tile: {
        ...owned,
        assignedLetter: owned.isBlank ? p.tile.assignedLetter?.toUpperCase() : undefined,
      },
    });
  }

  const skipDict = state.validationMode === 'challenge_enabled';
  const validation = validateAndScoreMove(state.board, resolvedPlacements, dictionary, {
    skipDictionaryCheck: skipDict,
  });

  if (!validation.valid) {
    return { ok: false, error: validation.error ?? 'Illegal Scrabble move.' };
  }

  const next = cloneState(state);
  const player = next.players[next.currentTurnIndex];

  // Place and lock tiles on board
  for (const p of resolvedPlacements) {
    next.board[p.row][p.col].tile = p.tile;
    next.board[p.row][p.col].locked = true;
  }

  // Remove used tiles from rack and replenish from bag
  player.rack = player.rack.filter((t) => !usedIds.has(t.id));
  const drawnCount = Math.min(RACK_SIZE - player.rack.length, next.tileBag.length);
  const drawnTiles = next.tileBag.splice(0, drawnCount);
  player.rack.push(...drawnTiles);
  player.rackCount = player.rack.length;
  next.tileBagCount = next.tileBag.length;

  player.score += validation.totalScore;
  next.consecutivePasses = 0;
  next.lastTurnPlacements = resolvedPlacements.map((p) => ({ row: p.row, col: p.col }));

  const recordTurn = next.turnNumber;
  next.history.push({
    turnNumber: recordTurn,
    playerId: player.id,
    playerName: player.displayName,
    action: 'play',
    words: validation.formedWords.map((w) => w.word),
    pointsAwarded: validation.totalScore,
    placements: resolvedPlacements.map((p) => ({
      row: p.row,
      col: p.col,
      letter: getEffectiveLetter(p.tile),
      points: p.tile.isBlank ? 0 : p.tile.points,
      isBlank: p.tile.isBlank,
    })),
    timestamp: new Date().toISOString(),
  });

  if (next.validationMode === 'challenge_enabled') {
    next.pendingChallenge = {
      turnNumber: recordTurn,
      playerId: player.id,
      placements: resolvedPlacements,
      drawnTileIds: drawnTiles.map((t) => t.id),
      pointsAwarded: validation.totalScore,
      formedWords: validation.formedWords.map((w) => w.word),
      resolved: false,
    };
  } else {
    next.pendingChallenge = null;
  }

  // Check if player emptied rack with empty bag
  if (player.rack.length === 0 && next.tileBag.length === 0) {
    return {
      ok: true,
      state: finalizeScrabbleGame(next, `${player.displayName} played all remaining tiles.`, player.id),
      validation,
    };
  }

  next.turnNumber += 1;
  next.currentTurnIndex = (next.currentTurnIndex + 1) % next.players.length;
  return { ok: true, state: next, validation };
}

/**
 * Exchange tiles with the bag (legal only when bag has >= 7 tiles).
 */
export function applyScrabbleExchange(
  state: ScrabbleGameState,
  playerId: string,
  tileIds: string[],
  rng: () => number = Math.random
): { ok: true; state: ScrabbleGameState } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match is not active.' };
  const currentPlayer = state.players[state.currentTurnIndex];
  if (currentPlayer.id !== playerId) return { ok: false, error: 'It is not your turn.' };
  if (state.tileBag.length < MIN_BAG_FOR_EXCHANGE) {
    return { ok: false, error: `Tile bag must have at least ${MIN_BAG_FOR_EXCHANGE} tiles to exchange.` };
  }
  if (tileIds.length === 0 || tileIds.length > currentPlayer.rack.length) {
    return { ok: false, error: 'Select between 1 and 7 tiles to exchange.' };
  }

  const uniqueIds = new Set(tileIds);
  if (uniqueIds.size !== tileIds.length) {
    return { ok: false, error: 'Duplicate tile IDs in exchange request.' };
  }
  for (const id of uniqueIds) {
    if (!currentPlayer.rack.some((t) => t.id === id)) {
      return { ok: false, error: 'Cannot exchange a tile not in your rack.' };
    }
  }

  const next = cloneState(state);
  const player = next.players[next.currentTurnIndex];
  const returnedTiles = player.rack.filter((t) => uniqueIds.has(t.id));
  player.rack = player.rack.filter((t) => !uniqueIds.has(t.id));

  // Draw replacement tiles first, then put returned tiles back & shuffle
  const replacement = next.tileBag.splice(0, returnedTiles.length);
  player.rack.push(...replacement);
  player.rackCount = player.rack.length;

  next.tileBag.push(...returnedTiles);
  for (let i = next.tileBag.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = next.tileBag[i];
    next.tileBag[i] = next.tileBag[j];
    next.tileBag[j] = tmp;
  }
  next.tileBagCount = next.tileBag.length;
  next.pendingChallenge = null;
  next.consecutivePasses = 0;

  next.history.push({
    turnNumber: next.turnNumber,
    playerId: player.id,
    playerName: player.displayName,
    action: 'exchange',
    pointsAwarded: 0,
    exchangedCount: returnedTiles.length,
    timestamp: new Date().toISOString(),
  });

  next.turnNumber += 1;
  next.currentTurnIndex = (next.currentTurnIndex + 1) % next.players.length;
  return { ok: true, state: next };
}

/**
 * Pass turn. Ends the match after 6 consecutive scoreless passes (or 2 rounds of all players passing).
 */
export function applyScrabblePass(
  state: ScrabbleGameState,
  playerId: string
): { ok: true; state: ScrabbleGameState } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match is not active.' };
  const currentPlayer = state.players[state.currentTurnIndex];
  if (currentPlayer.id !== playerId) return { ok: false, error: 'It is not your turn.' };

  const next = cloneState(state);
  const player = next.players[next.currentTurnIndex];
  next.consecutivePasses += 1;
  next.pendingChallenge = null;

  next.history.push({
    turnNumber: next.turnNumber,
    playerId: player.id,
    playerName: player.displayName,
    action: 'pass',
    pointsAwarded: 0,
    timestamp: new Date().toISOString(),
  });

  const maxPasses = Math.max(6, next.players.length * 2);
  if (next.consecutivePasses >= maxPasses) {
    return {
      ok: true,
      state: finalizeScrabbleGame(next, 'All players passed consecutively.'),
    };
  }

  next.turnNumber += 1;
  next.currentTurnIndex = (next.currentTurnIndex + 1) % next.players.length;
  return { ok: true, state: next };
}

/**
 * Challenge the immediately preceding play in `challenge_enabled` rulesets.
 * - If any formed word is NOT in the dictionary: revert tiles, deduct points, return newly drawn tiles to bag.
 * - If all formed words ARE valid: challenger forfeits their current turn.
 */
export function applyScrabbleChallenge(
  state: ScrabbleGameState,
  challengerId: string,
  dictionary: IDictionaryAdapter
): { ok: true; state: ScrabbleGameState; upheld: boolean; invalidWords: string[] } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match is not active.' };
  if (!state.pendingChallenge || state.pendingChallenge.resolved) {
    return { ok: false, error: 'No challengeable move is currently open.' };
  }
  if (state.pendingChallenge.playerId === challengerId) {
    return { ok: false, error: 'You cannot challenge your own move.' };
  }
  const currentPlayer = state.players[state.currentTurnIndex];
  if (currentPlayer.id !== challengerId) {
    return { ok: false, error: 'Only the next player in turn may issue a challenge.' };
  }

  const invalidWords = state.pendingChallenge.formedWords.filter((w) => !dictionary.isValidWord(w));
  const next = cloneState(state);
  const challenge = next.pendingChallenge!;
  const offendingPlayer = next.players.find((p) => p.id === challenge.playerId)!;
  const challenger = next.players[next.currentTurnIndex];

  if (invalidWords.length > 0) {
    // Challenge UPHELD: rollback board, deduct points, return drawn tiles to bag, return placed tiles to offending player
    for (const pl of challenge.placements) {
      next.board[pl.row][pl.col].tile = null;
      next.board[pl.row][pl.col].locked = false;
    }

    const drawnSet = new Set(challenge.drawnTileIds);
    const drawnTiles = offendingPlayer.rack.filter((t) => drawnSet.has(t.id));
    offendingPlayer.rack = offendingPlayer.rack.filter((t) => !drawnSet.has(t.id));
    next.tileBag.push(...drawnTiles);
    next.tileBagCount = next.tileBag.length;

    for (const pl of challenge.placements) {
      offendingPlayer.rack.push({
        ...pl.tile,
        assignedLetter: undefined,
      });
    }
    offendingPlayer.rackCount = offendingPlayer.rack.length;
    offendingPlayer.score = Math.max(0, offendingPlayer.score - challenge.pointsAwarded);
    next.lastTurnPlacements = [];
    next.pendingChallenge = null;

    next.history.push({
      turnNumber: next.turnNumber,
      playerId: challenger.id,
      playerName: challenger.displayName,
      action: 'challenge_success',
      words: invalidWords,
      pointsAwarded: 0,
      challengeTargetTurn: challenge.turnNumber,
      timestamp: new Date().toISOString(),
    });
    // Challenger retains the turn!
    return { ok: true, state: next, upheld: true, invalidWords };
  } else {
    // Challenge FAILED: words were valid -> challenger loses their turn
    next.pendingChallenge = null;
    next.history.push({
      turnNumber: next.turnNumber,
      playerId: challenger.id,
      playerName: challenger.displayName,
      action: 'challenge_failed',
      words: challenge.formedWords,
      pointsAwarded: 0,
      challengeTargetTurn: challenge.turnNumber,
      timestamp: new Date().toISOString(),
    });
    next.turnNumber += 1;
    next.currentTurnIndex = (next.currentTurnIndex + 1) % next.players.length;
    return { ok: true, state: next, upheld: false, invalidWords: [] };
  }
}

export function applyScrabbleResign(
  state: ScrabbleGameState,
  playerId: string
): { ok: true; state: ScrabbleGameState } | { ok: false; error: string } {
  if (state.status !== 'active') return { ok: false, error: 'Match already finished.' };
  const next = cloneState(state);
  const resigning = next.players.find((p) => p.id === playerId);
  if (!resigning) return { ok: false, error: 'Player not found in match.' };

  next.history.push({
    turnNumber: next.turnNumber,
    playerId: resigning.id,
    playerName: resigning.displayName,
    action: 'resign',
    pointsAwarded: 0,
    timestamp: new Date().toISOString(),
  });

  const remaining = next.players.filter((p) => p.id !== playerId);
  const topScore = Math.max(...remaining.map((p) => p.score));
  next.status = 'completed';
  next.winnerIds = remaining.filter((p) => p.score === topScore).map((p) => p.id);
  next.isDraw = next.winnerIds.length > 1;
  next.endReason = `${resigning.displayName} resigned.`;
  next.pendingChallenge = null;
  return { ok: true, state: next };
}

/**
 * STRICT PRIVACY SANITIZER FOR MULTIPLAYER & SPECTATORS
 * Never leaks another player's private letter rack or the hidden tile bag order!
 */
export function sanitizeScrabbleStateForViewer(
  state: ScrabbleGameState,
  viewerUserId: string | null // null = spectator
): ScrabbleGameState {
  return {
    ...state,
    tileBag: [], // Never expose tile bag order to any client
    tileBagCount: state.tileBag.length > 0 ? state.tileBag.length : state.tileBagCount,
    players: state.players.map((p) => ({
      ...p,
      rackCount: p.rack.length > 0 ? p.rack.length : p.rackCount,
      rack: viewerUserId && p.id === viewerUserId ? p.rack.map((t) => ({ ...t })) : [],
    })),
    pendingChallenge: state.pendingChallenge
      ? {
          ...state.pendingChallenge,
          drawnTileIds: [], // Never reveal drawn tile IDs
        }
      : null,
  };
}
