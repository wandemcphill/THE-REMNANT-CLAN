import { PageFrame } from "@/components/layout/PageChrome";
import { StickerMarketplaceClient } from "@/components/stickers/StickerMarketplaceClient";
import type {
  CatalogCategory,
  CatalogPack,
  CatalogSticker,
} from "@/components/stickers/TrcEmojiStickerPicker";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function StickersPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const [catRes, packRes, stkRes, ownRes] = await Promise.all([
    supabase
      .from("trc_sticker_categories")
      .select("id, slug, name, description")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("trc_sticker_packs")
      .select(
        "id, slug, title, description, category_id, cover_asset_url, price_trc, is_free, is_giftable, is_limited_edition",
      )
      .eq("status", "published")
      .order("price_trc", { ascending: true }),
    supabase
      .from("trc_stickers")
      .select(
        "id, slug, phrase, asset_url, meaning, example_usage, language, regional_origin, variant_spellings, search_tags, category_id, pack_id, cultural_verification_status",
      )
      .eq("approval_status", "approved")
      .order("phrase", { ascending: true }),
    user
      ? supabase
          .from("trc_user_sticker_packs")
          .select("pack_id")
          .eq("user_id", user.id)
          .is("revoked_at", null)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <PageFrame width="wide">
      <StickerMarketplaceClient
        isAuthenticated={Boolean(user)}
        categories={(catRes.data ?? []) as CatalogCategory[]}
        packs={(packRes.data ?? []) as CatalogPack[]}
        stickers={(stkRes.data ?? []) as CatalogSticker[]}
        initialOwnedPackIds={((ownRes.data ?? []) as Array<{ pack_id: string }>).map(
          (r) => r.pack_id,
        )}
      />
    </PageFrame>
  );
}
