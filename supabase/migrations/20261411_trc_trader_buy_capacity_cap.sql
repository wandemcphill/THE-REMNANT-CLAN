-- Enforce a hard 3,000,000 TRC maximum on trader TRC Coin BUY offers.
-- The RPC returns a clear validation error; the CHECK constraint also protects direct writes.

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.trc_trader_offers'::regclass
      and conname = 'trc_trader_offers_trc_buy_capacity_max_chk'
  ) then
    alter table public.trc_trader_offers
      add constraint trc_trader_offers_trc_buy_capacity_max_chk
      check (
        side <> 'buy'
        or asset_unit <> 'trc_coin'
        or buy_capacity is null
        or buy_capacity <= 3000000
      );
  end if;
end
$$;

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

  if v_side = 'buy'
     and v_asset = 'trc_coin'
     and v_buy_cap is not null
     and v_buy_cap > 3000000 then
    raise exception 'TRC Coin BUY capacity cannot exceed 3,000,000 TRC';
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
