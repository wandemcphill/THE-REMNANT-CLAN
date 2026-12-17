import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_RECENTS = 24;

/** The signed-in member's recently used stickers (most recent first). */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ids: [] });

  const { data, error } = await supabase
    .from("trc_user_sticker_recents")
    .select("sticker_id")
    .eq("user_id", user.id)
    .order("last_used_at", { ascending: false })
    .limit(MAX_RECENTS);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ids: (data ?? []).map((r) => (r as { sticker_id: string }).sticker_id) });
}

/** Body: `{ stickerId }`. Records a use and keeps only the latest MAX_RECENTS entries. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const stickerId = typeof body?.stickerId === "string" ? body.stickerId.trim() : "";
  if (!UUID.test(stickerId)) return NextResponse.json({ error: "Invalid sticker id" }, { status: 400 });

  const { data: sticker } = await supabase
    .from("trc_stickers")
    .select("id")
    .eq("id", stickerId)
    .eq("approval_status", "approved")
    .maybeSingle();
  if (!sticker) return NextResponse.json({ error: "Sticker not found" }, { status: 404 });

  const { data: existing } = await supabase
    .from("trc_user_sticker_recents")
    .select("use_count")
    .eq("user_id", user.id)
    .eq("sticker_id", stickerId)
    .maybeSingle();

  const { error } = await supabase.from("trc_user_sticker_recents").upsert(
    {
      user_id: user.id,
      sticker_id: stickerId,
      use_count: Number((existing as { use_count?: number } | null)?.use_count ?? 0) + 1,
      last_used_at: new Date().toISOString(),
    },
    { onConflict: "user_id,sticker_id" },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const { data: all } = await supabase
    .from("trc_user_sticker_recents")
    .select("sticker_id")
    .eq("user_id", user.id)
    .order("last_used_at", { ascending: false });
  const overflow = ((all ?? []) as Array<{ sticker_id: string }>).slice(MAX_RECENTS).map((r) => r.sticker_id);
  if (overflow.length > 0) {
    await supabase.from("trc_user_sticker_recents").delete().eq("user_id", user.id).in("sticker_id", overflow);
  }
  return NextResponse.json({ ok: true });
}

