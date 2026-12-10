import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getWholesaleSellRateNgn,
  initiateWholesaleCheckout,
} from "@/lib/finance/wholesale";
import { isKorapayCompatibleQty, normalizeCoinAmount } from "@/lib/finance/money";
import type { Profile } from "@/types/database";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();
  if (!me) {
    return NextResponse.json({ error: "Profile required" }, { status: 400 });
  }

  const { data: trader } = await supabase
    .from("trc_trader_profiles")
    .select("status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!trader || trader.status !== "approved") {
    return NextResponse.json(
      { error: "Only approved traders may initialise wholesale checkout" },
      { status: 403 }
    );
  }

  let body: {
    coinQty?: string | number;
    provider?: "paystack" | "korapay";
    idempotencyKey?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.coinQty || !body.provider || !body.idempotencyKey) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  // Browser cannot invent price — server snapshots wholesale rate in RPC.
  let qty: string;
  try {
    qty = normalizeCoinAmount(body.coinQty);
  } catch {
    return NextResponse.json({ error: "Invalid quantity" }, { status: 400 });
  }

  const wholesaleRate = await getWholesaleSellRateNgn(supabase);
  if (body.provider === "korapay" && !isKorapayCompatibleQty(qty, wholesaleRate)) {
    return NextResponse.json(
      {
        error: `Korapay quantity must produce a whole NGN amount at ₦${wholesaleRate}`,
      },
      { status: 400 }
    );
  }

  try {
    const result = await initiateWholesaleCheckout({
      coinQty: qty,
      provider: body.provider,
      idempotencyKey: body.idempotencyKey,
      username: (me as Profile).username,
      displayName: (me as Profile).display_name,
    });
    return NextResponse.json({
      orderId: result.order.id,
      reference: result.order.internal_reference,
      checkoutUrl: result.checkout.checkout_url || null,
      fiatAmount: result.order.fiat_amount,
      rate: result.order.wholesale_rate_snapshot,
      status: result.order.status,
      replayed: "replayed" in result ? result.replayed : false,
      terminal: "terminal" in result ? Boolean(result.terminal) : false,
      needsReconciliation:
        "needsReconciliation" in result ? Boolean(result.needsReconciliation) : false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Checkout failed" },
      { status: 400 }
    );
  }
}
