-- These audited SECURITY DEFINER RPCs schema-qualify their application
-- relations and helpers. An empty search_path removes public-schema shadowing.
-- This timestamp can precede some feature migrations on a clean replay, so
-- apply each change only when its target function already exists. The final
-- 20261396 tail migration re-applies pins after all feature functions exist.
do $$
declare
  v_signature regprocedure;
begin
  perform set_config('search_path', 'pg_catalog', true);

  v_signature := to_regprocedure('public.trc_ad_inquiry_set_status(uuid,text)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_ad_revenue_settlement_draft(jsonb)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_raffle_freeze_fee(uuid)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_claim_daily_promotional()');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_coin_convert_prize_to_ordinary(numeric,text)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_coin_wallet_summary(uuid)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_company_treasury_balance(uuid)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_daily_claim_status()');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_campaign_public_view(uuid)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_campaign_list_submissions(uuid,text)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_campaign_review_submission(jsonb)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_box_feature_entry(uuid,text,uuid)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_box_set_entry_status(uuid,text)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;

  v_signature := to_regprocedure('public.trc_box_submit_entry(uuid,jsonb)');
  if v_signature is not null then
    execute format('alter function %s set search_path = %L', v_signature, '');
  end if;
end;
$$;
