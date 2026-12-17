import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import {
  BoardStateManager,
  createComputerOpponent,
  createDailyTournamentState,
  createInitialPusherState,
  DEFAULT_MACHINE_CONFIG,
  DEFAULT_PUSHER_CONFIG,
  DEFAULT_TRAJECTORY_CONFIG,
  DEMO_COIN_TYPES,
  DeterministicSimulationController,
  DropZoneComputerOpponent,
  DropZoneEventBus,
  evaluateBoardForComputer,
  EXTENDED_FIXTURES,
  computeDailyBoardSeed,
  createDailyCommunitySeedLeaderboard,
  saveDailyLeaderboardEntry,
  type GameEvent,
} from '../index';
import { DropZoneCameraDirector } from '@/components/games/coin-pusher/DropZoneCameraDirector';

function makeQueuedCoin(playerId: string, tier: keyof typeof DEMO_COIN_TYPES = 'gold') {
  const def = DEMO_COIN_TYPES[tier];
  return BoardStateManager.createCoinFromDefinition(
    `test-coin-${playerId}-${tier}`,
    def,
    0,
    DEFAULT_MACHINE_CONFIG.dropOriginY,
    DEFAULT_MACHINE_CONFIG.upperBoardZ,
    { physicsState: 'queued', depositedByPlayerId: playerId },
  );
}

test('Computer AI supports Easy, Normal, and Hard difficulties without mutating board or cheating', () => {
  const fx = EXTENDED_FIXTURES.EXT_B;
  const board = fx.buildBoard(DEFAULT_MACHINE_CONFIG);
  const snapshotBefore = JSON.stringify(board);
  const players = fx.buildPlayers();
  const pusher = createInitialPusherState(fx.initialPusherPhase, DEFAULT_PUSHER_CONFIG, true);
  const coin = makeQueuedCoin(players[1].playerId, 'gold');

  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    const ai = new DropZoneComputerOpponent(difficulty);
    ai.recordPusherPosition(-0.2);
    ai.recordPusherPosition(0.15);

    const decision = ai.decideDrop({
      boardState: board,
      pusherState: pusher,
      pusherConfig: DEFAULT_PUSHER_CONFIG,
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
      coinToDrop: coin,
      dropControlMode: 'moving_indicator',
      players,
      decisionSeed: 12345,
    });

    assert.ok(
      decision.selectedDropPosition >= -1 && decision.selectedDropPosition <= 1,
      `${difficulty} dropPosition must be within [-1, 1]`,
    );
    assert.ok(decision.confidence >= 0 && decision.confidence <= 1);
    assert.ok(decision.reasoning.length > 0);
  }

  // Board must remain completely untouched (AI never cheats or mutates coins)
  assert.equal(JSON.stringify(board), snapshotBefore);

  // Hard difficulty targets the valuable center cluster in Fixture B
  const hardDecision = evaluateBoardForComputer({
    difficulty: 'hard',
    computerPlayerId: players[1].playerId,
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinToDrop: coin,
    dropControlMode: 'moving_indicator',
    players,
    decisionSeed: 12345,
  });
  assert.ok(
    Math.abs(hardDecision.selectedDropPosition) <= 0.55,
    `Hard AI should aim near the loaded center edge cluster (got ${hardDecision.selectedDropPosition})`,
  );
});

