import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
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

  const body = await request.json().catch(() => null);
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  if (reason.length < 3) {
    return NextResponse.json(
      { error: "Please provide a reason of at least 3 characters" },
      { status: 400 },
    );
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json({ error: "Challenge service unavailable" }, { status: 503 });
  }

  const { data: challenge } = await svc
    .from("trc_challenges")
    .select("id")
    .eq("token", cleanToken)
    .maybeSingle();

  if (!challenge) {
    return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
  }

  const { error } = await svc.from("trc_challenge_reports").insert({
    challenge_id: challenge.id,
    reporter_user_id: user.id,
    reason,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
