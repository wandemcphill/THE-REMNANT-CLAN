import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import { compareAmount, isKorapayCompatibleQty, multiplyRate } from "@/lib/finance/money";
import { korapayProvider } from "@/lib/finance/providers/korapay";
import { paystackProvider } from "@/lib/finance/providers/paystack";
import { isDefinitiveProviderFailure } from "@/lib/finance/providers/errors";
import {
  isTerminalPurchaseStatus,
  wholesaleReleaseFailureMessage,
} from "@/lib/finance/wholesale-attempt";
import type { TrcCoinPurchaseOrder, TrcPaymentProvider } from "@/lib/finance/types";
import { TrcFinanceError } from "@/lib/finance/ledger";
import { usernameToInternalAuthEmail } from "@/lib/clan-config";

function requireService() {
  const client = createServiceRoleClient();
  if (!client) throw new TrcFinanceError("Service role required for settlement");
  return client;
}

export async function getWholesaleSellRateNgn(
  client: Awaited<ReturnType<typeof createClient>> | ReturnType<typeof requireService>
): Promise<string> {
  const { data } = await client
    .from("trc_coin_finance_settings")
    .select("wholesale_sell_rate_ngn")
    .eq("id", "trc")
    .maybeSingle();
  const raw = data?.wholesale_sell_rate_ngn;
  return raw != null ? String(raw) : "0.80";
}

export async function initiateWholesaleCheckout(params: {
  coinQty: string | number;
  provider: Exclude<TrcPaymentProvider, "manual">;
  idempotencyKey: string;
  username: string;
  displayName: string;
}) {
  const supabase = await createClient();
  const wholesaleRate = await getWholesaleSellRateNgn(supabase);
  if (params.provider === "korapay" && !isKorapayCompatibleQty(params.coinQty, wholesaleRate)) {
    throw new TrcFinanceError(
      `Korapay quantities must produce a whole NGN amount at ₦${wholesaleRate}`
    );
  }
  const { data: order, error } = await supabase.rpc(
    "trc_coin_create_wholesale_purchase_order",
    {
      p_coin_qty: params.coinQty,
      p_provider: params.provider,
      p_idempotency_key: params.idempotencyKey,
    }
  );
  if (error) throw new TrcFinanceError(error.message);

  const po = order as TrcCoinPurchaseOrder;

  // A finished attempt must not open another provider session on the same key.
  if (isTerminalPurchaseStatus(po.status)) {
    return {
      order: po,
      checkout: {
        provider: params.provider,
        reference: String(po.provider_reference || po.internal_reference),
        checkout_url: "",
        access_code: null,
        raw: { replayed: true, terminal: true },
      },
      replayed: true as const,
      terminal: true as const,
      needsReconciliation: false,
    };
  }

  // Idempotent replay of an already-stamped pending order: do not re-init provider.
  if (po.status === "payment_pending" && po.provider_reference) {
    return {
      order: po,
      checkout: {
        provider: params.provider,
        reference: String(po.provider_reference || po.internal_reference),
        checkout_url: "",
        access_code: null,
        raw: { replayed: true },
      },
      replayed: true as const,
      terminal: false as const,
      needsReconciliation: true,
    };
  }

  const email = usernameToInternalAuthEmail(params.username);
  const adapter = params.provider === "paystack" ? paystackProvider : korapayProvider;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";
  const service = requireService();

  try {
    const session = await adapter.initializeCheckout({
      email,
      amountNgn: String(po.fiat_amount),
      reference: po.internal_reference,
      customerName: params.displayName,
      callbackUrl: `${appUrl}/wallet?purchase=${po.internal_reference}`,
      narration: "TRC Coin wholesale purchase",
      metadata: {
        purchase_order_id: po.id,
        trader_user_id: po.trader_user_id,
        coin_qty: po.coin_qty,
      },
    });

    const { data: stamped, error: stampErr } = await service.rpc(
      "trc_coin_stamp_wholesale_provider_reference",
      {
        p_order_id: po.id,
        p_provider_reference: session.reference,
      }
    );
    if (stampErr) {
      // Provider session may exist — do not release reservation; leave for reconcile.
      throw new TrcFinanceError(
        `Checkout created but provider reference could not be saved: ${stampErr.message}`
      );
    }

    return {
      order: (stamped as TrcCoinPurchaseOrder) || po,
      checkout: session,
      replayed: false as const,
      terminal: false as const,
      needsReconciliation: false,
    };
  } catch (err) {
    if (isDefinitiveProviderFailure(err)) {
      const providerMessage = err instanceof Error ? err.message : "Checkout initialization failed";
      const { error: releaseError } = await service.rpc("trc_coin_release_purchase_reservation", {
        p_order_id: po.id,
        p_terminal_status: "failed",
      });
      if (releaseError) {
        throw new TrcFinanceError(
          wholesaleReleaseFailureMessage(providerMessage, releaseError.message)
        );
      }
    }
    // Ambiguous failures (timeout/network/5xx/stamp failure after provider success):
    // keep reservation and require reconcile via provider verify.
    throw err instanceof TrcFinanceError
      ? err
      : new TrcFinanceError(
          err instanceof Error ? err.message : "Checkout initialization failed"
        );
  }
}

