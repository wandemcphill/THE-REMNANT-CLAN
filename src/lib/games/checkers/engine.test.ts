import { test } from "vitest";
import assert from 'node:assert/strict';
import {
  applyCheckersDrawOffer,
  applyCheckersMove,
  createCheckersGame,
  getBasicAutomaticCheckersMove,
  getLegalCheckersMoves,
} from './engine';
import { computeCheckersAIMove } from './ai';
import { CheckersPiece } from './types';

function emptyBoard(size: 8 | 10): Array<Array<CheckersPiece | null>> {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => null));
}

test('English/American 8x8 initial setup has 12 pieces per player on dark squares', () => {
  const game = createCheckersGame({
    matchId: 'chk_1',
    rulesetId: 'english_american',
    darkPlayer: { id: 'd', displayName: 'Dark', avatarInitials: 'DK', avatarColor: '#111', rating: 1600 },
    lightPlayer: { id: 'l', displayName: 'Light', avatarInitials: 'LT', avatarColor: '#eee', rating: 1600 },
  });

  assert.equal(game.boardSize, 8);
  assert.equal(game.players[0].piecesRemaining, 12);
  assert.equal(game.players[1].piecesRemaining, 12);
  const openingMoves = getLegalCheckersMoves(game.board, 'dark', 'english_american');
  assert.equal(openingMoves.length, 7); // 7 legal dark opening moves in 8x8 Checkers
});

test('International Draughts 10x10 initial setup has 20 pieces per player and 9 opening moves', () => {
  const game = createCheckersGame({
    matchId: 'chk_2',
    rulesetId: 'international_draughts',
    darkPlayer: { id: 'd', displayName: 'Dark', avatarInitials: 'DK', avatarColor: '#111', rating: 1600 },
    lightPlayer: { id: 'l', displayName: 'Light', avatarInitials: 'LT', avatarColor: '#eee', rating: 1600 },
  });

  assert.equal(game.boardSize, 10);
  assert.equal(game.players[0].piecesRemaining, 20);
  assert.equal(game.players[1].piecesRemaining, 20);
  const openingMoves = getLegalCheckersMoves(game.board, 'dark', 'international_draughts');
  assert.equal(openingMoves.length, 9);
});

test('English/American enforces mandatory capture, multi-jump, promotion stopping, and 1-step kings', () => {
  const board = emptyBoard(8);
  // Dark man at (5,2) can jump light at (4,3) -> (3,4) -> jump light at (2,5) -> (1,6)
  board[5][2] = { id: 'D1', color: 'dark', isKing: false };
  board[5][0] = { id: 'D2', color: 'dark', isKing: false }; // Has quiet move, MUST be disallowed!
  board[4][3] = { id: 'L1', color: 'light', isKing: false };
  board[2][5] = { id: 'L2', color: 'light', isKing: false };

  const legal = getLegalCheckersMoves(board, 'dark', 'english_american');
  assert.equal(legal.length, 1);
  assert.equal(legal[0].captured.length, 2);
  assert.deepEqual(legal[0].to, { row: 1, col: 6 });

  // Test promotion on back rank (row 0)
  const promoBoard = emptyBoard(8);
  promoBoard[1][2] = { id: 'D1', color: 'dark', isKing: false };
  const promoMoves = getLegalCheckersMoves(promoBoard, 'dark', 'english_american');
  assert.equal(promoMoves.every((m) => m.promotes), true);

  // English king moves 1 step diagonally (cannot fly multiple squares)
  const kingBoard = emptyBoard(8);
  kingBoard[4][3] = { id: 'DK', color: 'dark', isKing: true };
  const kingMoves = getLegalCheckersMoves(kingBoard, 'dark', 'english_american');
  assert.equal(kingMoves.length, 4);
  assert.equal(
    kingMoves.every((m) => Math.abs(m.to.row - 4) === 1 && Math.abs(m.to.col - 3) === 1),
    true
  );
});

test('International Draughts supports backward man captures, flying kings, and mandatory maximum-capture law', () => {
  // 1. Backward man capture (disallowed in English, allowed in International)
  const b1 = emptyBoard(10);
  b1[4][3] = { id: 'D1', color: 'dark', isKing: false };
  b1[5][4] = { id: 'L1', color: 'light', isKing: false }; // Behind dark man
  const intlBack = getLegalCheckersMoves(b1, 'dark', 'international_draughts');
  assert.equal(intlBack.length, 1);
  assert.deepEqual(intlBack[0].to, { row: 6, col: 5 });
  assert.equal(intlBack[0].captured.length, 1);

  // 2. Mandatory MAXIMUM capture (must pick 2-capture sequence over 1-capture sequence)
  const b2 = emptyBoard(10);
  b2[6][1] = { id: 'D1', color: 'dark', isKing: false };
  b2[5][2] = { id: 'L1', color: 'light', isKing: false }; // 1-jump path
  b2[6][5] = { id: 'D2', color: 'dark', isKing: false };
  b2[5][6] = { id: 'L2', color: 'light', isKing: false }; // 2-jump path
  b2[3][6] = { id: 'L3', color: 'light', isKing: false };

  const maxCaps = getLegalCheckersMoves(b2, 'dark', 'international_draughts');
  assert.equal(maxCaps.length, 1);
  assert.equal(maxCaps[0].captured.length, 2);
  assert.deepEqual(maxCaps[0].from, { row: 6, col: 5 });

  // 3. Flying King moves long-range diagonals
  const b3 = emptyBoard(10);
  b3[5][4] = { id: 'DK', color: 'dark', isKing: true };
  const flyingMoves = getLegalCheckersMoves(b3, 'dark', 'international_draughts');
  assert.ok(flyingMoves.length > 10); // Long-range movement along all 4 diagonals
});

