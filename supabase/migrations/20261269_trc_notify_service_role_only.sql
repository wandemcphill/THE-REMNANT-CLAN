-- trc_notify is an internal SECURITY DEFINER helper used by other DEFINER
-- RPCs (follow, gift, campaign, comms). It had no auth.uid() gate and was
-- EXECUTE-granted to authenticated, so any signed-in member could inject
-- arbitrary inbox rows for any recipient via PostgREST.
-- Restrict direct REST calls to service_role. Nested calls from other
-- SECURITY DEFINER functions continue under the function owner (no
-- auth.uid() check inside — that would break follow/gift/campaign paths).
-- Must run as function owner (supabase_admin) so REVOKE clears the grant.

revoke all on function public.trc_notify(
  uuid, uuid, text, text, text, text, uuid, jsonb, text
) from public, anon, authenticated;

grant execute on function public.trc_notify(
  uuid, uuid, text, text, text, text, uuid, jsonb, text
) to service_role;
