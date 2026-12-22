import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizeCoinAmount, isKorapayCompatibleQty } from "@/lib/finance/money";
import {
  DirectCheckoutReconciliationRequired,
  getDirectMemberCoinRateNgn,
  initiateDirectMemberCoinCheckout,
  type DirectCoinProvider,
} from "@/lib/finance/member-purchase";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError || !profile) {
    return NextResponse.json({ error: "Member profile required" }, { status: 400 });
  }

  let body: {
    coinQty?: string | number;
    provider?: DirectCoinProvider;
    idempotencyKey?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (
    body.provider !== "paystack" &&
    body.provider !== "korapay"
  ) {
    return NextResponse.json({ error: "Choose Paystack or Korapay" }, { status: 400 });
  }
  if (
    typeof body.idempotencyKey !== "string" ||
    body.idempotencyKey.trim().length < 12 ||
    body.idempotencyKey.trim().length > 128
  ) {
    return NextResponse.json({ error: "A valid checkout attempt key is required" }, { status: 400 });
  }

  let coinQty: string;
  try {
    coinQty = normalizeCoinAmount(body.coinQty ?? "");
    if (Number(coinQty) <= 0) throw new Error("Quantity must be positive");
  } catch {
    return NextResponse.json({ error: "Enter a valid positive TRC Coin quantity" }, { status: 400 });
  }

  try {
    const rate = await getDirectMemberCoinRateNgn();
    if (
      body.provider === "paystack" &&
      Number((Number(coinQty) * Number(rate)).toFixed(2)) < 50
    ) {
      return NextResponse.json(
        { error: "Paystack requires a minimum direct purchase of ₦50.00 (45.4545 TRC at the current rate)." },
        { status: 400 }
      );
    }

    if (
      body.provider === "korapay" &&
      !isKorapayCompatibleQty(coinQty, rate)
    ) {
      return NextResponse.json(
        {
          error: `Korapay requires a whole-naira total at ₦${rate} per TRC. Adjust the quantity so the total is a whole naira amount.`,
        },
        { status: 400 }
      );
    }

    const result = await initiateDirectMemberCoinCheckout({
      coinQty,
      provider: body.provider,
      idempotencyKey: body.idempotencyKey.trim(),
      username: profile.username,
      displayName: profile.display_name,
    });

    return NextResponse.json({
      orderId: result.order.id,
      reference: result.order.internal_reference,
      checkoutUrl: result.checkoutUrl,
      coinQty: result.order.coin_qty,
      fiatAmount: result.order.fiat_amount,
      rate: result.order.rate_snapshot,
      provider: result.order.provider,
      status: result.order.status,
      replayed: result.replayed,
      terminal: result.terminal,
      needsReconciliation: "needsReconciliation" in result ? Boolean(result.needsReconciliation) : false,
    });
  } catch (err) {
    if (err instanceof DirectCheckoutReconciliationRequired) {
      return NextResponse.json(
        { error: err.message, reference: err.reference, needsReconciliation: true },
        { status: 202 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not start direct TRC checkout" },
      { status: 400 }
    );
  }
}
