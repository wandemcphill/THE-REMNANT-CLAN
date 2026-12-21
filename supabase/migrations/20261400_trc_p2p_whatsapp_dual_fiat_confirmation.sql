-- P2P TRC Coin bilateral fiat confirmations and WhatsApp handoff.
-- TRC Coin escrow continues to lock at order creation. Fiat is confirmed in TRC by both
-- participants; no receipt upload is required. TikTok Coin proof flows remain unchanged.

alter table public.trc_p2p_orders
  add column if not exists fiat_sent_at timestamptz,
  add column if not exists fiat_received_at timestamptz,
  add column if not exists first_fiat_confirmation_at timestamptz,
  add column if not exists dispute_available_at timestamptz;

grant select (fiat_sent_at, fiat_received_at, first_fiat_confirmation_at, dispute_available_at)
  on public.trc_p2p_orders to authenticated;

create or replace function public.trc_update_trader_whatsapp(p_whatsapp_number text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_number text := nullif(regexp_replace(coalesce(p_whatsapp_number,''), '[^0-9]', '', 'g'),'');
  v_profile public.trc_trader_profiles;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_number is not null and (length(v_number) < 10 or length(v_number) > 15) then
    raise exception 'Enter a WhatsApp number in international format, including country code';
  end if;
  select * into v_profile
  from public.trc_trader_profiles
  where user_id=v_uid
  for update;
  if not found or v_profile.status <> 'approved' then
    raise exception 'approved trader profile required';
  end if;
  update public.trc_trader_profiles
  set contact_json = case when v_number is null then coalesce(contact_json,'{}'::jsonb) - 'whatsapp_number'
          else coalesce(contact_json,'{}'::jsonb) || jsonb_build_object('whatsapp_number',v_number) end,
      updated_at=now()
  where user_id=v_uid;
  insert into public.trc_coin_audit_events(event_type,actor_user_id,entity_type,entity_id,detail)
  values('trader_whatsapp_contact_updated',v_uid,'trc_trader_profiles',v_profile.id::text,
         jsonb_build_object('whatsapp_configured',true));
  return jsonb_build_object('saved',true);
end;
$$;

revoke all on function public.trc_update_trader_whatsapp(text) from public,anon;
grant execute on function public.trc_update_trader_whatsapp(text) to authenticated;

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
    'whatsapp_number', coalesce(
      nullif(trim(v_trader.contact_json->>'whatsapp_number'), ''),
      nullif(trim(v_trader.contact_json->>'phone'), ''),
      nullif(trim(v_trader.settlement_json->>'whatsapp_number'), '')
    ),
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
    raise exception 'TRC Coin orders use the in-app sent/received confirmations; no proof upload is required';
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
    raise exception 'TRC Coin is released automatically after both parties confirm fiat sent and received';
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
  if v_order.asset_unit = 'trc_coin'
     and (v_order.fiat_sent_at is not null or v_order.fiat_received_at is not null) then
    raise exception 'an order with a payment confirmation cannot be cancelled; wait for completion or raise a dispute';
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

  if v_order.asset_unit = 'trc_coin'
     and (v_order.fiat_sent_at is not null or v_order.fiat_received_at is not null) then
    raise exception 'an order with a payment confirmation cannot auto-expire; parties may raise a dispute after the grace period';
  end if;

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
  if v_order.asset_unit = 'trc_coin' and v_order.first_fiat_confirmation_at is not null then
    if v_order.dispute_available_at is null or now() < v_order.dispute_available_at then
      raise exception 'please allow the 5-minute payment confirmation grace period before opening a dispute';
    end if;
  elsif v_order.asset_unit = 'trc_coin' and v_order.status = 'payment_pending' then
    raise exception 'a payment or receipt confirmation must be recorded before a TRC Coin order can be disputed';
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
  v_uid uuid := auth.uid();
  v_order public.trc_p2p_orders;
  v_sender uuid;
  v_receiver uuid;
  v_coin_recipient uuid;
  v_accounts jsonb;
  v_dest_code text;
  v_result jsonb;
  v_txn_id uuid;
  v_total_done numeric;
  v_total_terminal numeric;
  v_avg_mins numeric(10,2);
  v_other uuid;
  v_amount_text text;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_confirmation not in ('sent','received') then
    raise exception 'confirmation must be sent or received';
  end if;

  select * into v_order
  from public.trc_p2p_orders
  where id=p_order_id
  for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.asset_unit <> 'trc_coin' then
    raise exception 'bilateral fiat confirmations are for TRC Coin orders';
  end if;
  if v_order.status='released' then
    return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'released',true,
      'fiat_sent_at',v_order.fiat_sent_at,'fiat_received_at',v_order.fiat_received_at);
  end if;
  if v_order.status not in ('payment_pending','proof_submitted') then
    raise exception 'order cannot accept fiat confirmations from status %',v_order.status;
  end if;

  v_sender := case when v_order.direction='user_buys'
    then v_order.customer_user_id else v_order.trader_user_id end;
  v_receiver := case when v_order.direction='user_buys'
    then v_order.trader_user_id else v_order.customer_user_id end;

  if p_confirmation='sent' then
    if v_uid <> v_sender then raise exception 'only the fiat sender can confirm payment sent'; end if;
    if v_order.fiat_sent_at is not null then
      return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'already_confirmed',true,
        'fiat_sent_at',v_order.fiat_sent_at,'fiat_received_at',v_order.fiat_received_at);
    end if;
    update public.trc_p2p_orders
    set fiat_sent_at=now(),
        first_fiat_confirmation_at=coalesce(first_fiat_confirmation_at,now()),
        dispute_available_at=coalesce(dispute_available_at,now()+interval '5 minutes'),
        updated_at=now()
    where id=p_order_id
    returning * into v_order;
  else
    if v_uid <> v_receiver then raise exception 'only the fiat recipient can confirm payment received'; end if;
    if v_order.fiat_received_at is not null then
      return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'already_confirmed',true,
        'fiat_sent_at',v_order.fiat_sent_at,'fiat_received_at',v_order.fiat_received_at);
    end if;
    update public.trc_p2p_orders
    set fiat_received_at=now(),
        first_fiat_confirmation_at=coalesce(first_fiat_confirmation_at,now()),
        dispute_available_at=coalesce(dispute_available_at,now()+interval '5 minutes'),
        updated_at=now()
    where id=p_order_id
    returning * into v_order;
  end if;

  v_other := case when v_uid=v_order.trader_user_id then v_order.customer_user_id else v_order.trader_user_id end;
  if v_order.fiat_sent_at is null or v_order.fiat_received_at is null then
    perform private.trc_p2p_notify_party(
      v_other,v_uid,
      case when p_confirmation='sent' then 'Counterparty marked payment sent' else 'Counterparty confirmed payment received' end,
      case when p_confirmation='sent'
        then 'Your counterparty marked the Naira transfer as sent. Please check your bank account and confirm receipt in TRC when the funds arrive.'
        else 'Your counterparty confirmed receipt of the Naira payment. The other party still needs to confirm their side before escrow is released.'
      end,
      v_order.id,
      case when v_other=v_order.trader_user_id then '/trader/orders' else '/marketplace/orders' end,
      'p2p-fiat-confirm:'||v_order.id::text||':'||p_confirmation
    );
    return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'released',false,
      'fiat_sent_at',v_order.fiat_sent_at,'fiat_received_at',v_order.fiat_received_at,
      'dispute_available_at',v_order.dispute_available_at,
      'message','Waiting for the other party to confirm the fiat payment.');
  end if;

  -- The second acknowledgement releases the already-locked TRC Coin escrow.
  v_coin_recipient := case when v_order.direction='user_buys'
    then v_order.customer_user_id else v_order.trader_user_id end;
  if v_order.direction='user_buys' then
    v_accounts := public.trc_coin_ensure_user_accounts(v_coin_recipient,false);
  else
    v_accounts := public.trc_coin_ensure_user_accounts(v_coin_recipient,true);
  end if;
  v_dest_code := v_accounts->>'wallet_code';

  perform set_config('trc.finance_rpc','1',true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key',v_order.idempotency_key||':release',
    'reference','P2P-REL-'||substr(v_order.idempotency_key,1,20),
    'reason','trade_settlement',
    'source_tag','coin_trader_escrow_release',
    'actor_user_id',v_uid,
    'counterparty_user_id',v_coin_recipient,
    'metadata',jsonb_build_object('p2p_order_id',v_order.id,'fiat_sent_confirmed',true,'fiat_received_confirmed',true),
    'postings',jsonb_build_array(
      jsonb_build_object('account_code',v_order.escrow_account_code,'amount',-v_order.coin_qty),
      jsonb_build_object('account_code',v_dest_code,'amount',v_order.coin_qty)
    )
  ));
  v_txn_id := (v_result->>'transaction_id')::uuid;

  update public.trc_p2p_orders
  set status='released',release_txn_id=v_txn_id,updated_at=now()
  where id=p_order_id
  returning * into v_order;

  select
    count(*) filter (where status in ('released','admin_released')),
    count(*) filter (where status in ('released','admin_released','cancelled','expired','admin_refunded')),
    round(avg(extract(epoch from (updated_at-created_at))/60.0) filter (where status in ('released','admin_released'))::numeric,2)
  into v_total_done,v_total_terminal,v_avg_mins
  from public.trc_p2p_orders
  where offer_id=v_order.offer_id;

  update public.trc_trader_offers
  set completed_orders=coalesce(v_total_done::int,completed_orders+1),
      completion_percent=case when coalesce(v_total_terminal,0)>0
        then round((v_total_done*100.0/v_total_terminal)::numeric,2) else 100 end,
      avg_completion_minutes=coalesce(v_avg_mins,avg_completion_minutes),
      updated_at=now()
  where id=v_order.offer_id;

  v_amount_text := trim(to_char(v_order.coin_qty,'FM999999999999990.##'))||' TRC Coin ('||
    v_order.fiat_currency||' '||trim(to_char(v_order.fiat_total,'FM999999999999990.00'))||').';
  perform private.trc_p2p_notify_party(
    v_order.customer_user_id,v_uid,'P2P trade completed — coins released',
    'Both parties confirmed the fiat payment. '||v_amount_text||' Your escrowed TRC Coin has been credited to your wallet.',
    v_order.id,'/marketplace/orders','p2p-fiat-complete-customer:'||v_order.id::text
  );
  perform private.trc_p2p_notify_party(
    v_order.trader_user_id,v_uid,'P2P trade completed — escrow released',
    'Both parties confirmed the fiat payment. '||v_amount_text||' The TRC Coin escrow has been settled.',
    v_order.id,'/trader/orders','p2p-fiat-complete-trader:'||v_order.id::text
  );

  return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'released',true,
    'release_transaction_id',v_txn_id,'fiat_sent_at',v_order.fiat_sent_at,'fiat_received_at',v_order.fiat_received_at);
