-- Coin Traders Marketplace & P2P Escrow Upgrade:
-- 1. Enable end-to-end TikTok Coin buy/sell P2P orders alongside TRC Coin ledger escrow orders.
-- 2. Capture counterparty settlement & TikTok @handle snapshots inside order access scope only.
-- 3. Add explicit TikTok Coin transfer proof (asset_transferred), user cancel of unpaid orders,
--    recalculated offer rating/completion metrics, and safe public trader discovery cards.
-- 4. Allow approved traders to update bank/TikTok settlement details cleanly on /trader/payments.

-- ---------------------------------------------------------------------------
-- Schema & constraint updates
-- ---------------------------------------------------------------------------
alter table public.trc_p2p_orders
  add column if not exists delivery_details jsonb not null default '{}'::jsonb;

alter table public.trc_p2p_orders
  drop constraint if exists trc_p2p_orders_asset_unit_check;

alter table public.trc_p2p_orders
  add constraint trc_p2p_orders_asset_unit_check
  check (asset_unit in ('trc_coin', 'tiktok_coin'));

alter table public.trc_p2p_orders
  drop constraint if exists trc_p2p_orders_status_check;

alter table public.trc_p2p_orders
  add constraint trc_p2p_orders_status_check
  check (status in (
    'created',
    'payment_pending',
    'proof_submitted',
    'asset_transferred',
    'released',
    'cancelled',
    'expired',
    'disputed',
    'admin_released',
    'admin_refunded'
  ));

do $$
declare
  v_con text;
begin
  for v_con in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'trc_notifications'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%kind%'
  loop
    execute format('alter table public.trc_notifications drop constraint %I', v_con);
  end loop;

  alter table public.trc_notifications
    add constraint trc_notifications_kind_check check (kind in (
      'gift_received',
      'comment',
      'like',
      'vote',
      'follow',
      'entry_featured',
      'campaign_reward',
      'competition_status',
      'live_alert',
      'raffle_result',
      'arena_result',
      'sponsor_message',
      'communication',
      'milestone',
      'dm_request',
      'dm_accepted',
      'sticker_pack_gift',
      'challenge_invite',
      'level_up',
      'gifter_tier_up',
      'box_game_winner',
      'p2p_trade'
    ));
end $$;

