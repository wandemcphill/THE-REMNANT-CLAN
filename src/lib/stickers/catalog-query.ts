import type { SupabaseClient } from "@supabase/supabase-js";

const BASE_COLUMNS =
  "id, slug, phrase, asset_url, meaning, example_usage, language, regional_origin, variant_spellings, search_tags, category_id, pack_id, cultural_verification_status";

/**
 * Loads approved stickers including the optional `animated_asset_url` column added by
 * `20261331_trc_studio_sticker_packs.sql`. If the migration has not been applied yet the column
 * does not exist (Postgres 42703); we transparently retry without it so the catalogue keeps working.
 */
export async function selectApprovedStickers(
  supabase: SupabaseClient,
  extraColumns = "",
): Promise<{ data: unknown[] | null; error: { message: string } | null }> {
  const extra = extraColumns ? `, ${extraColumns}` : "";
  const withAnimated = await supabase
    .from("trc_stickers")
    .select(`${BASE_COLUMNS}${extra}, animated_asset_url`)
    .eq("approval_status", "approved")
    .order("phrase", { ascending: true });

  if (!withAnimated.error) return { data: withAnimated.data, error: null };

  const missingColumn =
    withAnimated.error.code === "42703" ||
    /animated_asset_url/i.test(withAnimated.error.message ?? "");
  if (!missingColumn) {
    return { data: null, error: { message: withAnimated.error.message } };
  }

  const fallback = await supabase
    .from("trc_stickers")
    .select(`${BASE_COLUMNS}${extra}`)
    .eq("approval_status", "approved")
    .order("phrase", { ascending: true });
  return {
    data: fallback.data,
    error: fallback.error ? { message: fallback.error.message } : null,
  };
}
