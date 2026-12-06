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
  const idempotencyKey = body?.idempotencyKey;
  const boxApplicationId =
    typeof body?.boxApplicationId === "string" ? body.boxApplicationId : null;
  const beneficiaryProfileId =
    typeof body?.beneficiaryProfileId === "string"
      ? body.beneficiaryProfileId
      : null;

  if (
    !idempotencyKey ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    (!boxApplicationId && !beneficiaryProfileId)
  ) {
    return NextResponse.json({ error: "Invalid gift payload" }, { status: 400 });
  }

  const { data, error } = await supabase.rpc("trc_send_gift", {
    p_payload: {
      amount,
      idempotency_key: idempotencyKey,
      // When box_application_id is set, beneficiary/host/programme are derived in SQL.
      beneficiary_profile_id: boxApplicationId ? null : beneficiaryProfileId,
      programme_id: body?.programmeId || null,
      programme_code: boxApplicationId
        ? null
        : body?.programmeCode || "standard_member_gift",
      posted_by_user_id: user.id,
      public_anonymous: Boolean(body?.publicAnonymous),
      content_type: body?.contentType || null,
      content_id: body?.contentId || null,
      box_event_id: body?.boxEventId || null,
      box_application_id: boxApplicationId,
    },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, gift: data });
}
