-- TikTok metrics and avatars are server-fetched data. Browser callers must not
-- be able to write arbitrary counts through these SECURITY DEFINER RPCs.
-- The authenticated sync route validates the caller and fetches the provider
-- profile, then writes through SUPABASE_SERVICE_ROLE_KEY.
revoke all on function public.apply_synced_tiktok_profile(uuid, bigint, bigint, integer, text)
  from public, anon, authenticated;
grant execute on function public.apply_synced_tiktok_profile(uuid, bigint, bigint, integer, text)
  to service_role;

revoke all on function public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text)
  from public, anon, authenticated;
grant execute on function public.apply_synced_affiliate_tiktok(uuid, bigint, bigint, text)
  to service_role;
