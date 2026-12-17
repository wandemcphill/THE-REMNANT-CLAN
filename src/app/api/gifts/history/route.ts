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

  // Item labels for the history list. gross_amount is the price charged at send time.
  const itemIds = Array.from(new Set(gifts.map((g) => g.simple_gift_item_id).filter((v): v is string => Boolean(v))));
  const packIds = Array.from(new Set(gifts.map((g) => g.sticker_pack_id).filter((v): v is string => Boolean(v))));
  const itemMap = new Map<string, { title: string; slug?: string; asset_url: string | null }>();
  if (itemIds.length > 0) {
    const { data } = await supabase.from("trc_simple_gift_catalog").select("id, slug, title, asset_url").in("id", itemIds);
    for (const i of (data ?? []) as Array<{ id: string; slug: string; title: string; asset_url: string | null }>) itemMap.set(i.id, i);
  }
  if (packIds.length > 0) {
    const { data } = await supabase.from("trc_sticker_packs").select("id, title, cover_asset_url").in("id", packIds);
    for (const p of (data ?? []) as Array<{ id: string; title: string; cover_asset_url: string | null }>) itemMap.set(p.id, { title: p.title, asset_url: p.cover_asset_url });
  }

  const enriched = gifts.map((g) => ({
    ...g,
    item: itemMap.get(g.simple_gift_item_id ?? g.sticker_pack_id ?? "") ?? null,
    sender: g.sender_user_id ? (profileMap.get(g.sender_user_id) ?? null) : null,
    recipient: profileMap.get(g.beneficiary_profile_id) ?? null,
  }));

  return NextResponse.json({ gifts: enriched });
}

