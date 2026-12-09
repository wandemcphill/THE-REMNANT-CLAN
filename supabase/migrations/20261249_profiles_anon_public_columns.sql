-- P1: anon may read only the public profile columns (PRD section 3, minimal personal information).
--
-- Before this migration, anon had table-level SELECT on public.profiles, so any anonymous
-- client could read every column of every member row (birthday, loyalty points, referral
-- counts, TikTok stats, seal serial, state of origin, and others).
--
-- The column list must match src/lib/public-profile.ts (PUBLIC_PROFILE_FIELDS). The unit test
-- src/lib/public-profile.test.ts checks this migration against that list.
--
-- Deployment order: apply this only after the app change that moves anon queries to the public
-- column list (src/lib/public-profile.ts) and the verify page's RPC (20261248) are live.
-- Signed-in users are unaffected: authenticated keeps its full SELECT on public.profiles.
--
-- The profiles_select RLS policy (roles anon, authenticated, qual true) is unchanged. Column
-- privileges are the enforcement point here.

revoke select on table public.profiles from anon;

grant select (
  id,
  username,
  display_name,
  avatar_url,
  cover_url,
  role,
  is_verified,
  is_subscriber,
  tiktok_handle,
  tiktok_bio,
  bio,
  city,
  country,
  business_name,
  business_category,
  business_description,
  business_products,
  social_links,
  badges,
  created_at,
  updated_at,
  top_gifter_rank,
  gifter_level,
  gifter_coins_manual,
  is_destiny_helper,
  destiny_helper_coins,
  destiny_helper_blessings_count
) on table public.profiles to anon;
