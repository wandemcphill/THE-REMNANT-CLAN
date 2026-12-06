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
  const amount = Number(body?.amount);
  const beneficiaryProfileId = body?.beneficiaryProfileId;
  const idempotencyKey = body?.idempotencyKey;

  if (!beneficiaryProfileId || !idempotencyKey || !Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Invalid gift payload" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("trc_send_gift", {
    p_payload: {
      amount,
      beneficiary_profile_id: beneficiaryProfileId,
      idempotency_key: idempotencyKey,
      programme_code: body?.programmeCode || "standard_member_gift",
      host_user_id: body?.hostUserId || null,
      posted_by_user_id: body?.postedByUserId || user.id,
      public_anonymous: Boolean(body?.publicAnonymous),
      content_type: body?.contentType || null,
      content_id: body?.contentId || null,
      box_event_id: body?.boxEventId || null,
      box_application_id: body?.boxApplicationId || null,
      host_page_type: body?.hostPageType || null,
      host_page_id: body?.hostPageId || null,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, gift: data });
}
