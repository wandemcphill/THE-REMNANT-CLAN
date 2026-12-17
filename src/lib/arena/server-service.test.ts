import { describe, expect, it, vi } from "vitest";
import { createArenaEvent } from "@/lib/arena/events";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";
import type { QuestionRecord } from "@/lib/arena/question-bank";
import { createPenaltyRound } from "@/lib/games/penalty-clash";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";
import { createCoinPusherMatch } from "@/lib/games/coin-pusher/match";
import { createRollAndDropState } from "@/lib/games/roll-and-drop";
import { createGameShowState } from "@/lib/games/game-show";
import type { ArenaPrizeLedgerPort } from "@/lib/monetization/arena-prize-ledger";
import { transitionPrizeFunding, type PrizeFundingRecord } from "@/lib/monetization/prize-funding";

function makeBank(): QuestionRecord[] {
  return [
    {
      id: "q-nigeria-1",
      questionFamilyId: "fam-nigeria-republic",
      prompt: "In what year did Nigeria become a republic?",
      options: ["1960", "1963", "1966", "1979"],
      correctIndex: 1,
      explanation: "Nigeria became a republic on 1 October 1963.",
      category: "history",
      subcategory: "independence",
      difficulty: "easy",
      source: "TRC Editorial",
      provenance: "verified_archive",
      reviewStatus: "approved",
      language: "en",
      collections: ["naija_quiz"],
    },
    {
      id: "q-nigeria-2",
      questionFamilyId: "fam-nigeria-capital",
      prompt: "Which city is Nigeria's federal capital?",
      options: ["Lagos", "Ibadan", "Abuja", "Kano"],
      correctIndex: 2,
      explanation: "Abuja is the capital.",
      category: "geography",
      subcategory: "cities",
      difficulty: "easy",
      source: "TRC Editorial",
      provenance: "verified_archive",
      reviewStatus: "approved",
      language: "en",
      collections: ["naija_quiz"],
    },
    {
      id: "q-nigeria-3",
      questionFamilyId: "fam-nigeria-currency",
      prompt: "What is Nigeria's currency?",
      options: ["Cedi", "Naira", "Rand", "Shilling"],
      correctIndex: 1,
      explanation: "The naira is Nigeria's currency.",
      category: "economy",
      subcategory: "currency",
      difficulty: "easy",
      source: "TRC Editorial",
      provenance: "verified_archive",
      reviewStatus: "approved",
      language: "en",
      collections: ["naija_quiz"],
    },
  ];
}

