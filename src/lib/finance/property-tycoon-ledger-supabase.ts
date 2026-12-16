import { createServiceRoleClient } from "@/lib/automation-auth";
import { TrcFinanceError } from "@/lib/finance/ledger";
import type {
  TrcCoinPostTransactionInput,
  TrcCoinPostTransactionResult,
} from "@/lib/finance/types";
import type {
  CoinPoster,
  TycoonLedgerDeps,
  TycoonLedgerRef,
  TycoonLedgerStore,
} from "@/lib/finance/property-tycoon-ledger";

/**
 * Production adapters for the Property Tycoon ledger. They talk only to the service-role
 * client and to the escrow-scoped SECURITY DEFINER wrapper `trc_property_tycoon_post`, which
 * refuses any posting that does not involve the Property Tycoon escrow account.
 */

function client() {
  const c = createServiceRoleClient();
  if (!c) {
    throw new TrcFinanceError("SUPABASE_SERVICE_ROLE_KEY is not configured for financial operations");
  }
  return c;
}

type RefRow = {
  match_id: string;
  user_id: string | null;
  kind: TycoonLedgerRef["kind"];
  request_id: string;
  amount_trc: string | number;
  idempotency_key: string;
  status: TycoonLedgerRef["status"];
  txn_id: string | null;
  error: string | null;
};

function fromRow(r: RefRow): TycoonLedgerRef {
  return {
    matchId: r.match_id,
    userId: r.user_id,
    kind: r.kind,
    requestId: r.request_id,
    amountTrc: String(r.amount_trc).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""),
    idempotencyKey: r.idempotency_key,
    status: r.status,
    txnId: r.txn_id,
    error: r.error,
  };
}

export const supabaseTycoonLedgerStore: TycoonLedgerStore = {
  async insertRefIfAbsent(ref) {
    const c = client();
    const { data: existing, error: readErr } = await c
      .from("trc_property_ledger_refs")
      .select("*")
      .eq("idempotency_key", ref.idempotencyKey)
      .maybeSingle();
    if (readErr) throw new TrcFinanceError(readErr.message);
    if (existing) return { ref: fromRow(existing as RefRow), inserted: false };
    const { data, error } = await c
      .from("trc_property_ledger_refs")
      .insert({
        match_id: ref.matchId,
        user_id: ref.userId,
        kind: ref.kind,
        request_id: ref.requestId,
        amount_trc: ref.amountTrc,
        idempotency_key: ref.idempotencyKey,
        status: "pending",
      })
      .select("*")
      .single();
    if (error) {
      // Lost a race on the unique idempotency key: read the winner.
      const { data: winner } = await c
        .from("trc_property_ledger_refs")
        .select("*")
        .eq("idempotency_key", ref.idempotencyKey)
        .maybeSingle();
      if (winner) return { ref: fromRow(winner as RefRow), inserted: false };
      throw new TrcFinanceError(error.message);
    }
    return { ref: fromRow(data as RefRow), inserted: true };
  },
  async markPosted(idempotencyKey, txnId) {
    const { error } = await client()
      .from("trc_property_ledger_refs")
      .update({ status: "posted", txn_id: txnId, error: null, updated_at: new Date().toISOString() })
      .eq("idempotency_key", idempotencyKey);
    if (error) throw new TrcFinanceError(error.message);
  },
  async markFailed(idempotencyKey, message) {
    const { error } = await client()
      .from("trc_property_ledger_refs")
      .update({ status: "failed", error: message.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("idempotency_key", idempotencyKey)
      .neq("status", "posted");
    if (error) throw new TrcFinanceError(error.message);
  },
  async listRefs(matchId) {
    const { data, error } = await client()
      .from("trc_property_ledger_refs")
      .select("*")
      .eq("match_id", matchId)
      .order("created_at", { ascending: true });
    if (error) throw new TrcFinanceError(error.message);
    return ((data ?? []) as RefRow[]).map(fromRow);
  },
};

export const supabaseTycoonPoster: CoinPoster = {
  async post(input: TrcCoinPostTransactionInput): Promise<TrcCoinPostTransactionResult> {
    const { data, error } = await client().rpc("trc_property_tycoon_post", { p_payload: input });
    if (error) throw new TrcFinanceError(error.message);
    return data as TrcCoinPostTransactionResult;
  },
};

export function productionTycoonLedgerDeps(): TycoonLedgerDeps {
  return { store: supabaseTycoonLedgerStore, poster: supabaseTycoonPoster };
}
