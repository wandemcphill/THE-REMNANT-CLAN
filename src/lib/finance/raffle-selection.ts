/**
 * Pure commit-reveal selection helpers (no Supabase / next/headers).
 * Safe to import from server audit code and unit tests.
 */
import { createHash, randomBytes } from "node:crypto";

export const RAFFLE_SELECTION_ALGORITHM_VERSION = "rejection_sha256_v2";

/** Commit-reveal seed helpers (mirrored in DB publish RPC). */
export function generateDrawSeed(): { seed: string; commit: string } {
  const seed = randomBytes(32).toString("hex");
  const commit = createHash("sha256").update(seed).digest("hex");
  return { seed, commit };
}

/**
 * Rejection-sample an index in [0, n) using uint64 space [0, 2^64).
 * Matches private.trc_raffle_sample_index_v2.
 * Returns null when the sample must be rejected (caller advances counter).
 */
export function sampleIndexRejectionV2(params: {
  seed: string;
  drawId: string;
  globalCounter: number;
  n: number;
}): number | null {
  const { seed, drawId, globalCounter, n } = params;
  if (n < 1) throw new Error("pool size must be >= 1");
  const max = 2n ** 64n;
  const limit = (max / BigInt(n)) * BigInt(n);
  const material = `${seed}|draw:${drawId.toLowerCase()}|ctr:${globalCounter}`;
  const digest = createHash("sha256").update(material).digest();
  const val = digest.readBigUInt64BE(0);
  if (val >= limit) return null;
  return Number(val % BigInt(n));
}

/** @deprecated use sampleIndexRejectionV2 — kept for migration comparison tests */
export function sampleIndexRejection(
  seed: string,
  counter: number,
  n: number
): number {
  if (n < 1) throw new Error("pool size must be >= 1");
  const max = 2n ** 64n;
  const limit = (max / BigInt(n)) * BigInt(n);
  for (let attempt = 0; attempt <= 64; attempt += 1) {
    const digest = createHash("sha256")
      .update(`${seed}:${counter + attempt}`)
      .digest();
    const val = digest.readBigUInt64BE(0);
    if (val < limit) return Number(val % BigInt(n));
  }
  throw new Error("rejection sampling failed to converge");
}

/**
 * Ticket-weighted selection with rejection sampling v2 (one win per user).
 * Production selection runs inside trc_raffle_settle_draw; this mirrors it for tests.
 */
export function selectWinnersSecure(params: {
  seed: string;
  drawId: string;
  winnerCount: number;
  tickets: Array<{ id: string; user_id: string }>;
}): Array<{ ticket_id: string; user_id: string; rank: number }> {
  const pool = [...params.tickets];
  const winners: Array<{ ticket_id: string; user_id: string; rank: number }> = [];
  let globalCounter = 0;

  while (winners.length < params.winnerCount && pool.length > 0) {
    let idx: number | null = null;
    let attempts = 0;
    while (idx == null) {
      idx = sampleIndexRejectionV2({
        seed: params.seed,
        drawId: params.drawId,
        globalCounter,
        n: pool.length,
      });
      globalCounter += 1;
      attempts += 1;
      if (attempts > 128) throw new Error("rejection sampling failed to converge");
    }
    const pick = pool[idx];
    winners.push({
      ticket_id: pick.id,
      user_id: pick.user_id,
      rank: winners.length + 1,
    });
    for (let i = pool.length - 1; i >= 0; i -= 1) {
      if (pool[i].user_id === pick.user_id) pool.splice(i, 1);
    }
  }

  return winners;
}

/** Split prize_pool by equal or ranked percentages; remainder to last rank. */
export function computeRankedPayouts(
  prizePool: number,
  distribution: "equal" | "ranked",
  winnerCount: number,
  rankedSplits?: number[] | null
): number[] {
  if (winnerCount < 1) return [];
  if (distribution === "equal") {
    const each = Math.round((prizePool / winnerCount) * 10000) / 10000;
    const amounts = Array.from({ length: winnerCount }, () => each);
    const paid = each * (winnerCount - 1);
    amounts[winnerCount - 1] =
      Math.round((prizePool - paid) * 10000) / 10000;
    return amounts;
  }
  const splits = rankedSplits ?? defaultRankedSplits(winnerCount);
  if (splits.length !== winnerCount) {
    throw new Error("ranked_splits length must equal winner_count");
  }
  const sum = splits.reduce((a, b) => a + b, 0);
  if (Math.round(sum * 1e8) / 1e8 !== 100) {
    throw new Error("ranked_splits must sum to exactly 100");
  }
  const amounts: number[] = [];
  let paid = 0;
  for (let i = 0; i < winnerCount; i += 1) {
    if (i === winnerCount - 1) {
      amounts.push(Math.round((prizePool - paid) * 10000) / 10000);
    } else {
      const amt =
        Math.round(prizePool * (splits[i] / 100) * 10000) / 10000;
      amounts.push(amt);
      paid += amt;
    }
  }
  return amounts;
}

export function defaultRankedSplits(winnerCount: number): number[] {
  if (winnerCount < 1) throw new Error("winnerCount must be >= 1");
  if (winnerCount === 5) return [40, 25, 15, 12, 8];
  const splits: number[] = [];
  let allocated = 0;
  for (let i = 0; i < winnerCount; i += 1) {
    if (i === winnerCount - 1) {
      splits.push(Math.round((100 - allocated) * 1e8) / 1e8);
    } else {
      const each = Math.round((100 / winnerCount) * 1e8) / 1e8;
      splits.push(each);
      allocated += each;
    }
  }
  return splits;
}
