import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FAVOURITES = 200;

/** The signed-in member's favourite stickers (newest first). RLS limits rows to the caller. */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ids: [] });

  const { data, error } = await supabase
    .from("trc_user_sticker_favourites")
    .select("sticker_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(MAX_FAVOURITES);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ids: (data ?? []).map((r) => (r as { sticker_id: string }).sticker_id) });
}

/** Body: `{ stickerId, favourite }`. Idempotent in both directions. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const stickerId = typeof body?.stickerId === "string" ? body.stickerId.trim() : "";
  const favourite = body?.favourite !== false;
  if (!UUID.test(stickerId)) return NextResponse.json({ error: "Invalid sticker id" }, { status: 400 });

  if (!favourite) {
    const { error } = await supabase
      .from("trc_user_sticker_favourites")
      .delete()
      .eq("user_id", user.id)
      .eq("sticker_id", stickerId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, favourite: false });
  }

  const { data: sticker } = await supabase
    .from("trc_stickers")
    .select("id")
    .eq("id", stickerId)
    .eq("approval_status", "approved")
    .maybeSingle();
  if (!sticker) return NextResponse.json({ error: "Sticker not found" }, { status: 404 });

  const { count } = await supabase
    .from("trc_user_sticker_favourites")
    .select("sticker_id", { count: "exact", head: true })
    .eq("user_id", user.id);
  if ((count ?? 0) >= MAX_FAVOURITES) {
    return NextResponse.json({ error: `You can favourite up to ${MAX_FAVOURITES} stickers` }, { status: 400 });
  }

  const { error } = await supabase
    .from("trc_user_sticker_favourites")
    .upsert({ user_id: user.id, sticker_id: stickerId }, { onConflict: "user_id,sticker_id", ignoreDuplicates: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true, favourite: true });
}

