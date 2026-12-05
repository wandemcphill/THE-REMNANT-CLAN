-- Phase 8.1 Gate 3: P2P capacity, payment methods, admin_paused, safe expiry

-- Track whether capacity was already restored for an order terminal path
alter table public.trc_p2p_orders
  add column if not exists capacity_restored boolean not null default false;

-- ---------------------------------------------------------------------------
-- Offer upsert: trader cannot clear admin_paused; reject inverted/negative spread
-- ---------------------------------------------------------------------------
create or replace function public.trc_trader_upsert_offer(p_payload jsonb)
returns public.trc_trader_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trader public.trc_trader_profiles;
  v_settings public.trc_coin_finance_settings;
  v_side text := p_payload->>'side';
  v_rate numeric := (p_payload->>'rate_ngn')::numeric;
  v_asset text := coalesce(p_payload->>'asset_unit', 'trc_coin');
  v_row public.trc_trader_offers;
  v_existing public.trc_trader_offers;
  v_wallet numeric(24, 4);
  v_escrow numeric(24, 4) := 0;
  v_open_reserved numeric(24, 4) := 0;
  v_other_advertised numeric(24, 4) := 0;
  v_spendable numeric(24, 4);
  v_other_rate numeric(24, 8);
  v_spread numeric(24, 8);
  v_old_rate numeric(24, 8);
  v_available numeric := (p_payload->>'available_qty')::numeric;
  v_buy_cap numeric := (p_payload->>'buy_capacity')::numeric;
  v_requested_status text := coalesce(nullif(trim(p_payload->>'status'), ''), 'active');
  v_status text;
