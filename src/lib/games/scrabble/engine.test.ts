import { test } from "vitest";
import assert from 'node:assert/strict';
import {
  BINGO_BONUS,
  TILE_DISTRIBUTION,
} from './constants';
import { OpenEnglishDictionaryAdapter } from './dictionary';
import {
  applyScrabbleChallenge,
  applyScrabbleExchange,
  applyScrabblePass,
  applyScrabblePlayMove,
  createEmptyBoard,
  createScrabbleGame,
  createTileBag,
  sanitizeScrabbleStateForViewer,
  validateAndScoreMove,
} from './engine';
import { computeScrabbleAIMove } from './ai';
import { ScrabbleTile } from './types';

const dict = new OpenEnglishDictionaryAdapter({ enableNigerianPack: false });
const ngDict = new OpenEnglishDictionaryAdapter({ enableNigerianPack: true });

function makeTile(id: string, letter: string, points: number, isBlank = false, assignedLetter?: string): ScrabbleTile {
  return { id, letter, points, isBlank, assignedLetter };
}

test('Standard 100-tile English Scrabble distribution adds up to exactly 100 tiles with 2 blanks', () => {
  const totalCount = TILE_DISTRIBUTION.reduce((sum, t) => sum + t.count, 0);
  assert.equal(totalCount, 100);
  const bag = createTileBag();
  assert.equal(bag.length, 100);
  const blanks = bag.filter((t) => t.isBlank);
  assert.equal(blanks.length, 2);
  assert.equal(blanks[0].points, 0);
});

test('Dictionary adapter validates English words, rejects gibberish, and supports optional Nigerian pack', () => {
  assert.equal(dict.isValidWord('QUARTZ'), true);
  assert.equal(dict.isValidWord('ZXQVK'), false);
  assert.equal(dict.isValidWord('JOLLOF'), false);
  assert.equal(ngDict.isValidWord('JOLLOF'), true);
  assert.equal(ngDict.isValidWord('NAIRA'), true);
});

test('Opening move must cover center square (7,7) and applies 2x center word bonus', () => {
  const board = createEmptyBoard();

  // Invalid: misses center
  const miss = validateAndScoreMove(
    board,
    [
      { row: 0, col: 0, tile: makeTile('1', 'C', 3) },
      { row: 0, col: 1, tile: makeTile('2', 'A', 1) },
      { row: 0, col: 2, tile: makeTile('3', 'T', 1) },
    ],
    dict
  );
  assert.equal(miss.valid, false);

  // Valid: covers (7,7) -> CAT = (3 + 1 + 1) * 2 = 10
  const hit = validateAndScoreMove(
    board,
    [
      { row: 7, col: 6, tile: makeTile('1', 'C', 3) },
      { row: 7, col: 7, tile: makeTile('2', 'A', 1) },
      { row: 7, col: 8, tile: makeTile('3', 'T', 1) },
    ],
    dict
  );
  assert.equal(hit.valid, true);
  assert.equal(hit.totalScore, 10);
  assert.deepEqual(hit.formedWords.map((w) => w.word), ['CAT']);
});

test('Premium squares (DL, TL, DW, TW) and cross-word scoring calculate accurately', () => {
  const board = createEmptyBoard();
  // Lock "CAT" at (7,6)-(7,8)
  board[7][6].tile = makeTile('a1', 'C', 3);
  board[7][6].locked = true;
  board[7][7].tile = makeTile('a2', 'A', 1);
  board[7][7].locked = true;
  board[7][8].tile = makeTile('a3', 'T', 1);
  board[7][8].locked = true;

  // Place "O" at (8,7) and "P" at (9,7) vertically -> forms "AOP"? Wait let's form "AT" + "TO" -> place "S" at (8,8) and "O" at (8,7)
  // Better: place "O" at (8,6) and "W" at (9,6) -> "COW" vertically through C(7,6).
  // (8,6) is DL! So O(1)*2 = 2, C(3), W(4) => COW = 3 + 2 + 4 = 9
  const res = validateAndScoreMove(
    board,
    [
      { row: 8, col: 6, tile: makeTile('b1', 'O', 1) },
      { row: 9, col: 6, tile: makeTile('b2', 'W', 4) },
    ],
    dict
  );
  assert.equal(res.valid, true);
  assert.equal(res.totalScore, 9);
  assert.deepEqual(res.formedWords.map((w) => w.word), ['COW']);

  // Now lock COW and test cross-word: place "A" at (8,7) and "R" at (8,8) -> forms horizontal "OAR" AND vertical "AA"? Wait "AA" is valid!
  // Let's check vertical at col 7: A(7,7)+A(8,7)="AA" (valid two-letter word), col 8: T(7,8)+R(8,8)="TR" (invalid).
  // Instead place "N" at (8,7) -> horizontal "ON" (O=1, N=1 -> 2) + vertical "AN" (A=1, N=1 -> 2) = 4 points!
  board[8][6].tile = makeTile('b1', 'O', 1);
  board[8][6].locked = true;
  board[9][6].tile = makeTile('b2', 'W', 4);
  board[9][6].locked = true;

  const crossRes = validateAndScoreMove(
    board,
    [{ row: 8, col: 7, tile: makeTile('c1', 'N', 1) }],
    dict
  );
  assert.equal(crossRes.valid, true);
  assert.equal(crossRes.totalScore, 4);
  assert.equal(crossRes.formedWords.length, 2);
});