test('15-second timeout fallback chooses one deterministic legal move without running the strategic AI', () => {
  const game = createCheckersGame({
    matchId: 'chk_clock_fallback',
    rulesetId: 'english_american',
    turnTimerSeconds: 15,
    darkPlayer: { id: 'd', displayName: 'Dark', avatarInitials: 'DK', avatarColor: '#111', rating: 1600 },
    lightPlayer: { id: 'l', displayName: 'Light', avatarInitials: 'LT', avatarColor: '#eee', rating: 1600 },
  });
  const expected = getLegalCheckersMoves(game.board, game.currentTurn, game.rulesetId)[0];
  const fallback = getBasicAutomaticCheckersMove(game);
  assert.equal(game.players[0].timeRemainingSeconds, 150);
  assert.equal(fallback?.notation, expected.notation);
  assert.ok(fallback);
  const applied = applyCheckersMove(game, 'd', fallback!);
  assert.equal(applied.ok, true);
});

test('Victory detection, illegal move rejection, draw offers, and AI across both variants', () => {
  const game = createCheckersGame({
    matchId: 'chk_win',
    rulesetId: 'english_american',
    darkPlayer: { id: 'd', displayName: 'Dark', avatarInitials: 'DK', avatarColor: '#111', rating: 1600 },
    lightPlayer: { id: 'l', displayName: 'Light', avatarInitials: 'LT', avatarColor: '#eee', rating: 1600 },
  });

  // Set up final winning capture
  game.board = emptyBoard(8);
  game.board[5][2] = { id: 'D1', color: 'dark', isKing: false };
  game.board[4][3] = { id: 'L1', color: 'light', isKing: false };
  game.players[0].piecesRemaining = 1;
  game.players[1].piecesRemaining = 1;

  // Illegal quiet move rejected when capture is mandatory
  const illegal = applyCheckersMove(game, 'd', { from: { row: 5, col: 2 }, to: { row: 4, col: 1 } });
  assert.equal(illegal.ok, false);

  // Legal winning jump
  const win = applyCheckersMove(game, 'd', { from: { row: 5, col: 2 }, to: { row: 3, col: 4 } });
  assert.equal(win.ok, true);
  if (win.ok) {
    assert.equal(win.state.status, 'completed');
    assert.equal(win.state.winnerColor, 'dark');
  }

  // Draw offer and accept flow
  const drawGame = createCheckersGame({
    matchId: 'chk_draw',
    rulesetId: 'english_american',
    darkPlayer: { id: 'd', displayName: 'Dark', avatarInitials: 'DK', avatarColor: '#111', rating: 1600 },
    lightPlayer: { id: 'l', displayName: 'Light', avatarInitials: 'LT', avatarColor: '#eee', rating: 1600 },
  });
  const offered = applyCheckersDrawOffer(drawGame, 'd', 'offer');
  assert.equal(offered.ok, true);
  if (offered.ok) {
    const accepted = applyCheckersDrawOffer(offered.state, 'l', 'accept');
    assert.equal(accepted.ok, true);
    if (accepted.ok) {
      assert.equal(accepted.state.status, 'completed');
      assert.equal(accepted.state.isDraw, true);
    }
  }

  // AI produces strictly legal moves on Beginner, Intermediate, and Expert for both 8x8 and 10x10
  for (const rulesetId of ['english_american', 'international_draughts'] as const) {
    const aiGame = createCheckersGame({
      matchId: `ai_${rulesetId}`,
      rulesetId,
      darkPlayer: { id: 'bot', displayName: 'Bot', avatarInitials: 'AI', avatarColor: '#111', rating: 1700, isBot: true },
      lightPlayer: { id: 'p2', displayName: 'Human', avatarInitials: 'HU', avatarColor: '#eee', rating: 1600 },
    });
    for (const diff of ['beginner', 'intermediate', 'expert'] as const) {
      const move = computeCheckersAIMove(aiGame, diff);
      assert.ok(move);
      const applied = applyCheckersMove(aiGame, 'bot', move!);
      assert.equal(applied.ok, true);
    }
  }
});
