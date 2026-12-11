import { describe, expect, it, vi } from "vitest";
import type { QuestionRecord } from "@/lib/arena/question-bank";
import {
  buildArenaMatchWinnerPayouts,
  createSupabaseArenaPrizeLedger,
  extractArenaWinnerUserId,
  settleArenaPrizeOnComplete,
  unwindArenaPrizeOnCancel,
  type ArenaPrizeLedgerPort,
} from "@/lib/monetization/arena-prize-ledger";
import {
  transitionPrizeFunding,
  type PrizeFundingRecord,
} from "@/lib/monetization/prize-funding";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";

function fundedPrize(eventId = "match-1"): PrizeFundingRecord {
  let rec: PrizeFundingRecord = {
    eventId,
    sponsorId: "sp-1",
    status: "projected",
    projectedRevenueNgn: 50_000,
    earnedRevenueNgn: 0,
    reconciledReceiptNgn: 0,
    requiredPrizePoolTrc: 1000,
    reservedTrc: 0,
    reconciliationRef: null,
  };
  rec = transitionPrizeFunding(rec, {
    type: "reconcile_receipt",
    amountNgn: 50_000,
    ref: "BANK-1",
  });
  rec = transitionPrizeFunding(rec, { type: "reserve_trc", trcAmount: 1000 });
  return transitionPrizeFunding(rec, { type: "mark_prize_funded" });
}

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
  ];
}

describe("arena-prize-ledger", () => {
  it("extracts quiz arena winners and builds required-pool payouts", () => {
    const { state } = createQuizArenaMatch({
      matchId: "m1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed",
      nowMs: 1,
    });
    expect(extractArenaWinnerUserId({ gameType: "quiz_arena", state })).toBeNull();

    const withWinner = {
      ...state,
      phase: "completed" as const,
      winnerId: "u1",
    };
    expect(
      extractArenaWinnerUserId({ gameType: "quiz_arena", state: withWinner })
    ).toBe("u1");

    expect(
      buildArenaMatchWinnerPayouts({
        prizeFunding: fundedPrize(),
        winnerUserId: "u1",
      })
    ).toEqual([{ userId: "u1", amountTrc: 1000 }]);
    expect(
      buildArenaMatchWinnerPayouts({
        prizeFunding: fundedPrize(),
        winnerUserId: null,
      })
    ).toEqual([]);
  });

  it("settles prize_funded → payout_posted and posts ledger when a winner exists", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({
        ok: true as const,
        replayed: false,
        transactionId: "txn-1",
      })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
    };

    const { state } = createQuizArenaMatch({
      matchId: "match-1",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed",
      nowMs: 1,
    });

    const settled = await settleArenaPrizeOnComplete({
      matchId: "match-1",
      prizeFunding: fundedPrize("match-1"),
      engine: {
        gameType: "quiz_arena",
        state: { ...state, phase: "completed", winnerId: "u1" },
      },
      ledger,
    });

    expect(settled.status).toBe("payout_posted");
    expect(ledger.postWinnerPayouts).toHaveBeenCalledWith({
      eventId: "match-1",
      arenaMatchId: "match-1",
      payouts: [{ userId: "u1", amountTrc: 1000 }],
    });
  });

  it("skips ledger when there is no winner and leaves prize_funded", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({
        ok: true as const,
        replayed: false,
        transactionId: null,
      })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
    };
    const { state } = createQuizArenaMatch({
      matchId: "match-2",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {},
      bank: makeBank(),
      questionCount: 1,
      seed: "seed",
      nowMs: 1,
    });

    const settled = await settleArenaPrizeOnComplete({
      matchId: "match-2",
      prizeFunding: fundedPrize("match-2"),
      engine: {
        gameType: "quiz_arena",
        state: { ...state, phase: "completed", winnerId: null },
      },
      ledger,
    });
    expect(settled.status).toBe("prize_funded");
    expect(ledger.postWinnerPayouts).not.toHaveBeenCalled();
  });

  it("unwinds reserve on cancel before payout", async () => {
    const ledger: ArenaPrizeLedgerPort = {
      postWinnerPayouts: vi.fn(async () => ({
        ok: true as const,
        replayed: false,
        transactionId: null,
      })),
      unwindReserve: vi.fn(async () => ({ ok: true as const, replayed: false })),
    };
    const next = await unwindArenaPrizeOnCancel({
      matchId: "match-1",
      prizeFunding: fundedPrize("match-1"),
      ledger,
    });
    expect(next.status).toBe("cancelled_refunded");
    expect(ledger.unwindReserve).toHaveBeenCalledWith({
      eventId: "match-1",
      arenaMatchId: "match-1",
    });
  });

  it("maps supabase RPC payloads for payout and unwind", async () => {
    const rpc = vi.fn(async (fn: string) => {
      if (fn === "trc_arena_post_winner_payouts") {
        return {
          data: {
            ok: true,
            replayed: false,
            payout_ledger_txn_id: "pay-1",
          },
          error: null,
        };
      }
      return { data: { ok: true, replayed: true }, error: null };
    });
    const port = createSupabaseArenaPrizeLedger({ rpc });

    const paid = await port.postWinnerPayouts({
      eventId: "ev-9",
      arenaMatchId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      payouts: [{ userId: "11111111-1111-1111-1111-111111111111", amountTrc: 50 }],
    });
    expect(paid.transactionId).toBe("pay-1");
    expect(rpc).toHaveBeenCalledWith("trc_arena_post_winner_payouts", {
      p_payload: {
        arena_match_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        event_id: "ev-9",
        payouts: [
          {
            user_id: "11111111-1111-1111-1111-111111111111",
            amount_trc: 50,
          },
        ],
      },
    });

    await port.unwindReserve({
      eventId: "ev-9",
      arenaMatchId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    });
    expect(rpc).toHaveBeenCalledWith("trc_arena_unwind_prize_reserve", {
      p_payload: {
        arena_match_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        event_id: "ev-9",
      },
    });
  });
});
