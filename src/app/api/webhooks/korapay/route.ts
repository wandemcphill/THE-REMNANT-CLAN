import { NextResponse } from "next/server";
import { korapayProvider } from "@/lib/finance/providers/korapay";
import { settleVerifiedPurchase } from "@/lib/finance/wholesale";
import { settleVerifiedDirectMemberPurchase } from "@/lib/finance/member-purchase";
import { createServiceRoleClient } from "@/lib/automation-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const rawBody = await request.text();
  let payload: { event?: string; data?: Record<string, unknown> };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const signature =
    request.headers.get("x-korapay-signature") ||
    request.headers.get("X-Korapay-Signature");

  if (!korapayProvider.verifyWebhookSignature(rawBody, signature, payload.data)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = korapayProvider.parseWebhook(payload);
  if (event.is_payout || event.event_type === "ignored") {
    return NextResponse.json({ status: "ignored" });
  }
  if (event.event_type !== "settled" || !event.provider_reference) {
    return NextResponse.json({ status: "ignored" });
  }

  const providerEventId = `${event.event_type}:${event.provider_reference}`;
  try {
    const direct = await settleVerifiedDirectMemberPurchase({
      provider: "korapay",
      providerReference: event.provider_reference,
      providerEventId,
      rawPayload: payload,
    });
    if (direct.matched) {
      return NextResponse.json({ status: direct.replayed ? "replayed" : "settled" });
    }
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Direct purchase settlement failed" },
      { status: 422 }
    );
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  // Two parameterised lookups instead of a string-built PostgREST .or() filter.
  const reference = event.provider_reference;
  const { data: orderByProviderRef } = await service
    .from("trc_coin_purchase_orders")
    .select("internal_reference, provider_reference, status")
    .eq("provider", "korapay")
    .eq("provider_reference", reference)
    .maybeSingle();

  const order =
    orderByProviderRef ??
    (
      await service
        .from("trc_coin_purchase_orders")
        .select("internal_reference, provider_reference, status")
        .eq("provider", "korapay")
        .eq("internal_reference", reference)
        .maybeSingle()
    ).data;

  if (!order) {
    await service.from("trc_coin_payment_events").upsert(
      {
        provider: "korapay",
        provider_event_id: providerEventId,
        provider_reference: reference,
        payload: payload as Record<string, unknown>,
        processing_status: "ignored",
        error_message: "No matching purchase order",
      },
      { onConflict: "provider,provider_event_id" }
    );
    return NextResponse.json({ status: "ignored" });
  }
  if (order.status === "settled") {
    return NextResponse.json({ status: "already_settled" });
  }

  try {
    const result = await settleVerifiedPurchase({
      internalReference: order.internal_reference,
      provider: "korapay",
      providerReference: reference,
      providerEventId,
      rawPayload: payload,
    });
    return NextResponse.json({ status: result.replayed ? "replayed" : "settled" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Settlement failed";
    await service.from("trc_coin_payment_events").upsert(
      {
        provider: "korapay",
        provider_event_id: providerEventId,
        provider_reference: reference,
        payload: payload as Record<string, unknown>,
        processing_status: "failed",
        error_message: message,
        purchase_order_id: null,
      },
      { onConflict: "provider,provider_event_id" }
    );
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
