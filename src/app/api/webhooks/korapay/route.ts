import { NextResponse } from "next/server";
import { korapayProvider } from "@/lib/finance/providers/korapay";
import { settleVerifiedPurchase } from "@/lib/finance/wholesale";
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

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  const { data: order } = await service
    .from("trc_coin_purchase_orders")
    .select("internal_reference, provider_reference, status")
    .or(
      `provider_reference.eq.${event.provider_reference},internal_reference.eq.${event.provider_reference}`
    )
    .eq("provider", "korapay")
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ status: "ignored" });
  }
  if (order.status === "settled") {
    return NextResponse.json({ status: "already_settled" });
  }

  try {
    const result = await settleVerifiedPurchase({
      internalReference: order.internal_reference,
      provider: "korapay",
      providerReference: event.provider_reference,
      providerEventId: `${event.event_type}:${event.provider_reference}`,
      rawPayload: payload,
    });
    return NextResponse.json({ status: result.replayed ? "replayed" : "settled" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Settlement failed";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
