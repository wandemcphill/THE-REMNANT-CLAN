-- This helper accepts an arbitrary user ID and is only called internally by
-- a profile-insert trigger and the auth-checked trc_follow_page SECURITY DEFINER RPC.
-- Revoke direct API access while preserving owner-context calls and service access.
revoke execute on function public.trc_ensure_official_platform_follow(uuid)
  from public, anon, authenticated;
grant execute on function public.trc_ensure_official_platform_follow(uuid)
  to service_role;
