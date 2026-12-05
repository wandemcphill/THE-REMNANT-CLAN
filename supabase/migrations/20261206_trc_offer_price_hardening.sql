-- Phase 8 P1: offer rate cooldown, spread, inventory reservations, real audit old_rate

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
  v_spendable numeric(24, 4);
  v_other_rate numeric(24, 8);
  v_spread numeric(24, 8);
  v_old_rate numeric(24, 8);
  v_available numeric := (p_payload->>'available_qty')::numeric;
  v_buy_cap numeric := (p_payload->>'buy_capacity')::numeric;
  v_status text := coalesce(p_payload->>'status', 'active');
begin
  select * into v_trader from public.trc_trader_profiles where user_id = auth.uid();
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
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

  select * into v_existing
  from public.trc_trader_offers
  where trader_profile_id = v_trader.id
    and side = v_side
    and asset_unit = v_asset
    and fiat_currency = coalesce(p_payload->>'fiat_currency', 'NGN')
  for update;

  if found then
    v_old_rate := v_existing.rate_ngn;
    if v_old_rate is distinct from v_rate
       and v_existing.last_rate_change_at is not null
       and now() < v_existing.last_rate_change_at
           + make_interval(secs => v_settings.rate_change_cooldown_seconds) then
      raise exception 'rate change cooldown active (% seconds)', v_settings.rate_change_cooldown_seconds;
    end if;
  else
    v_old_rate := null;
  end if;

  -- Max spread: sell_rate - buy_rate for same asset
  if v_settings.max_spread is not null then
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
      if v_spread > v_settings.max_spread then
        raise exception 'sell−buy spread exceeds platform maximum';
      end if;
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

    v_spendable := coalesce(v_wallet, 0) - coalesce(v_escrow, 0) - coalesce(v_open_reserved, 0);
    if coalesce(v_available, 0) > v_spendable then
      raise exception 'cannot advertise more than spendable inventory (wallet − escrow − open orders)';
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
    status = excluded.status,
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