-- ---------------------------------------------------------------------------
-- Safe internal helper for non-blocking P2P inbox notifications
-- ---------------------------------------------------------------------------
create or replace function private.trc_p2p_notify_party(
  p_recipient_user_id uuid,
  p_actor_user_id uuid,
  p_title text,
  p_body text,
  p_order_id uuid,
  p_url text,
  p_idempotency_key text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient_user_id is null then
    return;
  end if;
  begin
    perform public.trc_notify(
      p_recipient_user_id,
      p_actor_user_id,
      'p2p_trade',
      p_title,
      p_body,
      'trc_p2p_orders',
      p_order_id,
      jsonb_build_object('url', p_url, 'order_id', p_order_id),
      p_idempotency_key
    );
  exception when others then
    null;
  end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Safe public trader discovery cards (zero KYC PII exposure)
-- ---------------------------------------------------------------------------
create or replace function public.trc_list_marketplace_traders(
  p_profile_ids uuid[] default null
)
returns table (
  id uuid,
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  nationality text,
  country_of_operation text,
  city text,
  status text,
  payment_methods jsonb,
  trading_experience text,
  verified_at timestamptz,
  completed_orders integer,
  rating_avg numeric,
  active_trc_offers integer,
  active_tiktok_offers integer,
  supports_tiktok_coin boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    tp.id,
    tp.user_id,
    tp.username,
    coalesce(nullif(trim(pr.display_name), ''), tp.username) as display_name,
    pr.avatar_url,
    tp.nationality,
    tp.country_of_operation,
    coalesce(nullif(trim(tp.settlement_json->>'city'), ''), nullif(trim(pr.city), '')) as city,
    tp.status,
    tp.payment_methods,
    tp.trading_experience,
    tp.verified_at,
    coalesce((
      select count(*)::int
      from public.trc_p2p_orders ord
      where ord.trader_user_id = tp.user_id
        and ord.status in ('released', 'admin_released')
    ), 0) as completed_orders,
    (
      select round(avg(r.score)::numeric, 2)
      from public.trc_p2p_ratings r
      where r.ratee_user_id = tp.user_id
    ) as rating_avg,
    coalesce((
      select count(*)::int
      from public.trc_trader_offers o
      where o.trader_profile_id = tp.id
        and o.status = 'active'
        and o.asset_unit = 'trc_coin'
    ), 0) as active_trc_offers,
    coalesce((
      select count(*)::int
      from public.trc_trader_offers o
      where o.trader_profile_id = tp.id
        and o.status = 'active'
        and o.asset_unit = 'tiktok_coin'
    ), 0) as active_tiktok_offers,
    (
      nullif(trim(tp.settlement_json->>'tiktok_handle'), '') is not null
      or nullif(trim(tp.contact_json->>'tiktok_handle'), '') is not null
      or nullif(trim(pr.tiktok_handle), '') is not null
      or exists (
        select 1
        from public.trc_trader_offers o
        where o.trader_profile_id = tp.id
          and o.status = 'active'
          and o.asset_unit = 'tiktok_coin'
      )
    ) as supports_tiktok_coin
  from public.trc_trader_profiles tp
  left join public.profiles pr on pr.id = tp.user_id
  where tp.status = 'approved'
    and (p_profile_ids is null or tp.id = any (p_profile_ids))
  order by tp.verified_at desc nulls last, tp.created_at desc;
$$;

revoke all on function public.trc_list_marketplace_traders(uuid[]) from public;
grant execute on function public.trc_list_marketplace_traders(uuid[]) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Approved trader settlement & payment rail maintenance
-- ---------------------------------------------------------------------------
create or replace function public.trc_update_trader_settlement(
  p_settlement jsonb,
  p_payment_methods jsonb default null
)
returns public.trc_trader_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.trc_trader_profiles;
  v_clean_settlement jsonb;
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;

  select * into v_row
  from public.trc_trader_profiles
  where user_id = v_uid
  for update;

  if not found or v_row.status <> 'approved' then
    raise exception 'approved trader profile required';
  end if;

  if p_payment_methods is not null and jsonb_typeof(p_payment_methods) <> 'array' then
    raise exception 'payment_methods must be an array';
  end if;

  v_clean_settlement := jsonb_strip_nulls(
    coalesce(v_row.settlement_json, '{}'::jsonb) ||
    jsonb_build_object(
      'bank_name', nullif(btrim(p_settlement->>'bank_name'), ''),
      'account_number', nullif(btrim(p_settlement->>'account_number'), ''),
      'account_name', nullif(btrim(p_settlement->>'account_name'), ''),
      'wallet_tag', nullif(btrim(p_settlement->>'wallet_tag'), ''),
      'tiktok_handle', nullif(btrim(p_settlement->>'tiktok_handle'), ''),
      'instructions', nullif(btrim(p_settlement->>'instructions'), ''),
      'city', coalesce(nullif(btrim(p_settlement->>'city'), ''), v_row.settlement_json->>'city')
    )
  );

  update public.trc_trader_profiles
  set settlement_json = v_clean_settlement,
      payment_methods = coalesce(p_payment_methods, payment_methods),
      updated_at = now()
  where id = v_row.id
  returning * into v_row;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values (
    'trader_settlement_updated',
    v_uid,
    'trc_trader_profiles',
    v_row.id::text,
    jsonb_build_object('has_tiktok_handle', nullif(btrim(v_clean_settlement->>'tiktok_handle'), '') is not null)
  );

  return v_row;
end;
$$;

revoke all on function public.trc_update_trader_settlement(jsonb, jsonb) from public, anon;
grant execute on function public.trc_update_trader_settlement(jsonb, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Offer upsert: expand currencies (CAD/AED) & isolate TRC rate bounds from TikTok Coin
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
  v_fiat text := upper(coalesce(nullif(trim(p_payload->>'fiat_currency'), ''), 'NGN'));
  v_row public.trc_trader_offers;
  v_existing public.trc_trader_offers;
  v_wallet numeric(24, 4);
  v_other_advertised numeric(24, 4) := 0;
  v_other_rate numeric(24, 8);
  v_spread numeric(24, 8);
  v_old_rate numeric(24, 8);
  v_available numeric := (p_payload->>'available_qty')::numeric;
  v_buy_cap numeric := (p_payload->>'buy_capacity')::numeric;
  v_min numeric := coalesce((p_payload->>'min_qty')::numeric, 1);
  v_max numeric := (p_payload->>'max_qty')::numeric;
  v_requested_status text := coalesce(nullif(trim(p_payload->>'status'), ''), 'active');
  v_status text;
  v_methods jsonb := coalesce(p_payload->'payment_methods', '[]'::jsonb);
  v_window int := coalesce((p_payload->>'payment_window_minutes')::int, 45);
  v_uid uuid := (select auth.uid());
begin
  select * into v_trader from public.trc_trader_profiles where user_id = v_uid;
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;
  if v_trader.status in ('suspended', 'frozen') then
    raise exception 'trader is not allowed to manage offers';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || v_asset, 0));

  select * into v_settings from public.trc_coin_finance_settings where id = 'trc';

  if v_requested_status not in ('draft', 'active', 'paused', 'closed') then
    raise exception 'invalid offer status for trader';
  end if;
  if v_asset not in ('trc_coin', 'tiktok_coin') then
    raise exception 'unsupported asset_unit';
  end if;
  if v_rate is null or v_rate <= 0 then
    raise exception 'rate must be positive';
  end if;
  if v_min is null or v_min <= 0 then
    raise exception 'minimum quantity must be positive';
  end if;
  if v_max is not null and v_max < v_min then
    raise exception 'maximum quantity must be >= minimum';
  end if;
  if jsonb_typeof(v_methods) <> 'array' then
    raise exception 'payment_methods must be an array';
  end if;
  if v_requested_status = 'active' and jsonb_array_length(v_methods) = 0 then
    raise exception 'select at least one payment method for an active offer';
  end if;
  if v_window is null or v_window < 5 or v_window > 24 * 60 then
    raise exception 'payment window must be between 5 and 1440 minutes';
  end if;
  if v_fiat not in ('NGN', 'USD', 'GBP', 'EUR', 'CAD', 'AED') then
    raise exception 'unsupported fiat currency';
  end if;

  if v_side = 'buy' then
    if v_asset = 'trc_coin' then
      if v_settings.min_trader_buy_rate is not null and v_rate < v_settings.min_trader_buy_rate then
        raise exception 'buy rate below platform minimum';
      end if;
      if v_settings.max_trader_buy_rate is not null and v_rate > v_settings.max_trader_buy_rate then
        raise exception 'buy rate above platform maximum';
      end if;
    end if;
  elsif v_side = 'sell' then
    if v_asset = 'trc_coin' then
      if v_settings.min_trader_sell_rate is not null and v_rate < v_settings.min_trader_sell_rate then
        raise exception 'sell rate below platform minimum';
      end if;
      if v_settings.max_trader_sell_rate is not null and v_rate > v_settings.max_trader_sell_rate then
        raise exception 'sell rate above platform maximum';
      end if;
    end if;
  else
    raise exception 'invalid side';
  end if;

  if v_asset = 'tiktok_coin'
     and coalesce(p_payload->>'tiktok_inventory_status', '') not in ('trader_reported', 'manually_verified') then
    raise exception 'TikTok inventory must be labeled trader_reported or manually_verified';
  end if;

  select * into v_existing
  from public.trc_trader_offers
  where trader_profile_id = v_trader.id
    and side = v_side
    and asset_unit = v_asset
    and fiat_currency = v_fiat
  for update;

  if found then
    v_old_rate := v_existing.rate_ngn;
    if v_existing.status = 'admin_paused' then
      raise exception 'offer is admin_paused; only an administrator can resume it';
    end if;
    if v_existing.admin_closed or v_existing.status = 'closed' then
      if v_requested_status <> 'closed' then
        raise exception 'administrator-closed offer cannot be reopened by trader';
      end if;
      v_status := 'closed';
    else
      if v_old_rate is distinct from v_rate
         and v_existing.last_rate_change_at is not null
         and now() < v_existing.last_rate_change_at
             + make_interval(secs => v_settings.rate_change_cooldown_seconds) then
        raise exception 'rate change cooldown active (% seconds)', v_settings.rate_change_cooldown_seconds;
      end if;
      v_status := v_requested_status;
    end if;
  else
    v_old_rate := null;
    v_status := v_requested_status;
  end if;

  select rate_ngn into v_other_rate
  from public.trc_trader_offers
  where trader_profile_id = v_trader.id
    and asset_unit = v_asset
    and fiat_currency = v_fiat
    and side = case when v_side = 'sell' then 'buy' else 'sell' end
    and status = 'active'
  order by id
  limit 1
  for update;

  if v_other_rate is not null then
    if v_side = 'sell' then
      v_spread := v_rate - v_other_rate;
    else
      v_spread := v_other_rate - v_rate;
    end if;
    if v_spread < 0 then
      raise exception 'inverted market: sell rate must be >= buy rate';
    end if;
    if v_asset = 'trc_coin' and v_settings.max_spread is not null and v_spread > v_settings.max_spread then
      raise exception 'sell−buy spread exceeds platform maximum';
    end if;
  end if;

  if v_side = 'sell' and v_asset = 'trc_coin' and v_status = 'active' then
    perform public.trc_coin_ensure_user_accounts(v_uid, true);
    select coalesce(p.balance, 0) into v_wallet
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || v_uid::text || ':trc_coin';

    select coalesce(sum(available_qty), 0) into v_other_advertised
    from public.trc_trader_offers
    where trader_user_id = v_uid
      and side = 'sell'
      and asset_unit = 'trc_coin'
      and status = 'active'
      and (not found or id is distinct from v_existing.id);

    if coalesce(v_available, 0) + coalesce(v_other_advertised, 0) > coalesce(v_wallet, 0) then
      raise exception 'total advertised sell inventory across currencies exceeds trader wallet';
    end if;
  end if;

  if v_side = 'sell' and v_asset = 'tiktok_coin' and v_status = 'active' and coalesce(v_available, 0) <= 0 then
    raise exception 'available TikTok Coin quantity must be positive';
  end if;

  if v_side = 'buy' and v_buy_cap is not null and v_buy_cap < 0 then
    raise exception 'buy capacity cannot be negative';
  end if;

  insert into public.trc_trader_offers (
    trader_profile_id, trader_user_id, side, asset_unit, tiktok_inventory_status,
    rate_ngn, available_qty, buy_capacity, min_qty, max_qty, payment_methods,
    payment_window_minutes, terms_text, status, last_rate_change_at, fiat_currency, admin_closed
  ) values (
    v_trader.id, v_uid, v_side, v_asset, p_payload->>'tiktok_inventory_status',
    v_rate, v_available, v_buy_cap,
    v_min, v_max,
    v_methods,
    v_window,
    p_payload->>'terms_text',
    v_status,
    now(),
    v_fiat,
    false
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
      when public.trc_trader_offers.admin_closed or public.trc_trader_offers.status = 'closed'
        then 'closed'
      else excluded.status
    end,
    admin_closed = public.trc_trader_offers.admin_closed
      or public.trc_trader_offers.status = 'closed',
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
    values (v_row.id, v_old_rate, v_rate, v_uid);
  end if;

  return v_row;
end;
$$;

revoke all on function public.trc_trader_upsert_offer(jsonb) from public, anon;
grant execute on function public.trc_trader_upsert_offer(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Create P2P order: supports BOTH TRC Coin (ledger escrow) AND TikTok Coin (Bilateral Escrow)
-- Keeps 5-argument call compatibility via trailing DEFAULT jsonb.
-- ---------------------------------------------------------------------------
drop function if exists public.trc_p2p_create_order(uuid, numeric, numeric, text, text);

create or replace function public.trc_p2p_create_order(
  p_offer_id uuid,
  p_coin_qty numeric,
  p_expected_rate numeric,
  p_idempotency_key text,
  p_payment_method text default null,
  p_trade_details jsonb default '{}'::jsonb
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_offer public.trc_trader_offers;
  v_trader public.trc_trader_profiles;
  v_trader_profile_row public.profiles;
  v_customer_profile_row public.profiles;
  v_direction text;
  v_escrow_owner uuid;
  v_accounts jsonb;
  v_escrow_code text;
  v_wallet_code text;
  v_result jsonb;
  v_lock_txn_id uuid := null;
  v_row public.trc_p2p_orders;
  v_fiat numeric(24, 2);
  v_method text := nullif(trim(p_payment_method), '');
  v_key text := nullif(trim(p_idempotency_key), '');
  v_details jsonb := coalesce(p_trade_details, '{}'::jsonb);
  v_recipient_handle text;
  v_sender_handle text;
  v_trader_tiktok text;
  v_trader_settlement jsonb;
  v_customer_settlement jsonb;
  v_asset_label text;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency key required'; end if;

  select * into v_row from public.trc_p2p_orders where idempotency_key = v_key for update;
  if found then
    if v_row.customer_user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_row;
  end if;

  select * into v_offer from public.trc_trader_offers where id = p_offer_id for update;
  if not found or v_offer.status <> 'active' then raise exception 'offer unavailable'; end if;
  if v_offer.asset_unit not in ('trc_coin', 'tiktok_coin') then
    raise exception 'unsupported marketplace asset';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_offer.trader_user_id::text || ':' || v_offer.asset_unit, 0));

  if abs(v_offer.rate_ngn - p_expected_rate) > 0.0001 then
    raise exception 'rate changed; refresh and confirm again';
  end if;

  select * into v_trader from public.trc_trader_profiles where id = v_offer.trader_profile_id;
  if v_trader.status <> 'approved' then raise exception 'trader not approved'; end if;
  if v_offer.trader_user_id = v_uid then raise exception 'cannot trade with yourself'; end if;

  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'quantity must be positive';
  end if;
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

  select * into v_trader_profile_row from public.profiles where id = v_offer.trader_user_id;
  select * into v_customer_profile_row from public.profiles where id = v_uid;

  v_direction := case when v_offer.side = 'sell' then 'user_buys' else 'user_sells' end;
  v_escrow_owner := case when v_direction = 'user_buys' then v_offer.trader_user_id else v_uid end;
  v_fiat := round(p_coin_qty * v_offer.rate_ngn, 2);

  v_trader_tiktok := coalesce(
    nullif(trim(v_trader.settlement_json->>'tiktok_handle'), ''),
    nullif(trim(v_trader.contact_json->>'tiktok_handle'), ''),
    nullif(trim(v_trader_profile_row.tiktok_handle), '')
  );

  v_recipient_handle := coalesce(
    nullif(trim(v_details->>'recipient_tiktok_handle'), ''),
    nullif(trim(v_details->>'tiktok_handle'), ''),
    nullif(trim(v_customer_profile_row.tiktok_handle), '')
  );
  v_sender_handle := coalesce(
    nullif(trim(v_details->>'sender_tiktok_handle'), ''),
    nullif(trim(v_details->>'tiktok_handle'), ''),
    nullif(trim(v_customer_profile_row.tiktok_handle), '')
  );

  if v_offer.asset_unit = 'trc_coin' then
    if v_direction = 'user_buys' then
      if coalesce(v_offer.available_qty, 0) < p_coin_qty then
        raise exception 'insufficient offer inventory';
      end if;
      v_accounts := public.trc_coin_ensure_user_accounts(v_offer.trader_user_id, true);
      v_wallet_code := v_accounts->>'wallet_code';
      v_escrow_code := v_accounts->>'escrow_code';
    else
      if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
        raise exception 'insufficient trader buy capacity';
      end if;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      v_accounts := public.trc_coin_ensure_user_accounts(v_uid, false);
      v_wallet_code := 'user:' || v_uid::text || ':trc_coin:withdrawable_prize';
      v_escrow_code := v_accounts->>'escrow_code';
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', v_key || ':lock',
      'reference', 'P2P-LOCK-' || substr(v_key, 1, 20),
      'reason', 'p2p_escrow_lock',
      'source_tag', 'coin_trader_escrow_lock',
      'actor_user_id', v_uid,
      'counterparty_user_id', v_offer.trader_user_id,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_wallet_code, 'amount', -p_coin_qty),
        jsonb_build_object('account_code', v_escrow_code, 'amount', p_coin_qty)
      )
    ));
    v_lock_txn_id := (v_result->>'transaction_id')::uuid;
  else
    -- TikTok Coin P2P order: reserves offer inventory/buy capacity and tracks bilateral escrow without TRC ledger minting.
    if v_direction = 'user_buys' then
      if coalesce(v_offer.available_qty, 0) < p_coin_qty then
        raise exception 'insufficient offer inventory';
      end if;
      if v_recipient_handle is null then
        raise exception 'recipient TikTok @handle is required for TikTok Coin purchases';
      end if;
    else
      if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
        raise exception 'insufficient trader buy capacity';
      end if;
      if v_sender_handle is null then
        raise exception 'your TikTok @handle is required when selling TikTok Coins';
      end if;
    end if;
    v_escrow_code := 'external:tiktok_coin:p2p';
  end if;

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

  v_trader_settlement := jsonb_strip_nulls(jsonb_build_object(
    'bank_name', v_trader.settlement_json->>'bank_name',
    'account_number', v_trader.settlement_json->>'account_number',
    'account_name', v_trader.settlement_json->>'account_name',
    'wallet_tag', v_trader.settlement_json->>'wallet_tag',
    'tiktok_handle', v_trader_tiktok,
    'instructions', v_trader.settlement_json->>'instructions'
  ));

  v_customer_settlement := jsonb_strip_nulls(jsonb_build_object(
    'recipient_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_buys' then v_recipient_handle else null end,
    'sender_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_sells' then v_sender_handle else null end,
    'bank_name', nullif(trim(v_details->>'bank_name'), ''),
    'account_number', nullif(trim(v_details->>'account_number'), ''),
    'account_name', nullif(trim(v_details->>'account_name'), ''),
    'wallet_tag', nullif(trim(v_details->>'wallet_tag'), ''),
    'note', nullif(trim(v_details->>'note'), '')
  ));

  begin
    insert into public.trc_p2p_orders (
      offer_id, direction, trader_user_id, customer_user_id, asset_unit, coin_qty,
      quoted_rate_ngn, fiat_total, fiat_currency, payment_method, status, escrow_owner_user_id,
      escrow_account_code, payment_window_expires_at, terms_snapshot, delivery_details,
      lock_txn_id, idempotency_key, capacity_restored
    ) values (
      p_offer_id, v_direction, v_offer.trader_user_id, v_uid, v_offer.asset_unit, p_coin_qty,
      v_offer.rate_ngn, v_fiat, v_offer.fiat_currency, v_method, 'payment_pending', v_escrow_owner,
      v_escrow_code, now() + make_interval(mins => v_offer.payment_window_minutes),
      jsonb_build_object(
        'terms', v_offer.terms_text,
        'rate', v_offer.rate_ngn,
        'asset_unit', v_offer.asset_unit,
        'fiat_currency', v_offer.fiat_currency,
        'trader_settlement', v_trader_settlement,
        'customer_settlement', v_customer_settlement
      ),
      jsonb_build_object(
        'asset_unit', v_offer.asset_unit,
        'trader_settlement', v_trader_settlement,
        'customer_settlement', v_customer_settlement
      ),
      v_lock_txn_id, v_key, false
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.trc_p2p_orders where idempotency_key = v_key;
    if v_row.customer_user_id is distinct from v_uid
       or v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
  end;

  v_asset_label := case when v_offer.asset_unit = 'tiktok_coin' then 'TikTok Coins' else 'TRC Coins' end;
  perform private.trc_p2p_notify_party(
    v_offer.trader_user_id,
    v_uid,
    'New P2P ' || v_asset_label || ' order',
    case
      when v_direction = 'user_buys'
        then 'A member ordered ' || trim(to_char(p_coin_qty, 'FM9999999990.##')) || ' ' || v_asset_label || ' (' || v_offer.fiat_currency || ' ' || trim(to_char(v_fiat, 'FM9999999990.00')) || ').'
      else 'A member is selling ' || trim(to_char(p_coin_qty, 'FM9999999990.##')) || ' ' || v_asset_label || ' (' || v_offer.fiat_currency || ' ' || trim(to_char(v_fiat, 'FM9999999990.00')) || ').'
    end,
    v_row.id,
    '/trader/orders',
    'p2p-created:' || v_row.id::text
  );

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text, jsonb) from public, anon;
grant execute on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text, jsonb)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Submit fiat payment proof (both TRC Coin and TikTok Coin sequences)
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_submit_proof(p_order_id uuid, p_proof jsonb)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_sender uuid;
  v_receiver uuid;
  v_proof jsonb := coalesce(p_proof, '{}'::jsonb);
  v_merged_proof jsonb;
