-- ============================================================================
-- TRC Phase 4: Three member wallet classifications on the existing ledger
-- Ordinary = existing account_kind 'user' (no balance reset)
-- Promotional + Withdrawable Prize = new account kinds
-- Trader wallet remains separate
-- ============================================================================

-- Expand account_kind check (drop/re-add constraint)
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_coin_accounts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%account_kind%';

  if v_con is not null then
    execute format('alter table public.trc_coin_accounts drop constraint %I', v_con);
  end if;

  alter table public.trc_coin_accounts
    add constraint trc_coin_accounts_account_kind_chk check (account_kind in (
      'treasury',
      'treasury_reservation',
      'user',
      'user_escrow',
      'user_promotional',
      'user_withdrawable_prize',
      'trader',
      'trader_escrow',
      'p2p_escrow',
      'raffle_pool',
      'prize_payable',
      'platform_fee',
      'promotional_allocation',
      'opening_contra',
      'system'
    ));
exception when duplicate_object then null;
end $$;

-- Platform promotional allocation pool (funded, never unlimited mint)
insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:promotional_allocation',
  null,
  'promotional_allocation',
  'trc_coin',
  true,
  jsonb_build_object('role', 'promotional_allocation')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0
from public.trc_coin_accounts a
where a.code = 'platform:trc_coin:promotional_allocation'
on conflict (account_id) do nothing;

