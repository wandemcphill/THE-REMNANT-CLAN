-- Preserve the original 5-TRC Promotional claim independently of the new 20-TRC Daily Bonus.
-- Both share the one-claim-per-user-per-Africa/Lagos-day rule.
ALTER TABLE public.trc_daily_promotional_claims
  DROP CONSTRAINT IF EXISTS trc_daily_promotional_claims_amount_check;
ALTER TABLE public.trc_daily_promotional_claims
  ADD CONSTRAINT trc_daily_promotional_claims_amount_check
  CHECK (
    (classification = 'promotional' AND amount = 5)
    OR (classification = 'daily_bonus' AND amount = 20)
  );

create or replace function public.trc_claim_daily_promotional()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.trc_lagos_today();
  v_existing uuid;
  v_existing_amount numeric(24,4);
  v_existing_classification text;
  v_txn jsonb;
  v_txn_id uuid;
  v_ref text;
  v_alloc_bal numeric(24,4);
  v_amount numeric(24,4) := 5;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  -- Serialize same-user same-Lagos-day claims before reading/writing money.
  perform pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':daily-promo:' || v_day::text, 0)
  );

  select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
  from public.trc_daily_promotional_claims
  where user_id = v_uid and claim_day = v_day;

  if v_existing is not null then
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', coalesce(v_existing_classification, 'promotional'),
      'idempotent', true
    );
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_alloc_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:promotional_allocation'
  for update of a;

  if v_alloc_bal < v_amount then
    raise exception 'promotional allocation exhausted';
  end if;

  v_ref := 'daily-promo:' || v_uid::text || ':' || v_day::text;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'reason', 'daily_promotional_claim',
    'metadata', jsonb_build_object(
      'claim_day', v_day,
      'timezone', 'Africa/Lagos',
      'amount', v_amount,
      'classification', 'promotional'
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:promotional_allocation',
        'amount', -v_amount,
        'reason', 'daily_promotional_claim_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin:promotional',
        'amount', v_amount,
        'reason', 'daily_promotional_claim'
      )
    )
  ));

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_daily_promotional_claims (user_id, claim_day, amount, ledger_transaction_id, classification)
  values (v_uid, v_day, v_amount, v_txn_id, 'promotional')
  on conflict (user_id, claim_day) do nothing
  returning id into v_existing;

  if v_existing is null then
    -- Lost the insert race after advisory lock release edge; return committed claim.
    select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is null then
      raise exception 'daily promotional claim already taken for Africa/Lagos day';
    end if;
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', coalesce(v_existing_classification, 'promotional'),
      'idempotent', true
    );
  end if;

  return jsonb_build_object(
    'claim_id', v_existing,
    'claim_day', v_day,
    'amount', v_amount,
    'classification', 'promotional',
    'idempotent', coalesce((v_txn->>'replayed')::boolean, false)
  );
exception
  when unique_violation then
    select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is not null then
      return jsonb_build_object(
        'claim_id', v_existing,
        'claim_day', v_day,
        'amount', coalesce(v_existing_amount, 5),
        'classification', coalesce(v_existing_classification, 'promotional'),
        'idempotent', true
      );
    end if;
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
end;
$$;

REVOKE ALL ON FUNCTION public.trc_claim_daily_promotional() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_claim_daily_promotional() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_claim_daily_bonus() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_claim_daily_bonus() TO authenticated;