begin
  if v_uid is null then raise exception 'sign in required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  v_sender := case when v_order.direction = 'user_buys' then v_order.customer_user_id else v_order.trader_user_id end;
  v_receiver := case when v_order.direction = 'user_buys' then v_order.trader_user_id else v_order.customer_user_id end;
  if v_uid <> v_sender then raise exception 'only the fiat sender may submit proof'; end if;

  if v_order.asset_unit = 'trc_coin' then
    if v_order.status <> 'payment_pending' then
      raise exception 'invalid status for proof submission';
    end if;
  elsif v_order.asset_unit = 'tiktok_coin' then
    if v_order.direction = 'user_buys' and v_order.status <> 'payment_pending' then
      raise exception 'fiat proof is only allowed while order is payment_pending';
    elsif v_order.direction = 'user_sells' and v_order.status <> 'asset_transferred' then
      raise exception 'seller must submit TikTok Coin transfer proof before trader submits fiat proof';
    end if;
  else
    raise exception 'unsupported order asset';
  end if;

  v_merged_proof := coalesce(v_order.proof_json, '{}'::jsonb)
    || v_proof
    || jsonb_build_object('fiat_payment', v_proof);

  update public.trc_p2p_orders
  set status = 'proof_submitted',
      proof_json = v_merged_proof,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  perform private.trc_p2p_notify_party(
    v_receiver,
    v_uid,
    'Fiat payment proof submitted',
    'Counterparty submitted fiat payment proof. Review and proceed on your orders desk.',
    v_order.id,
    case when v_receiver = v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
    'p2p-proof:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_submit_proof(uuid, jsonb) from public, anon;
grant execute on function public.trc_p2p_submit_proof(uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- NEW RPC: Submit off-platform TikTok Coin delivery proof
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_submit_asset_transfer(
  p_order_id uuid,
  p_transfer_proof jsonb default '{}'::jsonb
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_proof jsonb := coalesce(p_transfer_proof, '{}'::jsonb);
  v_note text := nullif(btrim(coalesce(v_proof->>'note', v_proof->>'reference', '')), '');
  v_recipient uuid;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_note is null and nullif(btrim(coalesce(v_proof->>'evidence_path', '')), '') is null then
    raise exception 'transfer reference, note, or screenshot proof is required';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.asset_unit <> 'tiktok_coin' then
    raise exception 'coin transfer step only applies to TikTok Coin orders';
  end if;

  if v_order.direction = 'user_buys' then
    if v_uid <> v_order.trader_user_id then
      raise exception 'only the trader may mark TikTok Coins sent on a buy order';
    end if;
    if v_order.status <> 'proof_submitted' then
      raise exception 'wait for buyer fiat proof before marking TikTok Coins sent';
    end if;
    v_recipient := v_order.customer_user_id;
  else
    if v_uid <> v_order.customer_user_id then
      raise exception 'only the seller may submit TikTok Coin transfer proof on a sell order';
    end if;
    if v_order.status <> 'payment_pending' then
      raise exception 'TikTok Coin transfer proof is only allowed while payment_pending';
    end if;
    v_recipient := v_order.trader_user_id;
  end if;

  update public.trc_p2p_orders
  set status = 'asset_transferred',
      proof_json = coalesce(v_order.proof_json, '{}'::jsonb)
        || jsonb_build_object(
          'coin_transfer',
          v_proof || jsonb_build_object('submitted_at', coalesce(v_proof->>'submitted_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
        ),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values (
    'p2p_tiktok_transfer_submitted',
    v_uid,
    'trc_p2p_orders',
    p_order_id::text,
    jsonb_build_object('direction', v_order.direction)
  );

  perform private.trc_p2p_notify_party(
    v_recipient,
    v_uid,
    'TikTok Coins transfer marked sent',
    case
      when v_order.direction = 'user_buys'
        then 'The trader marked your TikTok Coins as delivered. Check TikTok and confirm receipt to complete the order.'
      else 'The seller marked TikTok Coins sent to your handle. Verify receipt and send fiat payment.'
    end,
    v_order.id,
    case when v_recipient = v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
    'p2p-asset-sent:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_submit_asset_transfer(uuid, jsonb) from public, anon;
grant execute on function public.trc_p2p_submit_asset_transfer(uuid, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Confirm release / complete trade (TRC Coin ledger release + TikTok Coin completion)
-- Also maintains completed_orders, completion_percent, and avg_completion_minutes
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_confirm_release(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_receiver uuid;
  v_dest_code text;
  v_accounts jsonb;
  v_result jsonb;
  v_release_txn_id uuid := null;
  v_total_done numeric;
  v_total_terminal numeric;
  v_avg_mins numeric(10, 2);
  v_other_party uuid;
begin
  if v_uid is null then raise exception 'sign in required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status = 'released' then return v_order; end if;

  if v_order.asset_unit = 'trc_coin' then
    if v_order.status <> 'proof_submitted' then
      raise exception 'proof required before release';
    end if;

    v_receiver := case when v_order.direction = 'user_buys' then v_order.customer_user_id else v_order.trader_user_id end;
    if v_uid <> (case when v_order.direction = 'user_buys' then v_order.trader_user_id else v_order.customer_user_id end) then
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
      'actor_user_id', v_uid,
      'counterparty_user_id', v_receiver,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
        jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
      )
    ));
    v_release_txn_id := (v_result->>'transaction_id')::uuid;
  elsif v_order.asset_unit = 'tiktok_coin' then
    if v_order.direction = 'user_buys' then
      if v_uid <> v_order.customer_user_id then
        raise exception 'only the buyer may confirm TikTok Coins received';
      end if;
      if v_order.status <> 'asset_transferred' then
        raise exception 'trader must mark TikTok Coins sent before buyer confirms completion';
      end if;
    else
      if v_uid <> v_order.customer_user_id then
        raise exception 'only the seller may confirm fiat payment received';
      end if;
      if v_order.status <> 'proof_submitted' then
        raise exception 'fiat proof required before seller confirms completion';
      end if;
    end if;
  else
    raise exception 'unsupported order asset';
  end if;

  update public.trc_p2p_orders
  set status = 'released',
      release_txn_id = coalesce(v_release_txn_id, release_txn_id),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  select
    count(*) filter (where status in ('released', 'admin_released')),
    count(*) filter (where status in ('released', 'admin_released', 'cancelled', 'expired', 'admin_refunded')),
    round(avg(extract(epoch from (updated_at - created_at)) / 60.0) filter (where status in ('released', 'admin_released'))::numeric, 2)
  into v_total_done, v_total_terminal, v_avg_mins
  from public.trc_p2p_orders
  where offer_id = v_order.offer_id;

  update public.trc_trader_offers
  set completed_orders = coalesce(v_total_done::int, completed_orders + 1),
      completion_percent = case
        when coalesce(v_total_terminal, 0) > 0
          then round((v_total_done * 100.0 / v_total_terminal)::numeric, 2)
        else 100
      end,
      avg_completion_minutes = coalesce(v_avg_mins, avg_completion_minutes),
      updated_at = now()
  where id = v_order.offer_id;

  v_other_party := case when v_uid = v_order.trader_user_id then v_order.customer_user_id else v_order.trader_user_id end;
  perform private.trc_p2p_notify_party(
    v_other_party,
    v_uid,
    'Order completed and released',
    'Coins have been released and the marketplace trade is now complete. You can rate your counterparty.',
    v_order.id,
    case when v_other_party = v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
    'p2p-released:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_confirm_release(uuid) from public, anon;
grant execute on function public.trc_p2p_confirm_release(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- NEW RPC: Cancel unpaid created/payment_pending order safely & return escrow
-- ---------------------------------------------------------------------------
create or replace function public.trc_p2p_cancel_order(
  p_order_id uuid,
  p_reason text default null
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_accounts jsonb;
  v_dest_code text;
  v_result jsonb;
  v_release_txn_id uuid := null;
  v_other_party uuid;
  v_total_done numeric;
  v_total_terminal numeric;
begin
  if v_uid is null then raise exception 'sign in required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status = 'cancelled' then
    return private.trc_p2p_restore_capacity_once(v_order);
  end if;
  if v_order.status not in ('created', 'payment_pending') then
    raise exception 'only unpaid payment_pending orders can be cancelled';
  end if;

  if v_uid = v_order.customer_user_id then
    null;
  elsif v_uid = v_order.trader_user_id then
    if v_order.payment_window_expires_at is null or now() < v_order.payment_window_expires_at then
      raise exception 'trader can only cancel after the payment window expires';
    end if;
  else
    raise exception 'only order participants may cancel';
  end if;

  if v_order.asset_unit = 'trc_coin' and v_order.lock_txn_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_order.trader_user_id::text || ':trc_coin', 0));
    if v_order.escrow_owner_user_id = v_order.trader_user_id then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
      v_dest_code := v_accounts->>'wallet_code';
    else
      perform public.trc_coin_ensure_member_classifications(v_order.customer_user_id);
      v_dest_code := 'user:' || v_order.customer_user_id::text || ':trc_coin:withdrawable_prize';
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', v_order.idempotency_key || ':cancel',
      'reference', 'P2P-CXL-' || substr(v_order.idempotency_key, 1, 20),
      'reason', 'p2p_escrow_cancel',
      'source_tag', 'coin_trader_escrow_cancel',
      'actor_user_id', v_uid,
      'counterparty_user_id', v_order.escrow_owner_user_id,
      'metadata', jsonb_build_object('reason', coalesce(nullif(btrim(p_reason), ''), 'cancelled_by_party')),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
        jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
      )
    ));
    v_release_txn_id := (v_result->>'transaction_id')::uuid;
  end if;

  update public.trc_p2p_orders
  set status = 'cancelled',
      release_txn_id = coalesce(v_release_txn_id, release_txn_id),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  v_order := private.trc_p2p_restore_capacity_once(v_order);

  select
    count(*) filter (where status in ('released', 'admin_released')),
    count(*) filter (where status in ('released', 'admin_released', 'cancelled', 'expired', 'admin_refunded'))
  into v_total_done, v_total_terminal
  from public.trc_p2p_orders
  where offer_id = v_order.offer_id;

  update public.trc_trader_offers
  set completion_percent = case
        when coalesce(v_total_terminal, 0) > 0
          then round((v_total_done * 100.0 / v_total_terminal)::numeric, 2)
        else 100
      end,
      updated_at = now()
  where id = v_order.offer_id;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values (
    'p2p_order_cancelled',
    v_uid,
    'trc_p2p_orders',
    p_order_id::text,
    jsonb_build_object('reason', coalesce(nullif(btrim(p_reason), ''), 'cancelled'))
  );

  v_other_party := case when v_uid = v_order.trader_user_id then v_order.customer_user_id else v_order.trader_user_id end;
  perform private.trc_p2p_notify_party(
    v_other_party,
    v_uid,
    'Marketplace order cancelled',
    'An unpaid order was cancelled and offer capacity was restored.',
    v_order.id,
    case when v_other_party = v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
    'p2p-cancelled:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_cancel_order(uuid, text) from public, anon;
grant execute on function public.trc_p2p_cancel_order(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Update dispute, expiry, admin resolution, and rating functions
-- ---------------------------------------------------------------------------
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
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_row public.trc_p2p_disputes;
  v_other uuid;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'dispute reason required';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_uid not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only trade parties may dispute';
  end if;
  if v_order.status not in ('payment_pending', 'proof_submitted', 'asset_transferred', 'disputed') then
    raise exception 'order cannot be disputed from status %', v_order.status;
  end if;

  update public.trc_p2p_orders
  set status = 'disputed', updated_at = now()
  where id = p_order_id;

  insert into public.trc_p2p_disputes(order_id, opened_by, reason, evidence_json, status)
  values (p_order_id, v_uid, p_reason, coalesce(p_evidence, '{}'::jsonb), 'open')
  returning * into v_row;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('p2p_dispute_opened', v_uid, 'trc_p2p_orders', p_order_id::text,
    jsonb_build_object('reason', p_reason));

  v_other := case when v_uid = v_order.trader_user_id then v_order.customer_user_id else v_order.trader_user_id end;
  perform private.trc_p2p_notify_party(
    v_other,
    v_uid,
    'Dispute opened on P2P order',
    'A counterparty opened a dispute: ' || left(trim(p_reason), 120),
    v_order.id,
    case when v_other = v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
    'p2p-dispute:' || v_row.id::text
  );

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_open_dispute(uuid, text, jsonb) from public, anon;
grant execute on function public.trc_p2p_open_dispute(uuid, text, jsonb) to authenticated, service_role;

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
  v_release_txn_id uuid := null;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'expire requires owner or service role';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  if v_order.status = 'expired' then
    return private.trc_p2p_restore_capacity_once(v_order);
  end if;

  if v_order.status in ('proof_submitted', 'asset_transferred', 'disputed') then
    raise exception 'orders with payment/transfer proof or disputes cannot auto-expire';
  end if;

  if v_order.status not in ('created', 'payment_pending') then
    raise exception 'order status % cannot expire', v_order.status;
  end if;

  if v_order.payment_window_expires_at is not null
     and now() < v_order.payment_window_expires_at then
    raise exception 'payment window still open';
  end if;

  if v_order.asset_unit = 'trc_coin' and v_order.lock_txn_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_order.trader_user_id::text || ':trc_coin', 0));

    if v_order.escrow_owner_user_id = v_order.trader_user_id then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
      v_dest_code := v_accounts->>'wallet_code';
    else
      perform public.trc_coin_ensure_member_classifications(v_order.customer_user_id);
      v_dest_code := 'user:' || v_order.customer_user_id::text || ':trc_coin:withdrawable_prize';
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', v_order.idempotency_key || ':expire',
      'reference', 'P2P-EXP-' || substr(v_order.idempotency_key, 1, 20),
      'reason', 'p2p_escrow_expire',
      'source_tag', 'coin_trader_escrow_expire',
      'actor_user_id', (select auth.uid()),
      'counterparty_user_id', v_order.escrow_owner_user_id,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
        jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
      )
    ));
    v_release_txn_id := (v_result->>'transaction_id')::uuid;
  end if;

  update public.trc_p2p_orders
  set status = 'expired',
      release_txn_id = coalesce(v_release_txn_id, release_txn_id),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return private.trc_p2p_restore_capacity_once(v_order);
