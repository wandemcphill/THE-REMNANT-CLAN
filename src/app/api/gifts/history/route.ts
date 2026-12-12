import { NextResponse } from "next/server";
import { withPublicProfileColumns } from "@/lib/public-profile";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data, error } = await withPublicProfileColumns((cols) =>
    supabase
      .from("trc_gifts")
      .select(
        `id, reference, sender_user_id, beneficiary_profile_id, gross_amount, gift_kind, simple_gift_item_id, sticker_pack_id, context_type, context_id, status, created_at, refunded_at, sender:profiles!trc_gifts_sender_user_id_fkey(${cols}), recipient:profiles!trc_gifts_beneficiary_profile_id_fkey(${cols})`,
      )
      .or(`sender_user_id.eq.${user.id},beneficiary_profile_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .limit(50),
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ gifts: data ?? [] });
}
