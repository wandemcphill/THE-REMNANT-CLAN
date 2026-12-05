import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import { normalizeCoinAmount } from "@/lib/finance/money";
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
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isPlatformOwnerRole((me as Profile).role)) {
    return NextResponse.json(
      { error: "Only the platform owner can approve opening inventory" },
      { status: 403 }
    );
  }

  let body: { quantity?: string | number; approvalNote?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.quantity === undefined || body.quantity === null || body.quantity === "") {
    return NextResponse.json(
      { error: "Opening quantity must be explicitly supplied by the owner" },
      { status: 400 }
    );
  }

  let quantity: string;
  try {
    quantity = normalizeCoinAmount(body.quantity);
  } catch {
    return NextResponse.json({ error: "Invalid quantity" }, { status: 400 });
  }

  if (Number(quantity) <= 0) {
    return NextResponse.json(
      { error: "Opening quantity must be positive" },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc("trc_coin_approve_opening_inventory", {
    p_quantity: quantity,
    p_approval_note: body.approvalNote ?? null,
    p_idempotency_key: "opening-inventory:trc",
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data });
}