end;
$$;

revoke all on function public.trc_p2p_confirm_fiat(uuid,text) from public,anon;
grant execute on function public.trc_p2p_confirm_fiat(uuid,text) to authenticated;

-- Existing unpaid orders can still expire normally. A one-sided fiat confirmation
-- prevents silent expiry and gives both parties five minutes before a dispute can be raised.


create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit,50),1),200);
  v_run uuid;
  r record;
  v_ok int := 0;
  v_skip int := 0;
  v_err text;
  v_result jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'expire worker requires owner or service role';
  end if;
  v_run := private.trc_finance_job_run_begin('trc-p2p-expire-due');
  for r in
    select id
    from public.trc_p2p_orders
    where status in ('created','payment_pending')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
      and (asset_unit <> 'trc_coin' or (fiat_sent_at is null and fiat_received_at is null))
    order by payment_window_expires_at asc
    limit v_limit
    for update skip locked
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_skip := v_skip + 1;
      v_err := SQLERRM;
    end;
  end loop;
  v_result := jsonb_build_object('expired',v_ok,'skipped',v_skip,'last_error',v_err);
  perform private.trc_finance_job_run_finish(v_run,true,v_result,v_err);
  return v_result;
end;
$$;
revoke all on function public.trc_p2p_expire_due_orders(integer) from public,anon;
grant execute on function public.trc_p2p_expire_due_orders(integer) to authenticated,service_role;
