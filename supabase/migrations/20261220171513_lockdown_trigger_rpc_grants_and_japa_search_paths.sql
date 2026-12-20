-- These SECURITY DEFINER functions are attached to database triggers.
-- The existing triggers continue to fire; direct RPC execution is not needed.
revoke execute on function public.connections_on_block()
  from public, anon, authenticated;
revoke execute on function public.enforce_cashout_amounts()
  from public, anon, authenticated;
revoke execute on function public.trc_ajo_settings_audit_fn()
  from public, anon, authenticated;

-- Pin the search_path on JAPA trigger guards. Their table references are
-- fully schema-qualified, so an empty path is safe and prevents name shadowing.
alter function public.japa_characters_protect_authoritative_keys()
  set search_path = '';
alter function public.japa_players_age_guard()
  set search_path = '';
alter function public.japa_players_sanction_guard()
  set search_path = '';
