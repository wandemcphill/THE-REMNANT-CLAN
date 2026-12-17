import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import {
  BoardStateManager,
  createInitialPusherState,
  DEFAULT_MACHINE_CONFIG,
  DEFAULT_PUSHER_CONFIG,
  DEFAULT_TRAJECTORY_CONFIG,
  DEMO_COIN_TYPES,
  DEMO_SCENARIOS,
  DeterministicSimulationController,
} from './index';

function runStep(
  board: ReturnType<typeof BoardStateManager.cloneBoard>,
  pusher: ReturnType<typeof createInitialPusherState>,
  step: (typeof DEMO_SCENARIOS)['A']['steps'][number],
  playerId: string,
  dropId: string,
) {
  const def = DEMO_COIN_TYPES[step.coinType];
  const coinToDrop = BoardStateManager.createCoinFromDefinition(
    `dropped-${dropId}`,
    def,
    0,
    DEFAULT_MACHINE_CONFIG.dropOriginY,
    DEFAULT_MACHINE_CONFIG.upperBoardZ,
    { physicsState: 'queued', depositedByPlayerId: playerId },
  );

  return DeterministicSimulationController.simulateDrop({
    simulationId: `sim-${dropId}`,
    dropId,
    simulationSeed: step.seed,
    dropPosition: step.dropPosition,
    playerId,
    coinToDrop,
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });
}

test('Scenario A — Successful collection pushes existing coins into pit and sums exact point values', () => {
  const sc = DEMO_SCENARIOS.A;
  const board = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher = createInitialPusherState(sc.initialPusherPhase);
  const res = runStep(board, pusher, sc.steps[0], sc.players[0].playerId, 'scA-1');

  assert.ok(res.collectedCoins.length >= 2, `Expected >=2 collected coins, got ${res.collectedCoins.length}`);
  const expectedSum = res.collectedCoins.reduce((s, c) => s + c.pointValue, 0);
  assert.equal(res.pointsEarned, expectedSum);
  assert.ok(res.pointsEarned > 0);
  // Every collected coin must be permanently removed from finalBoardState.coins
  for (const id of res.collectedCoinIds) {
    assert.equal(
      res.finalBoardState.coins.some((c) => c.coinId === id),
      false,
      `Collected coin ${id} should not remain on shelf`,
    );
  }
});

test('Scenario B — Zero collection awards 0 points and leaves all coins on shelf', () => {
  const sc = DEMO_SCENARIOS.B;
  const board = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const initialCount = board.coins.length;
  const pusher = createInitialPusherState(sc.initialPusherPhase);
  const res = runStep(board, pusher, sc.steps[0], sc.players[0].playerId, 'scB-1');

  assert.equal(res.collectedCoins.length, 0, `Expected 0 collected coins, got ${res.collectedCoins.length}`);
  assert.equal(res.pointsEarned, 0);
  assert.equal(res.finalBoardState.coins.length, initialCount + 1);
});

test('Scenario C — Helping the next player: Player A scores 0, Player B collects Player A-positioned coins', () => {
  const sc = DEMO_SCENARIOS.C;
  const board0 = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher0 = createInitialPusherState(sc.initialPusherPhase);

  const turnA = runStep(board0, pusher0, sc.steps[0], sc.players[0].playerId, 'scC-turnA');
  assert.equal(turnA.pointsEarned, 0, `Player A should score 0, got ${turnA.pointsEarned}`);

  // Player B inherits exact finalBoardState and finalPusherState from Player A (never reset!)
  const turnB = runStep(
    turnA.finalBoardState,
    turnA.finalPusherState,
    sc.steps[1],
    sc.players[1].playerId,
    'scC-turnB',
  );
  assert.ok(
    turnB.collectedCoins.length >= 1,
    `Player B should collect at least 1 coin left by Player A, got ${turnB.collectedCoins.length}`,
  );
  assert.ok(turnB.pointsEarned > 0);
  assert.ok(
    turnB.collectedCoins.some((c) => c.depositedByPlayerId === sc.players[0].playerId),
    'Collected coins should include coins originally placed by Player A, awarded to Player B',
  );
});

