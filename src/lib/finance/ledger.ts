import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import type {
  TrcCoinBuybackOrder,
  TrcCoinLedgerTransaction,
  TrcCoinPostTransactionInput,
  TrcCoinPostTransactionResult,
  TrcCoinPurchaseOrder,
  TrcCoinWalletSummary,
  TrcFinanceSettings,
  TrcPaymentProvider,
  TrcTraderProfile,
} from "@/lib/finance/types";

export class TrcFinanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrcFinanceError";
  }
}

function requireServiceClient() {
  const client = createServiceRoleClient();
  if (!client) {
    throw new TrcFinanceError(
      "SUPABASE_SERVICE_ROLE_KEY is not configured for financial operations"
    );
  }
  return client;
}

/** Server-only canonical posting. Never call from the browser. */
export async function postTrcCoinTransaction(
  input: TrcCoinPostTransactionInput
): Promise<TrcCoinPostTransactionResult> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_post_transaction", {
    p_payload: input,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPostTransactionResult;
}

export async function ensureUserCoinAccounts(
  userId: string,
  asTrader = false
): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase.rpc("trc_coin_ensure_user_accounts", {
    p_user_id: userId,
    p_as_trader: asTrader,
  });
  if (error) throw new TrcFinanceError(error.message);
}

export async function approveOpeningInventory(params: {
  quantity: string | number;
  approvalNote?: string;
  idempotencyKey?: string;
}): Promise<TrcCoinPostTransactionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("trc_coin_approve_opening_inventory", {
    p_quantity: params.quantity,
    p_approval_note: params.approvalNote ?? null,
    p_idempotency_key: params.idempotencyKey ?? null,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPostTransactionResult;
}

export async function getWalletSummary(
  userId?: string
): Promise<{ summary: TrcCoinWalletSummary | null; error: string | null }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("trc_coin_wallet_summary", {
      p_user_id: userId ?? null,
    });
    if (error) return { summary: null, error: error.message };
    if (!data) return { summary: null, error: "Wallet unavailable" };
    return { summary: data as TrcCoinWalletSummary, error: null };
  } catch (err) {
    return {
      summary: null,
      error: err instanceof Error ? err.message : "Wallet unavailable",
    };
  }
}

export async function listWalletTransactions(
  userId: string,
  limit = 50
): Promise<{ rows: TrcCoinLedgerTransaction[]; error: string | null }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("trc_coin_transactions")
      .select("*")
      .or(`actor_user_id.eq.${userId},counterparty_user_id.eq.${userId}`)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) return { rows: [], error: error.message };
    return { rows: (data || []) as TrcCoinLedgerTransaction[], error: null };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : "Transaction history unavailable",
    };
  }
}

export async function listPurchaseOrdersForTrader(
  traderUserId: string
): Promise<{ rows: TrcCoinPurchaseOrder[]; error: string | null }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("trc_coin_purchase_orders")
      .select("*")
      .eq("trader_user_id", traderUserId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return { rows: [], error: error.message };
    return { rows: (data || []) as TrcCoinPurchaseOrder[], error: null };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : "Purchase orders unavailable",
    };
  }
}

export async function reconcileSupply(): Promise<Record<string, unknown> | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("trc_coin_reconcile_supply");
  if (error) throw new TrcFinanceError(error.message);
  return data as Record<string, unknown>;
}

/** Service-role ledger helpers. Call only after the route has authenticated the actor. */

export async function treasuryTransfer(input: {
  toUserId: string;
  amount: string | number;
  reason: string;
  idempotencyKey: string;
  asTrader?: boolean;
}): Promise<TrcCoinPostTransactionResult> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_treasury_transfer", {
    p_to_user_id: input.toUserId,
    p_amount: input.amount,
    p_reason: input.reason,
    p_idempotency_key: input.idempotencyKey,
    p_as_trader: input.asTrader ?? false,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPostTransactionResult;
}

export async function submitTraderApplication(
  userId: string,
  payload: Record<string, unknown>
): Promise<string> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_trader_submit_application", {
    p_payload: { ...payload, user_id: userId },
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as string;
}

export async function reviewTraderApplication(input: {
  profileId: string;
  decision: "approve" | "reject" | "suspend" | "freeze";
  reason?: string | null;
}): Promise<void> {
  const supabase = requireServiceClient();
  const { error } = await supabase.rpc("trc_trader_review_application", {
    p_profile_id: input.profileId,
    p_decision: input.decision,
    p_reason: input.reason ?? null,
  });
  if (error) throw new TrcFinanceError(error.message);
}

export async function updateFinanceSettings(
  patch: Partial<TrcFinanceSettings>
): Promise<TrcFinanceSettings> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_update_finance_settings", {
    p_patch: patch,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcFinanceSettings;
}

export async function createBuybackOrder(input: {
  traderUserId: string;
  coinQty: string | number;
  idempotencyKey: string;
}): Promise<TrcCoinBuybackOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_create_buyback_order", {
    p_coin_qty: input.coinQty,
    p_idempotency_key: input.idempotencyKey,
    p_trader_user_id: input.traderUserId,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinBuybackOrder;
}

export async function confirmBuybackPayment(input: {
  orderId: string;
  bankPaymentRef: string;
}): Promise<TrcCoinBuybackOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_confirm_buyback_payment", {
    p_order_id: input.orderId,
    p_bank_payment_ref: input.bankPaymentRef,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinBuybackOrder;
}

export async function createWholesalePurchaseOrder(input: {
  coinQty: string | number;
  provider: TrcPaymentProvider;
  idempotencyKey: string;
  traderUserId: string;
}): Promise<TrcCoinPurchaseOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_create_wholesale_purchase_order", {
    p_coin_qty: input.coinQty,
    p_provider: input.provider,
    p_idempotency_key: input.idempotencyKey,
    p_trader_user_id: input.traderUserId,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPurchaseOrder;
}

export async function releasePurchaseReservation(input: {
  orderId: string;
  terminalStatus: "failed" | "expired" | "cancelled" | "reversed";
}): Promise<TrcCoinPurchaseOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_release_purchase_reservation", {
    p_order_id: input.orderId,
    p_terminal_status: input.terminalStatus,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPurchaseOrder;
}

export async function settlePurchaseOrder(input: {
  orderId: string;
  providerReference?: string | null;
}): Promise<TrcCoinPurchaseOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_settle_purchase_order", {
    p_order_id: input.orderId,
    p_provider_reference: input.providerReference ?? null,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPurchaseOrder;
}

export async function submitManualPurchaseEvidence(input: {
  orderId: string;
  evidencePath: string;
  transferReference: string;
}): Promise<TrcCoinPurchaseOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_submit_manual_purchase_evidence", {
    p_order_id: input.orderId,
    p_evidence_path: input.evidencePath,
    p_transfer_reference: input.transferReference,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPurchaseOrder;
}

export async function approveManualPurchase(input: {
  orderId: string;
  bankConfirmationRef: string;
}): Promise<TrcCoinPurchaseOrder> {
  const supabase = requireServiceClient();
  const { data, error } = await supabase.rpc("trc_coin_approve_manual_purchase", {
    p_order_id: input.orderId,
    p_bank_confirmation_ref: input.bankConfirmationRef,
  });
  if (error) throw new TrcFinanceError(error.message);
  return data as TrcCoinPurchaseOrder;
}

export type { TrcTraderProfile };