export async function settleVerifiedPurchase(params: {
  internalReference: string;
  provider: "paystack" | "korapay";
  providerReference: string;
  providerEventId?: string | null;
  rawPayload: unknown;
}) {
  const service = requireService();

  if (params.providerEventId) {
    const { data: existingEvent } = await service
      .from("trc_coin_payment_events")
      .select("id, processing_status")
      .eq("provider", params.provider)
      .eq("provider_event_id", params.providerEventId)
      .maybeSingle();
    if (existingEvent?.processing_status === "processed") {
      return { replayed: true };
    }
  }

  // Prefer settle RPC which locks the order row; refetch first for validation
  const { data: order, error: orderErr } = await service
    .from("trc_coin_purchase_orders")
    .select("*")
    .eq("internal_reference", params.internalReference)
    .maybeSingle();
  if (orderErr || !order) throw new TrcFinanceError("Purchase order not found");

  const po = order as TrcCoinPurchaseOrder;
  if (po.status === "settled") {
    return { replayed: true, order: po };
  }

  if (po.provider !== params.provider) {
    throw new TrcFinanceError("Provider does not match this purchase order");
  }

  // Provider ref uniqueness: refuse if another order already settled with same ref
  if (params.providerReference) {
    if (
      po.provider_reference &&
      po.provider_reference !== params.providerReference
    ) {
      throw new TrcFinanceError("Provider reference does not match this order");
    }
    const { data: clash } = await service
      .from("trc_coin_purchase_orders")
      .select("id")
      .eq("provider", params.provider)
      .eq("provider_reference", params.providerReference)
      .eq("status", "settled")
      .neq("id", po.id)
      .maybeSingle();
    if (clash) {
      throw new TrcFinanceError("Provider reference already settled on another order");
    }
  }

  const adapter = params.provider === "paystack" ? paystackProvider : korapayProvider;
  const verified = await adapter.verifyPayment(params.providerReference);
  if (verified.status !== "success") {
    throw new TrcFinanceError(`Payment not successful (${verified.status})`);
  }
  if (verified.currency !== "NGN") {
    throw new TrcFinanceError("Incorrect currency");
  }
  if (compareAmount(verified.amount_ngn, po.fiat_amount, 2) !== 0) {
    throw new TrcFinanceError("Incorrect provider amount");
  }

  const expected = multiplyRate(po.coin_qty, po.wholesale_rate_snapshot);
  if (compareAmount(expected, po.fiat_amount, 2) !== 0) {
    throw new TrcFinanceError("Order fiat does not match snapshotted rate");
  }

  const { data: settled, error: settleErr } = await service.rpc(
    "trc_coin_settle_purchase_order",
    {
      p_order_id: po.id,
      p_provider_reference: params.providerReference,
    }
  );
  if (settleErr) throw new TrcFinanceError(settleErr.message);

  // Only mark payment event processed AFTER settle succeeds
  await service.from("trc_coin_payment_events").upsert(
    {
      provider: params.provider,
      provider_event_id: params.providerEventId,
      provider_reference: params.providerReference,
      payload: params.rawPayload as Record<string, unknown>,
      processing_status: "processed",
      purchase_order_id: po.id,
    },
    { onConflict: "provider,provider_event_id" }
  );

  return { replayed: false, order: settled as TrcCoinPurchaseOrder };
}

/** Recover stale payment_pending / inventory_reserved orders older than maxAgeHours. */
export async function recoverStaleWholesaleOrders(maxAgeHours = 24) {
  const service = requireService();
  const cutoff = new Date(Date.now() - maxAgeHours * 3600_000).toISOString();
  const { data: stale, error } = await service
    .from("trc_coin_purchase_orders")
    .select("id, status")
    .in("status", ["inventory_reserved", "payment_pending", "created"])
    .lt("created_at", cutoff)
    .limit(50);
  if (error) throw new TrcFinanceError(error.message);

  let released = 0;
  for (const row of stale || []) {
    const { error: relErr } = await service.rpc("trc_coin_release_purchase_reservation", {
      p_order_id: row.id,
      p_terminal_status: "expired",
    });
    if (!relErr) released += 1;
  }
  return { scanned: stale?.length ?? 0, released };
}
