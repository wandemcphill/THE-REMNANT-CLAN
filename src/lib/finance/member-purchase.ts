import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { usernameToInternalAuthEmail } from "@/lib/clan-config";
import { compareAmount } from "@/lib/finance/money";
import { korapayProvider } from "@/lib/finance/providers/korapay";
import { paystackProvider } from "@/lib/finance/providers/paystack";
import { isDefinitiveProviderFailure } from "@/lib/finance/providers/errors";
import { TrcFinanceError } from "@/lib/finance/ledger";

export type DirectCoinProvider = "paystack" | "korapay";
export type DirectMemberPurchaseStatus =
  | "inventory_reserved"
  | "payment_pending"
  | "settled"
  | "failed"
  | "expired"
  | "cancelled"
  | "manual_review";

export interface DirectMemberPurchaseOrder {
  id: string;
  user_id: string;
  coin_qty: string | number;
  fiat_amount: string | number;
  rate_snapshot: string | number;
  provider: DirectCoinProvider;
  internal_reference: string;
  provider_reference: string | null;
  checkout_url: string | null;
  status: DirectMemberPurchaseStatus;
  expires_at: string | null;
  reservation_txn_id: string | null;
  settlement_txn_id: string | null;
  created_at: string;
  settled_at: string | null;
}

export class DirectCheckoutReconciliationRequired extends Error {
  constructor(message: string, readonly reference: string) {
    super(message);
    this.name = "DirectCheckoutReconciliationRequired";
  }
}

function requireService() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("Service role required for direct purchase settlement");
  return client;
}

export async function getDirectMemberCoinRateNgn(): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("trc_coin_finance_settings")
    .select("direct_member_sell_rate_ngn")
    .eq("id", "trc")
    .maybeSingle();
  if (error) throw new TrcFinanceError(error.message);
  const rate = data?.direct_member_sell_rate_ngn;
  if (rate == null || Number(rate) <= 0) {
    throw new TrcFinanceError("Direct TRC Coin price is not configured");
  }
  return String(rate);
}

export async function initiateDirectMemberCoinCheckout(params: {
  coinQty: string | number;
  provider: DirectCoinProvider;
  idempotencyKey: string;
  username: string;
  displayName: string;
}) {
  const supabase = await createClient();
  const rate = await getDirectMemberCoinRateNgn();

  const { data: orderData, error: orderError } = await supabase.rpc(
    "trc_coin_create_member_direct_purchase_order",
    {
      p_coin_qty: params.coinQty,
      p_provider: params.provider,
      p_idempotency_key: params.idempotencyKey,
    }
  );
  if (orderError) throw new TrcFinanceError(orderError.message);
  const order = orderData as DirectMemberPurchaseOrder;

  if (order.status === "manual_review") {
    return { order, checkoutUrl: null, replayed: true, terminal: true, needsReconciliation: true, rate };
  }

  if (order.status === "settled" || ["failed", "expired", "cancelled"].includes(order.status)) {
    return {
      order,
      checkoutUrl: null,
      replayed: true,
      terminal: true,
      rate,
    };
  }

  // A checkout whose provider reference was not persisted is ambiguous. Do not open
  // a duplicate session against the same reserved inventory; keep it for reconciliation.
  if (order.status === "payment_pending" && !order.provider_reference) {
    return { order, checkoutUrl: null, replayed: true, terminal: false, needsReconciliation: true, rate };
  }

  if (order.status === "payment_pending" && order.provider_reference && !order.checkout_url) {
    return { order, checkoutUrl: null, replayed: true, terminal: false, needsReconciliation: true, rate };
  }

  // Keep a stamped checkout recoverable after a browser/network retry. Do not open a
  // second gateway checkout for the same reservation/idempotency key.
  if (order.status === "payment_pending" && order.provider_reference && order.checkout_url) {
    return {
      order,
      checkoutUrl: order.checkout_url,
      replayed: true,
      terminal: false,
      rate,
    };
  }

  const adapter = params.provider === "paystack" ? paystackProvider : korapayProvider;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
  try {
    const service = requireService();
    const session = await adapter.initializeCheckout({
      email: usernameToInternalAuthEmail(params.username),
      amountNgn: String(order.fiat_amount),
      reference: order.internal_reference,
      customerName: params.displayName,
      callbackUrl: `${appUrl}/wallet?direct_purchase=${encodeURIComponent(order.internal_reference)}`,
      narration: "TRC Coin direct member purchase",
      metadata: {
        purchase_type: "direct_member_coin",
        member_purchase_order_id: order.id,
        user_id: order.user_id,
        coin_qty: order.coin_qty,
        rate_ngn: order.rate_snapshot,
      },
    });

    const { data: stamped, error: stampError } = await service.rpc(
      "trc_coin_stamp_member_direct_purchase_provider_reference",
      {
        p_order_id: order.id,
        p_provider_reference: session.reference,
        p_checkout_url: session.checkout_url,
      }
    );
    if (stampError) {
      // A gateway session may already exist. Keep the inventory reservation for
      // reconciliation rather than releasing coins into a paid/possibly-paid race.
      throw new DirectCheckoutReconciliationRequired(
        `Checkout may have been created, but its reference could not be saved. The reserved coins have been held safely for reconciliation. Reference: ${order.internal_reference}.`,
        order.internal_reference
      );
    }

    return {
      order: (stamped as DirectMemberPurchaseOrder) || order,
      checkoutUrl: session.checkout_url,
      replayed: false,
      terminal: false,
      rate,
    };
  } catch (err) {
    if (err instanceof DirectCheckoutReconciliationRequired) {
      throw err;
    }

    const providerMessage =
      err instanceof Error ? err.message : "Direct checkout initialization failed";

    if (isDefinitiveProviderFailure(err)) {
      try {
        const service = requireService();
        const { error: releaseError } = await service.rpc(
          "trc_coin_release_member_direct_purchase_reservation",
          {
            p_order_id: order.id,
            p_terminal_status: "failed",
          }
        );
        if (releaseError) {
          throw new Error(releaseError.message);
        }
      } catch (releaseError) {
        throw new DirectCheckoutReconciliationRequired(
          `The payment provider rejected the checkout, but TRC could not safely release the reserved coins. Support will reconcile this attempt. ${releaseError instanceof Error ? releaseError.message : ""}`,
          order.internal_reference
        );
      }
      throw new TrcFinanceError(providerMessage);
    }

    // A timeout, network failure, service-role outage or unstamped provider session
    // may occur after the gateway creates a checkout. Retain inventory and the
    // idempotency key; never invite the browser to create a second possible charge.
    throw new DirectCheckoutReconciliationRequired(
      `TRC could not confirm whether the payment gateway created your checkout. Your coins remain reserved safely. Do not start another payment; reference: ${order.internal_reference}.`,
      order.internal_reference
    );
  }
}

