import { describe, expect, it } from "vitest";
import { createArenaEvent } from "@/lib/arena/events";
import { createArenaHttpHandlers } from "@/lib/arena/http-handlers";
import { ArenaMatchCoordinator } from "@/lib/arena/match-orchestrator";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import { CHALLENGE_GAME_CONFIG } from "@/lib/challenges/challenge-service";
import { createChaseMatch } from "@/lib/games/chase";
import { CHASE_QUESTION_SEED_PACK } from "@/lib/games/chase-question-seed";
import { createDiceRaceState } from "@/lib/games/dice-race";
import { createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { createGameShowState, startTurnQuestion } from "@/lib/games/game-show";
import { createPenaltyRound } from "@/lib/games/penalty-clash";
import { createQuizArenaMatch, projectQuizArenaForViewer } from "@/lib/games/quiz-arena";
import { createRollAndDropState } from "@/lib/games/roll-and-drop";
import { notificationHref } from "@/lib/notifications/href";
import {
  STICKER_ITEMS_SEED,
  STICKER_PACKS_SEED,
} from "@/lib/stickers/catalog-seed";

describe("Platform Forensic Audit P0/P1 Remediation Regression Suite", () => {
  it("strips chaseView, gameShowView, and board states during fair broadcast delay", async () => {
    const store = new InMemoryArenaStore();
    const service = new ArenaServerService(store);
    const chase = createChaseMatch({
      matchId: "chase-delay-1",
      mode: "chase_2p",
      participantIds: ["u-a", "u-b"],
      bank: CHASE_QUESTION_SEED_PACK,
      seed: "delay-seed-1",
      nowMs: 1_000_000,
    });
    await service.registerMatch({
      matchId: "chase-delay-1",
      status: "live",
      broadcastDelayMs: 15_000,
      initialEngine: { gameType: "chase", state: chase, seq: 1 },
      initialEvents: [
        createArenaEvent({
          matchId: "chase-delay-1",
          gameType: "chase",
          type: "match.started",
          seq: 1,
          occurredAtMs: 1_000_000,
          broadcastDelayMs: 15_000,
          visibility: "public",
          idempotencyKey: "chase-delay-1:start",
          payload: {},
        }),
      ],
    });

    const delayed = await service.getViewerSnapshot({
      matchId: "chase-delay-1",
      nowMs: 1_005_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(delayed.snapshot.broadcastPending).toBe(true);
    expect(delayed.snapshot.chaseView).toBeUndefined();
    expect(delayed.snapshot.gameShowMeta).toBeUndefined();
    expect(delayed.snapshot.gameShowView).toBeUndefined();
    expect(delayed.broadcastDelayMs).toBe(15_000);

    const released = await service.getViewerSnapshot({
      matchId: "chase-delay-1",
      nowMs: 1_016_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(released.snapshot.broadcastPending).toBeUndefined();
    expect(released.snapshot.chaseView).toBeDefined();
  });

  it("projects all 4 board/show stages instead of projection_only", () => {
    const gsBase = createGameShowState({
      matchId: "gs-1",
      contestantIds: ["u1", "u2"],
      questions: NAIJA_QUIZ_SEED_PACK.slice(0, 3).map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        options: [...q.options],
        correctIndex: q.correctIndex,
        explanation: q.explanation,
      })),
    });
    const gsStarted = startTurnQuestion(gsBase, "u1", 1000);
    const gsProj = new ArenaMatchCoordinator({
      gameType: "quiz_game_show",
      state: gsStarted.nextState,
    }).projectForViewer({ viewerRole: "spectator", mode: "full_broadcast" });
    expect(gsProj.gameShowView).toBeDefined();
    expect(gsProj.gameShowView?.currentQuestion?.correctIndex).toBeUndefined();

    const drProj = new ArenaMatchCoordinator({
      gameType: "dice_race",
      state: createDiceRaceState({ matchId: "dr-1", playerIds: ["u1", "u2"] }),
      seq: 1,
    }).projectForViewer({ viewerRole: "spectator", mode: "full_broadcast" });
    expect(drProj.diceRaceState).toBeDefined();

    const dzProj = new ArenaMatchCoordinator({
      gameType: "drop_zone",
      state: createCoinPusherMatch({
        matchId: "dz-1",
        mode: "public",
        seats: [
          { playerId: "u1", displayName: "U1", initials: "U1", accentColor: "#D4AF37", isComputer: false },
          { playerId: "u2", displayName: "U2", initials: "U2", accentColor: "#38BDF8", isComputer: false },
        ],
      }),
      seq: 1,
    }).projectForViewer({ viewerRole: "spectator", mode: "full_broadcast" });
    expect(dzProj.dropZoneState).toBeDefined();

    const rdProj = new ArenaMatchCoordinator({
      gameType: "roll_and_drop",
      state: createRollAndDropState({ matchId: "rd-1", playerIds: ["u1", "u2"] }),
      seq: 1,
    }).projectForViewer({ viewerRole: "spectator", mode: "full_broadcast" });
    expect(rdProj.rollAndDropState).toBeDefined();
  });

  it("runs self-service autoResolve penalty_clash match end-to-end without staff", async () => {
    const store = new InMemoryArenaStore();
    const service = new ArenaServerService(store);
    const matchId = "pen-self-1";
    await service.registerMatch({
      matchId,
      status: "live",
      broadcastDelayMs: 0,
      initialEngine: {
        gameType: "penalty_clash",
        state: createPenaltyRound({
          matchId,
          round: 1,
          shooterId: "u1",
          keeperId: "u2",
        }),
        scores: { u1: 0, u2: 0 },
        seq: 1,
        maxRounds: 2,
        autoResolve: true,
        status: "live",
        winnerId: null,
      },
      initialEvents: [],
    });

    let activeUser = "u1";
    const handlers = createArenaHttpHandlers({
      service,
      resolveAuth: async () => ({ userId: activeUser, isStaff: false }),
      now: () => 5000,
    });

    const postAction = async (userId: string, clientActionId: string, action: Record<string, unknown>) => {
      activeUser = userId;
      return handlers.dispatchAction(
        new Request("http://localhost/api/arena/matches/pen-self-1/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientActionId, action }),
        }),
        matchId,
      );
    };

    // Round 1: u1 shoots zone 0, u2 dives zone 8 -> auto-resolves as goal for u1
    expect((await postAction("u1", "a1", { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 0 })).status).toBe(200);
    expect((await postAction("u2", "a2", { gameType: "penalty_clash", type: "lock_choice", userId: "u2", zone: 8 })).status).toBe(200);

    const afterR1 = await service.getViewerSnapshot({
      matchId,
      nowMs: 5_100,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(afterR1.snapshot.penaltyRound?.revealed).toBe(true);
    expect(afterR1.snapshot.penaltyRound?.outcome).toBe("goal");
    expect(afterR1.snapshot.scores.u1).toBe(1);

    // Participant u1 (non-staff) advances to next round on autoResolve match
    const nextRes = await postAction("u1", "a3", { gameType: "penalty_clash", type: "next_round" });
    expect(nextRes.status).toBe(200);

    // Round 2 (swapped: u2 shoots zone 4, u1 saves zone 4) -> u1 wins 1-0!
    expect((await postAction("u2", "a4", { gameType: "penalty_clash", type: "lock_choice", userId: "u2", zone: 4 })).status).toBe(200);
    expect((await postAction("u1", "a5", { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 4 })).status).toBe(200);

    const finalSnap = await service.getViewerSnapshot({
      matchId,
      nowMs: 5_200,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(finalSnap.snapshot.status).toBe("completed");
    expect(finalSnap.snapshot.winnerId).toBe("u1");
  });

  it("surfaces previous round answer/explanation on Quiz Arena Q2+", () => {
    const built = createQuizArenaMatch({
      matchId: "qa-reveal-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: NAIJA_QUIZ_SEED_PACK,
      questionCount: 3,
      seed: "qa-seed-1",
      nowMs: 10_000,
    });
    const coord = new ArenaMatchCoordinator({ gameType: "quiz_arena", state: built.state });
    coord.dispatch({
      clientActionId: "q1-u1",
      occurredAtMs: 11_000,
      action: { gameType: "quiz_arena", type: "submit_answer", userId: "u1", selectedIndex: 0 },
    });
    coord.dispatch({
      clientActionId: "q1-u2",
      occurredAtMs: 12_000,
      action: { gameType: "quiz_arena", type: "submit_answer", userId: "u2", selectedIndex: 1 },
    });
    const proj = projectQuizArenaForViewer(
      (coord.getEngine() as { gameType: "quiz_arena"; state: typeof built.state }).state,
      { viewerRole: "spectator", mode: "full_broadcast" },
    );
    expect(proj.round).toBe(2);
    expect(proj.lastRoundReveal).toBeTruthy();
    expect(proj.lastRoundReveal?.round).toBe(1);
    expect(proj.lastRoundReveal?.correctOption.length).toBeGreaterThan(0);
  });

  it("maps gift/sticker/gifter notification links and removes broken box_battle Arena challenge", () => {
    expect(notificationHref({ context_type: "trc_gifts" })).toBe("/wallet");
    expect(notificationHref({ context_type: "trc_sticker_packs" })).toBe("/stickers");
    expect(notificationHref({ context_type: "trc_gifter_tier_config" })).toBe("/leaderboards");
    expect(CHALLENGE_GAME_CONFIG.box_battle).toBeUndefined();
    expect(CHALLENGE_GAME_CONFIG.penalty_clash?.modes[0]?.id).toBe("penalty_1v1");
  });

  it("ensures balanced sticker pack value, dedicated collector cover, Hausa entries, and native-review gating", () => {
    const goldPack = STICKER_PACKS_SEED.find((p) => p.slug === "trc-gold-limited-ed");
    expect(goldPack?.coverAssetUrl).toBe("/stickers/trc/trc-crown-mvp.svg");
    const goldApproved = STICKER_ITEMS_SEED.filter(
      (s) => s.packSlug === "trc-gold-limited-ed" && s.approvalStatus === "approved",
    );
    expect(goldApproved.length).toBeGreaterThanOrEqual(5);

    const hustleApproved = STICKER_ITEMS_SEED.filter(
      (s) => s.packSlug === "football-hustle-love-vol-1" && s.approvalStatus === "approved",
    );
    expect(hustleApproved.length).toBeGreaterThanOrEqual(8);

    const hausaItems = STICKER_ITEMS_SEED.filter((s) => s.categorySlug === "hausa-expressions");
    expect(hausaItems.length).toBeGreaterThanOrEqual(4);

    // Zero pending_native_review stickers may be auto-approved for live sale
    const leakedPending = STICKER_ITEMS_SEED.filter(
      (s) => s.culturalVerificationStatus === "pending_native_review" && s.approvalStatus === "approved",
    );
    expect(leakedPending).toHaveLength(0);
  });
});
