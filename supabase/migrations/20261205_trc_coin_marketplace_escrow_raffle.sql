-- Phases 4–6: marketplace offers, P2P escrow, weekly raffle
-- Target: jjpuqygbteoqeutgvuab

create table if not exists public.trc_trader_offers (
  id uuid primary key default gen_random_uuid(),
  trader_profile_id uuid not null references public.trc_trader_profiles(id) on delete cascade,
  trader_user_id uuid not null references public.profiles(id) on delete cascade,
  side text not null check (side in ('sell', 'buy')),
  asset_unit text not null default 'trc_coin' check (asset_unit in ('trc_coin', 'tiktok_coin')),
  tiktok_inventory_status text check (tiktok_inventory_status in ('trader_reported', 'manually_verified')),
  rate_ngn numeric(24, 8) not null check (rate_ngn > 0),
  available_qty numeric(24, 4),
  buy_capacity numeric(24, 4),
  min_qty numeric(24, 4) not null default 1,
  max_qty numeric(24, 4),
  payment_methods jsonb not null default '[]'::jsonb,
  payment_window_minutes integer not null default 45,
  terms_text text,
  fiat_currency text not null default 'NGN',
  crypto_networks jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'admin_paused', 'closed')),
  completed_orders integer not null default 0,
  completion_percent numeric(5, 2) not null default 100,
  avg_completion_minutes numeric(10, 2),
  rating_avg numeric(3, 2),
  last_rate_change_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trader_profile_id, side, asset_unit, fiat_currency)
);

