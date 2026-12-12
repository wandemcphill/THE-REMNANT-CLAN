import { NextResponse } from "next/server";
import { withPublicProfileColumns } from "@/lib/public-profile";
import { createClient } from "@/lib/supabase/server";

interface GiftPublicRow {
  id: string;
  reference: string;
  sender_user_id: string | null;
  beneficiary_profile_id: string;
  gross_amount: number;
  beneficiary_amount: number;
  public_anonymous: boolean;
  gift_kind: string;
  simple_gift_item_id: string | null;
  sticker_pack_id: string | null;
  context_type: string | null;
  context_id: string | null;
  status: string;
  created_at: string;
  refunded_at: string | null;
  refund_reason: string | null;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  // Query security-barrier view `trc_gifts_public` so recipients can see
  // anonymous classic gifts safely while sender_user_id stays redacted to NULL.
  const { data: rows, error } = await supabase
    .from("trc_gifts_public")
    .select(
      "id, reference, sender_user_id, beneficiary_profile_id, gross_amount, beneficiary_amount, public_anonymous, gift_kind, simple_gift_item_id, sticker_pack_id, context_type, context_id, status, created_at, refunded_at, refund_reason",
    )
    .or(`sender_user_id.eq.${user.id},beneficiary_profile_id.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const gifts = (rows ?? []) as unknown as GiftPublicRow[];
  const profileIds = Array.from(
    new Set(
      gifts
        .flatMap((g) => [g.sender_user_id, g.beneficiary_profile_id])
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );

  const profileMap = new Map<string, Record<string, unknown>>();
  if (profileIds.length > 0) {
    const { data: profiles } = await withPublicProfileColumns((cols) =>
      supabase.from("profiles").select(cols).in("id", profileIds),
    );
    for (const p of (profiles ?? []) as unknown as Array<Record<string, unknown>>) {
      if (typeof p.id === "string") profileMap.set(p.id, p);
    }
  }

  const enriched = gifts.map((g) => ({
    ...g,
    sender: g.sender_user_id ? (profileMap.get(g.sender_user_id) ?? null) : null,
    recipient: profileMap.get(g.beneficiary_profile_id) ?? null,
  }));

  return NextResponse.json({ gifts: enriched });
}
