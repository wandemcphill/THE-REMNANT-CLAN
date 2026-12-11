import { describe, expect, it } from "vitest";
import { createArenaEvent } from "./events";
import { ArenaMatchCoordinator, buildFairReplayBundle } from "./match-orchestrator";
import { createPenaltyRound } from "@/lib/games/penalty-clash";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";
import type { QuestionRecord } from "@/lib/arena/question-bank";

describe("ArenaMatchCoordinator & fair replay", () => {
  it("deduplicates duplicate Penalty Clash actions and conceals picks until reveal", () => {
    const coordinator = new ArenaMatchCoordinator(
      {
        gameType: "penalty_clash",
        state: createPenaltyRound({
          matchId: "pc-coord-1",
          tournamentId: "tourn-1",
          round: 1,
          shooterId: "shooter-a",
          keeperId: "keeper-b",
        }),
        scores: { "shooter-a": 0, "keeper-b": 0 },
        seq: 0,
      },
      [],
      2_000 // 2s broadcast delay for spectators
    );

    const lock1 = coordinator.dispatch({
      clientActionId: "act-shoot-1",
      occurredAtMs: 1_000,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "shooter-a", zone: 4 },
    });
    expect(lock1.deduplicated).toBe(false);

    // Retry with same clientActionId
    const retry = coordinator.dispatch({
      clientActionId: "act-shoot-1",
      occurredAtMs: 1_100,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "shooter-a", zone: 4 },
    });
    expect(retry.deduplicated).toBe(true);

    // Spectator & keeper cannot see shooter zone 4 before reveal!
    const keeperView = coordinator.projectForViewer({
      viewerRole: "contestant",
      viewerUserId: "keeper-b",
      mode: "low_data",
    });
    expect(keeperView.penaltyRound?.shooterLocked).toBe(true);
    expect(keeperView.penaltyRound?.shooterZone).toBeUndefined();

    // Keeper chooses corner 0 -> center shot beats keeper move-away -> goal
    coordinator.dispatch({
      clientActionId: "act-keep-1",
      occurredAtMs: 1_500,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "keeper-b", zone: 0 },
    });
    const resolved = coordinator.dispatch({
      clientActionId: "act-resolve-1",
      occurredAtMs: 2_000,
      lowDataMode: true,
      action: { gameType: "penalty_clash", type: "resolve_round" },
    });
    expect(resolved.emittedEvents.map((e) => e.type)).toContain("goal.scored");

    // During 2s broadcast delay (at nowMs = 3_000), delayed spectator receives 0 events; at 4_500 gets all
    const earlyReconnect = coordinator.reconnectFromSeq({
      lastAckSeq: 0,
      nowMs: 3_000,
      mode: "low_data",
      viewerRole: "spectator",
    });
    expect(earlyReconnect.deltaEvents).toHaveLength(1);
    expect(earlyReconnect.deltaEvents[0]?.type).toBe("penalty.choice_locked");
    expect(earlyReconnect.deltaEvents[0]?.payload.shooterZone).toBeUndefined();

    const afterDelay = coordinator.reconnectFromSeq({
      lastAckSeq: 0,
      nowMs: 4_500,
      mode: "low_data",
      viewerRole: "spectator",
    });
    expect(afterDelay.deltaEvents).toHaveLength(4);
    expect(afterDelay.deltaEvents[1]?.visualHints).toBeUndefined();
  });

  it("auto-advances quiz rounds after both answers so multi-question matches can complete", () => {
    const bank: QuestionRecord[] = [
      {
        id: "q1",
        questionFamilyId: "fam-1",
        prompt: "Q1?",
        options: ["a", "b", "c", "d"],
        correctIndex: 0,
        explanation: "a",
        category: "history",
        subcategory: "x",
        difficulty: "easy",
        source: "TRC",
        provenance: "verified",
        reviewStatus: "approved",
        language: "en",
        collections: ["naija_quiz"],
      },
      {
        id: "q2",
        questionFamilyId: "fam-2",
        prompt: "Q2?",
        options: ["a", "b", "c", "d"],
        correctIndex: 1,
        explanation: "b",
        category: "history",
        subcategory: "x",
        difficulty: "easy",
        source: "TRC",
        provenance: "verified",
        reviewStatus: "approved",
        language: "en",
        collections: ["naija_quiz"],
      },
    ];
    const { state, events } = createQuizArenaMatch({
      matchId: "qa-orch-advance",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank,
      questionCount: 2,
      seed: "orch-advance",
      nowMs: 1_000,
      config: { questionDurationMs: 10_000 },
    });
    const coordinator = new ArenaMatchCoordinator(
      { gameType: "quiz_arena", state },
      events,
      0
    );

    coordinator.dispatch({
      clientActionId: "u1-r0",
      occurredAtMs: 2_000,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u1",
        selectedIndex: 0,
      },
    });
    const afterBoth = coordinator.dispatch({
      clientActionId: "u2-r0",
      occurredAtMs: 2_500,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u2",
        selectedIndex: 0,
      },
    });
    expect(afterBoth.nextEngine.gameType).toBe("quiz_arena");
    if (afterBoth.nextEngine.gameType !== "quiz_arena") return;
    expect(afterBoth.nextEngine.state.phase).toBe("round_open");
    expect(afterBoth.nextEngine.state.roundIndex).toBe(1);
    expect(afterBoth.emittedEvents.some((e) => e.type === "round.completed")).toBe(true);
    expect(afterBoth.emittedEvents.some((e) => e.type === "question.presented")).toBe(true);

    coordinator.dispatch({
      clientActionId: "u1-r1",
      occurredAtMs: 3_000,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u1",
        selectedIndex: 1,
      },
    });
    const finished = coordinator.dispatch({
      clientActionId: "u2-r1",
      occurredAtMs: 3_500,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u2",
        selectedIndex: 1,
      },
    });
    expect(finished.nextEngine.gameType).toBe("quiz_arena");
    if (finished.nextEngine.gameType !== "quiz_arena") return;
    expect(finished.nextEngine.state.phase).toBe("completed");
  });

  it("blocks replays before match completion and scrubs active tournament spoilers", () => {
    const evt = createArenaEvent({
      matchId: "m-rep-1",
      tournamentId: "t-active",
      gameType: "quiz_arena",
      type: "winner.confirmed",
      seq: 1,
      occurredAtMs: 1_000,
      idempotencyKey: "rep-win-1",
      payload: {
        winnerId: "u1",
        nextRoundBracket: { secret: "finalist" },
        futureMatchups: ["u1-vs-u9"],
      },
    });

    const liveBlocked = buildFairReplayBundle({
      matchId: "m-rep-1",
      matchStatus: "live",
      events: [evt],
      mode: "low_data",
      tournamentStillActive: true,
      nowMs: 5_000,
    });
    expect(liveBlocked.replayReady).toBe(false);

    const fairReplay = buildFairReplayBundle({
      matchId: "m-rep-1",
      matchStatus: "completed",
      events: [evt],
      mode: "low_data",
      tournamentStillActive: true,
      nowMs: 5_000,
    });
    expect(fairReplay.replayReady).toBe(true);
    expect(fairReplay.events[0]?.payload.nextRoundBracket).toBeUndefined();
    expect(fairReplay.events[0]?.payload.futureMatchups).toBeUndefined();
  });
});
