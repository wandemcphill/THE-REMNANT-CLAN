-- Phase 8.1 Gates 5–6: treasury high-value limits + wholesale idempotency/settle binding

create or replace function private.trc_finance_worker_authorized()
returns boolean
language sql
stable
set search_path = ''
as $$
  select
    auth.role() = 'service_role'
    or private.is_platform_owner()
    or current_user in ('postgres', 'supabase_admin')
    or exists (
      select 1 from pg_roles r
      where r.rolname = current_user and r.rolsuper
    );
$$;

-- Tighten high-value request: enforce max_transaction + daily limit before queue;
-- idempotency must match requester + args
create or replace function public.trc_coin_request_high_value_transfer(
  p_to_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_as_trader boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perm public.trc_coin_treasury_permissions;
  v_amount numeric(24, 4) := p_amount;
  v_row public.trc_coin_treasury_pending_approvals;
  v_key text := nullif(trim(p_idempotency_key), '');
  v_daily numeric(24, 4) := 0;
  v_pending_daily numeric(24, 4) := 0;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount must be positive'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'reason required'; end if;

  select * into v_row from public.trc_coin_treasury_pending_approvals where idempotency_key = v_key;
  if found then
    if v_row.requested_by is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.to_user_id is distinct from p_to_user_id
       or v_row.amount is distinct from v_amount
       or v_row.as_trader is distinct from coalesce(p_as_trader, false) then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object('queued', true, 'replayed', true, 'id', v_row.id, 'status', v_row.status);
  end if;

  if private.is_platform_owner() then
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader
    ) || jsonb_build_object('queued', false);
  end if;

  v_perm := private.trc_coin_active_treasury_perm(auth.uid());
  if v_perm.id is null or not v_perm.can_transfer then
    raise exception 'treasury transfer permission denied';
  end if;

  -- Always enforce max transaction even when queuing for approval
  if v_perm.max_transaction_amount is not null and v_amount > v_perm.max_transaction_amount then
    raise exception 'amount exceeds granted max transaction limit';
  end if;

  if v_perm.daily_transfer_limit is not null then
    select coalesce(sum(-e.amount), 0) into v_daily
    from public.trc_coin_entries e
    join public.trc_coin_transactions t on t.id = e.transaction_id
    join public.trc_coin_accounts a on a.id = e.account_id
    where t.actor_user_id = auth.uid()
      and t.reason = 'treasury_transfer'
      and t.status = 'committed'
      and t.created_at >= (date_trunc('day', (now() at time zone 'utc')) at time zone 'utc')
      and a.code = 'platform:trc_coin:treasury'
      and e.amount < 0;

    select coalesce(sum(amount), 0) into v_pending_daily
    from public.trc_coin_treasury_pending_approvals
    where requested_by = auth.uid()
      and status = 'pending'
      and created_at >= (date_trunc('day', (now() at time zone 'utc')) at time zone 'utc');

    if (v_daily + v_pending_daily + v_amount) > v_perm.daily_transfer_limit then
      raise exception 'daily transfer limit exceeded (including pending approvals)';
    end if;
  end if;

  if v_perm.approval_threshold is null or v_amount < v_perm.approval_threshold then
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader
    ) || jsonb_build_object('queued', false);
  end if;

  if p_as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is not an approved trader';
  end if;

  insert into public.trc_coin_treasury_pending_approvals (
    requested_by, to_user_id, amount, reason, as_trader, idempotency_key
  ) values (
    auth.uid(), p_to_user_id, v_amount, p_reason, coalesce(p_as_trader, false), v_key
  )
  returning * into v_row;

  return jsonb_build_object('queued', true, 'replayed', false, 'id', v_row.id, 'status', v_row.status);
end;
$$;

revoke all on function public.trc_coin_request_high_value_transfer(uuid, numeric, text, text, boolean)
  from public, anon;
grant execute on function public.trc_coin_request_high_value_transfer(uuid, numeric, text, text, boolean)
  to authenticated, service_role;

