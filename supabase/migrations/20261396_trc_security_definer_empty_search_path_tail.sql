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