begin
  select * into v_trader from public.trc_trader_profiles where user_id = auth.uid();
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;

  select * into v_settings from public.trc_coin_finance_settings where id = 'trc';

  if v_requested_status not in ('draft', 'active', 'paused', 'closed') then
    raise exception 'invalid offer status for trader';
  end if;

  if v_side = 'buy' then
    if v_settings.min_trader_buy_rate is not null and v_rate < v_settings.min_trader_buy_rate then
      raise exception 'buy rate below platform minimum';
    end if;
    if v_settings.max_trader_buy_rate is not null and v_rate > v_settings.max_trader_buy_rate then
      raise exception 'buy rate above platform maximum';
    end if;
  elsif v_side = 'sell' then
    if v_settings.min_trader_sell_rate is not null and v_rate < v_settings.min_trader_sell_rate then
      raise exception 'sell rate below platform minimum';
    end if;
    if v_settings.max_trader_sell_rate is not null and v_rate > v_settings.max_trader_sell_rate then
      raise exception 'sell rate above platform maximum';
    end if;
  else
    raise exception 'invalid side';
  end if;

  if v_asset = 'tiktok_coin' and coalesce(p_payload->>'tiktok_inventory_status', '') not in ('trader_reported', 'manually_verified') then
    raise exception 'TikTok inventory must be labeled trader_reported or manually_verified';
  end if;

  select * into v_existing
  from public.trc_trader_offers
  where trader_profile_id = v_trader.id
    and side = v_side
    and asset_unit = v_asset
    and fiat_currency = coalesce(p_payload->>'fiat_currency', 'NGN')
  for update;

  if found then
    v_old_rate := v_existing.rate_ngn;
    if v_existing.status = 'admin_paused' then
      raise exception 'offer is admin_paused; only an administrator can resume it';
    end if;
    if v_existing.status = 'closed' and v_requested_status <> 'closed' then
      -- allow trader to leave closed; not reopen if admin closed — treat closed as sticky unless draft/active from non-admin-closed
      null;
    end if;
    if v_old_rate is distinct from v_rate
       and v_existing.last_rate_change_at is not null
       and now() < v_existing.last_rate_change_at
           + make_interval(secs => v_settings.rate_change_cooldown_seconds) then
      raise exception 'rate change cooldown active (% seconds)', v_settings.rate_change_cooldown_seconds;
    end if;
    v_status := v_requested_status;
  else
    v_old_rate := null;
    v_status := v_requested_status;
  end if;

  -- Spread / inversion checks
  select rate_ngn into v_other_rate
  from public.trc_trader_offers
  where trader_profile_id = v_trader.id
    and asset_unit = v_asset
    and side = case when v_side = 'sell' then 'buy' else 'sell' end
    and status = 'active';

  if v_other_rate is not null then
    if v_side = 'sell' then
      v_spread := v_rate - v_other_rate;
    else
      v_spread := v_other_rate - v_rate;
    end if;
    if v_spread < 0 then
      raise exception 'inverted market: sell rate must be >= buy rate';
    end if;
    if v_settings.max_spread is not null and v_spread > v_settings.max_spread then
      raise exception 'sell−buy spread exceeds platform maximum';
    end if;
  end if;

  if v_side = 'sell' and v_asset = 'trc_coin' then
    perform public.trc_coin_ensure_user_accounts(auth.uid(), true);
    select coalesce(p.balance, 0) into v_wallet
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || auth.uid()::text || ':trc_coin';

    select coalesce(p.balance, 0) into v_escrow
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || auth.uid()::text || ':trc_coin:escrow';

    select coalesce(sum(coin_qty), 0) into v_open_reserved
    from public.trc_p2p_orders
    where trader_user_id = auth.uid()
      and direction = 'user_buys'
      and status in ('created', 'payment_pending', 'proof_submitted', 'disputed');

    -- Other active sell offers advertising the same asset (exclude current row)
    select coalesce(sum(available_qty), 0) into v_other_advertised
    from public.trc_trader_offers
    where trader_user_id = auth.uid()
      and side = 'sell'
      and asset_unit = 'trc_coin'
      and status = 'active'
      and (not found or id is distinct from v_existing.id);

    v_spendable := coalesce(v_wallet, 0) - coalesce(v_escrow, 0) - coalesce(v_open_reserved, 0);
    if coalesce(v_available, 0) + coalesce(v_other_advertised, 0) > v_spendable then
      raise exception 'total advertised sell inventory exceeds spendable inventory';
    end if;
  end if;

  if v_side = 'buy' and v_buy_cap is not null and v_buy_cap < 0 then
    raise exception 'buy capacity cannot be negative';
  end if;

  insert into public.trc_trader_offers (
    trader_profile_id, trader_user_id, side, asset_unit, tiktok_inventory_status,
    rate_ngn, available_qty, buy_capacity, min_qty, max_qty, payment_methods,
    payment_window_minutes, terms_text, status, last_rate_change_at
  ) values (
    v_trader.id, auth.uid(), v_side, v_asset, p_payload->>'tiktok_inventory_status',
    v_rate, v_available, v_buy_cap,
    coalesce((p_payload->>'min_qty')::numeric, 1), (p_payload->>'max_qty')::numeric,
    coalesce(p_payload->'payment_methods', '[]'::jsonb),
    coalesce((p_payload->>'payment_window_minutes')::int, 45),
    p_payload->>'terms_text',
    v_status,
    now()
  )
  on conflict (trader_profile_id, side, asset_unit, fiat_currency) do update set
    rate_ngn = excluded.rate_ngn,
    available_qty = excluded.available_qty,
    buy_capacity = excluded.buy_capacity,
    min_qty = excluded.min_qty,
    max_qty = excluded.max_qty,
    payment_methods = excluded.payment_methods,
    payment_window_minutes = excluded.payment_window_minutes,
    terms_text = excluded.terms_text,
    status = case
      when public.trc_trader_offers.status = 'admin_paused' then 'admin_paused'
      else excluded.status
    end,
    tiktok_inventory_status = excluded.tiktok_inventory_status,
    last_rate_change_at = case
      when public.trc_trader_offers.rate_ngn is distinct from excluded.rate_ngn
        then now()
      else public.trc_trader_offers.last_rate_change_at
    end,
    updated_at = now()
  returning * into v_row;

  if v_old_rate is distinct from v_rate then
    insert into public.trc_trader_offer_rate_audit(offer_id, old_rate, new_rate, actor_user_id)
    values (v_row.id, v_old_rate, v_rate, auth.uid());
  end if;

  return v_row;
end;
$$;

revoke all on function public.trc_trader_upsert_offer(jsonb) from public, anon;
grant execute on function public.trc_trader_upsert_offer(jsonb) to authenticated, service_role;

create or replace function public.trc_trader_admin_set_offer_status(
  p_offer_id uuid,
  p_status text,
  p_reason text default null
)
returns public.trc_trader_offers
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_trader_offers;
begin
  if not private.is_platform_owner() then
    raise exception 'owner only';
  end if;
  if p_status not in ('active', 'paused', 'admin_paused', 'closed') then
    raise exception 'invalid admin offer status';
  end if;
  update public.trc_trader_offers
  set status = p_status, updated_at = now()
  where id = p_offer_id
  returning * into v_row;
  if not found then raise exception 'offer not found'; end if;
  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values (
    'trader_offer_admin_status',
    auth.uid(),
    'trc_trader_offers',
    p_offer_id::text,
    jsonb_build_object('status', p_status, 'reason', p_reason)
  );
  return v_row;
