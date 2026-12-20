import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { getAccountAgeStatus } from "@/lib/age";
import {
  requireV1User,
  toV1PurchaseResultDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

type PurchaseBody = {
  quantity?: number;
  ticketQuantity?: number;
  idempotencyKey?: string;
  idempotency_key?: string;
  consent?: boolean;
  ageAttested18?: boolean;
  promotionalAmount?: number;
};

export async function POST(
  request: Request,
  context: { params: Promise<{ drawId: string }> },
) {
  const { drawId } = await context.params;
  const { error, supabase, user } = await requireV1User();
  if (error) return error;
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = ((await request.json().catch(() => null)) ?? {}) as PurchaseBody;
  const quantity = Math.max(
    1,
    Math.floor(Number(body.quantity ?? body.ticketQuantity ?? 1)),
  );
  const idempotencyKey = String(
    body.idempotencyKey ?? body.idempotency_key ?? "",
  ).trim();
  if (!idempotencyKey) {
    return NextResponse.json(
      { error: "idempotencyKey required", isMock: false },
      { status: 400 },
    );
  }

  // Reject accounts known to be underage or in DOB conflict under the central TRC age system
  if (createServiceRoleClient()) {
    const centralAge = await getAccountAgeStatus(user.id);
    if (centralAge.requiresReconciliation) {
      return NextResponse.json(
        {
          error:
            "Raffle ticket purchases are paused while your TRC date-of-birth records undergo staff review.",
          code: "AGE_CONFLICT_PENDING_REVIEW",
          isMock: false,
        },
        { status: 403 },
      );
    }
    if (centralAge.attested && !centralAge.isAdult) {
      return NextResponse.json(
        {
          error: "Raffle participation is restricted to members aged 18 and above.",
          code: "UNDERAGE",
          isMock: false,
        },
        { status: 403 },
      );
    }
  }

  const consent = body.consent === true;
  const ageOk = body.ageAttested18 === true;
  const promo = Math.max(0, Number(body.promotionalAmount ?? 0));

  const { data, error: rpcError } = await supabase.rpc("trc_raffle_buy_tickets", {
    p_draw_id: drawId,
    p_ticket_count: quantity,
    p_consent: consent,
    p_age_attested_18: ageOk,
    p_idempotency_key: idempotencyKey,
    p_promotional_amount: promo,
  });

  if (rpcError) {
    const msg = rpcError.message || "Purchase failed";
    const insufficient = /insufficient|balance/i.test(msg);
    return NextResponse.json(
      toV1PurchaseResultDto({
        ok: false,
        transactionId: idempotencyKey,
        idempotencyKey,
        drawId,
        issuedTicketNumbers: [],
        message: msg,
        state: insufficient ? "INSUFFICIENT_BALANCE" : "FAILED",
      }),
      { status: insufficient ? 402 : 400 },
    );
  }

  const result = (data ?? {}) as {
    replayed?: boolean;
    tickets?: number;
    purchase_id?: string;
    ticket_numbers?: Array<string | number>;
  };
  const issued = (result.ticket_numbers ?? []).map(String);
  const count = Number(result.tickets ?? (issued.length > 0 ? issued.length : quantity));
  while (issued.length < count) {
    issued.push(`${drawId}-${issued.length + 1}`);
  }

  return NextResponse.json(
    toV1PurchaseResultDto({
      ok: true,
      transactionId: String(result.purchase_id ?? idempotencyKey),
      idempotencyKey,
      drawId,
      issuedTicketNumbers: issued,
      message: result.replayed
        ? "Entry already recorded (idempotent replay)."
        : "Tickets purchased.",
      state: "SUCCESS",
      timestampWat: new Date().toISOString(),
    }),
  );
}