end;
$$;

revoke all on function public.trc_p2p_expire_order(uuid) from public, anon;
grant execute on function public.trc_p2p_expire_order(uuid) to authenticated, service_role;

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
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_dest_code text;
  v_accounts jsonb;
  v_result jsonb;
  v_release_txn_id uuid := null;
  v_status text;
begin
  if not private.is_platform_owner() then
    raise exception 'admin resolution restricted';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'resolution reason required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status in ('released', 'admin_released', 'admin_refunded', 'cancelled', 'expired') then
    return v_order;
  end if;

  if p_action = 'release' then
    v_status := 'admin_released';
  elsif p_action = 'refund' then
    v_status := 'admin_refunded';
  else
    raise exception 'action must be release or refund';
  end if;

  if v_order.asset_unit = 'trc_coin' and v_order.lock_txn_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_order.trader_user_id::text || ':trc_coin', 0));

    if p_action = 'release' then
      if v_order.direction = 'user_buys' then
        v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
      else
        v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
      end if;
      v_dest_code := v_accounts->>'wallet_code';
    else
      if v_order.escrow_owner_user_id = v_order.trader_user_id then
        v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
        v_dest_code := v_accounts->>'wallet_code';
      else
        perform public.trc_coin_ensure_member_classifications(v_order.customer_user_id);
        v_dest_code := 'user:' || v_order.customer_user_id::text || ':trc_coin:withdrawable_prize';
      end if;
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', v_order.idempotency_key || ':admin:' || p_action,
      'reference', 'P2P-ADM-' || substr(v_order.idempotency_key, 1, 18),
      'reason', 'trade_settlement',
      'source_tag', 'coin_trader_admin_resolution',
      'actor_user_id', v_uid,
      'metadata', jsonb_build_object('reason', p_reason, 'action', p_action),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
        jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
      )
    ));
    v_release_txn_id := (v_result->>'transaction_id')::uuid;
  end if;

  update public.trc_p2p_orders
  set status = v_status,
      release_txn_id = coalesce(v_release_txn_id, release_txn_id),
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  if p_action = 'refund' then
    v_order := private.trc_p2p_restore_capacity_once(v_order);
  end if;

  update public.trc_p2p_disputes
  set status = 'resolved',
      resolution = p_reason,
      resolver_id = v_uid,
      resolution_txn_id = coalesce(v_release_txn_id, resolution_txn_id),
      resolved_at = now()
  where order_id = p_order_id and status <> 'resolved';

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('p2p_admin_resolve', v_uid, 'trc_p2p_orders', p_order_id::text,
    jsonb_build_object('action', p_action, 'reason', p_reason, 'asset_unit', v_order.asset_unit, 'capacity_restored', v_order.capacity_restored));

  perform private.trc_p2p_notify_party(
    v_order.customer_user_id,
    v_uid,
    'Dispute resolved by admin',
    'Order resolved (' || v_status || '): ' || left(trim(p_reason), 120),
    v_order.id,
    '/marketplace/orders',
    'p2p-admin-cust:' || v_order.id::text
  );
  perform private.trc_p2p_notify_party(
    v_order.trader_user_id,
    v_uid,
    'Dispute resolved by admin',
    'Order resolved (' || v_status || '): ' || left(trim(p_reason), 120),
    v_order.id,
    '/trader/orders',
    'p2p-admin-trad:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_admin_resolve(uuid, text, text) from public, anon;
grant execute on function public.trc_p2p_admin_resolve(uuid, text, text) to authenticated, service_role;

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
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_ratee uuid;
  v_row public.trc_p2p_ratings;
  v_avg numeric(3, 2);
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_score is null or p_score < 1 or p_score > 5 then
    raise exception 'score must be 1..5';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status not in ('released', 'admin_released') then
    raise exception 'only completed trades can be rated';
  end if;
  if v_uid not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only trade participants may rate';
  end if;

  v_ratee := case
    when v_uid = v_order.customer_user_id then v_order.trader_user_id
    else v_order.customer_user_id
  end;
  if v_ratee = v_uid then
    raise exception 'cannot rate yourself';
  end if;

  insert into public.trc_p2p_ratings (order_id, rater_user_id, ratee_user_id, score, comment)
  values (p_order_id, v_uid, v_ratee, p_score, nullif(btrim(p_comment), ''))
  on conflict (order_id, rater_user_id) do nothing
  returning * into v_row;

  if not found then
    select * into v_row from public.trc_p2p_ratings
    where order_id = p_order_id and rater_user_id = v_uid;
  end if;

  if v_ratee = v_order.trader_user_id then
    select round(avg(score)::numeric, 2)
    into v_avg
    from public.trc_p2p_ratings
    where ratee_user_id = v_order.trader_user_id;

    update public.trc_trader_offers
    set rating_avg = v_avg,
        updated_at = now()
    where trader_user_id = v_order.trader_user_id;
  end if;

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_rate_counterparty(uuid, integer, text) from public, anon;
grant execute on function public.trc_p2p_rate_counterparty(uuid, integer, text) to authenticated, service_role;