/**
 * Handles direct-member purchase events first in both gateway webhooks.
 * Returns matched=false when the reference belongs to the existing trader-wholesale flow.
 */
export async function settleVerifiedDirectMemberPurchase(params: {
  provider: DirectCoinProvider;
  providerReference: string;
  providerEventId?: string | null;
  rawPayload: unknown;
}): Promise<{ matched: boolean; replayed: boolean; order?: DirectMemberPurchaseOrder }> {
  const service = requireService();
  const reference = params.providerReference.trim();
  if (!reference) return { matched: false, replayed: false };

  const { data: byProviderReference, error: providerRefError } = await service
    .from("trc_coin_member_purchase_orders")
    .select("*")
    .eq("provider", params.provider)
    .eq("provider_reference", reference)
    .maybeSingle();
  if (providerRefError) throw new TrcFinanceError(providerRefError.message);

  const { data: byInternalReference, error: internalRefError } = byProviderReference
    ? { data: null, error: null }
    : await service
        .from("trc_coin_member_purchase_orders")
        .select("*")
        .eq("provider", params.provider)
        .eq("internal_reference", reference)
        .maybeSingle();
  if (internalRefError) throw new TrcFinanceError(internalRefError.message);

  const order = (byProviderReference || byInternalReference) as DirectMemberPurchaseOrder | null;
  if (!order) return { matched: false, replayed: false };

  if (params.providerEventId) {
    const { data: existingEvent } = await service
      .from("trc_coin_payment_events")
      .select("id, processing_status")
      .eq("provider", params.provider)
      .eq("provider_event_id", params.providerEventId)
      .maybeSingle();
    if (existingEvent?.processing_status === "processed") {
      return { matched: true, replayed: true, order };
    }
  }

  if (order.status === "settled") return { matched: true, replayed: true, order };
  if (order.status !== "payment_pending" && order.status !== "manual_review") {
    throw new TrcFinanceError(`Direct purchase cannot settle from status ${order.status}`);
  }
  if (!order.provider_reference && order.internal_reference === reference) {
    const { error: stampError } = await service.rpc(
      "trc_coin_stamp_member_direct_purchase_provider_reference",
      {
        p_order_id: order.id,
        p_provider_reference: reference,
        p_checkout_url: null,
      }
    );
    if (stampError) throw new TrcFinanceError(stampError.message);
    order.provider_reference = reference;
  }
  if (!order.provider_reference || order.provider_reference !== reference) {
    throw new TrcFinanceError("Gateway reference does not match the stamped direct purchase");
  }

  try {
    const adapter = params.provider === "paystack" ? paystackProvider : korapayProvider;
    const verified = await adapter.verifyPayment(reference);
    if (verified.status !== "success") {
      throw new TrcFinanceError(`Payment not successful (${verified.status})`);
    }
    if (verified.currency !== "NGN") {
      throw new TrcFinanceError("Incorrect payment currency");
    }
    if (compareAmount(verified.amount_ngn, order.fiat_amount, 2) !== 0) {
      throw new TrcFinanceError("Verified payment amount does not match the direct purchase order");
    }

    const { data: settled, error: settleError } = await service.rpc(
      "trc_coin_settle_member_direct_purchase_order",
      {
        p_order_id: order.id,
        p_provider_reference: reference,
      }
    );
    if (settleError) throw new TrcFinanceError(settleError.message);

    if (params.providerEventId) {
      const { error: eventError } = await service.from("trc_coin_payment_events").upsert(
        {
          provider: params.provider,
          provider_event_id: params.providerEventId,
          provider_reference: reference,
          payload: params.rawPayload as Record<string, unknown>,
          processing_status: "processed",
          purchase_order_id: null,
          member_purchase_order_id: order.id,
          error_message: null,
        },
        { onConflict: "provider,provider_event_id" }
      );
      if (eventError) throw new TrcFinanceError(eventError.message);
    }

    return {
      matched: true,
      replayed: false,
      order: (settled as DirectMemberPurchaseOrder) || order,
    };
  } catch (err) {
    if (params.providerEventId) {
      await service.from("trc_coin_payment_events").upsert(
        {
          provider: params.provider,
          provider_event_id: params.providerEventId,
          provider_reference: reference,
          payload: params.rawPayload as Record<string, unknown>,
          processing_status: "failed",
          purchase_order_id: null,
          member_purchase_order_id: order.id,
          error_message: err instanceof Error ? err.message : "Direct purchase settlement failed",
        },
        { onConflict: "provider,provider_event_id" }
      );
    }
    throw err instanceof TrcFinanceError
      ? err
      : new TrcFinanceError(err instanceof Error ? err.message : "Direct purchase settlement failed");
  }
}

