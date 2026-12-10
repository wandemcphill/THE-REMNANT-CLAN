import { describe, expect, it } from "vitest";
import { createArenaEvent } from "@/lib/arena/events";
import type { ProjectedMatchState } from "@/lib/arena/projection";
import { deriveSpectatorShellState } from "@/lib/arena/spectator-shell-model";

const BASE_PROJECTION: ProjectedMatchState = {
  matchId: "m-shell-1",
  gameType: "quiz_arena",
  status: "live",
  seq: 3,
  round: 1,
  mode: "full_broadcast",
  scores: { u1: 100, u2: 50 },
  eliminatedUserIds: [],
  activeQuestion: {
    questionId: "q-1",
    prompt: "Which river meets the Niger at Lokoja?",
    options: ["Benue", "Sokoto", "Ogun", "Cross"],
    openedAtMs: 1_000,
    closesAtMs: 16_000,
    answerRevealed: false,
  },
  submissions: {},
  penaltyRound: null,
  winnerId: null,
  upcomingQuestionCount: 4,
};

describe("deriveSpectatorShellState", () => {
  it("suppresses sponsor slots during active unrevealed questions even on allowed surfaces", () => {
    const res = deriveSpectatorShellState({
      stage: { gameType: "quiz_arena", projection: BASE_PROJECTION },
      events: [],
      lastAckSeq: 0,
      mode: "full_broadcast",
      adSurface: "round_break",
      sponsorBanner: {
        sponsorName: "TRC Principal Bank",
        tier: "principal",
        headline: "Presenting Weekly Champions",
      },
      prizeFunding: {
        eventId: "m-shell-1",
        sponsorId: "sp-1",
        status: "projected",
        projectedRevenueNgn: 100_000,
        earnedRevenueNgn: 0,
        reconciledReceiptNgn: 0,
        requiredPrizePoolTrc: 50_000,
        reservedTrc: 0,
        reconciliationRef: null,
      },
      effectsOptIn: true,
    });

    expect(res.canShowSponsorSlot).toBe(false);
    expect(res.canShowGuaranteedPrizeBadge).toBe(false);
    expect(res.allowVisualEffects).toBe(true);
  });

  it("allows sponsor slots during revealed breaks and surfaces reconnect gaps & verified prizes", () => {
    const revealedProjection: ProjectedMatchState = {
      ...BASE_PROJECTION,
      activeQuestion: {
        ...BASE_PROJECTION.activeQuestion!,
        answerRevealed: true,
        correctIndex: 0,
      },
    };
    const evt1 = createArenaEvent({
      matchId: "m-shell-1",
      gameType: "quiz_arena",
      type: "match.started",
      seq: 1,
      occurredAtMs: 100,
      idempotencyKey: "k1",
      payload: {},
    });
    const evt3 = createArenaEvent({
      matchId: "m-shell-1",
      gameType: "quiz_arena",
      type: "score.updated",
      seq: 3,
      occurredAtMs: 300,
      idempotencyKey: "k3",
      payload: {},
    });

    const res = deriveSpectatorShellState({
      stage: { gameType: "quiz_arena", projection: revealedProjection },
      events: [evt3, evt1, evt3],
      lastAckSeq: 0,
      mode: "low_data",
      adSurface: "round_break",
      sponsorBanner: {
        sponsorName: "TRC Principal Bank",
        tier: "principal",
        headline: "Presenting Weekly Champions",
      },
      prizeFunding: {
        eventId: "m-shell-1",
        sponsorId: "sp-1",
        status: "prize_funded",
        projectedRevenueNgn: 100_000,
        earnedRevenueNgn: 100_000,
        reconciledReceiptNgn: 100_000,
        requiredPrizePoolTrc: 50_000,
        reservedTrc: 50_000,
        reconciliationRef: "REC-TEST-2026-12",
      },
      effectsOptIn: true,
    });

    expect(res.orderedEvents.map((e) => e.seq)).toEqual([1, 3]);
    expect(res.missingSeqRanges).toEqual([{ fromSeq: 2, toSeq: 2 }]);
    expect(res.requiresResync).toBe(true);
    expect(res.canShowSponsorSlot).toBe(true);
    expect(res.canShowGuaranteedPrizeBadge).toBe(true);
    expect(res.allowVisualEffects).toBe(false);
  });
});
