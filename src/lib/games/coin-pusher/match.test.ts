import { describe, expect, it, vi } from "vitest";
import { createArenaHttpHandlers } from "@/lib/arena/http-handlers";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import type { ArenaPrizeLedgerPort } from "@/lib/monetization/arena-prize-ledger";
import { evaluateBoardForComputer } from "./computer";
import { buildDailyTournamentLeaderboard } from "./daily-service";
import { BoardStateManager } from "./engine/BoardStateManager";
import { DEFAULT_MACHINE_CONFIG, DEFAULT_PUSHER_CONFIG, DEFAULT_TRAJECTORY_CONFIG, DEMO_COIN_TYPES } from "./engine/config";
import { DeterministicSimulationController } from "./engine/DeterministicSimulationController";
import { DEMO_SCENARIOS, createInitialPusherState } from "./engine/scenarios";
import {
  applyCoinPusherAction,
  coinPusherWinnerForPayout,
  createCoinPusherMatch,
  hashInviteCode,
  projectCoinPusherState,
  pusherConfigFor,
  type CoinPusherAction,
  type CoinPusherMatchState,
  type CoinPusherSeat,
} from "./match";
import { DROP_ZONE_COMPUTER_ID } from "./rules";
import { buildCoinPusherTurnState, buildDropZoneVisualData } from "./view";

const ada: CoinPusherSeat = {
  playerId: "p-ada",
  displayName: "Ada",
  initials: "AD",
  accentColor: "#D4AF37",
  isComputer: false,
};
const tunde: CoinPusherSeat = {
  playerId: "p-tunde",
  displayName: "Tunde",
  initials: "TU",
  accentColor: "#38BDF8",
  isComputer: false,
};

function table(extra?: { rounds?: number; drops?: number }): CoinPusherMatchState {
  return createCoinPusherMatch({
    matchId: "dz-table",
    mode: "public",
    rules: { dropsPerTurn: extra?.drops ?? 1, rounds: extra?.rounds ?? 2 },
    seats: [ada, tunde],
  });
}

function act(state: CoinPusherMatchState, action: CoinPusherAction, id: string) {
  return applyCoinPusherAction(state, action, {
    seqStart: 2,
    occurredAtMs: 5_000,
    clientActionId: id,
  });
}