export async function recoverStaleDirectMemberPurchaseOrders(maxAgeHours = 24) {
  const service = requireService();
  const cutoff = new Date(Date.now() - maxAgeHours * 3600_000).toISOString();
  const { data: stale, error } = await service
    .from("trc_coin_member_purchase_orders")
    .select("id, provider, provider_reference, fiat_amount")
    .in("status", ["inventory_reserved", "payment_pending"])
    .lt("created_at", cutoff)
    .limit(50);
  if (error) throw new TrcFinanceError(error.message);

  let released = 0;
  let settled = 0;
  let manualReview = 0;
  for (const row of stale || []) {
    // A stale order with no stamped provider reference cannot safely be released:
    // a gateway session may have been created before the reference-save request failed.
    if (!row.provider_reference) {
      const { error: reviewError } = await service
        .from("trc_coin_member_purchase_orders")
        .update({ status: "manual_review" })
        .eq("id", row.id)
        .in("status", ["inventory_reserved", "payment_pending"]);
      if (!reviewError) manualReview += 1;
      continue;
    }

    try {
      const provider = row.provider === "paystack" ? paystackProvider : korapayProvider;
      const verified = await provider.verifyPayment(row.provider_reference);
      if (
        verified.status === "success" &&
        verified.currency === "NGN" &&
        compareAmount(verified.amount_ngn, row.fiat_amount, 2) === 0
      ) {
        const { error: settleError } = await service.rpc(
          "trc_coin_settle_member_direct_purchase_order",
          {
            p_order_id: row.id,
            p_provider_reference: row.provider_reference,
          }
        );
        if (!settleError) {
          settled += 1;
          continue;
        }
      } else if (verified.status === "failed" || verified.status === "reversed") {
        const { error: releaseError } = await service.rpc(
          "trc_coin_release_member_direct_purchase_reservation",
          {
            p_order_id: row.id,
            p_terminal_status: "failed",
          }
        );
        if (!releaseError) {
          released += 1;
          continue;
        }
      }

      // Pending, amount mismatch, currency mismatch, or provider uncertainty must
      // never release reserved coins automatically. Escalate to review instead.
      const { error: reviewError } = await service
        .from("trc_coin_member_purchase_orders")
        .update({ status: "manual_review" })
        .eq("id", row.id)
        .in("status", ["inventory_reserved", "payment_pending"]);
      if (!reviewError) manualReview += 1;
    } catch {
      const { error: reviewError } = await service
        .from("trc_coin_member_purchase_orders")
        .update({ status: "manual_review" })
        .eq("id", row.id)
        .in("status", ["inventory_reserved", "payment_pending"]);
      if (!reviewError) manualReview += 1;
    }
  }
  return {
    scanned: stale?.length ?? 0,
    released,
    settled,
    manualReview,
  };
}

export async function listDirectMemberPurchaseOrders(
  userId: string
): Promise<{ rows: DirectMemberPurchaseOrder[]; error: string | null }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("trc_coin_member_purchase_orders")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) return { rows: [], error: error.message };
    return { rows: (data || []) as DirectMemberPurchaseOrder[], error: null };
  } catch (err) {
    return {
      rows: [],
      error: err instanceof Error ? err.message : "Direct purchase orders unavailable",
    };
  }
}
