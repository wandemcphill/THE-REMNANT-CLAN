/** Pure helpers for the Arena prize reconcile desk (D1). */

export type ArenaPrizeAwaitingRow = {
  reserveId: string;
  arenaMatchId: string;
  eventId: string | null;
  fundingStatus: string;
  requiredPrizeTrc: number;
  reservedTrc: number;
  matchStatus: string | null;
  winnerUserId: string | null;
  gameType: string | null;
  createdAt: string | null;
};

export function canPostArenaPrizePayout(row: {
  fundingStatus: string;
  matchStatus?: string | null;
  winnerUserId: string | null;
  requiredPrizeTrc: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!["prize_funded", "winners_verified"].includes(row.fundingStatus)) {
    return { ok: false, reason: "Reserve is not awaiting payout" };
  }
  if (row.matchStatus !== undefined && row.matchStatus !== "completed") {
    return {
      ok: false,
      reason: `Match must be completed before payout (currently ${row.matchStatus ?? "unknown"})`,
    };
  }
  if (!row.winnerUserId) {
    return { ok: false, reason: "Match has no winner_user_id yet" };
  }
  if (!(row.requiredPrizeTrc > 0) || !Number.isFinite(row.requiredPrizeTrc)) {
    return { ok: false, reason: "Invalid required prize amount" };
  }
  return { ok: true };
}

export function canUnwindArenaPrizeReserve(row: {
  fundingStatus: string;
  matchStatus: string | null;
  winnerUserId: string | null;
}): { ok: true } | { ok: false; reason: string } {
  if (!["reserved", "prize_funded", "winners_verified"].includes(row.fundingStatus)) {
    return { ok: false, reason: "Only active unposted reserves can be unwound" };
  }
  if (row.matchStatus === "cancelled") {
    return { ok: true };
  }
  if (row.matchStatus === "completed" && !row.winnerUserId) {
    return { ok: true };
  }
  return {
    ok: false,
    reason: "Unwind is only permitted for cancelled matches or completed matches with no winner",
  };
}

export function buildArenaPrizePostPayload(row: {
  arenaMatchId: string;
  eventId: string | null;
  winnerUserId: string;
  requiredPrizeTrc: number;
}): {
  arena_match_id: string;
  event_id: string;
  payouts: Array<{ user_id: string; amount_trc: number }>;
} {
  return {
    arena_match_id: row.arenaMatchId,
    event_id: row.eventId?.trim() || row.arenaMatchId,
    payouts: [
      {
        user_id: row.winnerUserId,
        amount_trc: row.requiredPrizeTrc,
      },
    ],
  };
}