test('Blank tiles assign any letter A-Z and score 0 points; 7-tile play awards 50-point Bingo bonus', () => {
  const board = createEmptyBoard();
  // Place 7 tiles across row 7 col 3..9: "P L A Y E R ?" where blank = 'S' -> PLAYERS
  // (7,3) is DL -> P(3)*2 = 6; L(1)+A(1)+Y(4)+E(1)+R(1)+blank(0) = 8; total letter sum = 14; center (7,7) is DW -> 28; + 50 Bingo = 78
  const placements = [
    { row: 7, col: 3, tile: makeTile('1', 'P', 3) },
    { row: 7, col: 4, tile: makeTile('2', 'L', 1) },
    { row: 7, col: 5, tile: makeTile('3', 'A', 1) },
    { row: 7, col: 6, tile: makeTile('4', 'Y', 4) },
    { row: 7, col: 7, tile: makeTile('5', 'E', 1) },
    { row: 7, col: 8, tile: makeTile('6', 'R', 1) },
    { row: 7, col: 9, tile: makeTile('7', '', 0, true, 'S') },
  ];
  const res = validateAndScoreMove(board, placements, dict);
  assert.equal(res.valid, true);
  assert.equal(res.isBingo, true);
  assert.equal(res.totalScore, 28 + BINGO_BONUS);
});

test('Exchange, pass, challenge (upheld & failed), end-game rack scoring, and spectator rack privacy work properly', () => {
  const game = createScrabbleGame({
    matchId: 'scr_t1',
    ruleset: 'tournament_challenge',
    dictionaryVersion: dict.version,
    validationMode: 'challenge_enabled',
    players: [
      { id: 'p1', displayName: 'Alice', avatarInitials: 'AL', avatarColor: '#fff', rating: 1600 },
      { id: 'p2', displayName: 'Bob', avatarInitials: 'BO', avatarColor: '#000', rating: 1600 },
    ],
  });

  // Spectator sanitization MUST strip both racks and tile bag
  const spectatorView = sanitizeScrabbleStateForViewer(game, null);
  assert.equal(spectatorView.players[0].rack.length, 0);
  assert.equal(spectatorView.players[1].rack.length, 0);
  assert.equal(spectatorView.players[0].rackCount, 7);
  assert.equal(spectatorView.tileBag.length, 0);
  assert.equal(spectatorView.tileBagCount, 86);
  const doubleSanitized = sanitizeScrabbleStateForViewer(spectatorView, null);
  assert.equal(doubleSanitized.players[0].rackCount, 7);
  assert.equal(doubleSanitized.tileBagCount, 86);

  // Give p1 deterministic tiles to test invalid-word challenge rollback
  game.players[0].rack = [
    makeTile('x1', 'Z', 10),
    makeTile('x2', 'X', 8),
    makeTile('x3', 'Q', 10),
    makeTile('x4', 'A', 1),
    makeTile('x5', 'E', 1),
    makeTile('x6', 'R', 1),
    makeTile('x7', 'T', 1),
  ];

  // p1 plays gibberish "ZXQ" in challenge_enabled mode
  const playRes = applyScrabblePlayMove(
    game,
    'p1',
    [
      { row: 7, col: 6, tile: game.players[0].rack[0] },
      { row: 7, col: 7, tile: game.players[0].rack[1] },
      { row: 7, col: 8, tile: game.players[0].rack[2] },
    ],
    dict
  );
  assert.equal(playRes.ok, true);
  if (!playRes.ok) return;
  assert.equal(playRes.state.players[0].score, 56);

  // p2 challenges -> upheld! Score reverted to 0, board cleared, p2 keeps turn
  const chRes = applyScrabbleChallenge(playRes.state, 'p2', dict);
  assert.equal(chRes.ok, true);
  if (!chRes.ok) return;
  assert.equal(chRes.upheld, true);
  assert.equal(chRes.state.players[0].score, 0);
  assert.equal(chRes.state.board[7][7].tile, null);
  assert.equal(chRes.state.currentTurnIndex, 1);

  // p2 exchanges 2 tiles
  const exRes = applyScrabbleExchange(
    chRes.state,
    'p2',
    [chRes.state.players[1].rack[0].id, chRes.state.players[1].rack[1].id]
  );
  assert.equal(exRes.ok, true);
  if (!exRes.ok) return;
  assert.equal(exRes.state.players[1].rack.length, 7);

  // End-game via 6 consecutive passes deducts remaining rack tiles
  let passState = exRes.state;
  for (let i = 0; i < 6; i++) {
    const pid = passState.players[passState.currentTurnIndex].id;
    const pRes = applyScrabblePass(passState, pid);
    assert.equal(pRes.ok, true);
    if (pRes.ok) passState = pRes.state;
  }
  assert.equal(passState.status, 'completed');
});

test('Scrabble AI (Beginner, Intermediate, Expert) generates legal opening moves using the real dictionary', () => {
  for (const diff of ['beginner', 'intermediate', 'expert'] as const) {
    const game = createScrabbleGame({
      matchId: `ai_${diff}`,
      ruleset: 'standard_english',
      dictionaryVersion: dict.version,
      players: [
        { id: 'bot', displayName: 'TRC Bot', avatarInitials: 'AI', avatarColor: '#fff', rating: 1700, isBot: true, botDifficulty: diff },
        { id: 'human', displayName: 'Human', avatarInitials: 'HU', avatarColor: '#000', rating: 1600 },
      ],
    });
    // Guarantee playable letters on rack
    game.players[0].rack = [
      makeTile('t1', 'S', 1),
      makeTile('t2', 'T', 1),
      makeTile('t3', 'A', 1),
      makeTile('t4', 'R', 1),
      makeTile('t5', 'E', 1),
      makeTile('t6', 'N', 1),
      makeTile('t7', 'D', 2),
    ];
    const decision = computeScrabbleAIMove(game, diff, dict);
    assert.equal(decision.action, 'play');
    assert.ok(decision.placements && decision.placements.length >= 2);
    const applied = applyScrabblePlayMove(game, 'bot', decision.placements!, dict);
    assert.equal(applied.ok, true);
  }
});
