import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const [statusRes, productsRes, bundlesRes, unlocksRes, blocksRes, mutesRes] =
    await Promise.all([
      supabase.rpc("trc_dm_get_access_status", { p_user_id: user.id }),
      supabase
        .from("trc_dm_products")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("trc_dm_bundle_purchases")
        .select("*")
        .eq("buyer_user_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("trc_dm_recipient_unlocks")
        .select("*")
        .or(`buyer_user_id.eq.${user.id},recipient_user_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("trc_dm_blocks")
        .select("blocked_user_id")
        .eq("blocker_user_id", user.id),
      supabase
        .from("trc_dm_mutes")
        .select("thread_id")
        .eq("user_id", user.id),
    ]);

  if (statusRes.error) {
    return NextResponse.json({ error: statusRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    access: statusRes.data,
    products: productsRes.data ?? [],
    bundles: bundlesRes.data ?? [],
    unlocks: unlocksRes.data ?? [],
    blockedUserIds: ((blocksRes.data ?? []) as Array<{ blocked_user_id: string }>).map(
      (r) => r.blocked_user_id,
    ),
    mutedThreadIds: ((mutesRes.data ?? []) as Array<{ thread_id: string }>).map(
      (r) => r.thread_id,
    ),
  });
}
