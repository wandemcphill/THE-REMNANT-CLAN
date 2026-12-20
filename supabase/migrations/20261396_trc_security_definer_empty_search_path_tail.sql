-- Final replay pass: all historical feature migrations have created these
-- sponsor, Box host, raffle and trigger helper functions. Converge the clean
-- replayed database to the production grants and search-path settings.
do $$
declare
  v_sig regprocedure;
begin
  perform set_config('search_path', 'pg_catalog', true);

  v_sig := to_regprocedure('private.guard_affiliate_gifter_cap()');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.guard_trc_page_follows()');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trg_notify_on_box_vote()');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trg_notify_on_feature()');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trg_profiles_ensure_platform_follow()');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_box_host_can_manage(uuid)');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('grant execute on function %s to service_role', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_raffle_refresh_provisional_pools(uuid)');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('grant execute on function %s to service_role', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.sponsor_owner_user_id(uuid)');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon, authenticated', v_sig);
    execute format('grant execute on function %s to service_role', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.is_sponsor_operator(uuid)');
  if v_sig is not null then
    execute format('revoke execute on function %s from public, anon', v_sig);
    execute format('grant execute on function %s to authenticated, service_role', v_sig);
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;
end;
$$;

-- Final replay pass: the additional internal campaign, media, raffle, notification and JAPA functions now exist. Converge their search paths to the production state.
do $$
declare
  v_sig regprocedure;
begin
  perform set_config('search_path', 'pg_catalog', true);

  v_sig := to_regprocedure('private.trc_campaign_append_status_history(uuid,text,text,text,uuid)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_campaign_reward_ledger_matches(uuid,uuid,uuid,numeric,text)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_media_consume_verification(uuid,uuid,text,uuid)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_raffle_freeze_fee_internal(uuid)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trc_raffle_post_frozen_contribution(uuid,numeric,text,text)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('private.trg_notify_on_follow()');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.japa_cas_phase_state(uuid,text,integer,jsonb)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.japa_purge_telemetry(integer)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.japa_telemetry_summary(integer)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.trc_ensure_official_platform_follow(uuid)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.trc_media_create_upload_intent(jsonb)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.trc_media_record_verification(jsonb)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;

  v_sig := to_regprocedure('public.trc_notify(uuid,uuid,text,text,text,text,uuid,jsonb,text)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;
end;
$;

-- Arena queue routines are also internal-only. Their application relations
-- are explicitly schema-qualified, so they do not require public or pg_temp.
do $
declare
  v_sig regprocedure;
begin
  perform set_config('search_path', 'pg_catalog', true);
  v_sig := to_regprocedure('public.trc_arena_active_queue_match(uuid)');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;
  v_sig := to_regprocedure('public.trc_arena_release_queue_assignments_for_match()');
  if v_sig is not null then
    execute format('alter function %s set search_path = %L', v_sig, '');
  end if;
end;
$;
 Their application relations
-- are explicitly schema-qualified, so they do not require public or pg_temp.
if to_regprocedure('public.trc_arena_active_queue_match(uuid)') is not null then
  alter function public.trc_arena_active_queue_match(uuid)
    set search_path = '';
end if;
if to_regprocedure('public.trc_arena_release_queue_assignments_for_match()') is not null then
  alter function public.trc_arena_release_queue_assignments_for_match()
    set search_path = '';
end if;