test('Fixture B: Computer opponent physically collects coins deposited by the Human player', () => {
  const fx = EXTENDED_FIXTURES.EXT_B;
  const board = fx.buildBoard(DEFAULT_MACHINE_CONFIG);
  const players = fx.buildPlayers();
  const cpu = players[1];
  assert.equal(cpu.isComputer, true);

  const pusher = createInitialPusherState(fx.initialPusherPhase, DEFAULT_PUSHER_CONFIG, true);
  const coin = makeQueuedCoin(cpu.playerId, 'gold');
  const ai = new DropZoneComputerOpponent('hard');

  const decision = ai.decideDrop({
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinToDrop: coin,
    dropControlMode: 'moving_indicator',
    players,
    decisionSeed: 90125,
  });

  const sim = DeterministicSimulationController.simulateDrop({
    simulationId: 'test-ext-b',
    dropId: 'drop-ext-b',
    simulationSeed: 90125,
    dropPosition: decision.selectedDropPosition,
    playerId: cpu.playerId,
    coinToDrop: coin,
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });

  assert.ok(sim.pointsEarned > 0, `CPU should score > 0 on loaded edge bank (got ${sim.pointsEarned})`);
  const collectedHumanCoins = sim.collectedCoins.filter(
    (c) => c.depositedByPlayerId === 'trc-human-1',
  );
  assert.ok(
    collectedHumanCoins.length >= 1,
    'Computer must physically collect coins deposited by the human player',
  );
});

test('Fixture C: Human player physically collects coins deposited by the Computer opponent', () => {
  const fx = EXTENDED_FIXTURES.EXT_C;
  const board = fx.buildBoard(DEFAULT_MACHINE_CONFIG);
  const players = fx.buildPlayers();
  const human = players[0];
  assert.equal(human.isComputer, false);

  const pusher = createInitialPusherState(fx.initialPusherPhase, DEFAULT_PUSHER_CONFIG, true);
  const coin = makeQueuedCoin(human.playerId, 'gold');

  const sim = DeterministicSimulationController.simulateDrop({
    simulationId: 'test-ext-c',
    dropId: 'drop-ext-c',
    simulationSeed: fx.autoTriggerDrop!.seed,
    dropPosition: fx.autoTriggerDrop!.dropPosition,
    playerId: human.playerId,
    coinToDrop: coin,
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });

  assert.ok(sim.pointsEarned > 0, `Human should score > 0 on CPU-deposited edge bank`);
  const collectedCpuCoins = sim.collectedCoins.filter(
    (c) => c.depositedByPlayerId === 'trc-cpu-normal',
  );
  assert.ok(
    collectedCpuCoins.length >= 1,
    'Human must physically collect coins previously deposited by the computer',
  );
});

test('Fixture D: Computer opponent is capable of scoring zero with coin remaining on shelf', () => {
  const fx = EXTENDED_FIXTURES.EXT_D;
  const board = fx.buildBoard(DEFAULT_MACHINE_CONFIG);
  const players = fx.buildPlayers();
  const cpu = players[1];
  const pusher = createInitialPusherState(fx.initialPusherPhase, DEFAULT_PUSHER_CONFIG, true);
  const coin = makeQueuedCoin(cpu.playerId, 'bronze');
  const ai = new DropZoneComputerOpponent('normal');

  const decision = ai.decideDrop({
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    coinToDrop: coin,
    dropControlMode: 'moving_indicator',
    players,
    decisionSeed: 40404,
  });

  const sim = DeterministicSimulationController.simulateDrop({
    simulationId: 'test-ext-d',
    dropId: 'drop-ext-d',
    simulationSeed: 40404,
    dropPosition: decision.selectedDropPosition,
    playerId: cpu.playerId,
    coinToDrop: coin,
    boardState: board,
    pusherState: pusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });

  assert.equal(sim.pointsEarned, 0, 'Computer should score 0 on sparse upper shelf');
  assert.equal(sim.collectedCoins.length, 0);
  assert.equal(
    sim.finalBoardState.coins.length,
    board.coins.length + 1,
    'Dropped CPU coin must remain physically on the shared shelf',
  );
});

