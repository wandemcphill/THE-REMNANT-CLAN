-- TRC wholesale rate parity and trader buyback settlement hardening.
-- Platform wholesale sale and buyback are both NGN 1.00 per TRC.
-- Trader marketplace offers are bounded to the current retail/wholesale rails:
-- buy NGN 0.90-1.00, sell NGN 1.00-1.10, maximum spread NGN 0.10.
-- Existing orders keep their rate snapshots; this does not reprice open orders.

do $$
begin
  if not exists (
    select 1
    from public.trc_coin_finance_settings
    where id = 'trc'
  ) then
    raise exception 'TRC Coin finance settings row is missing';
  end if;

  if exists (
    select lower(btrim(bank_payment_ref))
    from public.trc_coin_buyback_orders
    where status = 'settled'
      and bank_payment_ref is not null
    group by lower(btrim(bank_payment_ref))
    having count(*) > 1
  ) then
    raise exception 'Duplicate settled buyback bank references exist; reconcile them before enabling uniqueness';
  end if;
end;
$$;

-- A bank transfer reference can settle only one buyback, even if two admins
-- attempt to confirm separate orders concurrently or use different casing.
create unique index if not exists trc_coin_buyback_bank_ref_uidx
  on public.trc_coin_buyback_orders (lower(btrim(bank_payment_ref)))
  where status = 'settled'
    and bank_payment_ref is not null;

update public.trc_coin_finance_settings
set wholesale_sell_rate_ngn = 1.00,
    wholesale_buyback_rate_ngn = 1.00,
    min_trader_buy_rate = 0.90,
    max_trader_buy_rate = 1.00,
    min_trader_sell_rate = 1.00,
    max_trader_sell_rate = 1.10,
    max_spread = 0.10,
    updated_at = now()
where id = 'trc';

insert into public.trc_coin_audit_events (
  event_type,
  actor_user_id,
  entity_type,
  entity_id,
  detail
)
values (
  'finance_settings_updated',
  null,
  'trc_coin_finance_settings',
  'trc',
  jsonb_build_object(
    'change', 'wholesale_rate_parity_and_trader_price_bounds',
    'wholesale_sell_rate_ngn', 1.00,
    'wholesale_buyback_rate_ngn', 1.00,
    'min_trader_buy_rate', 0.90,
    'max_trader_buy_rate', 1.00,
    'min_trader_sell_rate', 1.00,
    'max_trader_sell_rate', 1.10,
    'max_spread', 0.10,
    'note', 'Existing orders retain their rate snapshots. Buyback reference uniqueness and idempotency checks hardened.'
  )
);

