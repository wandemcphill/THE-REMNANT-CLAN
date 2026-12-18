import { describe, expect, it } from "vitest";
import { createArenaHttpHandlers } from "@/lib/arena/http-handlers";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { coinPusherWinnerForPayout, createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { loadDailyTournamentSummary } from "@/lib/games/coin-pusher/daily-service";
import { DROP_ZONE_COMPUTER_ID } from "@/lib/games/coin-pusher/rules";

function actionRequest(body: unknown) {
  return new Request("http://localhost/api/arena/matches/dz-http/actions", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

describe("drop zone HTTP drops", () => {
  it("lets the seated player drop and refuses a spectator", async () => {
    const state = createCoinPusherMatch({
      matchId: "dz-http",
      mode: "solo",
      ranked: false,
      nowMs: 1_000,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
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
    const service = new ArenaServerService(new InMemoryArenaStore());
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "watcher", isStaff: false }),
      serverRngSalt: "test-salt",
      now: () => 2_000,
    });

    const refused = await handlers.dispatchAction(
      actionRequest({
        clientActionId: "spectator-drop",
        action: { gameType: "drop_zone", type: "drop", playerId: "watcher", dropPosition: 0.2 },
      }),
      "dz-http",
    );
    expect(refused.status).toBe(403);

    const seated = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "p-ada", isStaff: false }),
      serverRngSalt: "test-salt",
      now: () => 2_000,
    });
    const dropped = await seated.dispatchAction(
      actionRequest({
        clientActionId: "ada-drop",
        action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.2 },
      }),
      "dz-http",
    );
    expect(dropped.status).toBe(200);

    const snap = await seated.getSnapshot(
      new Request("http://localhost/api/arena/matches/dz-http/snapshot?mode=full_broadcast&role=contestant"),
      "dz-http",
    );
    expect(snap.status).toBe(200);
    const body = await snap.json();
    const table = body.snapshot.dropZoneState;
    expect(table.phase).toBe("resolving");
    expect(table.scores["p-ada"]).toBe(table.replay.pointsEarned);
    expect(table.board.coins.some((coin: { coinId: string }) => table.replay.collectedCoinIds.includes(coin.coinId))).toBe(false);
    expect(body.isParticipant).toBe(true);

    const acked = await seated.dispatchAction(
      actionRequest({
        clientActionId: "ada-ack",
        action: {
          gameType: "drop_zone",
          type: "ack_simulation",
          playerId: "p-ada",
          simulationId: table.replay.simulationId,
        },
      }),
      "dz-http",
    );
    expect(acked.status).toBe(200);

    const aiming = await service.getMatchRecord("dz-http");
    if (aiming?.engine.gameType !== "drop_zone") throw new Error("missing table");
    expect(aiming.engine.state.phase).toBe("computer_aiming");
    const intent = aiming.engine.state.computerIntent;
    expect(intent?.dropPosition).toEqual(expect.any(Number));

    const released = await seated.dispatchAction(
      actionRequest({
        clientActionId: "ada-release",
        action: { gameType: "drop_zone", type: "release_computer", playerId: "p-ada" },
      }),
      "dz-http",
    );
    expect(released.status).toBe(200);

    const resolving = await service.getMatchRecord("dz-http");
    if (resolving?.engine.gameType !== "drop_zone") throw new Error("missing table");
    expect(resolving.engine.state.phase).toBe("resolving");
    expect(resolving.engine.state.replay?.playerId).toBe(DROP_ZONE_COMPUTER_ID);
    expect(resolving.engine.state.replay?.dropPosition).toBe(intent?.dropPosition);
    expect(resolving.engine.state.scores[DROP_ZONE_COMPUTER_ID]).toBe(resolving.engine.state.replay?.pointsEarned);

    const closed = await seated.dispatchAction(
      actionRequest({
        clientActionId: "cpu-ack",
        action: {
          gameType: "drop_zone",
          type: "ack_simulation",
          playerId: "p-ada",
          simulationId: resolving.engine.state.replay?.simulationId,
        },
      }),
      "dz-http",
    );
    expect(closed.status).toBe(200);
    const done = await service.getMatchRecord("dz-http");
    if (done?.engine.gameType !== "drop_zone") throw new Error("missing table");
    expect(done.status).toBe("completed");
    expect(coinPusherWinnerForPayout(done.engine.state)).toBeNull();
  });

  it("keeps the coin pusher visible to spectators during a fair delay", async () => {
    const state = createCoinPusherMatch({
      matchId: "dz-delay",
      mode: "public",
      nowMs: 1_000,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
        {
          playerId: "p-ben",
          displayName: "Ben",
          initials: "BE",
          accentColor: "#38BDF8",
          isComputer: false,
        },
      ],
    });
    const service = new ArenaServerService(new InMemoryArenaStore());
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      broadcastDelayMs: 5_000,
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });
    await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "ada-drop",
      occurredAtMs: 2_000,
      action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.2 },
    });

    const delayed = await service.getViewerSnapshot({
      matchId: state.matchId,
      nowMs: 2_100,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(delayed.snapshot.broadcastPending).toBeUndefined();
    expect(delayed.snapshot.dropZoneState?.phase).toBe("resolving");
    expect(delayed.snapshot.dropZoneState?.replay?.playerId).toBe("p-ada");
    expect(delayed.snapshot.dropZoneState?.board.coins.length).toBeGreaterThan(0);
    expect(delayed.snapshot.scores["p-ada"]).toBe(delayed.snapshot.dropZoneState?.replay?.pointsEarned);
  });

  it("summarizes completed Daily Seeded Tournament runs from ArenaServerService", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const nowMs = Date.UTC(2026, 11, 18, 12, 0, 0);
    const state = createCoinPusherMatch({
      matchId: "daily-http-1",
      mode: "daily_tournament",
      dailyDateKey: "2026-12-18",
      nowMs,
      rules: { dropsPerTurn: 1, rounds: 1 },
      seats: [
        {
          playerId: "p-ada",
          displayName: "Ada",
          initials: "AD",
          accentColor: "#D4AF37",
          isComputer: false,
        },
      ],
    });
    await service.registerMatch({
      matchId: state.matchId,
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: { gameType: "drop_zone", state, seq: 1 },
    });
    await service.dispatchCommand({
      matchId: state.matchId,
      clientActionId: "daily-drop-1",
      occurredAtMs: nowMs + 1000,
      action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0 },
    });
    const rec = await service.getMatchRecord(state.matchId);
    if (rec?.engine.gameType !== "drop_zone") throw new Error("missing daily record");
    for (let idx = 0; idx < 6; idx += 1) {
      const latest = await service.getMatchRecord(state.matchId);
      if (latest?.engine.gameType !== "drop_zone" || latest.status === "completed") break;
      if (latest.engine.state.phase === "resolving" && latest.engine.state.replay) {
        await service.dispatchCommand({
          matchId: state.matchId,
          clientActionId: `daily-ack-${idx}`,
          occurredAtMs: nowMs + 2000 + idx * 100,
          action: {
            gameType: "drop_zone",
            type: "ack_simulation",
            playerId: "p-ada",
            simulationId: latest.engine.state.replay.simulationId,
          },
        });
      } else {
        await service.dispatchCommand({
          matchId: state.matchId,
          clientActionId: `daily-drop-${idx + 2}`,
          occurredAtMs: nowMs + 2000 + idx * 100,
          action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0 },
        });
      }
      const afterDrop = await service.getMatchRecord(state.matchId);
      if (afterDrop?.engine.gameType === "drop_zone" && afterDrop.engine.state.phase === "resolving" && afterDrop.engine.state.replay) {
        await service.dispatchCommand({
          matchId: state.matchId,
          clientActionId: `daily-ack-post-${idx}`,
          occurredAtMs: nowMs + 2050 + idx * 100,
          action: {
            gameType: "drop_zone",
            type: "ack_simulation",
            playerId: "p-ada",
            simulationId: afterDrop.engine.state.replay.simulationId,
          },
        });
      }
    }

    const summary = await loadDailyTournamentSummary(service, { viewerUserId: "p-ada", nowMs });
    expect(summary.dateKey).toBe("2026-12-18");
    expect(summary.leaderboard).toHaveLength(1);
    expect(summary.leaderboard[0]?.playerName).toBe("Ada");
    expect(summary.leaderboard[0]?.isCurrentUser).toBe(true);
    expect(summary.leaderboard[0]?.dropsUsed).toBe(6);
  });
});
