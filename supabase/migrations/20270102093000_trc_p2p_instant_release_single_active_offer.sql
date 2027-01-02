-- TRC P2P: release TRC Coin immediately after trader confirmation and
-- allow only one active BUY and one active SELL offer per trader/coin type.
-- Different coin types remain independently marketable; a trader may still have
-- one active TRC BUY + SELL and one active TikTok BUY + SELL.

-- Remove the five-minute hold from the idempotent release primitive. Disputes
-- opened before trader confirmation continue to hold escrow and block release.
do $patch_release_helper$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'private.trc_p2p_release_confirmed_order(uuid)'::regprocedure
  ) into v_definition;

  if position(
    'or v_order.trader_transfer_confirmed_at > now() - interval ''5 minutes''' in v_definition
  ) = 0 then
    raise exception 'Expected five-minute escrow gate was not found; refusing to patch release helper';
  end if;

  v_definition := replace(
    v_definition,
    'or v_order.trader_transfer_confirmed_at > now() - interval ''5 minutes''',
    ''
  );
  v_definition := replace(
    v_definition,
    '''dispute_window_minutes'', 5',
    '''dispute_window_minutes'', 0'
  );
  v_definition := replace(
    v_definition,
    '''The five-minute dispute window closed without a dispute. ''',
    '''Trader confirmation completed. '''
  );
  -- Replace the whole notification sentence prefix in both party messages.
  -- The earlier exact literal replacements are retained as a compatibility guard
  -- for migration-source formatting; this phrase replacement is format-independent.
  v_definition := replace(
    v_definition,
    'The five-minute dispute window closed without a dispute.',
    'Trader confirmation completed.'
  );

  if position('> now() - interval ''5 minutes''' in v_definition) > 0 then
    raise exception 'Five-minute release gate remains in the release helper';
  end if;

  execute v_definition;
end;
$patch_release_helper$;