test('Fixtures E, F, I: Mid-game spectator hydration, multi-coin pit cascade, and strict read-only lock', () => {
  const fxE = EXTENDED_FIXTURES.EXT_E;
  const midBoard = fxE.buildBoard(DEFAULT_MACHINE_CONFIG);
  const midPlayers = fxE.buildPlayers();

  assert.ok(midBoard.coins.length >= 30, 'Mid-game spectator board must NOT be empty');
  assert.ok(midPlayers[0].score > 0 && midPlayers[1].score > 0, 'Mid-game scores preserved');
  assert.equal(fxE.spectator?.isReadOnly, true);
  assert.equal(fxE.spectator?.canDropCoins, false);
  assert.equal(fxE.spectator?.canControlPusher, false);
  assert.equal(fxE.spectator?.canSubmitScore, false);

  // Fixture F: multiple coins fall into collection pit
  const fxF = EXTENDED_FIXTURES.EXT_F;
  const fBoard = fxF.buildBoard(DEFAULT_MACHINE_CONFIG);
  const fPlayers = fxF.buildPlayers();
  const fPusher = createInitialPusherState(fxF.initialPusherPhase, DEFAULT_PUSHER_CONFIG, true);
  const fCoin = makeQueuedCoin(fPlayers[0].playerId, 'emerald');
  const fSim = DeterministicSimulationController.simulateDrop({
    simulationId: 'test-ext-f',
    dropId: 'drop-ext-f',
    simulationSeed: fxF.autoTriggerDrop!.seed,
    dropPosition: fxF.autoTriggerDrop!.dropPosition,
    playerId: fPlayers[0].playerId,
    coinToDrop: fCoin,
    boardState: fBoard,
    pusherState: fPusher,
    pusherConfig: DEFAULT_PUSHER_CONFIG,
    machineConfig: DEFAULT_MACHINE_CONFIG,
    trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
  });
  assert.ok(
    fSim.collectedCoins.length >= 2,
    `Spectator cascade fixture must drop multiple coins into pit (got ${fSim.collectedCoins.length})`,
  );

  // Fixture I: read-only permissions
  const fxI = EXTENDED_FIXTURES.EXT_I;
  assert.equal(fxI.mode, 'spectator');
  assert.equal(fxI.spectator?.isReadOnly, true);
  assert.equal(fxI.spectator?.canDropCoins, false);
});

test('Fixtures G & H: Automatic Broadcast Camera Director reacts to events, manual locks, and auto restores', () => {
  const director = new DropZoneCameraDirector('studio', 0);
  assert.equal(director.getState().directorMode, 'auto');
  assert.equal(director.getState().activeShot, 'studio');

  const mkEvent = (type: GameEvent['type'], idx: number): GameEvent => ({
    eventId: `ev-${type}-${idx}`,
    simulationId: 'sim-1',
    type,
    timestamp: 1000 + idx * 1000,
    gameId: 'g-1',
    turnId: 't-1',
    playerId: 'p-1',
  });

  assert.equal(director.handleGameEvent(mkEvent('playerTurnStarted', 1), 0, 1000).activeShot, 'active_podium');
  assert.equal(director.handleGameEvent(mkEvent('dropRequested', 2), 0, 2000).activeShot, 'buzzer_closeup');
  assert.equal(director.handleGameEvent(mkEvent('coinReleased', 3), 0, 3000).activeShot, 'upper_drop');
  assert.equal(director.handleGameEvent(mkEvent('coinPegCollision', 4), 0, 4000).activeShot, 'pegboard');
  assert.equal(director.handleGameEvent(mkEvent('coinLanded', 5), 0, 5000).activeShot, 'playfield');
  assert.equal(director.handleGameEvent(mkEvent('pusherMovingForward', 6), 0, 6000).activeShot, 'accumulation');
  assert.equal(director.handleGameEvent(mkEvent('pusherRetracting', 7), 0, 7000).activeShot, 'pusher');
  assert.equal(director.handleGameEvent(mkEvent('coinApproachingEdge', 8), 0, 8000).activeShot, 'edge_approach');
  assert.equal(
    director.handleGameEvent({ ...mkEvent('coinCollected', 9), simultaneousCount: 3 }, 0, 9000).activeShot,
    'collection',
  );
  assert.equal(director.handleGameEvent(mkEvent('scoreUpdated', 10), 0, 10000).activeShot, 'score');
  assert.equal(director.handleGameEvent(mkEvent('gameCompleted', 11), 0, 11000).activeShot, 'winner_reveal');

  // Manual override locks camera against incoming automatic events
  const manual = director.selectManualShot('pit');
  assert.equal(manual.directorMode, 'manual');
  assert.equal(manual.activeShot, 'pit');
  assert.equal(manual.lastTriggerEvent, 'manual_override');

  const afterManualEvent = director.handleGameEvent(mkEvent('coinReleased', 12), 0, 12000);
  assert.equal(afterManualEvent.activeShot, 'pit', 'Manual override must hold shot until restored');

  // Restoring Automatic Director unlocks event-driven transitions
  const restored = director.restoreAutoDirector('front');
  assert.equal(restored.directorMode, 'auto');
  assert.equal(restored.activeShot, 'front');
  assert.equal(
    director.handleGameEvent({ ...mkEvent('coinCollected', 13), simultaneousCount: 2 }, 0, 13000).activeShot,
    'collection',
  );
});

