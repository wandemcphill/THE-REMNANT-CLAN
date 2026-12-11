-- =============================================================================
-- 20261280: Wallet / ledger integrity guards
-- - Prize→ordinary convert: bind replay amount to original debit (reject mismatches)
-- - Daily promotional claim: advisory lock + idempotent replay; always 5 TRC → promotional
-- - Raffle buy: treat promotional_amount as a material idempotency argument
-- No production apply in this change set (repo migration only).
-- =============================================================================

create or replace function public.trc_coin_convert_prize_to_ordinary(
  p_amount numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(24,4);
  v_idem text;
  v_idem_key text;
  v_existing public.trc_coin_transactions%rowtype;
  v_orig_amount numeric(24,4);
  v_prize_bal numeric(24,4);
  v_txn jsonb;
  v_ref text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  v_amount := round(p_amount, 4);
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  v_idem := trim(coalesce(p_idempotency_key, ''));
  if length(v_idem) < 8 then
    raise exception 'idempotency key required';
  end if;

  v_idem_key := 'prize_to_ordinary:' || v_idem;

  -- Replay prior successful conversion before any balance check.
  select * into v_existing
  from public.trc_coin_transactions
  where idempotency_key = v_idem_key
  limit 1;

  if found then
    if v_existing.actor_user_id is distinct from v_uid then
      raise exception 'idempotency key conflict';
    end if;
    if v_existing.status is distinct from 'committed' then
      raise exception 'idempotency key is locked by a non-committed transaction';
    end if;

    select abs(e.amount) into v_orig_amount
    from public.trc_coin_entries e
    where e.transaction_id = v_existing.id
      and e.reason = 'prize_to_ordinary_debit'
    limit 1;

    if v_orig_amount is null then
      raise exception 'idempotency key conflict: original conversion amount missing';
    end if;
    if v_orig_amount is distinct from v_amount then
      raise exception 'idempotency key already used with different arguments';
    end if;

    return jsonb_build_object(
      'converted', v_orig_amount,
      'from', 'withdrawable_prize',
      'to', 'ordinary',
      'idempotent', true,
      'transaction', jsonb_build_object(
        'id', v_existing.id,
        'reference', v_existing.reference,
        'idempotent', true
      )
    );
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_prize_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:withdrawable_prize'
  for update of a;

  if v_prize_bal < v_amount then
    raise exception 'insufficient Withdrawable Prize TRC';
  end if;

  v_ref := 'prize-to-ordinary:' || v_uid::text || ':' || v_idem;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_idem_key,
    'actor_user_id', v_uid,
    'reason', 'prize_to_ordinary_conversion',
    'metadata', jsonb_build_object(
      'classification_from', 'withdrawable_prize',
      'classification_to', 'ordinary',
      'amount', v_amount,
      'rate', '1:1',
      'fee', 0
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin:withdrawable_prize',
        'amount', -v_amount,
        'reason', 'prize_to_ordinary_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin',
        'amount', v_amount,
        'reason', 'prize_to_ordinary_credit'
      )
    )
  ));

  return jsonb_build_object(
    'converted', v_amount,
    'from', 'withdrawable_prize',
    'to', 'ordinary',
    'idempotent', coalesce((v_txn->>'idempotent')::boolean, false) or coalesce((v_txn->>'replayed')::boolean, false),
    'transaction', v_txn
  );
end;
$$;

revoke all on function public.trc_coin_convert_prize_to_ordinary(numeric, text) from public, anon;
grant execute on function public.trc_coin_convert_prize_to_ordinary(numeric, text) to authenticated;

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

  select id, amount into v_existing, v_existing_amount
  from public.trc_daily_promotional_claims
  where user_id = v_uid and claim_day = v_day;

  if v_existing is not null then
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', 'promotional',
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

  insert into public.trc_daily_promotional_claims (user_id, claim_day, amount, ledger_transaction_id)
  values (v_uid, v_day, v_amount, v_txn_id)
  on conflict (user_id, claim_day) do nothing
  returning id into v_existing;

  if v_existing is null then
    -- Lost the insert race after advisory lock release edge; return committed claim.
    select id, amount into v_existing, v_existing_amount
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is null then
      raise exception 'daily promotional claim already taken for Africa/Lagos day';
    end if;
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', 'promotional',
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
    select id, amount into v_existing, v_existing_amount
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is not null then
      return jsonb_build_object(
        'claim_id', v_existing,
        'claim_day', v_day,
        'amount', coalesce(v_existing_amount, 5),
        'classification', 'promotional',
        'idempotent', true
      );
    end if;
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
end;
$$;

