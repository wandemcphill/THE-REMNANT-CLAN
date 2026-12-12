-- =============================================================================
-- 20261301: Clear Supabase Security Advisors on Social Expansion Functions/Tables
-- =============================================================================

-- 1. Lock search_path on private.is_ordinary_member_role (0011_function_search_path_mutable)
alter function private.is_ordinary_member_role(public.clan_role)
  set search_path = '';

-- 2. Explicit deny-all RLS policies for service-role-only server tables
--    (0008_rls_enabled_no_policy on trc_dm_initiation_events & trc_rating_pair_history)
drop policy if exists trc_dm_initiation_events_deny_all on public.trc_dm_initiation_events;
create policy trc_dm_initiation_events_deny_all on public.trc_dm_initiation_events
  for all to authenticated
  using (false)
  with check (false);

drop policy if exists trc_rating_pair_history_deny_all on public.trc_rating_pair_history;
create policy trc_rating_pair_history_deny_all on public.trc_rating_pair_history
  for all to authenticated
  using (false)
  with check (false);
