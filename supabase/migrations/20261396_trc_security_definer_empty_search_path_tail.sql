-- Final replay pass. All feature migrations have run before this file.
-- First pin any still-exposed public SECURITY DEFINER RPC that retains the
-- legacy public search_path. Private helpers below are handled explicitly.

do $trc_public_paths$
declare
  f record;
begin
  perform set_config('search_path', 'pg_catalog', true);

  for f in
    select p.oid::regprocedure as signature
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and exists (
        select 1
        from pg_catalog.unnest(coalesce(p.proconfig, '{}'::text[])) cfg
        where cfg like 'search_path=public%'
      )
      and (
        has_function_privilege('anon', p.oid, 'EXECUTE')
        or has_function_privilege('authenticated', p.oid, 'EXECUTE')
      )
  loop
    execute format('alter function %s set search_path = %L', f.signature, '');
  end loop;
end;
$trc_public_paths$;

-- Treasury internals: only backend code may inspect the full permission row.
revoke execute on function private.trc_coin_active_treasury_perm(uuid)
  from public, anon, authenticated;
grant execute on function private.trc_coin_active_treasury_perm(uuid)
  to service_role;

create or replace function private.trc_coin_has_treasury_perm(
  p_user uuid,
  p_flag text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $trc_treasury_perm$
declare
  v_perm public.trc_coin_treasury_permissions;
begin
  if p_user is null then
    return false;
  end if;

  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from p_user
     and not private.is_platform_owner() then
    return false;
  end if;

  if exists (
    select 1 from public.profiles p
    where p.id = p_user and p.role = 'mumcy_imisi'
  ) then
    return true;
  end if;

  if p_flag not in ('can_transfer', 'can_view_treasury', 'can_view_history') then
    return false;
  end if;

  v_perm := private.trc_coin_active_treasury_perm(p_user);
  if v_perm.id is null then
    return false;
  end if;

  return case p_flag
    when 'can_transfer' then v_perm.can_transfer
    when 'can_view_treasury' then v_perm.can_view_treasury
    when 'can_view_history' then v_perm.can_view_history
    else false
  end;
end;
$trc_treasury_perm$;

revoke all on function private.trc_coin_has_treasury_perm(uuid, text)
  from public, anon;
grant execute on function private.trc_coin_has_treasury_perm(uuid, text)
  to authenticated, service_role;

-- Internal sponsor, Box host, raffle refresh, and trigger helpers.
revoke execute on function private.guard_affiliate_gifter_cap()
  from public, anon, authenticated;
revoke execute on function private.guard_trc_page_follows()
  from public, anon, authenticated;
revoke execute on function private.trg_notify_on_box_vote()
  from public, anon, authenticated;
revoke execute on function private.trg_notify_on_feature()
  from public, anon, authenticated;
revoke execute on function private.trg_profiles_ensure_platform_follow()
  from public, anon, authenticated;
revoke execute on function private.trg_notify_on_follow()
  from public, anon, authenticated;

revoke execute on function private.trc_box_host_can_manage(uuid)
  from public, anon, authenticated;
grant execute on function private.trc_box_host_can_manage(uuid)
  to service_role;
revoke execute on function private.trc_raffle_refresh_provisional_pools(uuid)
  from public, anon, authenticated;
grant execute on function private.trc_raffle_refresh_provisional_pools(uuid)
  to service_role;
revoke execute on function private.sponsor_owner_user_id(uuid)
  from public, anon, authenticated;
grant execute on function private.sponsor_owner_user_id(uuid)
  to service_role;

revoke execute on function private.is_sponsor_operator(uuid)
  from public, anon;
grant execute on function private.is_sponsor_operator(uuid)
  to authenticated, service_role;

-- Internal campaign/media/raffle helpers and public trigger-only helpers.
alter function private.trc_campaign_append_status_history(uuid,text,text,text,uuid)
  set search_path = '';
alter function private.trc_campaign_reward_ledger_matches(uuid,uuid,uuid,numeric,text)
  set search_path = '';
alter function private.trc_media_consume_verification(uuid,uuid,text,uuid)
  set search_path = '';
alter function private.trc_raffle_freeze_fee_internal(uuid)
  set search_path = '';
alter function private.trc_raffle_post_frozen_contribution(uuid,numeric,text,text)
  set search_path = '';
alter function private.guard_affiliate_gifter_cap()
  set search_path = '';
alter function private.guard_trc_page_follows()
  set search_path = '';
alter function private.is_sponsor_operator(uuid)
  set search_path = '';
alter function private.sponsor_owner_user_id(uuid)
  set search_path = '';
alter function private.trc_box_host_can_manage(uuid)
  set search_path = '';
alter function private.trc_raffle_refresh_provisional_pools(uuid)
  set search_path = '';
alter function private.trg_notify_on_box_vote()
  set search_path = '';
alter function private.trg_notify_on_feature()
  set search_path = '';
alter function private.trg_profiles_ensure_platform_follow()
  set search_path = '';
alter function private.trg_notify_on_follow()
  set search_path = '';

alter function public.japa_cas_phase_state(uuid,text,integer,jsonb)
  set search_path = '';
alter function public.japa_purge_telemetry(integer)
  set search_path = '';
alter function public.japa_telemetry_summary(integer)
  set search_path = '';
alter function public.trc_ensure_official_platform_follow(uuid)
  set search_path = '';
alter function public.trc_media_create_upload_intent(jsonb)
  set search_path = '';
alter function public.trc_media_record_verification(jsonb)
  set search_path = '';
alter function public.trc_notify(uuid,uuid,text,text,text,text,uuid,jsonb,text)
  set search_path = '';
alter function public.trc_arena_active_queue_match(uuid)
  set search_path = '';
alter function public.trc_arena_release_queue_assignments_for_match()
  set search_path = '';
