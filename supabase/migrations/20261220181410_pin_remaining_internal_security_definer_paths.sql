-- Guarded early copy: these internal functions can be introduced by later feature migrations. The 20261396 tail pass repeats the pins after all target functions exist.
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
$$;
