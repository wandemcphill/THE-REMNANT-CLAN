-- TRC P2P: trader-only transfer confirmation, customer dispute protection,
-- delayed escrow release, and collision-safe ledger references.
-- Existing released orders are not re-posted or altered.

alter table public.trc_p2p_orders
  add column if not exists trader_transfer_confirmed_at timestamptz,
  add column if not exists trader_transfer_confirmed_by uuid
    references public.profiles(id) on delete set null;

create index if not exists trc_p2p_orders_trader_transfer_confirmed_idx
  on public.trc_p2p_orders (trader_transfer_confirmed_at)
  where asset_unit = 'trc_coin'
    and status = 'payment_confirming'
    and trader_transfer_confirmed_at is not null;

-- Keep legacy in-flight orders safe: if the trader had already confirmed one side
-- under the old bilateral flow, give that order a fresh dispute window from migration.
update public.trc_p2p_orders
set trader_transfer_confirmed_at = now(),
    trader_transfer_confirmed_by = trader_user_id,
    first_confirmation_at = now(),
    dispute_available_at = now()
where asset_unit = 'trc_coin'
  and status = 'payment_confirming'
  and trader_transfer_confirmed_at is null
  and (
    fiat_sender_confirmed_by = trader_user_id
    or fiat_receiver_confirmed_by = trader_user_id
  );

-- A previous implementation used only the first 20 characters of the P2P key.
-- Keys for different members trading against the same offer share that prefix.
-- Hash the complete key instead; retries for one order still use the same reference.
do $migration$
declare
  v_definition text;
begin
  select pg_get_functiondef(
    'public.trc_p2p_create_order(uuid,numeric,numeric,text,text,jsonb)'::regprocedure
  ) into v_definition;

  if position('substr(v_key, 1, 20)' in v_definition) = 0 then
    raise exception 'Expected legacy P2P lock reference pattern was not found; aborting collision-safe reference migration';
  end if;

  v_definition := replace(
    v_definition,
    'substr(v_key, 1, 20)',
    'md5(v_key)'
  );

  execute v_definition;
end;
$migration$;

-- Other P2P transaction paths also used shortened order-key references. Patch
-- cancellation, expiry, legacy confirmation, and admin resolution so every
-- P2P coin posting derives its reference from the full order idempotency key.
do $migration$
declare
  v_target record;
  v_definition text;
begin
  for v_target in
    select * from (values
      ('public.trc_p2p_admin_resolve(uuid,text,text)', 'substr(v_order.idempotency_key, 1, 18)'),
      ('public.trc_p2p_cancel_order(uuid,text)', 'substr(v_order.idempotency_key, 1, 20)'),
      ('public.trc_p2p_confirm_fiat(uuid,text)', 'substr(v_order.idempotency_key,1,20)'),
      ('public.trc_p2p_confirm_release(uuid)', 'substr(v_order.idempotency_key, 1, 20)'),
      ('public.trc_p2p_expire_order(uuid)', 'substr(v_order.idempotency_key, 1, 20)')
    ) as targets(signature, old_expression)
  loop
    select pg_get_functiondef(v_target.signature::regprocedure)
      into v_definition;

    if position(v_target.old_expression in v_definition) = 0 then
      raise exception 'Expected shortened P2P reference pattern was not found in %',
        v_target.signature;
    end if;

    v_definition := replace(
      v_definition,
      v_target.old_expression,
      'md5(v_order.idempotency_key)'
    );

    if v_target.signature = 'public.trc_p2p_cancel_order(uuid,text)' then
      if position(
        E'if v_uid = v_order.customer_user_id then\n    null;'
        in v_definition
      ) = 0 then
        raise exception 'Expected customer cancellation branch was not found in %',
          v_target.signature;
      end if;

      v_definition := replace(
        v_definition,
        E'if v_uid = v_order.customer_user_id then\n    null;',
        E'if v_uid = v_order.customer_user_id then\n    if v_order.asset_unit = ''trc_coin'' and v_order.status = ''payment_pending'' then\n      raise exception ''TRC Coin orders cannot be cancelled by the customer after the payment window opens; open a dispute if the transfer is not completed'';\n    end if;\n    null;'
      );
    end if;

    execute v_definition;
  end loop;
end;
$migration$;