create or replace function public.trc_coin_decide_high_value_transfer(
  p_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_coin_treasury_pending_approvals;
  v_result jsonb;
begin
  if not private.is_platform_owner() then
    raise exception 'only platform owner can decide high-value transfers';
  end if;

  select * into v_row
  from public.trc_coin_treasury_pending_approvals
  where id = p_id
  for update;

  if not found then raise exception 'pending transfer not found'; end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', v_row.status);
  end if;

  if p_decision = 'reject' then
    update public.trc_coin_treasury_pending_approvals
    set status = 'rejected',
        decided_by = auth.uid(),
        decision_note = p_note,
        decided_at = now()
    where id = p_id;
    return jsonb_build_object('ok', true, 'status', 'rejected');
  end if;

  if p_decision <> 'approve' then
    raise exception 'decision must be approve or reject';
  end if;

  -- Re-check trader destination at approval time
  if v_row.as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = v_row.to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is no longer an approved trader';
  end if;

  v_result := public.trc_coin_treasury_transfer(
    v_row.to_user_id,
    v_row.amount,
    v_row.reason,
    v_row.idempotency_key || ':approved',
    v_row.as_trader
  );

  update public.trc_coin_treasury_pending_approvals
  set status = 'approved',
      decided_by = auth.uid(),
      decision_note = p_note,
      decided_at = now(),
      transfer_txn_id = (v_result->>'transaction_id')::uuid
  where id = p_id
    and status = 'pending';

  if not found then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', 'approved');
  end if;

  return jsonb_build_object('ok', true, 'status', 'approved', 'transfer', v_result);
end;
$$;

revoke all on function public.trc_coin_decide_high_value_transfer(uuid, text, text)
  from public, anon;
grant execute on function public.trc_coin_decide_high_value_transfer(uuid, text, text)
  to authenticated, service_role;

-- Wholesale create: enforce arg equality on idempotent replay (full body preserved)
create or replace function public.trc_coin_create_wholesale_purchase_order(
  p_coin_qty numeric,
  p_provider text,
  p_idempotency_key text,
  p_trader_user_id uuid default null
)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_trader public.trc_trader_profiles;
  v_settings public.trc_coin_finance_settings;
  v_rate numeric(24, 8);
  v_raw numeric;
  v_fiat numeric(24, 2);
  v_ref text;
  v_result jsonb;
  v_row public.trc_coin_purchase_orders;
  v_existing public.trc_coin_purchase_orders;
begin
  if auth.role() = 'service_role' then
    v_uid := p_trader_user_id;
  else
    v_uid := auth.uid();
    if p_trader_user_id is not null and p_trader_user_id is distinct from v_uid then
      raise exception 'cannot purchase for another user';
    end if;
  end if;
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'coin quantity must be positive';
  end if;
  if nullif(trim(p_idempotency_key), '') is null then
    raise exception 'idempotency key required';
  end if;

  select * into v_existing
  from public.trc_coin_purchase_orders
  where idempotency_key = p_idempotency_key;
  if found then
    if v_existing.trader_user_id is distinct from v_uid then
      raise exception 'idempotency key already used';
    end if;
    if v_existing.coin_qty is distinct from p_coin_qty
       or v_existing.provider is distinct from p_provider then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_existing;
  end if;

  select * into v_trader from public.trc_trader_profiles where user_id = v_uid;
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;
  if v_trader.status in ('suspended', 'frozen') then
    raise exception 'trader is not allowed to purchase';
  end if;

  select * into v_settings from public.trc_coin_finance_settings where id = 'trc' for update;
  if not found then
    raise exception 'finance settings are not configured';
  end if;
  if v_settings.payment_mode = 'paused' then
    raise exception 'wholesale purchases are paused';
  end if;

  if p_provider = 'paystack' then
    if v_settings.payment_mode <> 'automatic' or not v_settings.paystack_enabled then
      raise exception 'Paystack is not enabled';
    end if;
  elsif p_provider = 'korapay' then
    if v_settings.payment_mode <> 'automatic' or not v_settings.korapay_enabled then
      raise exception 'Korapay is not enabled';
    end if;
  elsif p_provider = 'manual' then
    if v_settings.payment_mode <> 'manual' then
      raise exception 'manual payment mode is not enabled';
    end if;
  else
    raise exception 'unsupported provider';
  end if;

  v_rate := v_settings.wholesale_sell_rate_ngn;
  v_raw := p_coin_qty * v_rate;
  v_fiat := round(v_raw, 2);

  if v_settings.min_order_qty is not null and p_coin_qty < v_settings.min_order_qty then
    raise exception 'quantity is below the minimum wholesale order';
  end if;
  if v_settings.max_order_qty is not null and p_coin_qty > v_settings.max_order_qty then
    raise exception 'quantity is above the maximum wholesale order';
  end if;
  if v_settings.high_value_approval_threshold is not null
     and v_fiat >= v_settings.high_value_approval_threshold
     and p_provider <> 'manual' then
    raise exception 'amount exceeds the high-value approval threshold; use manual payment for staff verification';
  end if;

  if p_provider = 'korapay' and v_raw <> trunc(v_raw) then
    raise exception 'Korapay quantity must produce a whole NGN amount at the wholesale rate';
  end if;
  if v_fiat <= 0 then
    raise exception 'wholesale fiat amount must be positive';
  end if;

  v_ref := 'PO-' || to_char(now() at time zone 'utc', 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':reserve',
    'reference', v_ref || '-RES',
    'reason', 'wholesale_reserve',
    'source_tag', 'wholesale_purchase',
    'actor_user_id', v_uid,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', -p_coin_qty),
      jsonb_build_object('account_code', 'platform:trc_coin:treasury_reservation', 'amount', p_coin_qty)
    )
  ));

  insert into public.trc_coin_purchase_orders (
    trader_user_id, coin_qty, fiat_amount, wholesale_rate_snapshot, provider,
    internal_reference, status, expires_at, reservation_txn_id,
    payment_mode_snapshot, idempotency_key
  ) values (
    v_uid, p_coin_qty, v_fiat, v_rate, p_provider,
    v_ref,
    'inventory_reserved',
    now() + interval '45 minutes',
    (v_result->>'transaction_id')::uuid,
    v_settings.payment_mode,
    p_idempotency_key
  )
  returning * into v_row;

  if p_provider <> 'manual' then
    update public.trc_coin_purchase_orders
    set status = 'payment_pending'
    where id = v_row.id
    returning * into v_row;
  end if;

  return v_row;
