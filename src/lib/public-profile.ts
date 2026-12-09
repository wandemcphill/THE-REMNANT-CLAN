/**
 * Profile columns that logged-out (anon) visitors may read.
 *
 * The database grants SELECT on public.profiles to anon for these columns only
 * (supabase/migrations/20261249_profiles_anon_public_columns.sql). Any anon query
 * that selects a column outside this list fails with "permission denied", so
 * public queries must use PUBLIC_PROFILE_COLUMNS, not "*".
 *
 * Hidden from anon by design (PRD section 3, minimal personal information):
 * birth_day, birth_month, loyalty_points, raffle_tickets, daily_streak,
 * last_checkin_date, referred_by, referrals_count, tiktok_followers,
 * tiktok_likes, tiktok_following, tiktok_synced_at, seal_serial_code,
 * residence_state, state_of_origin.
 *
 * Signed-in users still read the full row through their own queries
 * (authenticated keeps full SELECT), so this list only affects anon and any
 * public embed or list that uses it.
 */

export const PUBLIC_PROFILE_FIELDS = [
  "id",
  "username",
  "display_name",
  "avatar_url",
  "cover_url",
  "role",
  "is_verified",
  "is_subscriber",
  "tiktok_handle",
  "tiktok_bio",
  "bio",
  "city",
  "country",
  "business_name",
  "business_category",
  "business_description",
  "business_products",
  "social_links",
  "badges",
  "created_at",
  "updated_at",
  "top_gifter_rank",
  "gifter_level",
  "gifter_coins_manual",
  "is_destiny_helper",
  "destiny_helper_coins",
  "destiny_helper_blessings_count",
] as const;

export const HIDDEN_PROFILE_FIELDS = [
  "birth_day",
  "birth_month",
  "loyalty_points",
  "raffle_tickets",
  "daily_streak",
  "last_checkin_date",
  "referred_by",
  "referrals_count",
  "tiktok_followers",
  "tiktok_likes",
  "tiktok_following",
  "tiktok_synced_at",
  "seal_serial_code",
  "residence_state",
  "state_of_origin",
] as const;

/**
 * Builds the comma-separated literal type of a tuple of column names, so that
 * Supabase's select-string parser can type-check embeds such as
 * `profiles!posts_author_id_fkey(${PUBLIC_PROFILE_COLUMNS})`.
 */
type CommaJoin<T extends readonly string[]> = T extends readonly [
  infer First extends string,
  ...infer Rest extends readonly string[],
]
  ? Rest extends []
    ? First
    : `${First}, ${CommaJoin<Rest>}`
  : "";

/** Comma-separated column list for PostgREST select strings. */
export const PUBLIC_PROFILE_COLUMNS = PUBLIC_PROFILE_FIELDS.join(
  ", ",
) as CommaJoin<typeof PUBLIC_PROFILE_FIELDS>;
