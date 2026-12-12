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
  const recipientUserId =
    typeof body?.recipientUserId === "string" ? body.recipientUserId.trim() : "";
  const initialMessage =
    typeof body?.initialMessage === "string" ? body.initialMessage.trim() : "";
  const idempotencyKey =
    typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : null;

  if (!recipientUserId || !initialMessage) {
    return NextResponse.json(
      { error: "recipientUserId and initialMessage are required" },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("trc_dm_create_request", {
    p_recipient_user_id: recipientUserId,
    p_initial_message: initialMessage,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, request: data });
}
