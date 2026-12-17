import { NextResponse } from "next/server";
import {
  requireV1User,
  toV1PurchaseResultDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

/**
 * Reconcile a purchase by purchase id or idempotency key.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ transactionId: string }> },
) {
  const { transactionId } = await context.params;
  const { error, supabase, user } = await requireV1User();
  if (error) return error;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: byId } = await supabase
    .from("trc_raffle_purchases")
    .select("id, draw_id, idempotency_key, ticket_count, created_at")
    .eq("user_id", user.id)
    .eq("id", transactionId)
    .maybeSingle();

  const { data: byKey } = byId
    ? { data: null }
    : await supabase
        .from("trc_raffle_purchases")
        .select("id, draw_id, idempotency_key, ticket_count, created_at")
        .eq("user_id", user.id)
        .eq("idempotency_key", transactionId)
        .maybeSingle();

  const purchase = (byId ?? byKey) as {
    id: string;
    draw_id: string;
    idempotency_key: string;
    ticket_count: number;
    created_at: string;
  } | null;

  if (!purchase) {
    return NextResponse.json(
      toV1PurchaseResultDto({
        ok: false,
        transactionId,
        idempotencyKey: transactionId,
        drawId: "",
        issuedTicketNumbers: [],
        message: "Transaction not found — safe to retry with the same key.",
        state: "RECONCILIATION_REQUIRED",
      }),
      { status: 404 },
    );
  }

  const { data: tickets } = await supabase
    .from("trc_raffle_tickets")
    .select("ticket_number")
    .eq("user_id", user.id)
    .eq("draw_id", purchase.draw_id);

  const issued = (tickets ?? []).map((t, idx) =>
    String((t as { ticket_number?: string | number }).ticket_number ?? idx + 1),
  );

  return NextResponse.json(
    toV1PurchaseResultDto({
      ok: true,
      transactionId: purchase.id,
      idempotencyKey: purchase.idempotency_key,
      drawId: purchase.draw_id,
      issuedTicketNumbers: issued,
      message: "Purchase confirmed.",
      state: "SUCCESS",
      timestampWat: purchase.created_at,
    }),
  );
}
