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

  const body = (await request.json().catch(() => null)) as {
    reportedUserId?: unknown;
    reason?: unknown;
    avatarUrl?: unknown;
  } | null;

  const reportedUserId =
    typeof body?.reportedUserId === "string" ? body.reportedUserId : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  const avatarUrl =
    typeof body?.avatarUrl === "string" ? body.avatarUrl.slice(0, 500) : null;

  if (!reportedUserId || reportedUserId === user.id) {
    return NextResponse.json({ error: "Invalid target user" }, { status: 400 });
  }
  if (reason.length < 3 || reason.length > 400) {
    return NextResponse.json(
      { error: "Provide a clear reason between 3 and 400 characters." },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from("trc_profile_photo_reports")
    .insert({
      reported_user_id: reportedUserId,
      reporter_user_id: user.id,
      avatar_url: avatarUrl,
      reason,
    })
    .select("id, status, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, report: data });
}
