-- P2P WhatsApp handoff, seller/buyer contact snapshots, and dual payment confirmation.
-- Sequenced after the existing giveaway and legacy P2P migrations so this current
-- bilateral-confirmation RPC and order-state contract is replayed last on clean installs.
alter table public.trc_p2p_orders
  add column if not exists fiat_sender_confirmed_at timestamptz,
  add column if not exists fiat_sender_confirmed_by uuid references public.profiles(id) on delete set null,
  add column if not exists fiat_receiver_confirmed_at timestamptz,
  add column if not exists fiat_receiver_confirmed_by uuid references public.profiles(id) on delete set null,
  add column if not exists first_confirmation_at timestamptz;

alter table public.trc_p2p_orders
  drop constraint if exists trc_p2p_orders_status_check;
alter table public.trc_p2p_orders
  add constraint trc_p2p_orders_status_check
  check (status in (
    'created','payment_pending','payment_confirming','proof_submitted',
    'asset_transferred','released','cancelled','expired','disputed',
    'admin_released','admin_refunded'
  ));

create index if not exists trc_p2p_orders_payment_confirming_idx
  on public.trc_p2p_orders(first_confirmation_at)
  where status='payment_confirming';

-- Migrate in-flight TRC Coin orders that already submitted fiat proof.
-- The fiat sender's previous proof submission counts as their first in-TRC confirmation;
-- the counterparty still has to confirm receipt before escrow can release.
update public.trc_p2p_orders
set fiat_sender_confirmed_at = coalesce(updated_at, created_at, now()),
    fiat_sender_confirmed_by = case
      when direction='user_buys' then customer_user_id
      else trader_user_id
    end,
    first_confirmation_at = coalesce(updated_at, created_at, now()),
    status = 'payment_confirming',
    updated_at = now()
where asset_unit='trc_coin'
  and status='proof_submitted'
  and fiat_sender_confirmed_at is null;

-- Preserve the existing settlement fields and store a dedicated WhatsApp contact.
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
 if v_uid is null then raise exception 'sign in required'; end if;
 select * into v_row from public.trc_trader_profiles where user_id=v_uid for update;
 if not found or v_row.status<>'approved' then
   raise exception 'approved trader profile required';
 end if;
 if p_payment_methods is not null and jsonb_typeof(p_payment_methods)<>'array' then
   raise exception 'payment_methods must be an array';
 end if;

 v_clean_settlement := jsonb_strip_nulls(
   coalesce(v_row.settlement_json,'{}'::jsonb) ||
   jsonb_build_object(
     'bank_name',nullif(btrim(p_settlement->>'bank_name'),''),
     'account_number',nullif(btrim(p_settlement->>'account_number'),''),
     'account_name',nullif(btrim(p_settlement->>'account_name'),''),
     'wallet_tag',nullif(btrim(p_settlement->>'wallet_tag'),''),
     'tiktok_handle',nullif(btrim(p_settlement->>'tiktok_handle'),''),
     'whatsapp_number',nullif(btrim(p_settlement->>'whatsapp_number'),''),
     'instructions',nullif(btrim(p_settlement->>'instructions'),''),
     'city',coalesce(nullif(btrim(p_settlement->>'city'),''),v_row.settlement_json->>'city')
   )
 );

 update public.trc_trader_profiles
 set settlement_json=v_clean_settlement,
     payment_methods=coalesce(p_payment_methods,payment_methods),
     updated_at=now()
 where id=v_row.id
 returning * into v_row;

 insert into public.trc_coin_audit_events(event_type,actor_user_id,entity_type,entity_id,detail)
 values('trader_settlement_updated',v_uid,'trc_trader_profiles',v_row.id::text,
   jsonb_build_object(
     'has_tiktok_handle',nullif(btrim(v_clean_settlement->>'tiktok_handle'),'') is not null,
     'has_whatsapp_number',nullif(btrim(v_clean_settlement->>'whatsapp_number'),'') is not null
   ));
 return v_row;