revoke all on function public.trc_claim_daily_promotional() from public, anon;
grant execute on function public.trc_claim_daily_promotional() to authenticated;

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text,
  p_promotional_amount numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_existing int;
  v_total numeric(24, 4);
  v_promo numeric(24, 4) := round(coalesce(p_promotional_amount, 0), 4);
  v_ordinary numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases%rowtype;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
  v_ord_bal numeric(24,4);
  v_promo_bal numeric(24,4);
  v_postings jsonb := '[]'::jsonb;
  v_new_gross numeric(24,4);
  v_target_fee numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_promo < 0 then raise exception 'promotional amount cannot be negative'; end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase from public.trc_raffle_purchases where idempotency_key = v_key;
  if found then
    if v_purchase.user_id is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count
       or coalesce(v_purchase.promotional_amount, 0) is distinct from v_promo then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true, 'replayed', true, 'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count, 'debited', v_purchase.total_amount,
      'ordinary_amount', v_purchase.ordinary_amount,
      'promotional_amount', v_purchase.promotional_amount
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  perform private.trc_raffle_require_schedule(v_draw);
  if v_draw.seed_commit is null then
    raise exception 'seed commitment required before ticket sales';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  select count(*)::int into v_existing
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();
  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws set config_frozen = true, status = 'open' where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  perform private.trc_raffle_freeze_fee_internal(p_draw_id);
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id;

  v_total := p_ticket_count * v_draw.ticket_price;
  if v_promo > v_total then raise exception 'promotional amount exceeds ticket total'; end if;
  v_ordinary := v_total - v_promo;

  perform public.trc_coin_ensure_user_accounts(auth.uid(), false);
  perform public.trc_coin_ensure_member_classifications(auth.uid());

  select coalesce(p.balance, 0) into v_ord_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin'
  for update of a;

  select coalesce(p.balance, 0) into v_promo_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin:promotional'
  for update of a;

  if v_ordinary > 0 and v_ord_bal < v_ordinary then
    raise exception 'insufficient Ordinary TRC for raffle entry';
  end if;
  if v_promo > 0 and v_promo_bal < v_promo then
    raise exception 'insufficient Promotional TRC for raffle entry';
  end if;

  if v_ordinary > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || auth.uid()::text || ':trc_coin',
      'amount', -v_ordinary, 'reason', 'raffle_entry_ordinary'
    ));
  end if;
  if v_promo > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || auth.uid()::text || ':trc_coin:promotional',
      'amount', -v_promo, 'reason', 'raffle_entry_promotional'
    ));
  end if;
  v_postings := v_postings || jsonb_build_array(jsonb_build_object(
    'account_code', 'platform:trc_coin:raffle_pool',
    'amount', v_total, 'reason', 'raffle_entry_credit'
  ));

  perform set_config('trc.finance_rpc', '1', true);
  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', case
      when v_promo > 0 and v_ordinary > 0 then 'raffle_entry_mixed'
      when v_promo > 0 then 'raffle_entry_promotional'
      else 'raffle_entry_ordinary'
    end,
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object(
      'ordinary_amount', v_ordinary,
      'promotional_amount', v_promo,
      'draw_id', p_draw_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  v_new_gross := coalesce(v_draw.gross_pool, 0) + v_total;
  v_target_fee := private.trc_raffle_fee_on_gross(v_new_gross, v_draw.platform_fee_bps);
  v_fee_delta := v_target_fee - coalesce(v_draw.fee_posted_amount, 0);
  v_prize_delta := v_total - v_fee_delta;

  if v_fee_delta < 0 or v_prize_delta < 0 then
    raise exception 'raffle allocation deltas invalid — manual reconciliation required';
  end if;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object(
      'draw_id', p_draw_id,
      'target_fee', v_target_fee,
      'fee_posted_before', coalesce(v_draw.fee_posted_amount, 0),
      'fee_delta', v_fee_delta
    ),
    'postings', (
      select jsonb_agg(x)
      from (
        select jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total) as x
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta)
        where v_fee_delta > 0
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
        where v_prize_delta > 0
      ) s
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, auth.uid(), v_next + i, (v_entry->>'transaction_id')::uuid, now(), true
    ) returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id,
    ordinary_amount, promotional_amount
  ) values (
    p_draw_id, auth.uid(), v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee_delta, v_prize_delta,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid,
    v_ordinary, v_promo
  ) returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = v_new_gross,
      fee_amount = v_target_fee,
      fee_posted_amount = v_target_fee,
      prize_pool = v_new_gross - v_target_fee,
      ledger_allocated_gross = coalesce(ledger_allocated_gross, 0) + v_total
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ordinary_amount', v_ordinary,
    'promotional_amount', v_promo,
    'fee_delta', v_fee_delta,
    'prize_delta', v_prize_delta,
    'gross_pool', v_new_gross,
    'fee_amount', v_target_fee,
    'fee_posted_amount', v_target_fee,
    'prize_pool', v_new_gross - v_target_fee,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;


revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric) from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric) to authenticated;
