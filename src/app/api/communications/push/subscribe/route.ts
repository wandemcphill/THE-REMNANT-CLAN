import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { subscriptionIsComplete } from "@/lib/communications/push";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const record = {
    endpoint: String(body.endpoint || ""),
    p256dh: String(body.keys?.p256dh || body.p256dh || ""),
    auth: String(body.keys?.auth || body.auth || ""),
  };
  if (!subscriptionIsComplete(record)) {
    return NextResponse.json({ ok: false, error: "incomplete subscription" }, { status: 400 });
  }

  const { error } = await supabase.from("trc_push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: record.endpoint,
      p256dh: record.p256dh,
      auth: record.auth,
      user_agent: req.headers.get("user-agent"),
      disabled_at: null,
    },
    { onConflict: "endpoint" }
  );
  if (error) {
    return NextResponse.json({ ok: false, error: "subscription was not stored" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, stored: true });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const endpoint = String(body.endpoint || "");
  if (!endpoint) return NextResponse.json({ ok: false, error: "endpoint required" }, { status: 400 });
  await supabase
    .from("trc_push_subscriptions")
    .update({ disabled_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
