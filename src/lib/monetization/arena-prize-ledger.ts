/**
 * Arena prize ledger port: reserve / winner payout / cancel unwind.
 * Production posts via SECURITY DEFINER RPCs (20261287); rehearsal may omit the port
 * and only advance the in-memory PrizeFundingRecord FSM.
 */

import {
  buildPrizePayoutLedgerPostings,
  transitionPrizeFunding,
  type PrizeFundingRecord,
} from "@/lib/monetization/prize-funding";
import type { OrchestratedEngineState } from "@/lib/arena/match-orchestrator";

export interface ArenaPrizePayoutLine {
  userId: string;
  amountTrc: number;
}

export interface ArenaPrizeLedgerPort {
  postWinnerPayouts(input: {
    eventId: string;
    arenaMatchId: string;
    payouts: ReadonlyArray<ArenaPrizePayoutLine>;
  }): Promise<{ ok: true; replayed: boolean; transactionId: string | null }>;
  unwindReserve(input: {
    eventId: string;
    arenaMatchId: string;
  }): Promise<{ ok: true; replayed: boolean }>;
}

export interface ArenaPrizeLedgerRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
}

export function extractArenaWinnerUserId(
  engine: OrchestratedEngineState
): string | null {
  switch (engine.gameType) {
    case "quiz_arena":
    case "quiz_game_show":
    case "dice_race":
      return engine.state.winnerId ?? null;
    case "penalty_clash":
    case "drop_zone":
    case "roll_and_drop":
      return null;
  }
}

/** Build a single-winner payout for the advertised prize pool (requiredPrizePoolTrc). */
export function buildArenaMatchWinnerPayouts(input: {
  prizeFunding: PrizeFundingRecord;
  winnerUserId: string | null;
}): ArenaPrizePayoutLine[] {
  if (!input.winnerUserId) return [];
  const amount = input.prizeFunding.requiredPrizePoolTrc;
  if (!(amount > 0) || !Number.isFinite(amount)) return [];
  return [{ userId: input.winnerUserId, amountTrc: amount }];
}

/**
 * Advance prize_funded → winners_verified → payout_posted and optionally post the ledger.
 * No-ops when funding is absent, already posted, or there is no winner payout.
 */
export async function settleArenaPrizeOnComplete(input: {
  matchId: string;
  prizeFunding: PrizeFundingRecord;
  engine: OrchestratedEngineState;
  ledger?: ArenaPrizeLedgerPort | null;
}): Promise<PrizeFundingRecord> {
  const { prizeFunding: funding, matchId, engine, ledger } = input;
  if (funding.status === "payout_posted" || funding.status === "cancelled_refunded") {
    return funding;
  }
  if (funding.status !== "prize_funded" && funding.status !== "winners_verified") {
    return funding;
  }

  const payouts = buildArenaMatchWinnerPayouts({
    prizeFunding: funding,
    winnerUserId: extractArenaWinnerUserId(engine),
  });
  if (payouts.length === 0) {
    return funding;
  }

  // Validate balanced payload before any RPC (same contract as unit tests).
  const payload = buildPrizePayoutLedgerPostings({
    eventId: funding.eventId,
    payouts,
  });
  if (payload.idempotency_key !== `ad-prize-payout:${funding.eventId}`) {
    throw new Error("Arena prize payout idempotency key mismatch");
  }

  let next = funding;
  if (next.status === "prize_funded") {
    next = transitionPrizeFunding(next, { type: "verify_winners" });
  }

  if (ledger) {
    const posted = await ledger.postWinnerPayouts({
      eventId: funding.eventId,
      arenaMatchId: matchId,
      payouts,
    });
    if (!posted.ok) {
      throw new Error("Arena prize payout RPC failed");
    }
  }

  if (next.status === "winners_verified") {
    next = transitionPrizeFunding(next, { type: "mark_payout_posted" });
  }
  return next;
}

export async function unwindArenaPrizeOnCancel(input: {
  matchId: string;
  prizeFunding: PrizeFundingRecord;
  ledger?: ArenaPrizeLedgerPort | null;
}): Promise<PrizeFundingRecord> {
  const { prizeFunding: funding, matchId, ledger } = input;
  if (funding.status === "cancelled_refunded") {
    return funding;
  }
  if (funding.status === "payout_posted") {
    throw new Error("Cannot cancel prize funding after payout has been posted");
  }

  if (
    ledger &&
    (funding.status === "reserved" ||
      funding.status === "prize_funded" ||
      funding.status === "winners_verified")
  ) {
    await ledger.unwindReserve({
      eventId: funding.eventId,
      arenaMatchId: matchId,
    });
  }

  return transitionPrizeFunding(funding, { type: "cancel_refund" });
}

export function createSupabaseArenaPrizeLedger(
  client: ArenaPrizeLedgerRpcClient
): ArenaPrizeLedgerPort {
  return {
    async postWinnerPayouts(input) {
      const { data, error } = await client.rpc("trc_arena_post_winner_payouts", {
        p_payload: {
          arena_match_id: input.arenaMatchId,
          event_id: input.eventId,
          payouts: input.payouts.map((p) => ({
            user_id: p.userId,
            amount_trc: p.amountTrc,
          })),
        },
      });
      if (error) {
        throw new Error(`trc_arena_post_winner_payouts failed: ${error.message}`);
      }
      const row = (data ?? {}) as {
        ok?: boolean;
        replayed?: boolean;
        payout_ledger_txn_id?: string | null;
      };
      if (row.ok === false) {
        throw new Error("trc_arena_post_winner_payouts returned ok=false");
      }
      return {
        ok: true as const,
        replayed: Boolean(row.replayed),
        transactionId: row.payout_ledger_txn_id ?? null,
      };
    },
    async unwindReserve(input) {
      const { data, error } = await client.rpc("trc_arena_unwind_prize_reserve", {
        p_payload: {
          arena_match_id: input.arenaMatchId,
          event_id: input.eventId,
        },
      });
      if (error) {
        throw new Error(`trc_arena_unwind_prize_reserve failed: ${error.message}`);
      }
      const row = (data ?? {}) as { ok?: boolean; replayed?: boolean };
      if (row.ok === false) {
        throw new Error("trc_arena_unwind_prize_reserve returned ok=false");
      }
      return { ok: true as const, replayed: Boolean(row.replayed) };
    },
  };
}
