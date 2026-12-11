import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { normalizeCoinAmount } from "@/lib/finance/money";
import type { Profile } from "@/types/database";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.from("profiles").select("id, role").eq("id", user.id).maybeSingle()
    : { data: null };

  const denied = denyUnlessPrivilege(
    { userId: user?.id ?? null, role: (me as Profile | null)?.role },
    "platform_owner",
    {
      unauth: "Sign in required",
      forbid: "Only the platform owner can approve opening inventory",
    }
  );
  if (denied) return denied;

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