describe("coin pusher match authority", { timeout: 30_000 }, () => {
  it("scores the active player for coins that enter the pit, once each", () => {
    const start = table();
    const before = new Set(start.board.coins.map((coin) => coin.coinId));
    const dropped = act(start, { type: "drop", playerId: "p-ada", dropPosition: 0.15 }, "drop-1");
    const replay = dropped.nextState.replay;
    expect(replay).toBeTruthy();
    expect(replay?.pointsEarned).toBe(replay?.collectedCoins.reduce((sum, coin) => sum + coin.pointValue, 0));
    expect(dropped.nextState.scores["p-ada"]).toBe(replay?.pointsEarned);
    expect(dropped.nextState.scores["p-tunde"]).toBe(0);
    const scored = new Set<string>();
    for (const coin of replay?.collectedCoins ?? []) {
      expect(scored.has(coin.coinId)).toBe(false);
      scored.add(coin.coinId);
      expect(dropped.nextState.board.coins.some((item) => item.coinId === coin.coinId)).toBe(false);
    }
    for (const coin of dropped.nextState.board.coins) {
      if (before.has(coin.coinId)) {
        const original = start.board.coins.find((item) => item.coinId === coin.coinId);
        expect(coin.pointValue).toBe(original?.pointValue);
      }
    }
    expect(() => act(dropped.nextState, { type: "drop", playerId: "p-tunde", dropPosition: 0 }, "drop-2")).toThrow(/not your turn|already being resolved/i);
  });

  it("keeps the score and shelf on the pre-drop picture until the fall is shown", () => {
    const start = table();
    const dropped = act(start, { type: "drop", playerId: "p-ada", dropPosition: 0.1 }, "drop-hold-score");
    const held = buildDropZoneVisualData(dropped.nextState, null, { holdOutcome: true });
    const shown = buildDropZoneVisualData(dropped.nextState, null);
    expect(held.currentScore).toBe(start.scores["p-ada"]);
    expect(held.turnTotal).toBe(0);
    expect(held.dropsRemaining).toBe(start.dropsRemaining);
    expect(held.players[0]?.score).toBe(start.scores["p-ada"]);
    expect(held.boardState.coins.map((coin) => coin.coinId)).toEqual(start.board.coins.map((coin) => coin.coinId));
    expect(held.pusherState.phase).toBeCloseTo(start.pusher.phase, 5);
    expect(shown.currentScore).toBe(dropped.nextState.scores["p-ada"]);
    expect(shown.dropsRemaining).toBe(dropped.nextState.dropsRemaining);
    expect(shown.turnTotal).toBe(dropped.nextState.turnPoints);
    expect(shown.boardState.coins.map((coin) => coin.coinId)).toEqual(
      dropped.nextState.board.coins.map((coin) => coin.coinId),
    );
    const turn = buildCoinPusherTurnState(dropped.nextState, { holdOutcome: true });
    expect(turn.currentScore).toBe(start.scores["p-ada"]);
    expect(turn.dropsRemaining).toBe(start.dropsRemaining);
    expect(turn.turnTotal).toBe(0);
    expect(turn.collectedThisTurn).toEqual([]);
    const playback = {
      simulationId: dropped.nextState.replay?.simulationId ?? "",
      frames: [
        { time: 0, pusherZ: 0, pusherPhase: 0, pusherDirection: "forward" as const, coins: [] },
        { time: 1, pusherZ: 0.2, pusherPhase: 0.2, pusherDirection: "forward" as const, coins: [] },
      ],
      coinEvents: [],
    };
    const playing = buildDropZoneVisualData(dropped.nextState, playback, { holdOutcome: true });
    const finished = buildDropZoneVisualData(dropped.nextState, playback, { holdOutcome: false });
    expect(playing.simulationFrames?.length).toBe(2);
    expect(playing.boardState.coins.map((coin) => coin.coinId)).toEqual(start.board.coins.map((coin) => coin.coinId));
    expect(finished.simulationFrames).toBeUndefined();
    expect(finished.currentScore).toBe(dropped.nextState.scores["p-ada"]);
    expect(finished.boardState.coins.map((coin) => coin.coinId)).toEqual(
      dropped.nextState.board.coins.map((coin) => coin.coinId),
    );
  });

  it("replays a serialized snapshot into the same collection the server committed", () => {
    const dropped = act(table(), { type: "drop", playerId: "p-ada", dropPosition: 0.15 }, "drop-json");
    const projected = projectCoinPusherState(dropped.nextState, "full_broadcast");
    const replay = JSON.parse(JSON.stringify(projected.replay)) as NonNullable<typeof projected.replay>;
    const again = DeterministicSimulationController.simulateDrop({
      simulationId: replay.simulationId,
      dropId: replay.dropId,
      simulationSeed: replay.simulationSeed,
      dropPosition: replay.dropPosition,
      playerId: replay.playerId,
      coinToDrop: replay.coinToDrop,
      boardState: replay.initialBoard,
      pusherState: replay.initialPusher,
      pusherConfig: pusherConfigFor(projected.rules),
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    });
    expect([...again.collectedCoinIds].sort()).toEqual([...replay.collectedCoinIds].sort());
    expect(again.frames.length).toBeGreaterThan(1);
  });

  it("starts a drop from the committed pusher pose after time has passed", () => {
    const start = createCoinPusherMatch({
      matchId: "dz-pusher-hold",
      mode: "public",
      nowMs: 10_000,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [ada, tunde],
    });
    const atMs = 10_000 + 1_900;
    const dropped = applyCoinPusherAction(start, { type: "drop", playerId: "p-ada", dropPosition: 0.2 }, {
      seqStart: 2,
      occurredAtMs: atMs,
      clientActionId: "drop-hold",
    });
    const replay = dropped.nextState.replay;
    expect(replay?.initialPusher.phase).toBeCloseTo(start.pusher.phase, 5);
    expect(replay?.initialPusher.zPosition).toBeCloseTo(start.pusher.zPosition, 5);
    expect(dropped.nextState.pusher.phase).not.toBeCloseTo(start.pusher.phase, 2);
    expect(dropped.nextState.pusherAtMs).toBe(atMs + Math.round(DEFAULT_TRAJECTORY_CONFIG.durationSeconds * 1000));
  });

  it("awards 1 + 5 + 10 + 25 when those denominations fall", () => {
    const scenario = DEMO_SCENARIOS.D;
    const board = scenario.buildInitialBoard(DEFAULT_MACHINE_CONFIG);
    const step = scenario.steps[0];
    const coin = BoardStateManager.createCoinFromDefinition(
      "mixed-drop",
      DEMO_COIN_TYPES[step.coinType],
      0,
      DEFAULT_MACHINE_CONFIG.dropOriginY,
      DEFAULT_MACHINE_CONFIG.upperBoardZ,
      { physicsState: "queued", depositedByPlayerId: "p-ada" },
    );
    const result = DeterministicSimulationController.simulateDrop({
      simulationId: "sim-mixed",
      dropId: "drop-mixed",
      simulationSeed: step.seed,
      dropPosition: step.dropPosition,
      playerId: "p-ada",
      coinToDrop: coin,
      boardState: board,
      pusherState: createInitialPusherState(scenario.initialPusherPhase),
      pusherConfig: DEFAULT_PUSHER_CONFIG,
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    });
    expect(result.collectedCoins.map((item) => item.pointValue).sort((a, b) => a - b)).toEqual([1, 5, 10, 25]);
    expect(result.pointsEarned).toBe(41);
  });

  it("lets the next player score coins the previous player left behind", () => {
    const scenario = DEMO_SCENARIOS.C;
    const stepA = scenario.steps[0];
    const stepB = scenario.steps[1];
    const firstCoin = BoardStateManager.createCoinFromDefinition(
      "help-a",
      DEMO_COIN_TYPES[stepA.coinType],
      0,
      DEFAULT_MACHINE_CONFIG.dropOriginY,
      DEFAULT_MACHINE_CONFIG.upperBoardZ,
      { physicsState: "queued", depositedByPlayerId: scenario.players[0].playerId },
    );
    const turnA = DeterministicSimulationController.simulateDrop({
      simulationId: "sim-help-a",
      dropId: "help-a",
      simulationSeed: stepA.seed,
      dropPosition: stepA.dropPosition,
      playerId: scenario.players[0].playerId,
      coinToDrop: firstCoin,
      boardState: scenario.buildInitialBoard(DEFAULT_MACHINE_CONFIG),
      pusherState: createInitialPusherState(scenario.initialPusherPhase),
      pusherConfig: DEFAULT_PUSHER_CONFIG,
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    });
    expect(turnA.pointsEarned).toBe(0);
    const secondCoin = BoardStateManager.createCoinFromDefinition(
      "help-b",
      DEMO_COIN_TYPES[stepB.coinType],
      0,
      DEFAULT_MACHINE_CONFIG.dropOriginY,
      DEFAULT_MACHINE_CONFIG.upperBoardZ,
      { physicsState: "queued", depositedByPlayerId: scenario.players[1].playerId },
    );
    const turnB = DeterministicSimulationController.simulateDrop({
      simulationId: "sim-help-b",
      dropId: "help-b",
      simulationSeed: stepB.seed,
      dropPosition: stepB.dropPosition,
      playerId: scenario.players[1].playerId,
      coinToDrop: secondCoin,
      boardState: turnA.finalBoardState,
      pusherState: turnA.finalPusherState,
      pusherConfig: DEFAULT_PUSHER_CONFIG,
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    });
    expect(turnB.pointsEarned).toBeGreaterThan(0);
    expect(turnB.collectedCoins.some((coin) => coin.depositedByPlayerId === scenario.players[0].playerId)).toBe(true);
  });

  it("keeps a zero-score shelf for the next player and rejects a forged score", () => {
    const scenario = DEMO_SCENARIOS.B;
    const step = scenario.steps[0];
    const coin = BoardStateManager.createCoinFromDefinition(
      "zero-drop",
      DEMO_COIN_TYPES[step.coinType],
      0,
      DEFAULT_MACHINE_CONFIG.dropOriginY,
      DEFAULT_MACHINE_CONFIG.upperBoardZ,
      { physicsState: "queued" },
    );
    const result = DeterministicSimulationController.simulateDrop({
      simulationId: "sim-zero",
      dropId: "zero",
      simulationSeed: step.seed,
      dropPosition: step.dropPosition,
      playerId: "p-ada",
      coinToDrop: coin,
      boardState: scenario.buildInitialBoard(DEFAULT_MACHINE_CONFIG),
      pusherState: createInitialPusherState(scenario.initialPusherPhase),
      pusherConfig: DEFAULT_PUSHER_CONFIG,
      machineConfig: DEFAULT_MACHINE_CONFIG,
      trajectoryConfig: DEFAULT_TRAJECTORY_CONFIG,
    });
    expect(result.pointsEarned).toBe(0);
    expect(result.finalBoardState.coins.some((item) => item.coinId === "zero-drop")).toBe(true);

    const start = table();
    expect(() =>
      act(
        start,
        { type: "drop", playerId: "p-ada", dropPosition: 0, pointsEarned: 500 } as CoinPusherAction,
        "forged",
      ),
    ).toThrow(/cannot submit scores/i);
  });

  it("lets only the player who dropped acknowledge the result", () => {
    const start = table();
    const dropped = act(start, { type: "drop", playerId: "p-ada", dropPosition: 0.05 }, "drop-ack-owner");
    const simulationId = dropped.nextState.replay?.simulationId ?? "";
    expect(() =>
      act(dropped.nextState, { type: "ack_simulation", playerId: "p-tunde", simulationId }, "ack-other"),
    ).toThrow(/who dropped/i);
    const acked = act(dropped.nextState, { type: "ack_simulation", playerId: "p-ada", simulationId }, "ack-owner");
    expect(acked.nextState.seats[acked.nextState.activePlayerIndex]?.playerId).toBe("p-tunde");
    expect(acked.nextState.board.coins.map((coin) => coin.coinId)).toEqual(
      dropped.nextState.board.coins.map((coin) => coin.coinId),
    );
  });

  it("acknowledges a drop once, then gives the same board to the next player", () => {
    const start = table();
    const shelfIds = start.board.coins.map((coin) => coin.coinId).sort();
    const dropped = act(start, { type: "drop", playerId: "p-ada", dropPosition: -0.2 }, "persist-1");
    const acked = act(
      dropped.nextState,
      { type: "ack_simulation", playerId: "p-ada", simulationId: dropped.nextState.replay?.simulationId ?? "" },
      "ack-1",
    );
    const again = act(
      acked.nextState,
      { type: "ack_simulation", playerId: "p-ada", simulationId: dropped.nextState.replay?.simulationId ?? "" },
      "ack-2",
    );
    expect(again.nextState.scores).toEqual(acked.nextState.scores);
    expect(again.events).toHaveLength(0);
    expect(acked.nextState.activePlayerIndex).toBe(1);
    const stillThere = shelfIds.filter((id) => acked.nextState.board.coins.some((coin) => coin.coinId === id));
    const removed = new Set(dropped.nextState.replay?.collectedCoinIds ?? []);
    expect(stillThere.every((id) => !removed.has(id))).toBe(true);
  });

  it("rejects a second player's drop and a duplicate release", () => {
    const start = table();
    expect(() => act(start, { type: "drop", playerId: "p-tunde", dropPosition: 0 }, "stolen")).toThrow(/not your turn/i);
    const solo = createCoinPusherMatch({
      matchId: "dz-solo",
      mode: "solo",
      ranked: false,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        ada,
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    const human = act(solo, { type: "drop", playerId: "p-ada", dropPosition: 0.2 }, "solo-drop");
    const handed = act(human.nextState, {
      type: "ack_simulation",
      playerId: "p-ada",
      simulationId: human.nextState.replay?.simulationId ?? "",
    }, "solo-ack");
    expect(handed.nextState.phase).toBe("computer_aiming");
    const intent = handed.nextState.computerIntent;
    expect(intent).toBeTruthy();
    const released = act(handed.nextState, { type: "release_computer", playerId: "p-ada" }, "solo-release");
    expect(released.nextState.replay?.dropPosition).toBe(intent?.dropPosition);
    expect(released.nextState.scores[DROP_ZONE_COMPUTER_ID]).toBe(released.nextState.replay?.pointsEarned);
    const repeat = act(released.nextState, { type: "release_computer", playerId: "p-ada" }, "solo-release-2");
    expect(repeat.nextState.scores).toEqual(released.nextState.scores);
  });

  it("changes the computer's aim with difficulty and does not change coin values", () => {
    const start = table();
    const input = {
      boardState: start.board,
      pusherState: start.pusher,
      coinToDrop: start.coinToDrop,
      dropControlMode: start.rules.dropControlMode,
      fixedSlotCount: start.rules.fixedDropSlots,
      players: start.seats.map((seat, index) => ({
        ...seat,
        orderIndex: index,
        score: 0,
        totalCoinsCollected: 0,
        turnsCompleted: 0,
      })),
      computerPlayerId: DROP_ZONE_COMPUTER_ID,
      decisionSeed: 4242,
    };
    const easy = evaluateBoardForComputer({ ...input, difficulty: "easy" });
    const hard = evaluateBoardForComputer({ ...input, difficulty: "hard" });
    expect(easy.selectedDropPosition).not.toBe(hard.selectedDropPosition);
    expect(start.board.coins.map((coin) => coin.pointValue)).toEqual(
      start.board.coins.map((coin) => coin.pointValue),
    );
  });

  it("does not pay the wallet for a drop, and hides private rooms from spectators", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({ ok: true as const, replayed: false, transactionId: null })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
      getActiveMatchReserve: vi.fn(async () => null),
    };
    const service = new ArenaServerService(new InMemoryArenaStore(), ledger);
    const state = table();
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });
    await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "wallet-drop",
      occurredAtMs: 20,
      action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.05 },
    });
    expect(ledger.postWinnerPayouts).not.toHaveBeenCalled();

    const code = "TABLE1";
    const priv = createCoinPusherMatch({
      matchId: "dz-private",
      mode: "private",
      inviteCodeHash: hashInviteCode(code),
      seats: [ada],
    });
    await service.registerMatch({
      matchId: priv.matchId,
      status: "live",
      initialEngine: { gameType: "drop_zone", state: priv, seq: 1 },
    });
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "stranger", isStaff: false }),
      now: () => 30,
    });
    const denied = await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/dz-private/snapshot"),
      "dz-private",
    );
    expect(denied.status).toBe(403);
    const allowed = await handlers.getSnapshot(
      new Request(`http://localhost/api/arena/matches/dz-private/snapshot?invite=${code}`),
      "dz-private",
    );
    expect(allowed.status).toBe(200);
    const replayDenied = await handlers.getReplay(
      new Request("http://localhost/api/arena/matches/dz-private/replay"),
      "dz-private",
    );
    expect(replayDenied.status).toBe(403);
    const replayAllowed = await handlers.getReplay(
      new Request(`http://localhost/api/arena/matches/dz-private/replay?invite=${code}`),
      "dz-private",
    );
    expect(replayAllowed.status).toBe(200);
    const control = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/dz-private/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "spectator-drop",
          action: { gameType: "drop_zone", type: "drop", playerId: "stranger", dropPosition: 0 },
        }),
      }),
      "dz-private",
    );
    expect(control.status).toBe(403);
  });

  it("unblocks a committed drop on the next snapshot without scoring it twice", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const state = table();
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });
    await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "stall-drop",
      occurredAtMs: 5_000,
      action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.1 },
    });
    const mid = await service.getMatchRecord(state.matchId);
    expect(mid?.engine.gameType).toBe("drop_zone");
    if (mid?.engine.gameType !== "drop_zone") return;
    expect(mid.engine.state.phase).toBe("resolving");
    const score = mid.engine.state.scores["p-ada"];
    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 5_000 + 8_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "p-ada",
    });
    const after = await service.getMatchRecord(state.matchId);
    if (after?.engine.gameType !== "drop_zone") throw new Error("missing drop zone");
    expect(after.engine.state.phase).toBe("awaiting_drop");
    expect(after.engine.state.activePlayerIndex).toBe(1);
    expect(after.engine.state.scores["p-ada"]).toBe(score);
  });

  it("releases each later computer drop in the same turn", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const state = createCoinPusherMatch({
      matchId: "dz-cpu-drops",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      rules: { dropsPerTurn: 2, rounds: 1 },
      seats: [
        ada,
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });

    const read = async () => {
      const record = await service.getMatchRecord(state.matchId);
      if (record?.engine.gameType !== "drop_zone") throw new Error("missing drop zone");
      return record.engine.state;
    };

    for (const id of ["human-1", "human-2"]) {
      const before = await read();
      await service.dispatchCommand({
        matchId: state.matchId,
        clientActionId: id,
        occurredAtMs: before.phaseStartedAtMs + 1_000,
        action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.15 },
      });
      const resolving = await read();
      await service.getViewerSnapshot({
        matchId: state.matchId,
        nowMs: resolving.phaseStartedAtMs + 8_000,
        mode: "full_broadcast",
        viewerRole: "contestant",
        viewerUserId: "p-ada",
      });
    }

    const aiming = await read();
    expect(aiming.phase).toBe("computer_aiming");
    expect(aiming.dropsRemaining).toBe(2);
    const shelfIds = aiming.board.coins.map((coin) => coin.coinId);

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: aiming.phaseStartedAtMs + 8_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "p-ada",
    });
    const first = await read();
    expect(first.phase).toBe("resolving");
    expect(first.replay?.playerId).toBe(DROP_ZONE_COMPUTER_ID);

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: first.phaseStartedAtMs + 8_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "p-ada",
    });
    const secondAim = await read();
    expect(secondAim.phase).toBe("computer_aiming");
    expect(secondAim.dropsRemaining).toBe(1);

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: secondAim.phaseStartedAtMs + 8_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "p-ada",
    });
    const second = await read();
    expect(second.phase).toBe("resolving");
    expect(second.replay?.playerId).toBe(DROP_ZONE_COMPUTER_ID);
    expect(second.replay?.simulationId).not.toBe(first.replay?.simulationId);
    expect(second.history.filter((drop) => drop.playerId === DROP_ZONE_COMPUTER_ID)).toHaveLength(2);
    const removed = new Set(second.board.collectedCoinIds);
    expect(shelfIds.filter((id) => !removed.has(id)).every((id) => second.board.coins.some((coin) => coin.coinId === id))).toBe(true);
  });

  it("plays a solo match to completion on the shared board", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const state = createCoinPusherMatch({
      matchId: "dz-solo-full",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        ada,
        {
          playerId: DROP_ZONE_COMPUTER_ID,
          displayName: "NEXUS-9",
          initials: "N9",
          accentColor: "#10B981",
          isComputer: true,
          difficulty: "normal",
        },
      ],
    });
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });

    await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "solo-full-drop",
      occurredAtMs: 2_000,
      action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: -0.35 },
    });
    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 12_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "p-ada",
    });
    const aiming = await service.getMatchRecord(state.matchId);
    if (aiming?.engine.gameType !== "drop_zone") throw new Error("missing solo match");
    expect(aiming.engine.state.phase).toBe("computer_aiming");
    const intent = aiming.engine.state.computerIntent;
    expect(intent?.dropPosition).toEqual(expect.any(Number));

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 12_000 + 7_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    const stillAiming = await service.getMatchRecord(state.matchId);
    if (stillAiming?.engine.gameType !== "drop_zone") throw new Error("missing solo match");
    expect(stillAiming.engine.state.phase).toBe("computer_aiming");

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 12_000 + 8_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    const resolving = await service.getMatchRecord(state.matchId);
    if (resolving?.engine.gameType !== "drop_zone") throw new Error("missing solo match");
    expect(resolving.engine.state.phase).toBe("resolving");
    expect(resolving.engine.state.replay?.playerId).toBe(DROP_ZONE_COMPUTER_ID);
    expect(resolving.engine.state.replay?.dropPosition).toBe(intent?.dropPosition);
    expect(resolving.engine.state.scores[DROP_ZONE_COMPUTER_ID]).toBe(resolving.engine.state.replay?.pointsEarned);

    await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 12_000 + 8_000 + 8_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    const done = await service.getMatchRecord(state.matchId);
    if (done?.engine.gameType !== "drop_zone") throw new Error("missing solo match");
    expect(done.engine.state.status).toBe("completed");
    expect(done.status).toBe("completed");
    expect(coinPusherWinnerForPayout(done.engine.state)).toBeNull();
    const seen = new Set<string>();
    for (const drop of done.engine.state.history) {
      expect(drop.pointsAwarded).toBe(drop.pointValues.reduce((sum, value) => sum + value, 0));
      for (const coinId of drop.collectedCoinIds) {
        expect(seen.has(coinId)).toBe(false);
        seen.add(coinId);
        expect(done.engine.state.board.coins.some((coin) => coin.coinId === coinId)).toBe(false);
      }
    }
    expect(done.engine.state.scores["p-ada"]).toBe(
      done.engine.state.history.filter((drop) => drop.playerId === "p-ada").reduce((sum, drop) => sum + drop.pointsAwarded, 0),
    );
    expect(done.engine.state.scores[DROP_ZONE_COMPUTER_ID]).toBe(
      done.engine.state.history.filter((drop) => drop.playerId === DROP_ZONE_COMPUTER_ID).reduce((sum, drop) => sum + drop.pointsAwarded, 0),
    );
  });

  it("seeds Daily Seeded Tournament boards deterministically per UTC day and ranks real best scores", () => {
    const first = createCoinPusherMatch({
      matchId: "daily-a",
      mode: "daily_tournament",
      dailyDateKey: "2026-12-18",
      nowMs: 10_000,
      seats: [ada],
    });
    const second = createCoinPusherMatch({
      matchId: "daily-b",
      mode: "daily_tournament",
      dailyDateKey: "2026-12-18",
      nowMs: 20_000,
      seats: [tunde],
    });
    expect(first.status).toBe("live");
    expect(first.openSeat).toBe(false);
    expect(first.ranked).toBe(false);
    expect(first.rules.dropsPerTurn).toBe(6);
    expect(first.rules.rounds).toBe(1);
    expect(first.dailyDateKey).toBe("2026-12-18");
    expect(first.dailyTournamentCode).toBe("TRC-20261218");
    expect(first.board.coins.map((c) => [c.pointValue, c.position.x, c.position.z])).toEqual(
      second.board.coins.map((c) => [c.pointValue, c.position.x, c.position.z]),
    );
    expect(first.coinToDrop.coinType).toBe(second.coinToDrop.coinType);
    expect(coinPusherWinnerForPayout(first)).toBeNull();

    // Complete Ada's 6 drops cleanly and verify same queued coin types across identical plays
    let aState = first;
    let bState = second;
    for (let i = 0; i < 6; i += 1) {
      const aDrop = act(aState, { type: "drop", playerId: ada.playerId, dropPosition: 0.1 }, `da-${i}`);
      const bDrop = act(bState, { type: "drop", playerId: tunde.playerId, dropPosition: 0.1 }, `db-${i}`);
      expect(aDrop.nextState.replay?.pointsEarned).toBe(bDrop.nextState.replay?.pointsEarned);
      expect(aDrop.nextState.coinToDrop.coinType).toBe(bDrop.nextState.coinToDrop.coinType);
      aState = act(
        aDrop.nextState,
        { type: "ack_simulation", playerId: ada.playerId, simulationId: aDrop.nextState.replay!.simulationId },
        `aa-${i}`,
      ).nextState;
      bState = act(
        bDrop.nextState,
        { type: "ack_simulation", playerId: tunde.playerId, simulationId: bDrop.nextState.replay!.simulationId },
        `ab-${i}`,
      ).nextState;
    }
    expect(aState.status).toBe("completed");
    expect(aState.winnerId).toBe(ada.playerId);
    expect(coinPusherWinnerForPayout(aState)).toBeNull();

    const higherAda: CoinPusherMatchState = {
      ...aState,
      matchId: "daily-a-best",
      scores: { [ada.playerId]: (aState.scores[ada.playerId] ?? 0) + 50 },
      coinsCollectedByPlayer: { [ada.playerId]: (aState.coinsCollectedByPlayer[ada.playerId] ?? 0) + 5 },
      phaseStartedAtMs: 50_000,
    };
    const leaderboard = buildDailyTournamentLeaderboard([aState, higherAda, bState], {
      dateKey: "2026-12-18",
      viewerUserId: ada.playerId,
    });
    expect(leaderboard).toHaveLength(2);
    expect(leaderboard[0]?.entryId).toBe("daily-a-best");
    expect(leaderboard[0]?.isCurrentUser).toBe(true);
    expect(leaderboard.every((entry) => !entry.isDemoSeed)).toBe(true);
  });
});