create table if not exists public.trc_trader_offer_rate_audit (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.trc_trader_offers(id) on delete cascade,
  old_rate numeric(24, 8),
  new_rate numeric(24, 8) not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_p2p_orders (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.trc_trader_offers(id) on delete restrict,
  direction text not null check (direction in ('user_buys', 'user_sells')),
  trader_user_id uuid not null references public.profiles(id) on delete restrict,
  customer_user_id uuid not null references public.profiles(id) on delete restrict,
  asset_unit text not null default 'trc_coin' check (asset_unit = 'trc_coin'),
  coin_qty numeric(24, 4) not null check (coin_qty > 0),
  quoted_rate_ngn numeric(24, 8) not null,
  fiat_total numeric(24, 2) not null,
  fiat_currency text not null default 'NGN',
  payment_method text,
  status text not null default 'created' check (status in (
    'created', 'payment_pending', 'proof_submitted', 'released',
    'cancelled', 'expired', 'disputed', 'admin_released', 'admin_refunded'
  )),
  escrow_owner_user_id uuid not null,
  escrow_account_code text not null,
  payment_window_expires_at timestamptz,
  proof_json jsonb not null default '{}'::jsonb,
  terms_snapshot jsonb not null default '{}'::jsonb,
  lock_txn_id uuid references public.trc_coin_transactions(id),
  release_txn_id uuid references public.trc_coin_transactions(id),
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_p2p_disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.trc_p2p_orders(id) on delete cascade,
  opened_by uuid not null references public.profiles(id) on delete restrict,
  reason text not null,
  evidence_json jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved')),
  resolution text,
  resolver_id uuid references public.profiles(id) on delete set null,
  resolution_txn_id uuid references public.trc_coin_transactions(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.trc_p2p_ratings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.trc_p2p_orders(id) on delete cascade,
  rater_user_id uuid not null references public.profiles(id) on delete cascade,
  ratee_user_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null check (score between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (order_id, rater_user_id)
);

create table if not exists public.trc_raffle_draws (
  id uuid primary key default gen_random_uuid(),
  weekday integer not null check (weekday between 1 and 7), -- 1=Mon .. 7=Sun Africa/Lagos
  ticket_price numeric(24, 4) not null check (ticket_price > 0),
  winner_count integer not null check (winner_count >= 1),
  draw_time_local time not null,
  timezone text not null default 'Africa/Lagos',
  distribution text not null default 'equal' check (distribution in ('equal', 'ranked')),
  status text not null default 'scheduled' check (status in (
    'scheduled', 'open', 'closed', 'drawn', 'settled', 'cancelled_refunded'
  )),
  config_frozen boolean not null default false,
  sales_close_at timestamptz,
  draw_at timestamptz,
  seed_commit text,
  seed_reveal text,
  gross_pool numeric(24, 4) not null default 0,
  fee_amount numeric(24, 4) not null default 0,
  prize_pool numeric(24, 4) not null default 0,
  created_at timestamptz not null default now(),
  unique (weekday, draw_at)
);

create table if not exists public.trc_raffle_tickets (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  ticket_number integer not null,
  purchase_txn_id uuid references public.trc_coin_transactions(id),
  consent_accepted_at timestamptz not null,
  age_attested_18 boolean not null check (age_attested_18 = true),
  created_at timestamptz not null default now(),
  unique (draw_id, user_id, ticket_number)
);

create table if not exists public.trc_raffle_results (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete cascade,
  rank integer not null,
  ticket_id uuid not null references public.trc_raffle_tickets(id) on delete restrict,
  winner_user_id uuid not null references public.profiles(id) on delete restrict,
  payout_amount numeric(24, 4) not null,
  payout_txn_id uuid references public.trc_coin_transactions(id),
  created_at timestamptz not null default now(),
  unique (draw_id, rank),
  unique (draw_id, winner_user_id)
);

-- Seed weekly draw templates (times placeholder; owner sets exact draw_at)
insert into public.trc_raffle_draws (weekday, ticket_price, winner_count, draw_time_local, status)
values
  (1, 100, 1, '20:00', 'scheduled'),
  (2, 500, 1, '20:00', 'scheduled'),
  (3, 700, 1, '20:00', 'scheduled'),
  (4, 1000, 1, '20:00', 'scheduled'),
  (5, 3000, 1, '20:00', 'scheduled'),
  (6, 5000, 1, '20:00', 'scheduled'),
  (7, 10000, 1, '20:00', 'scheduled')
on conflict do nothing;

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
  v_wallet numeric(24, 4);
begin
  select * into v_trader from public.trc_trader_profiles where user_id = auth.uid();
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;
  if v_trader.status in ('suspended', 'frozen') then
    raise exception 'suspended trader cannot publish offers';
  end if;

  select * into v_settings from public.trc_coin_finance_settings where id = 'trc';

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

  if v_side = 'sell' and v_asset = 'trc_coin' then
    perform public.trc_coin_ensure_user_accounts(auth.uid(), true);
    select p.balance into v_wallet
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || auth.uid()::text || ':trc_coin';
    if coalesce((p_payload->>'available_qty')::numeric, 0) > coalesce(v_wallet, 0) then
      raise exception 'cannot advertise more TRC Coins than wallet inventory';
    end if;
  end if;

  insert into public.trc_trader_offers (
    trader_profile_id, trader_user_id, side, asset_unit, tiktok_inventory_status,
    rate_ngn, available_qty, buy_capacity, min_qty, max_qty, payment_methods,
    payment_window_minutes, terms_text, status, last_rate_change_at
  ) values (
    v_trader.id, auth.uid(), v_side, v_asset, p_payload->>'tiktok_inventory_status',
    v_rate, (p_payload->>'available_qty')::numeric, (p_payload->>'buy_capacity')::numeric,
    coalesce((p_payload->>'min_qty')::numeric, 1), (p_payload->>'max_qty')::numeric,
    coalesce(p_payload->'payment_methods', '[]'::jsonb),
    coalesce((p_payload->>'payment_window_minutes')::int, 45),
    p_payload->>'terms_text',
    coalesce(p_payload->>'status', 'active'),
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
    status = excluded.status,
    tiktok_inventory_status = excluded.tiktok_inventory_status,
    last_rate_change_at = now(),
    updated_at = now()
  returning * into v_row;

  insert into public.trc_trader_offer_rate_audit(offer_id, old_rate, new_rate, actor_user_id)
  values (v_row.id, null, v_rate, auth.uid());

  return v_row;
end;
$$;

revoke all on function public.trc_trader_upsert_offer(jsonb) from public, anon;
grant execute on function public.trc_trader_upsert_offer(jsonb) to authenticated, service_role;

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
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;

  select * into v_row from public.trc_p2p_orders where idempotency_key = p_idempotency_key;
  if found then return v_row; end if;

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

  v_direction := case when v_offer.side = 'sell' then 'user_buys' else 'user_sells' end;
  v_escrow_owner := case when v_direction = 'user_buys' then v_offer.trader_user_id else auth.uid() end;
  v_fiat := round(p_coin_qty * v_offer.rate_ngn, 2);

  if v_direction = 'user_buys' then
    v_accounts := public.trc_coin_ensure_user_accounts(v_offer.trader_user_id, true);
  else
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
    set available_qty = greatest(0, coalesce(available_qty, 0) - p_coin_qty),
        updated_at = now()
    where id = p_offer_id;
  else
    update public.trc_trader_offers
    set buy_capacity = greatest(0, coalesce(buy_capacity, 0) - p_coin_qty),
        updated_at = now()
    where id = p_offer_id;
  end if;

  insert into public.trc_p2p_orders (
    offer_id, direction, trader_user_id, customer_user_id, coin_qty,
    quoted_rate_ngn, fiat_total, payment_method, status, escrow_owner_user_id,
    escrow_account_code, payment_window_expires_at, terms_snapshot, lock_txn_id, idempotency_key
  ) values (
    p_offer_id, v_direction, v_offer.trader_user_id, auth.uid(), p_coin_qty,
    v_offer.rate_ngn, v_fiat, p_payment_method, 'payment_pending', v_escrow_owner,
    v_escrow_code, now() + make_interval(mins => v_offer.payment_window_minutes),
    jsonb_build_object('terms', v_offer.terms_text, 'rate', v_offer.rate_ngn),
    (v_result->>'transaction_id')::uuid, p_idempotency_key
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text) from public, anon;
grant execute on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text) to authenticated, service_role;

create or replace function public.trc_p2p_submit_proof(p_order_id uuid, p_proof jsonb)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_sender uuid;
begin
  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status <> 'payment_pending' then raise exception 'invalid status'; end if;

  v_sender := case when v_order.direction = 'user_buys' then v_order.customer_user_id else v_order.trader_user_id end;
  if auth.uid() <> v_sender then raise exception 'only the fiat sender may submit proof'; end if;

  update public.trc_p2p_orders
  set status = 'proof_submitted',
      proof_json = p_proof,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_submit_proof(uuid, jsonb) from public, anon;
grant execute on function public.trc_p2p_submit_proof(uuid, jsonb) to authenticated, service_role;

create or replace function public.trc_p2p_confirm_release(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_receiver uuid;
  v_dest_code text;
  v_accounts jsonb;
  v_result jsonb;
begin
  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status = 'released' then return v_order; end if;
  if v_order.status <> 'proof_submitted' then raise exception 'proof required before release'; end if;

  v_receiver := case when v_order.direction = 'user_buys' then v_order.customer_user_id else v_order.trader_user_id end;
  -- Fiat receiver confirms
  if auth.uid() <> (case when v_order.direction = 'user_buys' then v_order.trader_user_id else v_order.customer_user_id end) then
    raise exception 'only the fiat receiver may confirm release';
  end if;

  if v_order.direction = 'user_buys' then
    v_accounts := public.trc_coin_ensure_user_accounts(v_receiver, false);
  else
    v_accounts := public.trc_coin_ensure_user_accounts(v_receiver, true);
  end if;
  v_dest_code := v_accounts->>'wallet_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':release',
    'reference', 'P2P-REL-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'trade_settlement',
    'source_tag', 'coin_trader_escrow_release',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_receiver,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_p2p_orders
  set status = 'released',
      release_txn_id = (v_result->>'transaction_id')::uuid,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  update public.trc_trader_offers
  set completed_orders = completed_orders + 1
  where id = v_order.offer_id;

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_confirm_release(uuid) from public, anon;
grant execute on function public.trc_p2p_confirm_release(uuid) to authenticated, service_role;

create or replace function public.trc_p2p_open_dispute(
  p_order_id uuid,
  p_reason text,
  p_evidence jsonb default '{}'::jsonb
)
returns public.trc_p2p_disputes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_row public.trc_p2p_disputes;
begin
  if nullif(trim(p_reason), '') is null then
    raise exception 'dispute reason required';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if auth.uid() not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only trade parties may dispute';
  end if;
  if v_order.status not in ('payment_pending', 'proof_submitted', 'disputed') then
    raise exception 'order cannot be disputed from status %', v_order.status;
  end if;

  update public.trc_p2p_orders
  set status = 'disputed', updated_at = now()
  where id = p_order_id;

  insert into public.trc_p2p_disputes(order_id, opened_by, reason, evidence_json, status)
  values (p_order_id, auth.uid(), p_reason, coalesce(p_evidence, '{}'::jsonb), 'open')
  returning * into v_row;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('p2p_dispute_opened', auth.uid(), 'trc_p2p_orders', p_order_id::text,
    jsonb_build_object('reason', p_reason));

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_open_dispute(uuid, text, jsonb) from public, anon;
grant execute on function public.trc_p2p_open_dispute(uuid, text, jsonb) to authenticated, service_role;

create or replace function public.trc_p2p_admin_resolve(
  p_order_id uuid,
  p_action text,
  p_reason text
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_dest_code text;
  v_accounts jsonb;
  v_result jsonb;
  v_status text;
begin
  if not private.is_platform_owner() then
    raise exception 'admin resolution restricted';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'resolution reason required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if v_order.status in ('released', 'admin_released', 'admin_refunded', 'cancelled', 'expired') then
    return v_order;
  end if;

  if p_action = 'release' then
    v_status := 'admin_released';
    if v_order.direction = 'user_buys' then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
    else
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
    end if;
    v_dest_code := v_accounts->>'wallet_code';
  elsif p_action = 'refund' then
    v_status := 'admin_refunded';
    if v_order.escrow_owner_user_id = v_order.trader_user_id then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
    else
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
    end if;
    v_dest_code := v_accounts->>'wallet_code';
  else
    raise exception 'action must be release or refund';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':admin:' || p_action,
    'reference', 'P2P-ADM-' || substr(v_order.idempotency_key, 1, 18),
    'reason', 'trade_settlement',
    'source_tag', 'coin_trader_admin_resolution',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object('reason', p_reason, 'action', p_action),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_p2p_orders
  set status = v_status,
      release_txn_id = (v_result->>'transaction_id')::uuid,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  update public.trc_p2p_disputes
  set status = 'resolved',
      resolution = p_reason,
      resolver_id = auth.uid(),
      resolution_txn_id = (v_result->>'transaction_id')::uuid,
      resolved_at = now()
  where order_id = p_order_id and status <> 'resolved';

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('p2p_admin_resolve', auth.uid(), 'trc_p2p_orders', p_order_id::text,
    jsonb_build_object('action', p_action, 'reason', p_reason));

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_admin_resolve(uuid, text, text) from public, anon;
grant execute on function public.trc_p2p_admin_resolve(uuid, text, text) to authenticated, service_role;

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_existing int;
  v_accounts jsonb;
  v_total numeric(24, 4);
  v_fee numeric(24, 4);
  v_prize numeric(24, 4);
  v_result jsonb;
  i int;
  v_next int;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not p_consent or not p_age_attested_18 then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  if v_draw.status not in ('scheduled', 'open') then raise exception 'draw not open for sales'; end if;
  if v_draw.sales_close_at is not null and now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  select count(*) into v_existing from public.trc_raffle_tickets where draw_id = p_draw_id and user_id = auth.uid();
  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws set config_frozen = true, status = 'open' where id = p_draw_id;
  end if;

  v_total := p_ticket_count * v_draw.ticket_price;
  v_fee := round(v_total * 0.10, 4);
  v_prize := v_total - v_fee;
  v_accounts := public.trc_coin_ensure_user_accounts(auth.uid(), false);

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key,
    'reference', 'RAFFLE-' || substr(p_idempotency_key, 1, 24),
    'reason', 'raffle_entry',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', v_total)
    )
  ));

  -- Allocate fee / prize within pool accounts (balanced transfer from raffle_pool)
  perform public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(p_idempotency_key, 1, 18),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee),
      jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize)
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets where draw_id = p_draw_id and user_id = auth.uid();

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, auth.uid(), v_next + i, (v_result->>'transaction_id')::uuid, now(), true
    );
  end loop;

  update public.trc_raffle_draws
  set gross_pool = gross_pool + v_total,
      fee_amount = fee_amount + v_fee,
      prize_pool = prize_pool + v_prize
  where id = p_draw_id;

  return jsonb_build_object('ok', true, 'tickets', p_ticket_count, 'debited', v_total);
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text) from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text) to authenticated, service_role;

