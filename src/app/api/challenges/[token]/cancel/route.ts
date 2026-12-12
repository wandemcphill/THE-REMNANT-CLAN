import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const cleanToken = typeof token === "string" ? token.trim() : "";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json({ error: "Challenge service unavailable" }, { status: 503 });
  }

  const { data: challenge } = await svc
    .from("trc_challenges")
    .select("id, creator_user_id, status")
    .eq("token", cleanToken)
    .maybeSingle();

  if (!challenge) {
    return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
  }

  if (challenge.creator_user_id !== user.id) {
    return NextResponse.json(
      { error: "Only the creator can cancel this challenge invitation" },
      { status: 403 },
    );
  }

  if (challenge.status !== "open") {
    return NextResponse.json(
      { error: `Cannot cancel challenge in status "${challenge.status}"` },
      { status: 409 },
    );
  }

  const { error: updErr } = await svc
    .from("trc_challenges")
    .update({ status: "cancelled" })
    .eq("id", challenge.id)
    .eq("status", "open");

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, status: "cancelled" });
}