end;
$$;

revoke all on function public.trc_coin_create_wholesale_purchase_order(numeric, text, text, uuid)
  from public, anon;
grant execute on function public.trc_coin_create_wholesale_purchase_order(numeric, text, text, uuid)
  to authenticated, service_role;

-- Bind provider reference to the exact order under row lock
create or replace function public.trc_coin_settle_purchase_order(
  p_order_id uuid,
  p_provider_reference text default null
)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_purchase_orders;
  v_accounts jsonb;
  v_result jsonb;
  v_ref text := nullif(trim(p_provider_reference), '');
begin
  select * into v_order from public.trc_coin_purchase_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status = 'settled' then return v_order; end if;

  if auth.role() = 'service_role' then
    if v_order.status not in ('inventory_reserved', 'payment_pending', 'payment_verified') then
      raise exception 'order not settleable from status %', v_order.status;
    end if;
  elsif private.trc_coin_is_finance_reviewer() then
    if v_order.status <> 'payment_verified' then
      raise exception 'staff can only settle an order after payment is verified';
    end if;
  else
    raise exception 'settlement restricted';
  end if;

  if v_ref is not null then
    if v_order.provider_reference is not null
       and v_order.provider_reference is distinct from v_ref then
      raise exception 'provider reference does not match this order';
    end if;
    if exists (
      select 1 from public.trc_coin_purchase_orders o
      where o.provider = v_order.provider
        and o.provider_reference = v_ref
        and o.id is distinct from v_order.id
        and o.status = 'settled'
    ) then
      raise exception 'provider reference already settled on another order';
    end if;
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', v_order.internal_reference || '-SET',
    'reason', 'wholesale_purchase',
    'source_tag', 'wholesale_purchase',
    'actor_user_id', v_order.trader_user_id,
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', v_ref,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury_reservation', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_purchase_orders
  set status = 'settled',
      provider_reference = coalesce(v_ref, provider_reference),
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_settle_purchase_order(uuid, text) from public, anon;
grant execute on function public.trc_coin_settle_purchase_order(uuid, text)
  to authenticated, service_role;
