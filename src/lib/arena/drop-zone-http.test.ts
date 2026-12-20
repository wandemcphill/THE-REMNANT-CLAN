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
      rules: { dropsPerTurn: 1, rounds: 6 },
      quizQuestions: [
        {
          questionId: "dz-http-question-1",
          prompt: "Which planet is known as the Red Planet?",
          options: ["Venus", "Mars", "Jupiter", "Mercury"],
          correctIndex: 1,
          explanation: "Mars is commonly called the Red Planet.",
          subject: "Science",
        },
        {
          questionId: "dz-http-question-2",
          prompt: "What is the capital of Ghana?",
          options: ["Kumasi", "Tamale", "Accra", "Cape Coast"],
          correctIndex: 2,
          explanation: "Accra is the capital of Ghana.",
          subject: "Geography",
        },
      ],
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
    const premature = await seated.dispatchAction(
      actionRequest({
        clientActionId: "ada-premature-drop",
        action: { gameType: "drop_zone", type: "drop", playerId: "p-ada", dropPosition: 0.2 },
      }),
      "dz-http",
    );
    expect(premature.status).toBe(400);

    const answer = await seated.dispatchAction(
      actionRequest({
        clientActionId: "ada-correct-answer",
        action: {
          gameType: "drop_zone",
          type: "submit_answer",
          playerId: "p-ada",
          questionId: "dz-http-question-1",
          selectedIndex: 1,
        },
      }),
      "dz-http",
    );
    expect(answer.status).toBe(200);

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
    expect(table.quizEnabled).toBe(true);
    expect(body.snapshot.activeQuestion.answerRevealed).toBe(true);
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

    const nextQuestion = await service.getMatchRecord("dz-http");
    if (nextQuestion?.engine.gameType !== "drop_zone") throw new Error("missing table");
    expect(nextQuestion.engine.state.phase).toBe("computer_answering");
    expect(nextQuestion.engine.state.quizQuestionIndex).toBe(1);
    expect(nextQuestion.engine.state.quizQuestions?.[1]).toBeDefined();
    expect(coinPusherWinnerForPayout(nextQuestion.engine.state)).toBeNull();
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
