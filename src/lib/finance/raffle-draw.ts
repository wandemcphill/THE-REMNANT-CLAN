import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";

export {
  RAFFLE_SELECTION_ALGORITHM_VERSION,
  computeRankedPayouts,
  defaultRankedSplits,
  generateDrawSeed,
  sampleIndexRejection,
  sampleIndexRejectionV2,
  selectWinnersSecure,
} from "@/lib/finance/raffle-selection";

function requireService() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("Service role required for raffle draw");
  return client;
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