create or replace function private.trc_p2p_release_confirmed_order(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_coin_receiver uuid;
  v_accounts jsonb;
  v_dest_code text;
  v_result jsonb;
  v_release_txn_id uuid;
  v_total_done numeric;
  v_total_terminal numeric;
  v_avg_mins numeric(10, 2);
begin
  select * into v_order
  from public.trc_p2p_orders
  where id = p_order_id
  for update;

  if not found
     or v_order.asset_unit <> 'trc_coin'
     or v_order.status <> 'payment_confirming'
     or v_order.trader_transfer_confirmed_at is null
     or v_order.trader_transfer_confirmed_at > now() - interval '5 minutes'
     or exists (
       select 1
       from public.trc_p2p_disputes d
       where d.order_id = v_order.id
         and d.status = 'open'
     ) then
    return false;
  end if;

  v_coin_receiver := case
    when v_order.direction = 'user_buys' then v_order.customer_user_id
    else v_order.trader_user_id
  end;

  perform public.trc_coin_ensure_member_classifications(v_coin_receiver);
  v_accounts := public.trc_coin_ensure_user_accounts(
    v_coin_receiver,
    v_order.direction = 'user_sells'
  );
  v_dest_code := v_accounts->>'wallet_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':release',
    'reference', 'P2P-REL-' || md5(v_order.idempotency_key),
    'reason', 'trade_settlement',
    'source_tag', 'coin_trader_escrow_release',
    'actor_user_id', v_order.trader_user_id,
    'counterparty_user_id', v_coin_receiver,
    'metadata', jsonb_build_object(
      'order_id', v_order.id,
      'released_after_trader_confirmation', true,
      'dispute_window_minutes', 5
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', v_order.escrow_account_code,
        'amount', -v_order.coin_qty
      ),
      jsonb_build_object(
        'account_code', v_dest_code,
        'amount', v_order.coin_qty
      )
    )
  ));
  v_release_txn_id := (v_result->>'transaction_id')::uuid;

  update public.trc_p2p_orders
  set status = 'released',
      release_txn_id = v_release_txn_id,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  select
    count(*) filter (where status in ('released', 'admin_released')),
    count(*) filter (where status in (
      'released', 'admin_released', 'cancelled', 'expired', 'admin_refunded'
    )),
    round(
      avg(extract(epoch from (updated_at - created_at)) / 60.0)
        filter (where status in ('released', 'admin_released'))::numeric,
      2
    )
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

  perform private.trc_p2p_notify_party(
    v_order.customer_user_id,
    v_order.trader_user_id,
    'P2P trade completed',
    'The five-minute dispute window closed without a dispute. ' ||
      trim(to_char(v_order.coin_qty, 'FM9999999990.####')) ||
      ' TRC Coin has been released to the buyer''s TRC wallet.',
    v_order.id,
    '/marketplace/orders#order-' || v_order.id::text,
    'p2p-auto-released-customer:' || v_order.id::text
  );
  perform private.trc_p2p_notify_party(
    v_order.trader_user_id,
    v_order.customer_user_id,
    'P2P trade completed',
    'The five-minute dispute window closed without a dispute. Escrow has been released to the buyer''s TRC wallet.',
    v_order.id,
    '/trader/orders#order-' || v_order.id::text,
    'p2p-auto-released-trader:' || v_order.id::text
  );

  return true;
end;
$$;

