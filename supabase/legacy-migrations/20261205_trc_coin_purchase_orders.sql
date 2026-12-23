-- Phase 3: wholesale purchase orders + payment events
-- Target: jjpuqygbteoqeutgvuab
-- Does not create opening supply. Clients cannot write these tables.

create or replace function private.trc_coin_is_finance_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_owner()
    or exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.role in ('chief_moderator', 'moderator')
    );
$$;

revoke all on function private.trc_coin_is_finance_reviewer() from public, anon;
grant execute on function private.trc_coin_is_finance_reviewer() to authenticated, service_role;

create table if not exists public.trc_coin_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  trader_user_id uuid not null references public.profiles(id) on delete restrict,
  asset_unit text not null default 'trc_coin' check (asset_unit = 'trc_coin'),
  coin_qty numeric(24, 4) not null check (coin_qty > 0),
  fiat_amount numeric(24, 2) not null check (fiat_amount > 0),
  wholesale_rate_snapshot numeric(24, 8) not null,
  provider text not null check (provider in ('paystack', 'korapay', 'manual')),
  internal_reference text not null unique,
  provider_reference text,
  status text not null default 'created' check (status in (
    'created', 'inventory_reserved', 'payment_pending', 'payment_verified',
    'settled', 'failed', 'expired', 'cancelled', 'reversed', 'manual_review'
  )),
  expires_at timestamptz,
  evidence_path text,
  transfer_reference text,
  reservation_txn_id uuid references public.trc_coin_transactions(id),
  settlement_txn_id uuid references public.trc_coin_transactions(id),
  payment_mode_snapshot text not null default 'automatic',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  idempotency_key text not null unique
);

create unique index if not exists trc_coin_po_provider_ref_uidx
  on public.trc_coin_purchase_orders (provider, provider_reference)
  where provider_reference is not null;

create table if not exists public.trc_coin_payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  provider_event_id text,
  provider_reference text,
  payload jsonb not null default '{}'::jsonb,
  processing_status text not null default 'received' check (processing_status in (
    'received', 'processed', 'ignored', 'failed'
  )),
  purchase_order_id uuid references public.trc_coin_purchase_orders(id) on delete set null,
  error_message text,
  created_at timestamptz not null default now(),
  unique (provider, provider_event_id)
);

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

  -- Korapay charges whole NGN only. Compare the unrounded numeric product, not a float.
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

revoke all on function public.trc_coin_create_wholesale_purchase_order(numeric, text, text, uuid) from public, anon;
grant execute on function public.trc_coin_create_wholesale_purchase_order(numeric, text, text, uuid) to authenticated, service_role;

create or replace function public.trc_coin_release_purchase_reservation(p_order_id uuid, p_terminal_status text)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_purchase_orders;
  v_result jsonb;
begin
  if p_terminal_status not in ('failed', 'expired', 'cancelled', 'reversed') then
    raise exception 'invalid terminal status';
  end if;

  select * into v_order from public.trc_coin_purchase_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from v_order.trader_user_id
     and not private.trc_coin_is_finance_reviewer() then
    raise exception 'cannot release this reservation';
  end if;
  if v_order.status = 'settled' then return v_order; end if;
  if v_order.status in ('failed', 'expired', 'cancelled', 'reversed') then return v_order; end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':release:' || p_terminal_status,
    'reference', v_order.internal_reference || '-REL',
    'reason', 'wholesale_release',
    'source_tag', 'wholesale_purchase',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_order.trader_user_id,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury_reservation', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_purchase_orders
  set status = p_terminal_status,
      metadata = metadata || jsonb_build_object('release_txn', v_result->>'transaction_id')
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_release_purchase_reservation(uuid, text) from public, anon;
grant execute on function public.trc_coin_release_purchase_reservation(uuid, text) to authenticated, service_role;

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

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', v_order.internal_reference || '-SET',
    'reason', 'wholesale_purchase',
    'source_tag', 'wholesale_purchase',
    'actor_user_id', v_order.trader_user_id,
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', p_provider_reference,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury_reservation', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_purchase_orders
  set status = 'settled',
      provider_reference = coalesce(p_provider_reference, provider_reference),
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_settle_purchase_order(uuid, text) from public, anon;
grant execute on function public.trc_coin_settle_purchase_order(uuid, text) to authenticated, service_role;

create or replace function public.trc_coin_submit_manual_purchase_evidence(
  p_order_id uuid,
  p_evidence_path text,
  p_transfer_reference text
)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_purchase_orders;
begin
  select * into v_order from public.trc_coin_purchase_orders where id = p_order_id for update;
  if not found or (auth.role() is distinct from 'service_role' and v_order.trader_user_id <> auth.uid()) then
    raise exception 'order not found';
  end if;
  if v_order.provider <> 'manual' then
    raise exception 'not a manual order';
  end if;
  if v_order.status not in ('inventory_reserved', 'payment_pending', 'manual_review') then
    raise exception 'order is not awaiting manual evidence';
  end if;
  if p_evidence_path is null
     or btrim(p_evidence_path) = ''
     or p_evidence_path ~* '^https?://'
     or position('..' in p_evidence_path) > 0 then
    raise exception 'evidence must be a private storage path, not a public URL';
  end if;

  update public.trc_coin_purchase_orders
  set evidence_path = p_evidence_path,
      transfer_reference = p_transfer_reference,
      status = 'manual_review'
  where id = p_order_id
  returning * into v_order;

  -- Evidence alone never settles.
  return v_order;
end;
$$;

revoke all on function public.trc_coin_submit_manual_purchase_evidence(uuid, text, text) from public, anon;
grant execute on function public.trc_coin_submit_manual_purchase_evidence(uuid, text, text) to authenticated, service_role;

create or replace function public.trc_coin_approve_manual_purchase(
  p_order_id uuid,
  p_bank_confirmation_ref text
)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' and not private.trc_coin_is_finance_reviewer() then
    raise exception 'only owner or finance reviewers can approve manual purchases';
  end if;
  if nullif(trim(p_bank_confirmation_ref), '') is null then
    raise exception 'bank confirmation reference required';
  end if;

  update public.trc_coin_purchase_orders
  set status = 'payment_verified',
      transfer_reference = p_bank_confirmation_ref
  where id = p_order_id
    and status = 'manual_review';

  if not found then
    raise exception 'order is not awaiting manual review';
  end if;

  return public.trc_coin_settle_purchase_order(p_order_id, p_bank_confirmation_ref);
end;
$$;

revoke all on function public.trc_coin_approve_manual_purchase(uuid, text) from public, anon;
grant execute on function public.trc_coin_approve_manual_purchase(uuid, text) to authenticated, service_role;

alter table public.trc_coin_purchase_orders enable row level security;
alter table public.trc_coin_payment_events enable row level security;

create policy trc_po_select on public.trc_coin_purchase_orders
  for select to authenticated
  using (trader_user_id = auth.uid() or private.trc_coin_is_finance_reviewer());

create policy trc_payment_events_select on public.trc_coin_payment_events
  for select to authenticated
  using (private.trc_coin_is_finance_reviewer());

revoke all on public.trc_coin_purchase_orders from public, anon;
revoke insert, update, delete on public.trc_coin_purchase_orders from authenticated;
grant select on public.trc_coin_purchase_orders to authenticated;
grant all on public.trc_coin_purchase_orders to service_role;

revoke all on public.trc_coin_payment_events from public, anon;
revoke insert, update, delete on public.trc_coin_payment_events from authenticated;
grant select on public.trc_coin_payment_events to authenticated;
grant all on public.trc_coin_payment_events to service_role;