test('DropZoneEventBus deduplicates repeated eventIds cleanly', () => {
  const bus = new DropZoneEventBus();
  const received: string[] = [];
  bus.subscribe((ev) => received.push(ev.eventId));

  const ev: GameEvent = {
    eventId: 'dup-id-1',
    simulationId: 'sim-42',
    type: 'coinCollected',
    timestamp: Date.now(),
    gameId: 'g-1',
    turnId: 't-1',
    playerId: 'p-1',
    pointValue: 10,
  };

  assert.equal(bus.emit(ev), true);
  assert.equal(bus.emit(ev), false);
  assert.equal(received.length, 1);
  assert.equal(bus.getHistory().length, 1);
});

test('Daily Seeded Tournament computes deterministic UTC seed and ranks leaderboard scores accurately', () => {
  const dateKey = '2026-12-17';
  const seedA = computeDailyBoardSeed(dateKey);
  const seedB = computeDailyBoardSeed(dateKey);
  const otherSeed = computeDailyBoardSeed('2026-12-18');

  assert.equal(seedA, seedB, 'Same UTC day must generate identical community board seed');
  assert.notEqual(seedA, otherSeed, 'Different UTC days should generate distinct board seeds');

  const boardA = BoardStateManager.createInitialBoard(DEFAULT_MACHINE_CONFIG, seedA, DEMO_COIN_TYPES);
  const boardB = BoardStateManager.createInitialBoard(DEFAULT_MACHINE_CONFIG, seedB, DEMO_COIN_TYPES);
  assert.equal(boardA.coins.length, boardB.coins.length);
  assert.deepEqual(
    boardA.coins.map((c) => [c.coinId, c.pointValue, c.position.x, c.position.z]),
    boardB.coins.map((c) => [c.coinId, c.pointValue, c.position.x, c.position.z]),
  );

  const seededBoard = createDailyCommunitySeedLeaderboard(dateKey);
  assert.ok(seededBoard.length >= 5);
  assert.ok(seededBoard[0].score >= seededBoard[1].score);

  const ranked = saveDailyLeaderboardEntry({
    entryId: 'test-top-entry',
    playerName: 'Champion Tester',
    initials: 'CT',
    score: 999,
    coinsCollected: 42,
    dropsUsed: 6,
    dateKey,
    submittedAt: Date.now(),
    isCurrentUser: true,
  });
  assert.equal(ranked[0].playerName, 'Champion Tester');
  assert.equal(ranked[0].score, 999);

  const state = createDailyTournamentState(dateKey);
  assert.equal(state.dateKey, dateKey);
  assert.equal(state.boardSeed, seedA);
  assert.equal(state.dropsTotal, 6);

  // ComputerOpponent factory exposes clean metadata for each difficulty
  const hardBot = createComputerOpponent('hard');
  assert.equal(hardBot.isComputer, true);
  assert.equal(hardBot.difficulty, 'hard');
});