end;
$$;

revoke all on function public.trc_trader_admin_set_offer_status(uuid, text, text) from public, anon;
grant execute on function public.trc_trader_admin_set_offer_status(uuid, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Create order: reject insufficient capacity; validate payment method
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_create_order(
  p_offer_id uuid,
  p_coin_qty numeric,
  p_expected_rate numeric,
  p_idempotency_key text,
  p_payment_method text default null
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.trc_trader_offers;
  v_trader public.trc_trader_profiles;
  v_direction text;
  v_escrow_owner uuid;
  v_accounts jsonb;
  v_escrow_code text;
  v_wallet_code text;
  v_result jsonb;
  v_row public.trc_p2p_orders;
  v_fiat numeric(24, 2);
  v_method text := nullif(trim(p_payment_method), '');
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;

  select * into v_row from public.trc_p2p_orders where idempotency_key = p_idempotency_key;
  if found then
    if v_row.customer_user_id is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_row;
  end if;

  select * into v_offer from public.trc_trader_offers where id = p_offer_id for update;
  if not found or v_offer.status <> 'active' then raise exception 'offer unavailable'; end if;
  if v_offer.asset_unit <> 'trc_coin' then
    raise exception 'only TRC Coin offers create ledger escrow orders';
  end if;
  if abs(v_offer.rate_ngn - p_expected_rate) > 0.0001 then
    raise exception 'rate changed; refresh and confirm again';
  end if;

  select * into v_trader from public.trc_trader_profiles where id = v_offer.trader_profile_id;
  if v_trader.status <> 'approved' then raise exception 'trader not approved'; end if;
  if v_offer.trader_user_id = auth.uid() then raise exception 'cannot trade with yourself'; end if;

  if p_coin_qty < v_offer.min_qty or (v_offer.max_qty is not null and p_coin_qty > v_offer.max_qty) then
    raise exception 'quantity outside offer limits';
  end if;

  if v_method is null then
    raise exception 'payment method required';
  end if;
  if jsonb_typeof(v_offer.payment_methods) <> 'array'
     or not exists (
       select 1
       from jsonb_array_elements_text(v_offer.payment_methods) as m(val)
       where m.val = v_method
     ) then
    raise exception 'payment method not permitted by this offer';
  end if;

  v_direction := case when v_offer.side = 'sell' then 'user_buys' else 'user_sells' end;
  v_escrow_owner := case when v_direction = 'user_buys' then v_offer.trader_user_id else auth.uid() end;
  v_fiat := round(p_coin_qty * v_offer.rate_ngn, 2);

  if v_direction = 'user_buys' then
    if coalesce(v_offer.available_qty, 0) < p_coin_qty then
      raise exception 'insufficient offer inventory';
    end if;
    v_accounts := public.trc_coin_ensure_user_accounts(v_offer.trader_user_id, true);
  else
    if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
      raise exception 'insufficient trader buy capacity';
    end if;
    v_accounts := public.trc_coin_ensure_user_accounts(auth.uid(), false);
  end if;
  v_wallet_code := v_accounts->>'wallet_code';
  v_escrow_code := v_accounts->>'escrow_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':lock',
    'reference', 'P2P-LOCK-' || substr(p_idempotency_key, 1, 20),
    'reason', 'p2p_escrow_lock',
    'source_tag', 'coin_trader_escrow_lock',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_offer.trader_user_id,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_wallet_code, 'amount', -p_coin_qty),
      jsonb_build_object('account_code', v_escrow_code, 'amount', p_coin_qty)
    )
  ));

  if v_direction = 'user_buys' then
    update public.trc_trader_offers
    set available_qty = available_qty - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(available_qty, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient offer inventory (concurrent)';
    end if;
  else
    update public.trc_trader_offers
    set buy_capacity = buy_capacity - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(buy_capacity, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient buy capacity (concurrent)';
    end if;
  end if;

  insert into public.trc_p2p_orders (
    offer_id, direction, trader_user_id, customer_user_id, coin_qty,
    quoted_rate_ngn, fiat_total, payment_method, status, escrow_owner_user_id,
    escrow_account_code, payment_window_expires_at, terms_snapshot, lock_txn_id,
    idempotency_key, capacity_restored
  ) values (
    p_offer_id, v_direction, v_offer.trader_user_id, auth.uid(), p_coin_qty,
    v_offer.rate_ngn, v_fiat, v_method, 'payment_pending', v_escrow_owner,
    v_escrow_code, now() + make_interval(mins => v_offer.payment_window_minutes),
    jsonb_build_object('terms', v_offer.terms_text, 'rate', v_offer.rate_ngn),
    (v_result->>'transaction_id')::uuid, p_idempotency_key, false
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text) from public, anon;
grant execute on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Safe expiry: never auto-expire proof_submitted or disputed
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_expire_order(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_accounts jsonb;
  v_dest_code text;
  v_result jsonb;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire requires owner or service role';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  if v_order.status = 'expired' then
    return v_order;
  end if;

  if v_order.status in ('proof_submitted', 'disputed') then
    raise exception 'orders with payment proof or disputes cannot auto-expire';
  end if;

  if v_order.status not in ('created', 'payment_pending') then
    raise exception 'order status % cannot expire', v_order.status;
  end if;

  if v_order.payment_window_expires_at is not null
     and now() < v_order.payment_window_expires_at then
    raise exception 'payment window still open';
  end if;

  if v_order.escrow_owner_user_id = v_order.trader_user_id then
    v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  else
    v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
  end if;
  v_dest_code := v_accounts->>'wallet_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':expire',
    'reference', 'P2P-EXP-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'p2p_escrow_expire',
    'source_tag', 'coin_trader_escrow_expire',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_order.escrow_owner_user_id,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_p2p_orders
  set status = 'expired',
      release_txn_id = (v_result->>'transaction_id')::uuid,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  if not v_order.capacity_restored then
    if v_order.direction = 'user_buys' then
      update public.trc_trader_offers
      set available_qty = coalesce(available_qty, 0) + v_order.coin_qty,
          updated_at = now()
      where id = v_order.offer_id;
    else
      update public.trc_trader_offers
      set buy_capacity = coalesce(buy_capacity, 0) + v_order.coin_qty,
          updated_at = now()
      where id = v_order.offer_id;
    end if;
    update public.trc_p2p_orders
    set capacity_restored = true
    where id = p_order_id
    returning * into v_order;
  end if;

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_expire_order(uuid) from public, anon;
grant execute on function public.trc_p2p_expire_order(uuid) to authenticated, service_role;

create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  r record;
  v_ok int := 0;
  v_skip int := 0;
  v_err text;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire worker requires owner or service role';
  end if;

  for r in
    select id
    from public.trc_p2p_orders
    where status in ('created', 'payment_pending')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
    order by payment_window_expires_at asc
    limit v_limit
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_skip := v_skip + 1;
      v_err := SQLERRM;
    end;
  end loop;

  return jsonb_build_object('expired', v_ok, 'skipped', v_skip, 'last_error', v_err);
end;
$$;

revoke all on function public.trc_p2p_expire_due_orders(integer) from public, anon;
grant execute on function public.trc_p2p_expire_due_orders(integer) to authenticated, service_role;

-- Ratings: SECURITY DEFINER insert with participant checks
create or replace function public.trc_p2p_rate_counterparty(
  p_order_id uuid,
  p_score integer,
  p_comment text default null
)
returns public.trc_p2p_ratings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_ratee uuid;
  v_row public.trc_p2p_ratings;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if p_score is null or p_score < 1 or p_score > 5 then
    raise exception 'score must be 1..5';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status not in ('released', 'admin_released') then
    raise exception 'only completed trades can be rated';
  end if;
  if auth.uid() not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only trade participants may rate';
  end if;

  v_ratee := case
    when auth.uid() = v_order.customer_user_id then v_order.trader_user_id
    else v_order.customer_user_id
  end;
  if v_ratee = auth.uid() then
    raise exception 'cannot rate yourself';
  end if;

  insert into public.trc_p2p_ratings (order_id, rater_user_id, ratee_user_id, score, comment)
  values (p_order_id, auth.uid(), v_ratee, p_score, p_comment)
  on conflict (order_id, rater_user_id) do nothing
  returning * into v_row;

  if not found then
    select * into v_row from public.trc_p2p_ratings
    where order_id = p_order_id and rater_user_id = auth.uid();
  end if;
  return v_row;
end;
$$;

revoke all on function public.trc_p2p_rate_counterparty(uuid, integer, text) from public, anon;
grant execute on function public.trc_p2p_rate_counterparty(uuid, integer, text)
  to authenticated, service_role;
