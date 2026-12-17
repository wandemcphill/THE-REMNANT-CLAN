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
  /** Optional lookup for DB reserves attached after match registration. */
  getActiveMatchReserve?(arenaMatchId: string): Promise<PrizeFundingRecord | null>;
}

export interface ArenaPrizeLedgerRpcClient {
  rpc: (
    fn: string,
    args: Record<string, unknown>
  ) => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
  from?: (table: string) => {
    select: (columns: string) => {
      eq: (col: string, val: unknown) => {
        neq?: (col: string, val: unknown) => {
          maybeSingle: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
        };
        maybeSingle: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>;
      };
    };
  };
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
      if (engine.format === "shootout") {
        return engine.state.winner ? engine.state.seats[engine.state.winner].userId : null;
      }
      return engine.winnerId ?? null;
    case "drop_zone":
      return engine.state.ranked && engine.state.winnerId && !engine.state.seats.some((seat) => seat.isComputer && seat.playerId === engine.state.winnerId)
        ? engine.state.winnerId
        : null;
    case "roll_and_drop":
    case "chase":
      return engine.state.winnerId ?? null;
    case "property_tycoon":
      return engine.state.result?.winnerId ?? null;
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
    async getActiveMatchReserve(arenaMatchId: string): Promise<PrizeFundingRecord | null> {
      if (!client.from) return null;
      const eqQuery = client
        .from("trc_prize_funding_reserves")
        .select(
          "event_id, sponsor_id, funding_status, required_prize_trc, reserved_trc, settlement:trc_ad_revenue_settlements(external_reference, projected_ngn, earned_ngn, reconciled_ngn)"
        )
        .eq("arena_match_id", arenaMatchId);
      const res = eqQuery.neq
        ? await eqQuery.neq("funding_status", "cancelled_refunded").maybeSingle()
        : await eqQuery.maybeSingle();
      if (res.error || !res.data) return null;
      const row = res.data as {
        event_id?: string | null;
        sponsor_id?: string | null;
        funding_status?: string;
        required_prize_trc?: number | string;
        reserved_trc?: number | string;
        settlement?: {
          external_reference?: string | null;
          projected_ngn?: number | string;
          earned_ngn?: number | string;
          reconciled_ngn?: number | string;
        } | null;
      };
      if (!row.funding_status || row.funding_status === "cancelled_refunded") return null;
      return {
        eventId: row.event_id?.trim() || arenaMatchId,
        sponsorId: row.sponsor_id ?? "sponsor",
        status: row.funding_status as PrizeFundingRecord["status"],
        projectedRevenueNgn: Number(row.settlement?.projected_ngn ?? 0),
        earnedRevenueNgn: Number(row.settlement?.earned_ngn ?? 0),
        reconciledReceiptNgn: Number(row.settlement?.reconciled_ngn ?? 0),
        requiredPrizePoolTrc: Number(row.required_prize_trc ?? 0),
        reservedTrc: Number(row.reserved_trc ?? 0),
        reconciliationRef: row.settlement?.external_reference ?? null,
      };
    },
  };
}