create or replace function public.trc_coin_create_buyback_order(
  p_coin_qty numeric,
  p_idempotency_key text,
  p_trader_user_id uuid default null
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_trader public.trc_trader_profiles;
  v_settings public.trc_coin_finance_settings;
  v_rate numeric(24, 8);
  v_fiat numeric(24, 2);
  v_accounts jsonb;
  v_result jsonb;
  v_row public.trc_coin_buyback_orders;
  v_key text := nullif(btrim(p_idempotency_key), '');
begin
  if auth.role() = 'service_role' then
    v_uid := p_trader_user_id;
  else
    v_uid := auth.uid();
    if p_trader_user_id is not null and p_trader_user_id is distinct from v_uid then
      raise exception 'cannot create a buyback for another user';
    end if;
  end if;

  if v_uid is null then
    raise exception 'sign in required';
  end if;
  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'coin quantity must be positive';
  end if;
  if p_coin_qty <> round(p_coin_qty, 4) then
    raise exception 'coin quantity may have at most four decimal places';
  end if;
  if v_key is null or length(v_key) < 8 or length(v_key) > 180 then
    raise exception 'idempotency key must contain between 8 and 180 characters';
  end if;

  -- Serialize retries with the same trader/key before checking or reserving.
  perform pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':trc-buyback:' || v_key, 0)
  );

  select * into v_row
  from public.trc_coin_buyback_orders
  where idempotency_key = v_key
  for update;

  if found then
    if v_row.trader_user_id is distinct from v_uid
       or v_row.coin_qty is distinct from p_coin_qty then
      raise exception 'idempotency key already used with different trader or quantity';
    end if;
    return v_row;
  end if;

  select * into v_trader
  from public.trc_trader_profiles
  where user_id = v_uid
  for update;

  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;

  select * into v_settings
  from public.trc_coin_finance_settings
  where id = 'trc'
  for update;

  if not found or v_settings.wholesale_buyback_rate_ngn is null then
    raise exception 'buyback rate is not configured';
  end if;

  v_rate := v_settings.wholesale_buyback_rate_ngn;
  v_fiat := round(p_coin_qty * v_rate, 2);
  if v_fiat <= 0 then
    raise exception 'buyback fiat amount must be positive';
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_uid, true);

  -- Reserve the trader's actual wallet balance into escrow at order creation.
  -- The ledger prevents negative balances and makes concurrent double-spends fail.
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':reserve',
    'reference', 'BUYBACK-RES-' || upper(substr(md5(v_key), 1, 20)),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback',
    'actor_user_id', v_uid,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', -p_coin_qty),
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', p_coin_qty)
    )
  ));

  insert into public.trc_coin_buyback_orders (
    trader_user_id,
    coin_qty,
    rate_snapshot,
    fiat_amount,
    status,
    reservation_txn_id,
    idempotency_key
  )
  values (
    v_uid,
    p_coin_qty,
    v_rate,
    v_fiat,
    'awaiting_bank_payment',
    (v_result->>'transaction_id')::uuid,
    v_key
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_coin_create_buyback_order(numeric, text, uuid) from public, anon;
grant execute on function public.trc_coin_create_buyback_order(numeric, text, uuid) to authenticated, service_role;

create or replace function public.trc_coin_confirm_buyback_payment(
  p_order_id uuid,
  p_bank_payment_ref text
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_buyback_orders;
  v_accounts jsonb;
  v_result jsonb;
  v_perm public.trc_coin_treasury_permissions;
  v_is_delegate boolean := false;
  v_ref text := nullif(btrim(p_bank_payment_ref), '');
begin
  if auth.role() is distinct from 'service_role'
     and not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not v_perm.can_transfer then
      raise exception 'not authorised to confirm buyback';
    end if;
    v_is_delegate := true;
  end if;

  if v_ref is null or length(v_ref) > 200 then
    raise exception 'valid bank payment reference required';
  end if;

  select * into v_order
  from public.trc_coin_buyback_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'buyback order not found';
  end if;

  if v_order.status = 'settled' then
    if lower(btrim(v_order.bank_payment_ref)) is distinct from lower(v_ref) then
      raise exception 'buyback already settled with a different bank reference';
    end if;
    return v_order;
  end if;

  if v_order.status not in ('awaiting_bank_payment', 'reserved', 'paid') then
    raise exception 'buyback order not confirmable';
  end if;

  -- Never allow one bank transfer reference to settle two different orders.
  if exists (
    select 1
    from public.trc_coin_buyback_orders o
    where o.id is distinct from v_order.id
      and o.status = 'settled'
      and lower(btrim(o.bank_payment_ref)) = lower(v_ref)
  ) then
    raise exception 'bank payment reference already used for another buyback';
  end if;

  if v_is_delegate then
    if v_perm.max_transaction_amount is not null
       and v_order.coin_qty > v_perm.max_transaction_amount then
      raise exception 'buyback exceeds delegate max_transaction_amount';
    end if;
    if v_perm.approval_threshold is not null
       and v_order.coin_qty > v_perm.approval_threshold then
      raise exception 'buyback exceeds delegate approval_threshold; owner required';
    end if;
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', 'BUYBACK-SET-' || upper(substr(md5(v_order.idempotency_key), 1, 20)),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', v_ref,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_buyback_orders
  set status = 'settled',
      bank_payment_ref = v_ref,
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      confirmed_by = auth.uid(),
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_confirm_buyback_payment(uuid, text) from public, anon;
grant execute on function public.trc_coin_confirm_buyback_payment(uuid, text) to authenticated, service_role;