-- A trader confirmation is now the atomic release point. The release helper
-- posts the ledger transfer with the existing order-scoped idempotency key,
-- updates offer completion statistics, and notifies both parties.
create or replace function public.trc_p2p_confirm_payment(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;

  select * into v_order
  from public.trc_p2p_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order not found';
  end if;

  if v_order.asset_unit <> 'trc_coin' then
    raise exception 'Use the existing TikTok Coin delivery confirmation for TikTok Coin orders';
  end if;

  if v_uid is distinct from v_order.trader_user_id then
    raise exception 'Only the trader can confirm a TRC Coin transfer. The customer can open a dispute before trader confirmation.';
  end if;

  if v_order.status = 'released' then
    return v_order;
  end if;

  if v_order.status = 'disputed' then
    raise exception 'This order is disputed and cannot be released until the dispute is resolved';
  end if;

  if v_order.trader_transfer_confirmed_at is not null then
    if v_order.status = 'payment_confirming' then
      perform private.trc_p2p_release_confirmed_order(p_order_id);
      select * into v_order
      from public.trc_p2p_orders
      where id = p_order_id;
    end if;
    return v_order;
  end if;

  if v_order.status not in ('payment_pending', 'payment_confirming') then
    raise exception 'This order cannot accept trader transfer confirmation in its current state';
  end if;

  if v_order.lock_txn_id is null then
    raise exception 'TRC Coin is not locked in escrow for this order';
  end if;

  if v_order.status = 'payment_pending'
     and v_order.payment_window_expires_at is not null
     and now() > v_order.payment_window_expires_at then
    raise exception 'The payment window has expired. The customer can open a dispute or contact the TRC admin desk.';
  end if;

  update public.trc_p2p_orders
  set fiat_sender_confirmed_at = case
        when direction = 'user_sells' then coalesce(fiat_sender_confirmed_at, now())
        else fiat_sender_confirmed_at
      end,
      fiat_sender_confirmed_by = case
        when direction = 'user_sells' then coalesce(fiat_sender_confirmed_by, v_uid)
        else fiat_sender_confirmed_by
      end,
      fiat_receiver_confirmed_at = case
        when direction = 'user_buys' then coalesce(fiat_receiver_confirmed_at, now())
        else fiat_receiver_confirmed_at
      end,
      fiat_receiver_confirmed_by = case
        when direction = 'user_buys' then coalesce(fiat_receiver_confirmed_by, v_uid)
        else fiat_receiver_confirmed_by
      end,
      trader_transfer_confirmed_at = now(),
      trader_transfer_confirmed_by = v_uid,
      first_confirmation_at = now(),
      first_fiat_confirmation_at = now(),
      dispute_available_at = now(),
      status = 'payment_confirming',
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  if not private.trc_p2p_release_confirmed_order(p_order_id) then
    raise exception 'TRC Coin could not be released. Check that no dispute is open and contact the admin desk if this continues.';
  end if;

  select * into v_order
  from public.trc_p2p_orders
  where id = p_order_id;

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_confirm_payment(uuid) from public, anon;
grant execute on function public.trc_p2p_confirm_payment(uuid) to authenticated;

-- Keep older clients on the compatibility RPC, but report the immediate
-- settlement result correctly.
create or replace function public.trc_p2p_confirm_fiat(
  p_order_id uuid,
  p_confirmation text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;
  if p_confirmation is null or p_confirmation not in ('sent', 'received') then
    raise exception 'confirmation must be sent or received';
  end if;

  select * into v_order
  from public.trc_p2p_orders
  where id = p_order_id;

  if not found then
    raise exception 'order not found';
  end if;
  if v_order.asset_unit <> 'trc_coin' then
    raise exception 'Use the separate TikTok Coin delivery confirmation flow';
  end if;
  if v_uid is distinct from v_order.trader_user_id then
    raise exception 'Only the trader can confirm a TRC Coin transfer';
  end if;
  if v_order.direction = 'user_buys' and p_confirmation <> 'received' then
    raise exception 'The trader must confirm receipt of the customer''s bank transfer';
  end if;
  if v_order.direction = 'user_sells' and p_confirmation <> 'sent' then
    raise exception 'The trader must confirm sending the customer''s payout';
  end if;

  v_order := public.trc_p2p_confirm_payment(p_order_id);
  return jsonb_build_object(
    'order_id', v_order.id,
    'status', v_order.status,
    'released', v_order.status = 'released',
    'trader_transfer_confirmed_at', v_order.trader_transfer_confirmed_at,
    'message', 'Transfer confirmation recorded. TRC Coin is released immediately to the receiving wallet.'
  );
end;
$$;

revoke all on function public.trc_p2p_confirm_fiat(uuid, text) from public, anon;
grant execute on function public.trc_p2p_confirm_fiat(uuid, text) to authenticated;

-- Post-confirmation TRC disputes are no longer possible because confirmation
-- releases escrow atomically. Members must dispute while payment is pending.
do $patch_dispute_window$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef(
    'public.trc_p2p_open_dispute(uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := $source$
    if v_order.status = 'payment_confirming' then
      -- Customer may dispute immediately while the trader-confirmed escrow is held.
      null;
    elsif v_order.status = 'payment_pending' then
$source$;

  v_new := $replacement$
    if v_order.status = 'payment_pending' then
$replacement$;

  if position(v_old in v_definition) = 0 then
    raise exception 'Expected TRC dispute status branch was not found; refusing to patch dispute rules';
  end if;

  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$patch_dispute_window$;

-- Recover orders left in the old five-minute state by an earlier application
-- version. Do not touch any order with an open dispute.
do $release_existing_confirmations$
declare
  r record;
  v_released integer := 0;
begin
  for r in
    select o.id
    from public.trc_p2p_orders o
    where o.asset_unit = 'trc_coin'
      and o.status = 'payment_confirming'
      and o.trader_transfer_confirmed_at is not null
      and not exists (
        select 1
        from public.trc_p2p_disputes d
        where d.order_id = o.id
          and d.status = 'open'
      )
    order by o.trader_transfer_confirmed_at, o.id
    for update
  loop
    if private.trc_p2p_release_confirmed_order(r.id) then
      v_released := v_released + 1;
    end if;
  end loop;

  raise notice 'Immediately released % previously trader-confirmed TRC Coin orders', v_released;
end;
$release_existing_confirmations$;

-- Preflight before enforcing one active offer per trader, direction and asset.
-- This deliberately does not silently pause or delete any live offer.
do $check_active_offer_duplicates$
begin
  if exists (
    select 1
    from public.trc_trader_offers
    where status = 'active'
    group by trader_profile_id, side, asset_unit
    having count(*) > 1
  ) then
    raise exception 'Duplicate active trader offers exist for the same direction and coin type. Resolve them before applying this migration.';
  end if;
end;
$check_active_offer_duplicates$;

create unique index if not exists trc_trader_offers_one_active_per_side_asset
  on public.trc_trader_offers (trader_profile_id, side, asset_unit)
  where status = 'active';

-- Return a clear validation error before the index is reached. The index above
-- remains the concurrency-safe final guard for simultaneous submissions.
do $patch_offer_upsert$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef(
    'public.trc_trader_upsert_offer(jsonb)'::regprocedure
  ) into v_definition;

  v_old := $source$
  if found then
    v_old_rate := v_existing.rate_ngn;
$source$;

  v_new := $replacement$
  if v_requested_status = 'active'
     and exists (
       select 1
       from public.trc_trader_offers active_offer
       where active_offer.trader_profile_id = v_trader.id
         and active_offer.side = v_side
         and active_offer.asset_unit = v_asset
         and active_offer.status = 'active'
         and active_offer.id is distinct from v_existing.id
     ) then
    raise exception 'You already have an active % offer for this coin type. Edit or close it before publishing another offer.', upper(v_side);
  end if;

  if v_existing.id is not null then
    v_old_rate := v_existing.rate_ngn;
$replacement$;

  if position(v_old in v_definition) = 0 then
    raise exception 'Expected trader offer upsert insertion point was not found; refusing to patch offer rules';
  end if;
  if position('and (not found or id is distinct from v_existing.id);' in v_definition) = 0 then
    raise exception 'Expected trader sell-inventory exclusion was not found; refusing to patch offer rules';
  end if;

  v_definition := replace(v_definition, v_old, v_new);
  v_definition := replace(
    v_definition,
    'and (not found or id is distinct from v_existing.id);',
    'and (v_existing.id is null or id is distinct from v_existing.id);'
  );
  execute v_definition;
end;
$patch_offer_upsert$;

