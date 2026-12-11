import { describe, expect, it } from "vitest";
import { createArenaEvent } from "@/lib/arena/events";
import {
  createArenaHttpHandlers,
  type ArenaRequestAuth,
} from "@/lib/arena/http-handlers";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import {
  ArenaServerService,
  InMemoryArenaStore,
} from "@/lib/arena/server-service";
import { createDiceRaceState, unlockDiceRollFromQuiz } from "@/lib/games/dice-race";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";

describe("createArenaHttpHandlers", () => {
  it("enforces staff-only match creation, prize-funding truth, actor identity checks, and low-data snapshots", async () => {
    let currentAuth: ArenaRequestAuth = { userId: "u-alpha", isStaff: false };
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => currentAuth,
      serverRngSalt: "test-salt",
      now: () => 1_760_000_005_000,
    });

    const { state, events } = createQuizArenaMatch({
      matchId: "http-m-1",
      mode: "duel_1v1",
      participantIds: ["u-alpha", "u-beta"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "http-seed",
      nowMs: 1_760_000_000_000,
    });

    // 1. Non-staff cannot create match
    const forbiddenCreate = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({
          matchId: "http-m-1",
          initialEngine: { gameType: "quiz_arena", state },
          initialEvents: events,
        }),
      })
    );
    expect(forbiddenCreate.status).toBe(403);

    // 2. Staff blocked from registering match with projected/unreconciled prize funding (409)
    currentAuth = { userId: "staff-1", isStaff: true };
    const unreconciledCreate = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({
          matchId: "http-m-1",
          initialEngine: { gameType: "quiz_arena", state },
          initialEvents: events,
          prizeFunding: {
            eventId: "http-m-1",
            sponsorId: "sp-1",
            status: "projected",
            projectedRevenueNgn: 100_000,
            earnedRevenueNgn: 0,
            reconciledReceiptNgn: 0,
            requiredPrizePoolTrc: 20_000,
            reservedTrc: 0,
            reconciliationRef: null,
          },
        }),
      })
    );
    expect(unreconciledCreate.status).toBe(409);

    // 3. Staff registers valid match (201)
    const okCreate = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({
          matchId: "http-m-1",
          initialEngine: { gameType: "quiz_arena", state },
          initialEvents: events,
        }),
      })
    );
    expect(okCreate.status).toBe(201);

    // 4. u-alpha cannot submit answer on behalf of u-beta (403)
    currentAuth = { userId: "u-alpha", isStaff: false };
    const spoofRes = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/http-m-1/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "spoof-1",
          action: {
            gameType: "quiz_arena",
            type: "submit_answer",
            userId: "u-beta",
            selectedIndex: 0,
          },
        }),
      }),
      "http-m-1"
    );
    expect(spoofRes.status).toBe(403);

    // 5. u-alpha submits own answer + duplicate retry returns deduplicated:true
    const ownRes = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/http-m-1/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "act-alpha-1",
          lowDataMode: true,
          action: {
            gameType: "quiz_arena",
            type: "submit_answer",
            userId: "u-alpha",
            selectedIndex: 1,
          },
        }),
      }),
      "http-m-1"
    );
    expect(ownRes.status).toBe(200);
    expect((await ownRes.json()).deduplicated).toBe(false);

    const dupRes = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/http-m-1/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "act-alpha-1",
          lowDataMode: true,
          action: {
            gameType: "quiz_arena",
            type: "submit_answer",
            userId: "u-alpha",
            selectedIndex: 1,
          },
        }),
      }),
      "http-m-1"
    );
    expect((await dupRes.json()).deduplicated).toBe(true);

    // 6. Anonymous spectator low-data snapshot hides unrevealed correctIndex & stays under 5 KB
    currentAuth = { userId: null, isStaff: false };
    const snapRes = await handlers.getSnapshot(
      new Request("http://localhost/api/arena/matches/http-m-1/snapshot?mode=low_data"),
      "http-m-1"
    );
    expect(snapRes.status).toBe(200);
    const snapJson = await snapRes.json();
    expect(snapJson.snapshot.activeQuestion.correctIndex).toBeUndefined();
    expect(snapJson.payloadBytes).toBeLessThan(5_000);
  });

  it("overrides client-supplied dice RNG seeds with server-hardened entropy", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "p-1", isStaff: true }),
      serverRngSalt: "fixed-server-salt",
      now: () => 1_760_000_010_000,
    });

    const initialDice = unlockDiceRollFromQuiz(
      createDiceRaceState({ matchId: "dice-m-1", playerIds: ["p-1", "p-2"] }),
      "p-1",
      "q-1"
    );

    await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({
          matchId: "dice-m-1",
          initialEngine: { gameType: "dice_race", state: initialDice, seq: 0 },
        }),
      })
    );

    const rollRes = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/dice-m-1/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "roll-1",
          action: {
            gameType: "dice_race",
            type: "roll",
            playerId: "p-1",
            seed: "attacker-chosen-seed",
          },
        }),
      }),
      "dice-m-1"
    );
    expect(rollRes.status).toBe(200);
  });

  it("fails closed when competitive dice rolls have no private server RNG secret", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: "p-1", isStaff: true }),
      serverRngSalt: "",
      now: () => 1_760_000_020_000,
    });
    const initialDice = unlockDiceRollFromQuiz(
      createDiceRaceState({ matchId: "dice-no-secret", playerIds: ["p-1", "p-2"] }),
      "p-1",
      "q-1"
    );
    const created = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({
          matchId: "dice-no-secret",
          initialEngine: { gameType: "dice_race", state: initialDice, seq: 0 },
        }),
      })
    );
    expect(created.status).toBe(201);

    const roll = await handlers.dispatchAction(
      new Request("http://localhost/api/arena/matches/dice-no-secret/actions", {
        method: "POST",
        body: JSON.stringify({
          clientActionId: "roll-without-secret",
          action: {
            gameType: "dice_race",
            type: "roll",
            playerId: "p-1",
            seed: "client-controlled-seed",
          },
        }),
      }),
      "dice-no-secret"
    );
    expect(roll.status).toBe(503);
    expect((await roll.json()).error).toContain("server RNG secret is not configured");
  });

  it("does not let spectators disable tournament replay spoiler protection via query parameters", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: null, isStaff: false }),
      resolveTournamentStillActive: async () => true,
      now: () => 1_760_000_030_000,
    });
    const { state } = createQuizArenaMatch({
      matchId: "replay-spoiler-api",
      mode: "duel_1v1",
      tournamentId: "tournament-still-running",
      participantIds: ["u-1", "u-2"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "replay-spoiler-seed",
      nowMs: 1_760_000_000_000,
    });
    const spoiler = createArenaEvent({
      matchId: "replay-spoiler-api",
      tournamentId: "tournament-still-running",
      gameType: "quiz_arena",
      type: "round.completed",
      seq: 1,
      occurredAtMs: 1_760_000_001_000,
      idempotencyKey: "replay-spoiler-1",
      payload: { nextRoundBracket: ["SF-1"], futureMatchups: ["u-1-vs-u-9"] },
    });
    await service.registerMatch({
      matchId: "replay-spoiler-api",
      tournamentId: "tournament-still-running",
      status: "completed",
      initialEngine: { gameType: "quiz_arena", state: { ...state, phase: "completed" } },
      initialEvents: [spoiler],
    });

    const response = await handlers.getReplay(
      new Request("https://trc.test/api/arena/matches/replay-spoiler-api/replay?tournamentActive=0"),
      "replay-spoiler-api"
    );
    expect(response.status).toBe(200);
    const replay = await response.json();
    expect(replay.events[0]?.payload.nextRoundBracket).toBeUndefined();
    expect(replay.events[0]?.payload.futureMatchups).toBeUndefined();
  });

  it("releases tournament replay spoilers only after trusted server status says completed", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: null, isStaff: false }),
      resolveTournamentStillActive: async (tournamentId) => {
        expect(tournamentId).toBe("tournament-complete");
        return false;
      },
      now: () => 1_760_000_040_000,
    });
    const { state } = createQuizArenaMatch({
      matchId: "replay-completed-api",
      mode: "duel_1v1",
      tournamentId: "tournament-complete",
      participantIds: ["u-1", "u-2"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "replay-completed-seed",
      nowMs: 1_760_000_000_000,
    });
    const spoiler = createArenaEvent({
      matchId: "replay-completed-api",
      tournamentId: "tournament-complete",
      gameType: "quiz_arena",
      type: "round.completed",
      seq: 1,
      occurredAtMs: 1_760_000_001_000,
      idempotencyKey: "replay-completed-1",
      payload: { nextRoundBracket: ["FINAL-1"], futureMatchups: ["u-1-vs-u-9"] },
    });
    await service.registerMatch({
      matchId: "replay-completed-api",
      tournamentId: "tournament-complete",
      status: "completed",
      initialEngine: { gameType: "quiz_arena", state: { ...state, phase: "completed" } },
      initialEvents: [spoiler],
    });

    // The caller says the tournament is active, but trusted server state takes precedence.
    const response = await handlers.getReplay(
      new Request("https://trc.test/api/arena/matches/replay-completed-api/replay?tournamentActive=1"),
      "replay-completed-api"
    );
    expect(response.status).toBe(200);
    const replay = await response.json();
    expect(replay.events[0]?.payload.nextRoundBracket).toEqual(["FINAL-1"]);
    expect(replay.events[0]?.payload.futureMatchups).toEqual(["u-1-vs-u-9"]);
  });

  it("keeps tournament replay spoilers hidden when trusted status lookup fails", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: null, isStaff: false }),
      resolveTournamentStillActive: async () => { throw new Error("database unavailable"); },
      now: () => 1_760_000_050_000,
    });
    const { state } = createQuizArenaMatch({
      matchId: "replay-lookup-error",
      mode: "duel_1v1",
      tournamentId: "tournament-unknown",
      participantIds: ["u-1", "u-2"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "replay-lookup-error-seed",
      nowMs: 1_760_000_000_000,
    });
    const spoiler = createArenaEvent({
      matchId: "replay-lookup-error",
      tournamentId: "tournament-unknown",
      gameType: "quiz_arena",
      type: "round.completed",
      seq: 1,
      occurredAtMs: 1_760_000_001_000,
      idempotencyKey: "replay-lookup-error-1",
      payload: { nextRoundBracket: ["SF-1"], futureMatchups: ["u-1-vs-u-9"] },
    });
    await service.registerMatch({
      matchId: "replay-lookup-error",
      tournamentId: "tournament-unknown",
      status: "completed",
      initialEngine: { gameType: "quiz_arena", state: { ...state, phase: "completed" } },
      initialEvents: [spoiler],
    });

    const response = await handlers.getReplay(
      new Request("https://trc.test/api/arena/matches/replay-lookup-error/replay?tournamentActive=0"),
      "replay-lookup-error"
    );
    expect(response.status).toBe(200);
    const replay = await response.json();
    expect(replay.events[0]?.payload.nextRoundBracket).toBeUndefined();
    expect(replay.events[0]?.payload.futureMatchups).toBeUndefined();
  });

  it("lists public match summaries without exposing authoritative engine state", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: null, isStaff: false }),
      now: () => 1_760_000_050_000,
    });
    const { state } = createQuizArenaMatch({
      matchId: "lobby-live-1",
      mode: "duel_1v1",
      participantIds: ["u-1", "u-2"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "lobby-seed-1",
      nowMs: 1_760_000_000_000,
    });
    await service.registerMatch({
      matchId: "lobby-live-1",
      status: "live",
      broadcastDelayMs: 5_000,
      initialEngine: { gameType: "quiz_arena", state },
    });

    const response = await handlers.listMatches(
      new Request("https://trc.test/api/arena/matches?status=live&limit=10")
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0]).toMatchObject({
      matchId: "lobby-live-1",
      gameType: "quiz_arena",
      status: "live",
      broadcastDelayMs: 5_000,
    });
    expect(body.matches[0].engine).toBeUndefined();
    expect(body.matches[0].authoritative_state).toBeUndefined();
    expect(body.matches[0].processedActions).toBeUndefined();
  });

  it("lets a participant abandon a live match and refuses a second cancel release", async () => {
    let currentAuth: ArenaRequestAuth = { userId: "u-alpha", isStaff: false };
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => currentAuth,
      serverRngSalt: "test-salt",
      now: () => 1_760_000_100_000,
    });
    const { state } = createQuizArenaMatch({
      matchId: "http-abandon-1",
      mode: "duel_1v1",
      participantIds: ["u-alpha", "u-beta"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 1,
      seed: "abandon-http",
      nowMs: 1_760_000_000_000,
    });
    await service.registerMatch({
      matchId: "http-abandon-1",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state },
    });

    currentAuth = { userId: "u-stranger", isStaff: false };
    const forbidden = await handlers.cancelMatch(
      new Request("http://localhost/api/arena/matches/http-abandon-1/cancel", {
        method: "POST",
        body: JSON.stringify({ reason: "leave" }),
      }),
      "http-abandon-1"
    );
    expect(forbidden.status).toBe(403);

    currentAuth = { userId: "u-alpha", isStaff: false };
    const abandoned = await handlers.cancelMatch(
      new Request("http://localhost/api/arena/matches/http-abandon-1/cancel", {
        method: "POST",
        body: JSON.stringify({
          reason: "stuck_live",
          clientActionId: "abandon-http-abandon-1",
        }),
      }),
      "http-abandon-1"
    );
    expect(abandoned.status).toBe(200);
    const abandonedBody = await abandoned.json();
    expect(abandonedBody).toMatchObject({
      ok: true,
      status: "cancelled",
      cancelledNow: true,
      alreadyTerminal: false,
    });

    const again = await handlers.cancelMatch(
      new Request("http://localhost/api/arena/matches/http-abandon-1/cancel", {
        method: "POST",
        body: JSON.stringify({
          reason: "stuck_live",
          clientActionId: "abandon-http-abandon-1",
        }),
      }),
      "http-abandon-1"
    );
    expect(again.status).toBe(200);
    const againBody = await again.json();
    expect(againBody.alreadyTerminal).toBe(true);
    expect(againBody.cancelledNow).toBe(false);
    expect(againBody.status).toBe("cancelled");

    currentAuth = { userId: "staff-1", isStaff: true };
    const staffRetry = await handlers.cancelMatch(
      new Request("http://localhost/api/arena/matches/http-abandon-1/cancel", {
        method: "POST",
        body: JSON.stringify({ reason: "staff_cleanup" }),
      }),
      "http-abandon-1"
    );
    expect(staffRetry.status).toBe(200);
    expect((await staffRetry.json()).alreadyTerminal).toBe(true);
  });

});