end;
$$;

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
  v_trader_whatsapp text;
  v_customer_whatsapp text;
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

  v_trader_whatsapp := coalesce(
    nullif(trim(v_trader.settlement_json->>'whatsapp_number'), ''),
    nullif(trim(v_trader.contact_json->>'whatsapp_number'), ''),
    nullif(trim(v_trader.contact_json->>'phone'), '')
  );
  v_customer_whatsapp := nullif(trim(v_details->>'whatsapp_number'), '');

  if v_trader_whatsapp is not null then
    if v_trader_whatsapp !~ '^(\+|00|0)'
       and regexp_replace(v_trader_whatsapp,'[^0-9]','','g') not like '234%' then
      raise exception 'Trader WhatsApp number must include an international country code or a Nigerian local prefix';
    end if;
    v_trader_whatsapp := regexp_replace(v_trader_whatsapp,'[^0-9]','','g');
    if v_trader_whatsapp like '00%' then
      v_trader_whatsapp := substring(v_trader_whatsapp from 3);
    elsif v_trader_whatsapp like '0%' then
      v_trader_whatsapp := '234'||substring(v_trader_whatsapp from 2);
    end if;
    v_trader_whatsapp := '+'||v_trader_whatsapp;
  end if;

  if v_customer_whatsapp is not null then
    if v_customer_whatsapp !~ '^(\+|00|0)'
       and regexp_replace(v_customer_whatsapp,'[^0-9]','','g') not like '234%' then
      raise exception 'Customer WhatsApp number must include an international country code or a Nigerian local prefix';
    end if;
    v_customer_whatsapp := regexp_replace(v_customer_whatsapp,'[^0-9]','','g');
    if v_customer_whatsapp like '00%' then
      v_customer_whatsapp := substring(v_customer_whatsapp from 3);
    elsif v_customer_whatsapp like '0%' then
      v_customer_whatsapp := '234'||substring(v_customer_whatsapp from 2);
    end if;
    v_customer_whatsapp := '+'||v_customer_whatsapp;
  end if;

  if v_offer.asset_unit = 'trc_coin'
     and (v_trader_whatsapp is null
       or length(regexp_replace(v_trader_whatsapp,'[^0-9]','','g')) not between 8 and 15) then
    raise exception 'This trader has not added a valid WhatsApp number yet. Please choose another offer or ask the trader to update their contact details.';
  end if;
  if v_offer.asset_unit = 'trc_coin'
     and (v_customer_whatsapp is null
       or length(regexp_replace(v_customer_whatsapp,'[^0-9]','','g')) not between 8 and 15) then
    raise exception 'Enter a valid WhatsApp number with country code so the trader can contact you about this order.';
  end if;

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
    'whatsapp_number', v_trader_whatsapp,
    'instructions', v_trader.settlement_json->>'instructions'
  ));

  v_customer_settlement := jsonb_strip_nulls(jsonb_build_object(
    'recipient_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_buys' then v_recipient_handle else null end,
    'sender_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_sells' then v_sender_handle else null end,
    'bank_name', nullif(trim(v_details->>'bank_name'), ''),
    'account_number', nullif(trim(v_details->>'account_number'), ''),
    'account_name', nullif(trim(v_details->>'account_name'), ''),
    'whatsapp_number', case when v_offer.asset_unit = 'trc_coin' then v_customer_whatsapp else null end,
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

  if v_order.asset_unit='trc_coin' then
    raise exception 'TRC Coin orders use bilateral payment confirmation; proof uploads are only for disputes';
  end if;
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
  if v_uid not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only order participants may confirm completion';
  end if;
  if v_order.status = 'released' then return v_order; end if;
  if v_order.asset_unit='trc_coin' then
    raise exception 'TRC Coin escrow is released only after both parties confirm payment';
  end if;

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


-- One party confirms the fiat action; escrow is released only after the other party confirms too.
create or replace function public.trc_p2p_confirm_payment(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_uid uuid := (select auth.uid());
 v_order public.trc_p2p_orders;
 v_fiat_sender uuid;
 v_fiat_receiver uuid;
 v_coin_receiver uuid;
 v_accounts jsonb;
 v_dest_code text;
 v_result jsonb;
 v_release_txn_id uuid;
 v_total_done numeric;
 v_total_terminal numeric;
 v_avg_mins numeric(10,2);
 v_actor_action text;
 v_asset_label text;
begin
 if v_uid is null then raise exception 'sign in required'; end if;
 select * into v_order from public.trc_p2p_orders where id=p_order_id for update;
 if not found then raise exception 'order not found'; end if;

 v_fiat_sender := case when v_order.direction='user_buys' then v_order.customer_user_id else v_order.trader_user_id end;
 v_fiat_receiver := case when v_order.direction='user_buys' then v_order.trader_user_id else v_order.customer_user_id end;
 if v_uid not in (v_fiat_sender,v_fiat_receiver) then
   raise exception 'Only the two order participants can confirm payment';
 end if;
 if v_order.asset_unit<>'trc_coin' then
   raise exception 'Use the existing TikTok Coin delivery confirmation for TikTok Coin orders';
 end if;
 if v_order.status='released' then return v_order; end if;
 if v_order.status not in ('payment_pending','payment_confirming') then
   raise exception 'This order cannot accept payment confirmations in its current state';
 end if;
 if v_order.status='payment_pending'
   and v_order.payment_window_expires_at is not null
   and now()>v_order.payment_window_expires_at then
   raise exception 'The payment window has expired. Open a dispute or contact the TRC admin desk.';
 end if;

 if v_uid=v_fiat_sender then
   if v_order.fiat_sender_confirmed_at is null then
     update public.trc_p2p_orders
     set fiat_sender_confirmed_at=now(),
         fiat_sender_confirmed_by=v_uid,
         first_confirmation_at=coalesce(first_confirmation_at,now()),
         status='payment_confirming',
         updated_at=now()
     where id=p_order_id returning * into v_order;
   end if;
   v_actor_action := 'marked that they have made the fiat payment';
 else
   if v_order.fiat_receiver_confirmed_at is null then
     update public.trc_p2p_orders
     set fiat_receiver_confirmed_at=now(),
         fiat_receiver_confirmed_by=v_uid,
         first_confirmation_at=coalesce(first_confirmation_at,now()),
         status='payment_confirming',
         updated_at=now()
     where id=p_order_id returning * into v_order;
   end if;
   v_actor_action := 'confirmed that the fiat payment was received';
 end if;

 if v_order.fiat_sender_confirmed_at is not null
    and v_order.fiat_receiver_confirmed_at is not null then
   v_coin_receiver := case when v_order.direction='user_buys'
     then v_order.customer_user_id else v_order.trader_user_id end;

   perform public.trc_coin_ensure_member_classifications(v_coin_receiver);
   v_accounts := public.trc_coin_ensure_user_accounts(v_coin_receiver, v_order.direction='user_sells');
   v_dest_code := v_accounts->>'wallet_code';

   perform set_config('trc.finance_rpc','1',true);
   v_result := public.trc_coin_post_transaction(jsonb_build_object(
     'idempotency_key',v_order.idempotency_key||':release',
     'reference','P2P-REL-'||substr(v_order.idempotency_key,1,20),
     'reason','trade_settlement',
     'source_tag','coin_trader_escrow_release',
     'actor_user_id',v_uid,
     'counterparty_user_id',v_coin_receiver,
     'postings',jsonb_build_array(
       jsonb_build_object('account_code',v_order.escrow_account_code,'amount',-v_order.coin_qty),
       jsonb_build_object('account_code',v_dest_code,'amount',v_order.coin_qty)
     )
   ));
   v_release_txn_id := (v_result->>'transaction_id')::uuid;

   update public.trc_p2p_orders
   set status='released',release_txn_id=v_release_txn_id,updated_at=now()
   where id=p_order_id returning * into v_order;

   select
     count(*) filter(where status in ('released','admin_released')),
     count(*) filter(where status in ('released','admin_released','cancelled','expired','admin_refunded')),
     round(avg(extract(epoch from(updated_at-created_at))/60.0)
       filter(where status in ('released','admin_released'))::numeric,2)
   into v_total_done,v_total_terminal,v_avg_mins
   from public.trc_p2p_orders where offer_id=v_order.offer_id;

   update public.trc_trader_offers
   set completed_orders=coalesce(v_total_done::int,completed_orders+1),
       completion_percent=case when coalesce(v_total_terminal,0)>0
         then round((v_total_done*100.0/v_total_terminal)::numeric,2) else 100 end,
       avg_completion_minutes=coalesce(v_avg_mins,avg_completion_minutes),
       updated_at=now()
   where id=v_order.offer_id;

   v_asset_label := 'TRC Coin';
   perform private.trc_p2p_notify_party(
     v_order.customer_user_id,v_uid,'P2P trade completed',
     'Both parties confirmed the fiat payment. '||
       trim(to_char(v_order.coin_qty,'FM9999999990.####'))||
       ' TRC Coin has been released to the buyer''s TRC wallet.',
     v_order.id,'/marketplace/orders#order-'||v_order.id::text,
     'p2p-bilateral-complete-customer:'||v_order.id::text
   );
   perform private.trc_p2p_notify_party(
     v_order.trader_user_id,v_uid,'P2P trade completed',
     'Both parties confirmed the fiat payment. '||
       trim(to_char(v_order.coin_qty,'FM9999999990.####'))||
       ' TRC Coin has been released to the buyer''s TRC wallet.',
     v_order.id,'/trader/orders#order-'||v_order.id::text,
     'p2p-bilateral-complete-trader:'||v_order.id::text
   );
 else
   if v_uid=v_fiat_sender then
     perform private.trc_p2p_notify_party(
       v_fiat_receiver,v_uid,'Payment confirmation needed',
       'Your counterparty says they have made the fiat payment. Confirm receipt inside TRC or open a dispute after the five-minute grace period if something is wrong.',
       v_order.id,
       case when v_fiat_receiver=v_order.trader_user_id then '/trader/orders#order-'||v_order.id::text else '/marketplace/orders#order-'||v_order.id::text end,
       'p2p-fiat-sender-confirmed:'||v_order.id::text
     );
   else
     perform private.trc_p2p_notify_party(
       v_fiat_sender,v_uid,'Payment receipt confirmation needed',
       'Your counterparty says the fiat payment has been received. Confirm that you made the payment inside TRC, or open a dispute after the five-minute grace period if something is wrong.',
       v_order.id,
       case when v_fiat_sender=v_order.trader_user_id then '/trader/orders#order-'||v_order.id::text else '/marketplace/orders#order-'||v_order.id::text end,
       'p2p-fiat-receiver-confirmed:'||v_order.id::text
     );
   end if;
 end if;

 return v_order;
end;
$$;

create or replace function public.trc_p2p_open_dispute(
 p_order_id uuid,p_reason text,p_evidence jsonb default '{}'::jsonb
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
 v_evidence jsonb := coalesce(p_evidence,'{}'::jsonb);
 v_path text := nullif(trim(coalesce(p_evidence,'{}'::jsonb)->>'evidence_path'),'');
begin
 if v_uid is null then raise exception 'sign in required'; end if;
 if nullif(trim(p_reason),'') is null then raise exception 'dispute reason required'; end if;
 select * into v_order from public.trc_p2p_orders where id=p_order_id for update;
 if not found then raise exception 'order not found'; end if;
 if v_uid not in (v_order.customer_user_id,v_order.trader_user_id) then
   raise exception 'only trade parties may dispute';
 end if;
 if v_order.status='disputed' then raise exception 'A dispute is already open for this order'; end if;

 if v_order.asset_unit='trc_coin' then
   if v_order.status='payment_confirming' then
     if v_order.first_confirmation_at is null
       or now()<v_order.first_confirmation_at+interval '5 minutes' then
       raise exception 'A dispute becomes available five minutes after the first payment confirmation';
     end if;
     if (v_order.fiat_sender_confirmed_at is null)=(v_order.fiat_receiver_confirmed_at is null) then
       raise exception 'A dispute is available only when one side has confirmed and the other has not';
     end if;
   elsif v_order.status='payment_pending' then
     if v_order.payment_window_expires_at is null or now()<v_order.payment_window_expires_at then
       raise exception 'A dispute becomes available when the payment window expires';
     end if;
   else
     raise exception 'This order cannot be disputed in its current state';
   end if;
 else
   if v_order.status not in ('payment_pending','proof_submitted','asset_transferred') then
     raise exception 'Order cannot be disputed from status %',v_order.status;
   end if;
 end if;

 if v_path is not null and v_path not like
   'p2p/'||p_order_id::text||'/'||v_uid::text||'/dispute-%' then
   raise exception 'Dispute evidence path does not belong to this order and account';
 end if;

 update public.trc_p2p_orders set status='disputed',updated_at=now() where id=p_order_id;
 insert into public.trc_p2p_disputes(order_id,opened_by,reason,evidence_json,status)
 values(p_order_id,v_uid,trim(p_reason),v_evidence,'open')
 returning * into v_row;

 insert into public.trc_coin_audit_events(event_type,actor_user_id,entity_type,entity_id,detail)
 values('p2p_dispute_opened',v_uid,'trc_p2p_orders',p_order_id::text,
   jsonb_build_object('reason',trim(p_reason),'has_evidence',v_path is not null));

 v_other := case when v_uid=v_order.trader_user_id then v_order.customer_user_id else v_order.trader_user_id end;
 perform private.trc_p2p_notify_party(
   v_other,v_uid,'Dispute opened on P2P order',
   'A counterparty opened a dispute: '||left(trim(p_reason),120),
   v_order.id,
   case when v_other=v_order.trader_user_id then '/trader/orders#order-'||v_order.id::text else '/marketplace/orders#order-'||v_order.id::text end,
   'p2p-dispute:'||v_row.id::text
 );
 return v_row;
end;
$$;

revoke all on function public.trc_p2p_confirm_payment(uuid) from public,anon;
grant execute on function public.trc_p2p_confirm_payment(uuid) to authenticated,service_role;
revoke all on function public.trc_p2p_open_dispute(uuid,text,jsonb) from public,anon;
grant execute on function public.trc_p2p_open_dispute(uuid,text,jsonb) to authenticated,service_role;