-- Ensure classified member accounts
create or replace function public.trc_coin_ensure_member_classifications(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ordinary uuid;
  v_promo uuid;
  v_prize uuid;
  v_escrow uuid;
begin
  if p_user_id is null then
    raise exception 'user id required';
  end if;

  perform public.trc_coin_ensure_user_accounts(p_user_id, false);

  insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  values (
    'user:' || p_user_id::text || ':trc_coin:promotional',
    p_user_id,
    'user_promotional',
    'trc_coin',
    false,
    jsonb_build_object('classification', 'promotional')
  )
  on conflict (code) do nothing;

  insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  values (
    'user:' || p_user_id::text || ':trc_coin:withdrawable_prize',
    p_user_id,
    'user_withdrawable_prize',
    'trc_coin',
    false,
    jsonb_build_object('classification', 'withdrawable_prize')
  )
  on conflict (code) do nothing;

  update public.trc_coin_accounts
  set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('classification', 'ordinary')
  where code = 'user:' || p_user_id::text || ':trc_coin';

  select id into v_ordinary from public.trc_coin_accounts
  where code = 'user:' || p_user_id::text || ':trc_coin';
  select id into v_promo from public.trc_coin_accounts
  where code = 'user:' || p_user_id::text || ':trc_coin:promotional';
  select id into v_prize from public.trc_coin_accounts
  where code = 'user:' || p_user_id::text || ':trc_coin:withdrawable_prize';
  select id into v_escrow from public.trc_coin_accounts
  where code = 'user:' || p_user_id::text || ':trc_coin:escrow';

  insert into public.trc_coin_balance_projections (account_id, balance)
  values (v_promo, 0), (v_prize, 0)
  on conflict (account_id) do nothing;

  return jsonb_build_object(
    'ordinary_account_id', v_ordinary,
    'promotional_account_id', v_promo,
    'withdrawable_prize_account_id', v_prize,
    'escrow_account_id', v_escrow
  );
end;
$$;

revoke all on function public.trc_coin_ensure_member_classifications(uuid) from public, anon;
grant execute on function public.trc_coin_ensure_member_classifications(uuid) to authenticated, service_role;

-- Free one-way 1:1 conversion: Withdrawable Prize → Ordinary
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
  v_prize_bal numeric(24,4);
  v_txn jsonb;
  v_ref text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  v_amount := round(p_amount, 4);
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 8 then
    raise exception 'idempotency key required';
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

  v_ref := 'prize-to-ordinary:' || v_uid::text || ':' || p_idempotency_key;

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'prize_to_ordinary:' || p_idempotency_key,
    'actor_user_id', v_uid,
    'reason', 'prize_to_ordinary_conversion',
    'metadata', jsonb_build_object(
      'classification_from', 'withdrawable_prize',
      'classification_to', 'ordinary',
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
    'transaction', v_txn
  );
end;
$$;

revoke all on function public.trc_coin_convert_prize_to_ordinary(numeric, text) from public, anon;
grant execute on function public.trc_coin_convert_prize_to_ordinary(numeric, text) to authenticated;

-- Classified wallet summary
create or replace function public.trc_coin_wallet_summary(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_ordinary numeric(24,4) := 0;
  v_promo numeric(24,4) := 0;
  v_prize numeric(24,4) := 0;
  v_user_escrow numeric(24,4) := 0;
  v_trader_available numeric(24,4) := 0;
  v_trader_escrow numeric(24,4) := 0;
  v_purchased numeric(24,4) := 0;
  v_received numeric(24,4) := 0;
  v_transferred numeric(24,4) := 0;
  v_is_trader boolean := false;
  v_trader jsonb := null;
begin
  if v_uid is null then raise exception 'sign in required'; end if;

  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from v_uid
     and not private.is_platform_owner() then
    raise exception 'cannot view another user wallet';
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_ordinary
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin';

  select coalesce(p.balance, 0) into v_promo
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:promotional';

  select coalesce(p.balance, 0) into v_prize
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:withdrawable_prize';

  select coalesce(p.balance, 0) into v_user_escrow
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:escrow';

  select exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = v_uid and tp.status = 'approved'
  ) into v_is_trader;

  if v_is_trader then
    perform public.trc_coin_ensure_user_accounts(v_uid, true);
    select coalesce(p.balance, 0) into v_trader_available
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || v_uid::text || ':trc_coin';
    select coalesce(p.balance, 0) into v_trader_escrow
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || v_uid::text || ':trc_coin:escrow';
    v_trader := jsonb_build_object(
      'available', coalesce(v_trader_available, 0),
      'escrow_locked', coalesce(v_trader_escrow, 0),
      'reserved', 0
    );
  end if;

  select coalesce(sum(e.amount), 0) into v_purchased
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.owner_user_id = v_uid and e.amount > 0
    and e.reason in ('wholesale_purchase', 'purchase_settlement');

  select coalesce(sum(e.amount), 0) into v_received
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.owner_user_id = v_uid and e.amount > 0
    and e.reason in (
      'p2p_release', 'treasury_transfer', 'raffle_prize', 'trade_settlement',
      'gift_beneficiary', 'gift_host', 'daily_promotional_claim', 'campaign_promotional_reward',
      'prize_to_ordinary_credit'
    );

  select coalesce(sum(-e.amount), 0) into v_transferred
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.owner_user_id = v_uid and e.amount < 0
    and e.reason in (
      'p2p_escrow_lock', 'raffle_entry', 'treasury_buyback', 'trade_settlement',
      'gift_debit', 'prize_to_ordinary_debit', 'raffle_entry_ordinary', 'raffle_entry_promotional'
    );

  return jsonb_build_object(
    'user_id', v_uid,
    'asset_unit', 'trc_coin',
    'available', coalesce(v_ordinary, 0),
    'escrow_locked', coalesce(v_user_escrow, 0),
    'reserved', 0,
    'lifetime_purchased', coalesce(v_purchased, 0),
    'lifetime_received', coalesce(v_received, 0),
    'lifetime_transferred', coalesce(v_transferred, 0),
    'user', jsonb_build_object(
      'available', coalesce(v_ordinary, 0),
      'escrow_locked', coalesce(v_user_escrow, 0),
      'reserved', 0
    ),
    'classifications', jsonb_build_object(
      'ordinary', coalesce(v_ordinary, 0),
      'promotional', coalesce(v_promo, 0),
      'withdrawable_prize', coalesce(v_prize, 0)
    ),
    'trader', v_trader
  );
end;
$$;
