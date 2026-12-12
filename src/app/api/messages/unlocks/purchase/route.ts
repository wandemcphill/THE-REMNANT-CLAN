import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const productCode =
    typeof body?.productCode === "string" ? body.productCode.trim() : "";
  const idempotencyKey =
    typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
  const recipientUserId =
    typeof body?.recipientUserId === "string" ? body.recipientUserId.trim() : "";
  const initialMessage =
    typeof body?.initialMessage === "string" ? body.initialMessage.trim() : "";

  if (!productCode || idempotencyKey.length < 8) {
    return NextResponse.json(
      { error: "productCode and valid idempotencyKey (min 8 chars) required" },
      { status: 400 },
    );
  }

  if (productCode.startsWith("bundle")) {
    const { data, error } = await supabase.rpc("trc_dm_purchase_bundle", {
      p_product_code: productCode,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, bundle: data });
  }

  if (!recipientUserId || !initialMessage) {
    return NextResponse.json(
      { error: "recipientUserId and initialMessage required for single-recipient pass" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("trc_dm_purchase_recipient_unlock", {
    p_recipient_user_id: recipientUserId,
    p_product_code: productCode,
    p_initial_message: initialMessage,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, unlock: data });
}