create or replace function public.trc_raffle_set_winner_count(p_draw_id uuid, p_winner_count integer)
returns public.trc_raffle_draws
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
begin
  if not private.is_platform_owner() then
    raise exception 'only owner can set winner_count';
  end if;
  if p_winner_count is null or p_winner_count < 1 then
    raise exception 'winner_count must be >= 1';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if v_draw.config_frozen then
    raise exception 'winner_count frozen after first ticket purchase';
  end if;

  update public.trc_raffle_draws
  set winner_count = p_winner_count
  where id = p_draw_id
  returning * into v_draw;

  return v_draw;
end;
$$;

revoke all on function public.trc_raffle_set_winner_count(uuid, integer) from public, anon;
grant execute on function public.trc_raffle_set_winner_count(uuid, integer) to authenticated, service_role;

-- RLS
alter table public.trc_trader_offers enable row level security;
alter table public.trc_p2p_orders enable row level security;
alter table public.trc_p2p_disputes enable row level security;
alter table public.trc_raffle_draws enable row level security;
alter table public.trc_raffle_tickets enable row level security;
alter table public.trc_raffle_results enable row level security;

create policy trc_offers_select on public.trc_trader_offers
  for select to authenticated
  using (status = 'active' or trader_user_id = auth.uid() or private.is_platform_owner());

create policy trc_p2p_select on public.trc_p2p_orders
  for select to authenticated
  using (
    customer_user_id = auth.uid()
    or trader_user_id = auth.uid()
    or private.is_platform_owner()
  );

create policy trc_disputes_select on public.trc_p2p_disputes
  for select to authenticated
  using (
    private.is_platform_owner()
    or exists (
      select 1 from public.trc_p2p_orders o
      where o.id = order_id
        and (o.customer_user_id = auth.uid() or o.trader_user_id = auth.uid())
    )
  );

create policy trc_raffle_draws_select on public.trc_raffle_draws
  for select to authenticated using (true);

create policy trc_raffle_tickets_select on public.trc_raffle_tickets
  for select to authenticated
  using (user_id = auth.uid() or private.is_platform_owner());

create policy trc_raffle_results_select on public.trc_raffle_results
  for select to authenticated using (true);