describe("ArenaServerService", () => {
  it("blocks prize-funded matches backed only by projected/unreconciled revenue and allows reconciled reserves", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-prize-gate",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-gate",
      nowMs: 1000,
    });

    const projectedFunding: PrizeFundingRecord = {
      eventId: "qa-prize-gate",
      sponsorId: "sp-1",
      status: "projected",
      projectedRevenueNgn: 100_000,
      earnedRevenueNgn: 0,
      reconciledReceiptNgn: 0,
      requiredPrizePoolTrc: 5000,
      reservedTrc: 0,
      reconciliationRef: null,
    };

    await expect(
      service.registerMatch({
        matchId: "qa-prize-gate",
        initialEngine: { gameType: "quiz_arena", state: quiz },
        prizeFunding: projectedFunding,
      })
    ).rejects.toThrow(/unreconciled/i);

    const reconciled = transitionPrizeFunding(projectedFunding, {
      type: "reconcile_receipt",
      amountNgn: 100_000,
      ref: "RCPT-2026-01",
    });
    const reserved = transitionPrizeFunding(reconciled, { type: "reserve_trc", trcAmount: 5000 });
    const funded = transitionPrizeFunding(reserved, { type: "mark_prize_funded" });

    const created = await service.registerMatch({
      matchId: "qa-prize-gate",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      prizeFunding: funded,
    });
    expect(created.prizeFunding?.status).toBe("prize_funded");
  });

  it("enforces idempotency across dispatches, conceals hidden zones before reveal, and produces <5 KB low-data snapshots", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const penalty = createPenaltyRound({
      matchId: "pc-srv-1",
      round: 1,
      shooterId: "u-shooter",
      keeperId: "u-keeper",
    });

    await service.registerMatch({
      matchId: "pc-srv-1",
      broadcastDelayMs: 3000,
      initialEngine: { gameType: "penalty_clash", state: penalty, scores: { "u-shooter": 0 }, seq: 0 },
    });

    const shotRes = await service.dispatchCommand({
      matchId: "pc-srv-1",
      clientActionId: "act-shoot-1",
      occurredAtMs: 2000,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u-shooter", zone: 2 },
    });
    expect(shotRes.deduplicated).toBe(false);
    expect(shotRes.highestSeq).toBe(1);

    // Duplicate retry with identical clientActionId does not double-mutate
    const retryRes = await service.dispatchCommand({
      matchId: "pc-srv-1",
      clientActionId: "act-shoot-1",
      occurredAtMs: 2050,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u-shooter", zone: 2 },
    });
    expect(retryRes.deduplicated).toBe(true);

    // Keeper & spectators cannot see shooterZone before reveal
    const keeperView = await service.getViewerSnapshot({
      matchId: "pc-srv-1",
      nowMs: 2100,
      mode: "low_data",
      viewerRole: "contestant",
      viewerUserId: "u-keeper",
    });
    expect(keeperView.snapshot.penaltyRound?.shooterLocked).toBe(true);
    expect(keeperView.snapshot.penaltyRound?.shooterZone).toBeUndefined();
    expect(keeperView.payloadBytes).toBeLessThan(5120);

    const keeperLock = await service.dispatchCommand({
      matchId: "pc-srv-1",
      clientActionId: "act-keep-1",
      occurredAtMs: 2200,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u-keeper", zone: 0 },
    });
    expect(keeperLock.highestSeq).toBe(2);
    await service.dispatchCommand({
      matchId: "pc-srv-1",
      clientActionId: "act-resolve-1",
      occurredAtMs: 2500,
      lowDataMode: true,
      action: { gameType: "penalty_clash", type: "resolve_round" },
    });

    // Respect broadcast delay: at nowMs=3000, events visibleAt (2500+3000=5500) are not yet emitted to delayed spectators
    const delayed = await service.getViewerSnapshot({
      matchId: "pc-srv-1",
      lastAckSeq: 0,
      nowMs: 3000,
      mode: "low_data",
      viewerRole: "spectator",
    });
    expect(delayed.deltaEvents).toHaveLength(0);
    expect(delayed.snapshot.broadcastPending).toBe(true);
    expect(delayed.snapshot.scores).toEqual({});
    expect(delayed.snapshot.activeQuestion).toBeNull();
    expect(delayed.snapshot.penaltyRound).toBeNull();

    const released = await service.getViewerSnapshot({
      matchId: "pc-srv-1",
      lastAckSeq: 0,
      nowMs: 6000,
      mode: "low_data",
      viewerRole: "spectator",
    });
    expect(released.deltaEvents.length).toBeGreaterThan(0);
    expect(released.snapshot.broadcastPending).toBeUndefined();
    expect(released.snapshot.scores["u-shooter"]).toBe(1);
    expect(released.payloadBytes).toBeLessThan(5120);
  });

  it("suppresses tournament bracket spoilers in fair replay while a tournament remains active", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-replay-1",
      mode: "duel_1v1",
      tournamentId: "tour-1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-replay",
      nowMs: 1000,
    });
    const publicStart = createArenaEvent({
      matchId: "qa-replay-1",
      tournamentId: "tour-1",
      gameType: "quiz_arena",
      seq: 1,
      occurredAtMs: 1000,
      idempotencyKey: "evt-start-1",
      type: "match.started",
      payload: { participants: ["u1", "u2"] },
    });
    const spoilerReveal = createArenaEvent({
      matchId: "qa-replay-1",
      tournamentId: "tour-1",
      gameType: "quiz_arena",
      seq: 2,
      occurredAtMs: 1500,
      idempotencyKey: "evt-round-1",
      type: "round.completed",
      payload: { nextRoundBracket: ["SF-1"], futureMatchups: ["u1 vs u3"] },
    });

    await service.registerMatch({
      matchId: "qa-replay-1",
      tournamentId: "tour-1",
      status: "completed",
      initialEngine: { gameType: "quiz_arena", state: { ...quiz, phase: "completed" } },
      initialEvents: [publicStart, spoilerReveal],
    });

    const activeReplay = await service.getFairReplay({
      matchId: "qa-replay-1",
      mode: "low_data",
      tournamentStillActive: true,
      nowMs: 10_000,
    });
    expect(activeReplay.replayReady).toBe(true);
    const activeRoundEvent = activeReplay.events.find((e) => e.type === "round.completed");
    expect(activeRoundEvent?.payload.nextRoundBracket).toBeUndefined();
    expect(activeRoundEvent?.payload.futureMatchups).toBeUndefined();

    const completedReplay = await service.getFairReplay({
      matchId: "qa-replay-1",
      mode: "full_broadcast",
      tournamentStillActive: false,
      nowMs: 10_000,
    });
    const completedRoundEvent = completedReplay.events.find((e) => e.type === "round.completed");
    expect(completedRoundEvent?.payload.nextRoundBracket).toEqual(["SF-1"]);
  });

  it("cancels a stuck live match, voids prize funding, and is idempotent on repeat cancel", async () => {
    const store = new InMemoryArenaStore();
    const service = new ArenaServerService(store);
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-abandon-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-abandon",
      nowMs: 1000,
    });

    let funding: PrizeFundingRecord = {
      eventId: "qa-abandon-1",
      sponsorId: "sp-1",
      status: "projected",
      projectedRevenueNgn: 50_000,
      earnedRevenueNgn: 0,
      reconciledReceiptNgn: 0,
      requiredPrizePoolTrc: 1000,
      reservedTrc: 0,
      reconciliationRef: null,
    };
    funding = transitionPrizeFunding(funding, {
      type: "reconcile_receipt",
      amountNgn: 50_000,
      ref: "RCPT-ABANDON",
    });
    funding = transitionPrizeFunding(funding, { type: "reserve_trc", trcAmount: 1000 });
    funding = transitionPrizeFunding(funding, { type: "mark_prize_funded" });

    await service.registerMatch({
      matchId: "qa-abandon-1",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      prizeFunding: funding,
    });

    const first = await service.cancelMatch({
      matchId: "qa-abandon-1",
      reason: "stuck_live",
      clientActionId: "cancel-qa-abandon-1",
      occurredAtMs: 5000,
    });
    expect(first.cancelledNow).toBe(true);
    expect(first.alreadyTerminal).toBe(false);
    expect(first.status).toBe("cancelled");

    const after = await service.getMatchRecord("qa-abandon-1");
    expect(after?.status).toBe("cancelled");
    expect(after?.prizeFunding?.status).toBe("cancelled_refunded");
    expect(after?.events.filter((e) => e.type === "match.cancelled")).toHaveLength(1);

    const second = await service.cancelMatch({
      matchId: "qa-abandon-1",
      reason: "stuck_live_again",
      clientActionId: "cancel-qa-abandon-1",
      occurredAtMs: 6000,
    });
    expect(second.alreadyTerminal).toBe(true);
    expect(second.cancelledNow).toBe(false);
    expect(second.status).toBe("cancelled");

    const afterRetry = await service.getMatchRecord("qa-abandon-1");
    expect(afterRetry?.events.filter((e) => e.type === "match.cancelled")).toHaveLength(1);

    const third = await service.cancelMatch({
      matchId: "qa-abandon-1",
      reason: "other-key",
      clientActionId: "cancel-qa-abandon-1-other",
      occurredAtMs: 7000,
    });
    expect(third.alreadyTerminal).toBe(true);
    expect(third.cancelledNow).toBe(false);
    expect((await service.getMatchRecord("qa-abandon-1"))?.events.filter((e) => e.type === "match.cancelled")).toHaveLength(1);

    await expect(
      service.dispatchCommand({
        matchId: "qa-abandon-1",
        clientActionId: "post-cancel",
        occurredAtMs: 8000,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId: "u1",
          selectedIndex: 0,
        },
      })
    ).rejects.toThrow(/cancelled/i);
  });

  it("leaves a completed match untouched when cancel is requested", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-done-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-done",
      nowMs: 1000,
    });
    await service.registerMatch({
      matchId: "qa-done-1",
      status: "completed",
      initialEngine: { gameType: "quiz_arena", state: { ...quiz, phase: "completed" } },
    });

    const result = await service.cancelMatch({
      matchId: "qa-done-1",
      reason: "too_late",
      clientActionId: "cancel-done",
    });
    expect(result.alreadyTerminal).toBe(true);
    expect(result.cancelledNow).toBe(false);
    expect(result.status).toBe("completed");
    expect((await service.getMatchRecord("qa-done-1"))?.status).toBe("completed");
  });

  it("plays a multi-question duel to completed without sticking in round_revealed", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz, events } = createQuizArenaMatch({
      matchId: "qa-complete-requeue",
      mode: "duel_1v1",
      participantIds: ["u-a", "u-b"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 2,
      seed: "seed-complete-requeue",
      nowMs: 1_000,
      config: { questionDurationMs: 10_000 },
    });
    await service.registerMatch({
      matchId: "qa-complete-requeue",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      initialEvents: events,
    });

    let t = 2_000;
    for (let round = 0; round < 2; round += 1) {
      const before = await service.getMatchRecord("qa-complete-requeue");
      expect(before?.status).toBe("live");
      expect(before?.engine.gameType).toBe("quiz_arena");
      if (before?.engine.gameType !== "quiz_arena") return;
      expect(before.engine.state.phase).toBe("round_open");
      expect(before.engine.state.roundIndex).toBe(round);
      const correct = before.engine.state.questions[round].correctIndex;

      await service.dispatchCommand({
        matchId: "qa-complete-requeue",
        clientActionId: `a-r${round}`,
        occurredAtMs: t,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId: "u-a",
          selectedIndex: correct,
        },
      });
      t += 500;
      const last = await service.dispatchCommand({
        matchId: "qa-complete-requeue",
        clientActionId: `b-r${round}`,
        occurredAtMs: t,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId: "u-b",
          selectedIndex: correct,
        },
      });
      t += 1_000;

      if (round === 0) {
        expect(last.status).toBe("live");
        const mid = await service.getMatchRecord("qa-complete-requeue");
        expect(mid?.engine.gameType).toBe("quiz_arena");
        if (mid?.engine.gameType === "quiz_arena") {
          expect(mid.engine.state.phase).toBe("round_open");
          expect(mid.engine.state.roundIndex).toBe(1);
        }
      } else {
        expect(last.status).toBe("completed");
      }
    }

    const done = await service.getMatchRecord("qa-complete-requeue");
    expect(done?.status).toBe("completed");
    expect(done?.engine.gameType).toBe("quiz_arena");
    if (done?.engine.gameType === "quiz_arena") {
      expect(done.engine.state.phase).toBe("completed");
      expect(done.engine.state.winnerId).toBeTruthy();
    }

    await expect(
      service.dispatchCommand({
        matchId: "qa-complete-requeue",
        clientActionId: "after-complete",
        occurredAtMs: t,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId: "u-a",
          selectedIndex: 0,
        },
      })
    ).rejects.toThrow(/completed/i);

    const cancel = await service.cancelMatch({
      matchId: "qa-complete-requeue",
      reason: "should_noop",
      clientActionId: "cancel-after-complete",
    });
    expect(cancel.alreadyTerminal).toBe(true);
    expect(cancel.status).toBe("completed");
    expect((await service.getMatchRecord("qa-complete-requeue"))?.status).toBe("completed");
  });

  it("closes a timed-out quiz round on snapshot poll and can finish the match", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz, events } = createQuizArenaMatch({
      matchId: "qa-timeout-finish",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-timeout",
      nowMs: 1_000,
      config: { questionDurationMs: 5_000 },
    });
    await service.registerMatch({
      matchId: "qa-timeout-finish",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      initialEvents: events,
    });

    await service.dispatchCommand({
      matchId: "qa-timeout-finish",
      clientActionId: "u1-ans",
      occurredAtMs: 2_000,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u1",
        selectedIndex: quiz.questions[0].correctIndex,
      },
    });

    const sync = await service.getViewerSnapshot({
      matchId: "qa-timeout-finish",
      nowMs: 7_000,
      mode: "low_data",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(sync.snapshot.status).toBe("completed");

    const again = await service.getViewerSnapshot({
      matchId: "qa-timeout-finish",
      nowMs: 8_000,
      mode: "low_data",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(again.snapshot.status).toBe("completed");
    const record = await service.getMatchRecord("qa-timeout-finish");
    const timeoutKeys = Object.keys(record?.processedActions ?? {}).filter((key) =>
      key.startsWith("quiz-timeout:")
    );
    expect(timeoutKeys).toHaveLength(1);
  });

  it("posts prize ledger payouts when a funded match completes with a winner", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({
        ok: true as const,
        replayed: false,
        transactionId: "txn-prize-1",
      })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
    };
    const service = new ArenaServerService(new InMemoryArenaStore(), ledger);
    const { state: quiz, events } = createQuizArenaMatch({
      matchId: "qa-prize-payout",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-prize-payout",
      nowMs: 1_000,
      config: { questionDurationMs: 10_000 },
    });

    let funding: PrizeFundingRecord = {
      eventId: "qa-prize-payout",
      sponsorId: "sp-1",
      status: "projected",
      projectedRevenueNgn: 50_000,
      earnedRevenueNgn: 0,
      reconciledReceiptNgn: 0,
      requiredPrizePoolTrc: 2500,
      reservedTrc: 0,
      reconciliationRef: null,
    };
    funding = transitionPrizeFunding(funding, {
      type: "reconcile_receipt",
      amountNgn: 50_000,
      ref: "RCPT-PAYOUT",
    });
    funding = transitionPrizeFunding(funding, { type: "reserve_trc", trcAmount: 2500 });
    funding = transitionPrizeFunding(funding, { type: "mark_prize_funded" });

    await service.registerMatch({
      matchId: "qa-prize-payout",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      initialEvents: events,
      prizeFunding: funding,
    });

    const correct = quiz.questions[0].correctIndex;
    await service.dispatchCommand({
      matchId: "qa-prize-payout",
      clientActionId: "u1-win",
      occurredAtMs: 2_000,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u1",
        selectedIndex: correct,
      },
    });
    const last = await service.dispatchCommand({
      matchId: "qa-prize-payout",
      clientActionId: "u2-lose",
      occurredAtMs: 2_500,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u2",
        selectedIndex: (correct + 1) % 4,
      },
    });

    expect(last.status).toBe("completed");
    const done = await service.getMatchRecord("qa-prize-payout");
    expect(done?.prizeFunding?.status).toBe("payout_posted");
    expect(ledger.postWinnerPayouts).toHaveBeenCalledWith({
      eventId: "qa-prize-payout",
      arenaMatchId: "qa-prize-payout",
      payouts: [{ userId: "u1", amountTrc: 2500 }],
    });
    expect(ledger.unwindReserve).not.toHaveBeenCalled();
  });

  it("unwinds prize reserve via ledger port when a funded match is cancelled", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({
        ok: true as const,
        replayed: false,
        transactionId: null,
      })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
    };
    const service = new ArenaServerService(new InMemoryArenaStore(), ledger);
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-prize-cancel",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-prize-cancel",
      nowMs: 1_000,
    });

    let funding: PrizeFundingRecord = {
      eventId: "qa-prize-cancel",
      sponsorId: "sp-1",
      status: "projected",
      projectedRevenueNgn: 50_000,
      earnedRevenueNgn: 0,
      reconciledReceiptNgn: 0,
      requiredPrizePoolTrc: 1000,
      reservedTrc: 0,
      reconciliationRef: null,
    };
    funding = transitionPrizeFunding(funding, {
      type: "reconcile_receipt",
      amountNgn: 50_000,
      ref: "RCPT-CANCEL",
    });
    funding = transitionPrizeFunding(funding, { type: "reserve_trc", trcAmount: 1000 });
    funding = transitionPrizeFunding(funding, { type: "mark_prize_funded" });

    await service.registerMatch({
      matchId: "qa-prize-cancel",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      prizeFunding: funding,
    });

    await service.cancelMatch({
      matchId: "qa-prize-cancel",
      reason: "ops_void",
      clientActionId: "cancel-prize",
    });

    expect(ledger.unwindReserve).toHaveBeenCalledWith({
      eventId: "qa-prize-cancel",
      arenaMatchId: "qa-prize-cancel",
    });
    expect((await service.getMatchRecord("qa-prize-cancel"))?.prizeFunding?.status).toBe(
      "cancelled_refunded"
    );
  });

  it("projects scheduled and cancelled statuses truthfully, starts scheduled matches, and rejects actions before start", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz, events } = createQuizArenaMatch({
      matchId: "qa-sched-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 2,
      seed: "seed-sched",
      nowMs: 1_000,
      config: { questionDurationMs: 5_000 },
    });

    await service.registerMatch({
      matchId: "qa-sched-1",
      status: "scheduled",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      initialEvents: events,
    });

    // Even past the original question deadline, a scheduled match must NOT auto-timeout or expose activeQuestion to players.
    const preStartView = await service.getViewerSnapshot({
      matchId: "qa-sched-1",
      nowMs: 20_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(preStartView.snapshot.status).toBe("scheduled");
    expect(preStartView.snapshot.activeQuestion).toBeNull();

    await expect(
      service.dispatchCommand({
        matchId: "qa-sched-1",
        clientActionId: "too-early",
        occurredAtMs: 20_000,
        action: { gameType: "quiz_arena", type: "submit_answer", userId: "u1", selectedIndex: 0 },
      })
    ).rejects.toThrow(/scheduled/i);

    // Start the match at t=25_000 — deadline is refreshed so round 0 is playable instead of immediately expired.
    const started = await service.startMatch({
      matchId: "qa-sched-1",
      occurredAtMs: 25_000,
    });
    expect(started.startedNow).toBe(true);
    expect(started.status).toBe("live");

    const liveView = await service.getViewerSnapshot({
      matchId: "qa-sched-1",
      nowMs: 26_000,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(liveView.snapshot.status).toBe("live");
    expect(liveView.snapshot.activeQuestion?.closesAtMs).toBe(30_000);

    // Submitting with a stale/wrong questionId is rejected cleanly.
    await expect(
      service.dispatchCommand({
        matchId: "qa-sched-1",
        clientActionId: "stale-q",
        occurredAtMs: 26_500,
        action: {
          gameType: "quiz_arena",
          type: "submit_answer",
          userId: "u1",
          selectedIndex: 0,
          questionId: "q-wrong-round",
        },
      })
    ).rejects.toThrow(/window closed|previous round/i);

    await service.cancelMatch({
      matchId: "qa-sched-1",
      reason: "host_cancelled",
      clientActionId: "cancel-sched-1",
      occurredAtMs: 27_000,
    });
    const cancelledView = await service.getViewerSnapshot({
      matchId: "qa-sched-1",
      nowMs: 28_000,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(cancelledView.snapshot.status).toBe("cancelled");
  });

  it("blocks fair replay during broadcastDelayMs and releases it once delay elapses", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());
    const { state: quiz } = createQuizArenaMatch({
      matchId: "qa-delay-replay",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-delay",
      nowMs: 1_000,
    });
    const doneEvent = createArenaEvent({
      matchId: "qa-delay-replay",
      gameType: "quiz_arena",
      seq: 1,
      occurredAtMs: 10_000,
      broadcastDelayMs: 5_000,
      idempotencyKey: "done-1",
      type: "round.completed",
      payload: { winnerId: "u1" },
    });

    await service.registerMatch({
      matchId: "qa-delay-replay",
      status: "completed",
      broadcastDelayMs: 5_000,
      initialEngine: { gameType: "quiz_arena", state: { ...quiz, phase: "completed" } },
      initialEvents: [doneEvent],
    });

    const blocked = await service.getFairReplay({
      matchId: "qa-delay-replay",
      mode: "full_broadcast",
      tournamentStillActive: false,
      nowMs: 12_000,
    });
    expect(blocked.replayReady).toBe(false);
    expect(blocked.blockedReason).toBe("broadcast_delay_active");

    const open = await service.getFairReplay({
      matchId: "qa-delay-replay",
      mode: "full_broadcast",
      tournamentStillActive: false,
      nowMs: 15_001,
    });
    expect(open.replayReady).toBe(true);
    expect(open.events).toHaveLength(1);
  });

  it("sweeps stale open matches by completing timed-out quizzes and cancelling stuck non-quiz matches with DB prize reserve lookup", async () => {
    const reserve: PrizeFundingRecord = transitionPrizeFunding(
      transitionPrizeFunding(
        transitionPrizeFunding(
          {
            eventId: "ev-dz-1",
            sponsorId: "sp-1",
            status: "projected",
            projectedRevenueNgn: 10_000,
            earnedRevenueNgn: 0,
            reconciledReceiptNgn: 0,
            requiredPrizePoolTrc: 500,
            reservedTrc: 0,
            reconciliationRef: null,
          },
          { type: "reconcile_receipt", amountNgn: 10_000, ref: "RCPT-SWEEP" }
        ),
        { type: "reserve_trc", trcAmount: 500 }
      ),
      { type: "mark_prize_funded" }
    );
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({ ok: true as const, replayed: false, transactionId: null })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
      getActiveMatchReserve: vi.fn(async (matchId: string) =>
        matchId === "dz-stuck-1" ? reserve : null
      ),
    };
    const service = new ArenaServerService(new InMemoryArenaStore(), ledger);

    const { state: quiz, events } = createQuizArenaMatch({
      matchId: "qa-sweep-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed-sweep",
      nowMs: 1_000,
      config: { questionDurationMs: 5_000 },
    });
    await service.registerMatch({
      matchId: "qa-sweep-1",
      status: "live",
      initialEngine: { gameType: "quiz_arena", state: quiz },
      initialEvents: events,
    });

    const dz = createCoinPusherMatch({
      matchId: "dz-stuck-1",
      mode: "public",
      seats: [
        { playerId: "u1", displayName: "U1", initials: "U1", accentColor: "#D4AF37", isComputer: false },
        { playerId: "u2", displayName: "U2", initials: "U2", accentColor: "#38BDF8", isComputer: false },
      ],
    });
    await service.registerMatch({
      matchId: "dz-stuck-1",
      status: "live",
      initialEngine: { gameType: "drop_zone", state: dz, seq: 0 },
    });

    const swept = await service.sweepStaleMatches({
      nowMs: Date.now() + 10_000_000,
      maxLiveAgeMs: 60_000,
      maxScheduledAgeMs: 60_000,
    });

    expect(swept.completedByTimeout).toBe(1);
    expect(swept.cancelled).toBe(1);
    expect((await service.getMatchRecord("qa-sweep-1"))?.status).toBe("completed");
    expect((await service.getMatchRecord("dz-stuck-1"))?.status).toBe("cancelled");
    expect(ledger.getActiveMatchReserve).toHaveBeenCalledWith("dz-stuck-1");
    expect(ledger.unwindReserve).toHaveBeenCalledWith({
      eventId: "ev-dz-1",
      arenaMatchId: "dz-stuck-1",
    });
  });

  it("completes penalty_clash, drop_zone, roll_and_drop, and quiz_game_show via host lifecycle controls", async () => {
    const service = new ArenaServerService(new InMemoryArenaStore());

    // 1. Penalty Clash: 2-round shootout reaches completed with winnerId
    const pen = createPenaltyRound({
      matchId: "pc-life-1",
      round: 1,
      shooterId: "u1",
      keeperId: "u2",
    });
    await service.registerMatch({
      matchId: "pc-life-1",
      status: "live",
      initialEngine: {
        gameType: "penalty_clash",
        state: pen,
        scores: { u1: 0, u2: 0 },
        seq: 0,
        maxRounds: 2,
      },
    });
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p1-s",
      occurredAtMs: 1_000,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 0 },
    });
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p1-k",
      occurredAtMs: 1_100,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u2", zone: 4 },
    });
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p1-r",
      occurredAtMs: 1_200,
      action: { gameType: "penalty_clash", type: "resolve_round" },
    });
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p1-next",
      occurredAtMs: 1_300,
      action: { gameType: "penalty_clash", type: "next_round" },
    });
    // Round 2: shooter u2 misses (saved by keeper u1)
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p2-s",
      occurredAtMs: 2_000,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u2", zone: 2 },
    });
    await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p2-k",
      occurredAtMs: 2_100,
      action: { gameType: "penalty_clash", type: "lock_choice", userId: "u1", zone: 2 },
    });
    const pcEnd = await service.dispatchCommand({
      matchId: "pc-life-1",
      clientActionId: "p2-r",
      occurredAtMs: 2_200,
      action: { gameType: "penalty_clash", type: "resolve_round" },
    });
    expect(pcEnd.status).toBe("completed");
    const pcRec = await service.getMatchRecord("pc-life-1");
    expect(
      pcRec?.engine.gameType === "penalty_clash" && pcRec.engine.format !== "shootout"
        ? pcRec.engine.winnerId
        : null,
    ).toBe("u1");

    // 2. Drop Zone: host completes match and computes winnerId
    const dz = createCoinPusherMatch({
      matchId: "dz-life-1",
      mode: "public",
      seats: [
        { playerId: "u1", displayName: "U1", initials: "U1", accentColor: "#D4AF37", isComputer: false },
        { playerId: "u2", displayName: "U2", initials: "U2", accentColor: "#38BDF8", isComputer: false },
      ],
    });
    dz.scores = { u1: 12, u2: 4 };
    await service.registerMatch({
      matchId: "dz-life-1",
      status: "live",
      initialEngine: { gameType: "drop_zone", state: dz, seq: 0 },
    });
    const dzEnd = await service.dispatchCommand({
      matchId: "dz-life-1",
      clientActionId: "dz-done",
      occurredAtMs: 3_000,
      action: { gameType: "drop_zone", type: "complete_match" },
    });
    expect(dzEnd.status).toBe("completed");
    const dzSnap = await service.getViewerSnapshot({
      matchId: "dz-life-1",
      nowMs: 3_100,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(dzSnap.snapshot.winnerId).toBe("u1");

    // 3. Roll & Drop: host unlocks roll & completes match
    const rad = createRollAndDropState({ matchId: "rad-life-1", playerIds: ["u1", "u2"] });
    rad.deck.scores = { u1: 3, u2: 9 };
    await service.registerMatch({
      matchId: "rad-life-1",
      status: "live",
      initialEngine: { gameType: "roll_and_drop", state: rad, seq: 0 },
    });
    const radEnd = await service.dispatchCommand({
      matchId: "rad-life-1",
      clientActionId: "rad-done",
      occurredAtMs: 4_000,
      action: { gameType: "roll_and_drop", type: "complete_match" },
    });
    expect(radEnd.status).toBe("completed");
    const radSnap = await service.getViewerSnapshot({
      matchId: "rad-life-1",
      nowMs: 4_100,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(radSnap.snapshot.winnerId).toBe("u2");

    // 4. Quiz Game Show: start_turn_question & eliminate_lowest
    const gs = createGameShowState({
      matchId: "gs-life-1",
      contestantIds: ["u1", "u2", "u3"],
      questions: [
        {
          questionId: "gq-1",
          prompt: "Capital of Nigeria?",
          options: ["Lagos", "Abuja"],
          correctIndex: 1,
          explanation: "Abuja",
        },
      ],
    });
    await service.registerMatch({
      matchId: "gs-life-1",
      status: "live",
      initialEngine: { gameType: "quiz_game_show", state: gs },
    });
    await service.dispatchCommand({
      matchId: "gs-life-1",
      clientActionId: "gs-start-q",
      occurredAtMs: 5_000,
      action: { gameType: "quiz_game_show", type: "start_turn_question" },
    });
    const gsMid = await service.getViewerSnapshot({
      matchId: "gs-life-1",
      nowMs: 5_100,
      mode: "full_broadcast",
      viewerRole: "contestant",
      viewerUserId: "u1",
    });
    expect(gsMid.snapshot.gameShowMeta?.phase).toBe("turn_question");
    expect(gsMid.snapshot.gameShowMeta?.activeTurnUserId).toBe("u1");

    await service.dispatchCommand({
      matchId: "gs-life-1",
      clientActionId: "gs-ans-1",
      occurredAtMs: 5_200,
      action: { gameType: "quiz_game_show", type: "submit_turn_answer", userId: "u1", selectedIndex: 1 },
    });
    await service.dispatchCommand({
      matchId: "gs-life-1",
      clientActionId: "gs-elim-1",
      occurredAtMs: 5_500,
      action: { gameType: "quiz_game_show", type: "eliminate_lowest" },
    });
    const gsAfter = await service.getViewerSnapshot({
      matchId: "gs-life-1",
      nowMs: 5_600,
      mode: "full_broadcast",
      viewerRole: "spectator",
    });
    expect(gsAfter.snapshot.eliminatedUserIds.length).toBe(1);
  });
});
