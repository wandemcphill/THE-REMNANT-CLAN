import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const packId = typeof body?.packId === "string" ? body.packId.trim() : "";
  const idempotencyKey =
    typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";

  if (!packId || idempotencyKey.length < 8) {
    return NextResponse.json(
      { error: "packId and valid idempotencyKey (min 8 chars) are required" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("trc_purchase_sticker_pack", {
    p_pack_id: packId,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data });
}