test('Scenario D — Mixed-value collection (1 + 5 + 10 + 25 = 41 points)', () => {
  const sc = DEMO_SCENARIOS.D;
  const board = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher = createInitialPusherState(sc.initialPusherPhase);
  const res = runStep(board, pusher, sc.steps[0], sc.players[0].playerId, 'scD-1');

  const values = res.collectedCoins.map((c) => c.pointValue).sort((a, b) => a - b);
  assert.deepEqual(values, [1, 5, 10, 25], `Expected [1, 5, 10, 25], got [${values.join(', ')}]`);
  assert.equal(res.pointsEarned, 41);
});

test('Scenario E — Dropped coin lands on lower shelf and remains in persistent boardState', () => {
  const sc = DEMO_SCENARIOS.E;
  const board = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher = createInitialPusherState(sc.initialPusherPhase);
  const res = runStep(board, pusher, sc.steps[0], sc.players[0].playerId, 'scE-1');

  assert.equal(res.collectedCoinIds.includes(res.droppedCoinId), false);
  const persisted = res.finalBoardState.coins.find((c) => c.coinId === res.droppedCoinId);
  assert.ok(persisted, 'Dropped coin must remain in finalBoardState.coins');
  assert.ok(
    persisted.position.y >= DEFAULT_MACHINE_CONFIG.shelfSurfaceY &&
      persisted.position.y <= DEFAULT_MACHINE_CONFIG.shelfSurfaceY + 0.5,
    `Dropped coin Y (${persisted.position.y}) should rest on lower shelf`,
  );
});

test('Scenario F — Multiple coins fall in succession, each counted exactly once by unique coinId', () => {
  const sc = DEMO_SCENARIOS.F;
  const board = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher = createInitialPusherState(sc.initialPusherPhase);
  const res = runStep(board, pusher, sc.steps[0], sc.players[0].playerId, 'scF-1');

  assert.ok(res.collectedCoins.length >= 4, `Expected >=4 cascade coins, got ${res.collectedCoins.length}`);
  const uniqueIds = new Set(res.collectedCoinIds);
  assert.equal(uniqueIds.size, res.collectedCoinIds.length, 'No duplicate coinIds may be scored');
  assert.equal(
    res.pointsEarned,
    res.collectedCoins.reduce((sum, c) => sum + c.pointValue, 0),
  );
});

test('Scenario G — Persistent multi-player board preserves uncollected coins across 3 turns', () => {
  const sc = DEMO_SCENARIOS.G;
  let currentBoard = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  let currentPusher = createInitialPusherState(sc.initialPusherPhase);
  const allCollected = new Set<string>();

  for (let i = 0; i < sc.steps.length; i++) {
    const step = sc.steps[i];
    const prevIds = new Set(currentBoard.coins.map((c) => c.coinId));
    const res = runStep(
      currentBoard,
      currentPusher,
      step,
      sc.players[step.playerIndex].playerId,
      `scG-t${i + 1}`,
    );

    // Every previously present coin must either be collected now OR still exist on the shelf
    for (const id of prevIds) {
      const collectedNow = res.collectedCoinIds.includes(id);
      const stillOnShelf = res.finalBoardState.coins.some((c) => c.coinId === id);
      assert.ok(collectedNow || stillOnShelf, `Coin ${id} vanished without being collected`);
      assert.ok(!(collectedNow && stillOnShelf), `Coin ${id} both collected and still on shelf`);
    }

    for (const id of res.collectedCoinIds) {
      assert.equal(allCollected.has(id), false, `Coin ${id} was double-collected across turns`);
      allCollected.add(id);
    }

    currentBoard = res.finalBoardState;
    currentPusher = res.finalPusherState;
  }
});

test('Determinism — Same seed, board, and dropPosition produce bit-identical simulation results', () => {
  const sc = DEMO_SCENARIOS.A;
  const board1 = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const board2 = sc.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
  const pusher1 = createInitialPusherState(sc.initialPusherPhase);
  const pusher2 = createInitialPusherState(sc.initialPusherPhase);

  const r1 = runStep(board1, pusher1, sc.steps[0], sc.players[0].playerId, 'det-1');
  const r2 = runStep(board2, pusher2, sc.steps[0], sc.players[0].playerId, 'det-1');

  assert.deepEqual(r1.collectedCoinIds, r2.collectedCoinIds);
  assert.equal(r1.pointsEarned, r2.pointsEarned);
  assert.deepEqual(r1.finalBoardState.coins, r2.finalBoardState.coins);
});