revoke all on function private.trc_p2p_release_confirmed_order(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.trc_p2p_confirm_payment(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_other_party uuid;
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
    raise exception 'Only the trader can confirm a TRC Coin transfer. The customer can open a dispute if the transfer is not received.';
  end if;

  if v_order.status = 'released' then
    return v_order;
  end if;

  if v_order.trader_transfer_confirmed_at is not null then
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

  v_other_party := v_order.customer_user_id;
  perform private.trc_p2p_notify_party(
    v_other_party,
    v_uid,
    'Trader marked the transfer',
    'The trader has marked the transfer in TRC. Your coins remain in escrow for a five-minute dispute window. If you have not received the bank transfer or TRC Coins, open a dispute now. If no dispute is opened, escrow will release automatically after the window.',
    v_order.id,
    '/marketplace/orders#order-' || v_order.id::text,
    'p2p-trader-confirmed-customer:' || v_order.id::text
  );
  perform private.trc_p2p_notify_party(
    v_uid,
    v_other_party,
    'Transfer confirmation recorded',
    'Your transfer confirmation is recorded. TRC Coin remains in escrow for five minutes so the customer can raise a dispute if the transfer has not arrived. If no dispute is opened, escrow releases automatically.',
    v_order.id,
    '/trader/orders#order-' || v_order.id::text,
    'p2p-trader-confirmed-trader:' || v_order.id::text
  );

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_confirm_payment(uuid) from public, anon;
grant execute on function public.trc_p2p_confirm_payment(uuid) to authenticated;

-- Keep the older confirmation endpoint safe for clients that still call it:
-- only the trader may acknowledge the transfer, with direction-specific semantics.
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
    'released', false,
    'trader_transfer_confirmed_at', v_order.trader_transfer_confirmed_at,
    'message', 'Trader confirmation recorded. The customer may dispute while escrow is held; otherwise it releases automatically after five minutes.'
  );
end;
$$;

revoke all on function public.trc_p2p_confirm_fiat(uuid, text) from public, anon;
grant execute on function public.trc_p2p_confirm_fiat(uuid, text) to authenticated;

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
  v_evidence jsonb := coalesce(p_evidence, '{}'::jsonb);
  v_path text := nullif(trim(coalesce(p_evidence, '{}'::jsonb)->>'evidence_path'), '');
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'dispute reason required';
  end if;

  select * into v_order
  from public.trc_p2p_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order not found';
  end if;
  if v_uid not in (v_order.customer_user_id, v_order.trader_user_id) then
    raise exception 'only trade parties may dispute';
  end if;
  if v_order.status = 'disputed' then
    raise exception 'A dispute is already open for this order';
  end if;

  if v_order.asset_unit = 'trc_coin' then
    if v_uid is distinct from v_order.customer_user_id then
      raise exception 'Only the customer can dispute a TRC Coin transfer';
    end if;

    if v_order.status = 'payment_confirming' then
      -- Customer may dispute immediately while the trader-confirmed escrow is held.
      null;
    elsif v_order.status = 'payment_pending' then
      -- A customer may dispute as soon as they have sent money or a payout is late.
      -- This prevents the trader from cancelling/expiring a disputed order.
      null;
    elsif v_order.status in ('proof_submitted', 'asset_transferred') then
      -- Preserve dispute access for legacy TRC orders created before the current escrow flow.
      null;
    else
      raise exception 'This order cannot be disputed in its current state';
    end if;
  else
    if v_order.status not in ('payment_pending', 'proof_submitted', 'asset_transferred') then
      raise exception 'Order cannot be disputed from status %', v_order.status;
    end if;
  end if;

  if v_path is not null and v_path not like
    'p2p/' || p_order_id::text || '/' || v_uid::text || '/dispute-%' then
    raise exception 'Dispute evidence path does not belong to this order and account';
  end if;

  update public.trc_p2p_orders
  set status = 'disputed',
      updated_at = now()
  where id = p_order_id;

  insert into public.trc_p2p_disputes (
    order_id, opened_by, reason, evidence_json, status
  ) values (
    p_order_id, v_uid, trim(p_reason), v_evidence, 'open'
  )
  returning * into v_row;

  insert into public.trc_coin_audit_events(
    event_type, actor_user_id, entity_type, entity_id, detail
  ) values (
    'p2p_dispute_opened',
    v_uid,
    'trc_p2p_orders',
    p_order_id::text,
    jsonb_build_object('reason', trim(p_reason), 'has_evidence', v_path is not null)
  );

  v_other := case
    when v_uid = v_order.trader_user_id then v_order.customer_user_id
    else v_order.trader_user_id
  end;

  perform private.trc_p2p_notify_party(
    v_other,
    v_uid,
    'Dispute opened on P2P order',
    'A counterparty opened a dispute: ' || left(trim(p_reason), 120),
    v_order.id,
    case
      when v_other = v_order.trader_user_id then '/trader/orders#order-' || v_order.id::text
      else '/marketplace/orders#order-' || v_order.id::text
    end,
    'p2p-dispute:' || v_row.id::text
  );

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_open_dispute(uuid, text, jsonb) from public, anon;
grant execute on function public.trc_p2p_open_dispute(uuid, text, jsonb) to authenticated;

create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_run uuid;
  r record;
  v_expired int := 0;
  v_auto_released int := 0;
  v_skipped int := 0;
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
    where status in ('created', 'payment_pending')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
      and (asset_unit <> 'trc_coin' or (fiat_sent_at is null and fiat_received_at is null))
    order by payment_window_expires_at asc
    limit v_limit
    for update skip locked
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_expired := v_expired + 1;
    exception when others then
      v_skipped := v_skipped + 1;
      v_err := sqlerrm;
    end;
  end loop;

  for r in
    select id
    from public.trc_p2p_orders
    where asset_unit = 'trc_coin'
      and status = 'payment_confirming'
      and trader_transfer_confirmed_at is not null
      and trader_transfer_confirmed_at <= now() - interval '5 minutes'
    order by trader_transfer_confirmed_at asc
    limit v_limit
    for update skip locked
  loop
    begin
      if private.trc_p2p_release_confirmed_order(r.id) then
        v_auto_released := v_auto_released + 1;
      end if;
    exception when others then
      v_skipped := v_skipped + 1;
      v_err := sqlerrm;
    end;
  end loop;

  v_result := jsonb_build_object(
    'expired', v_expired,
    'auto_released', v_auto_released,
    'skipped', v_skipped,
    'last_error', v_err
  );
  perform private.trc_finance_job_run_finish(v_run, true, v_result, v_err);
  return v_result;
end;
$$;

revoke all on function public.trc_p2p_expire_due_orders(integer)
  from public, anon, authenticated;
grant execute on function public.trc_p2p_expire_due_orders(integer)
  to service_role;
