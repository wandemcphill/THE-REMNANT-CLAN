import { createHash, randomBytes } from "node:crypto";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";

export const RAFFLE_SELECTION_ALGORITHM_VERSION = "rejection_sha256_v2";

function requireService() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("Service role required for raffle draw");
  return client;
}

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
  // Legacy v1 path used overlapping counters; tests for v2 should use V2.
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

type RpcResult = {
  ok?: boolean;
  status?: string;
  reason?: string;
  winners?: Array<{
    rank: number;
    ticket_id: string;
    user_id: string;
    payout_amount?: number;
  }>;
  replayed?: boolean;
  snapshot_hash?: string;
  seed_reveal?: string;
  seed_commit?: string;
  algorithm_version?: string;
};

async function callDrawRpc(fn: string, drawId: string): Promise<RpcResult> {
  const service = requireService();
  const { data, error } = await service.rpc(fn, { p_draw_id: drawId });
  if (error) throw new TrcFinanceError(error.message);
  return (data || {}) as RpcResult;
}

/**
 * Freeze → settle (or cancel+refund on shortfall).
 * Seed must already be committed pre-sale; publish is idempotent if present.
 */
export async function executeRaffleDraw(drawId: string) {
  // Idempotent: will no-op if commit already published; will refuse if tickets exist without commit
  try {
    await callDrawRpc("trc_raffle_publish_seed_commit", drawId);
  } catch (err) {
    console.error("raffle publish_seed_commit:", err instanceof Error ? err.message : err);
  }
  const freeze = await callDrawRpc("trc_raffle_freeze_draw", drawId);
  if (!freeze.ok && freeze.status !== "closed") {
    throw new TrcFinanceError("Freeze failed");
  }

  const settle = await callDrawRpc("trc_raffle_settle_draw", drawId);
  if (settle.status === "cancelled_refunded") {
    return {
      status: "cancelled_refunded" as const,
      reason: settle.reason || "insufficient_distinct_accounts",
      seed_reveal: settle.seed_reveal,
    };
  }
  if (settle.status !== "settled") {
    throw new TrcFinanceError(
      `Unexpected settle status: ${settle.status || "unknown"}`
    );
  }

  return {
    status: "settled" as const,
    winners: (settle.winners || []).map((w) => ({
      ticket_id: w.ticket_id,
      user_id: w.user_id,
      rank: w.rank,
      payout_amount: w.payout_amount,
    })),
    seed_reveal: settle.seed_reveal,
    seed_commit: settle.seed_commit,
    snapshot_hash: settle.snapshot_hash,
    algorithm_version: settle.algorithm_version,
  };
}

/**
 * Owner-operated cancel + refund. RPC execute is service_role-only;
 * callers must already have verified platform-owner session.
 */
export async function cancelRaffleDraw(drawId: string) {
  const result = await callDrawRpc("trc_raffle_cancel_refund_draw", drawId);
  if (result.status === "cancelled_refunded" || result.ok) {
    return {
      status: "cancelled_refunded" as const,
      replayed: Boolean(result.replayed),
      seed_reveal: result.seed_reveal,
    };
  }
  throw new TrcFinanceError(
    `Unexpected cancel status: ${result.status || "unknown"}`
  );
}
