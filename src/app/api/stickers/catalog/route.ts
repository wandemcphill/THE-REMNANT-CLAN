import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [
    { data: categories, error: catErr },
    { data: packs, error: packErr },
    { data: stickers, error: stkErr },
    ownedRes,
  ] = await Promise.all([
    supabase
      .from("trc_sticker_categories")
      .select("id, slug, name, description, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("trc_sticker_packs")
      .select(
        "id, slug, title, description, category_id, cover_asset_url, price_trc, is_free, is_giftable, is_limited_edition, status, version, published_at",
      )
      .eq("status", "published")
      .order("price_trc", { ascending: true })
      .order("title", { ascending: true }),
    supabase
      .from("trc_stickers")
      .select(
        "id, slug, phrase, asset_url, meaning, example_usage, language, regional_origin, variant_spellings, search_tags, category_id, pack_id, moderation_class, cultural_verification_status, licence_info, approval_status, version",
      )
      .eq("approval_status", "approved")
      .order("phrase", { ascending: true }),
    user
      ? supabase
          .from("trc_user_sticker_packs")
          .select("pack_id, acquired_via, gifted_by_user_id, created_at")
          .eq("user_id", user.id)
          .is("revoked_at", null)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (catErr || packErr || stkErr || ownedRes.error) {
    return NextResponse.json(
      {
        error:
          catErr?.message ||
          packErr?.message ||
          stkErr?.message ||
          ownedRes.error?.message ||
          "Failed to load sticker catalog",
      },
      { status: 500 },
    );
  }

  return NextResponse.json({
    categories: categories ?? [],
    packs: packs ?? [],
    stickers: stickers ?? [],
    ownedPackIds: ((ownedRes.data ?? []) as Array<{ pack_id: string }>).map(
      (r) => r.pack_id,
    ),
    ownershipRecords: ownedRes.data ?? [],
  });
}
