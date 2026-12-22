-- Direct member TRC Coin purchases via Paystack or Korapay.
-- These purchases are distinct from trader wholesale inventory checkout and P2P escrow.
-- Inventory is reserved from platform treasury before checkout and credited only after
-- a signed provider webhook triggers server-side provider verification.

alter table public.trc_coin_finance_settings
  add column if not exists direct_member_sell_rate_ngn numeric(24, 8) not null default 1.10;

update public.trc_coin_finance_settings
set direct_member_sell_rate_ngn = 1.10
where id = 'trc'
  and (direct_member_sell_rate_ngn is null or direct_member_sell_rate_ngn <= 0);

comment on column public.trc_coin_finance_settings.direct_member_sell_rate_ngn is
  'Member-facing direct checkout rate in NGN per TRC Coin. Separate from trader wholesale_sell_rate_ngn.';

create table if not exists public.trc_coin_member_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete restrict,
  asset_unit text not null default 'trc_coin' check (asset_unit = 'trc_coin'),
  coin_qty numeric(24, 4) not null check (coin_qty > 0),
  fiat_amount numeric(24, 2) not null check (fiat_amount > 0),
  rate_snapshot numeric(24, 8) not null check (rate_snapshot > 0),
  provider text not null check (provider in ('paystack', 'korapay')),
  internal_reference text not null unique,
  provider_reference text,
  checkout_url text,
  status text not null default 'inventory_reserved' check (status in (
    'inventory_reserved', 'payment_pending', 'settled',
    'failed', 'expired', 'cancelled', 'manual_review'
  )),
  expires_at timestamptz,
  reservation_txn_id uuid references public.trc_coin_transactions(id),
  settlement_txn_id uuid references public.trc_coin_transactions(id),
  payment_mode_snapshot text not null default 'automatic',
  metadata jsonb not null default '{}'::jsonb,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create unique index if not exists trc_coin_member_po_provider_ref_uidx
  on public.trc_coin_member_purchase_orders(provider, provider_reference)
  where provider_reference is not null;

create index if not exists trc_coin_member_po_user_created_idx
  on public.trc_coin_member_purchase_orders(user_id, created_at desc);

create index if not exists trc_coin_member_po_recovery_idx
  on public.trc_coin_member_purchase_orders(status, created_at)
  where status in ('inventory_reserved', 'payment_pending');

alter table public.trc_coin_member_purchase_orders enable row level security;
revoke all on public.trc_coin_member_purchase_orders from public, anon;
revoke insert, update, delete on public.trc_coin_member_purchase_orders from authenticated;
grant select on public.trc_coin_member_purchase_orders to authenticated;
grant all on public.trc_coin_member_purchase_orders to service_role;

drop policy if exists trc_coin_member_purchase_orders_select_own
  on public.trc_coin_member_purchase_orders;
create policy trc_coin_member_purchase_orders_select_own
  on public.trc_coin_member_purchase_orders
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

alter table public.trc_coin_payment_events
  add column if not exists member_purchase_order_id uuid
  references public.trc_coin_member_purchase_orders(id) on delete set null;

create index if not exists trc_coin_payment_events_member_order_idx
  on public.trc_coin_payment_events(member_purchase_order_id)
  where member_purchase_order_id is not null;

create or replace function public.trc_coin_create_member_direct_purchase_order(
  p_coin_qty numeric,
  p_provider text,
  p_idempotency_key text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_settings public.trc_coin_finance_settings;
  v_rate numeric(24, 8);
  v_fiat numeric(24, 2);
  v_ref text;
  v_result jsonb;
  v_row public.trc_coin_member_purchase_orders;
  v_existing public.trc_coin_member_purchase_orders;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'coin quantity must be positive';
  end if;
  if nullif(trim(p_idempotency_key), '') is null then
    raise exception 'idempotency key required';
  end if;
  if p_provider not in ('paystack', 'korapay') then
    raise exception 'unsupported direct purchase provider';
  end if;

  select * into v_existing
  from public.trc_coin_member_purchase_orders
  where idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing.user_id is distinct from v_uid
       or v_existing.coin_qty is distinct from p_coin_qty
       or v_existing.provider is distinct from p_provider then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_existing;
  end if;

  select * into v_settings
  from public.trc_coin_finance_settings
  where id = 'trc'
  for update;
  if not found then
    raise exception 'TRC finance settings are not configured';
  end if;
  if v_settings.payment_mode <> 'automatic' then
    raise exception 'Direct online coin purchases are not currently available';
  end if;
  if p_provider = 'paystack' and not v_settings.paystack_enabled then
    raise exception 'Paystack direct checkout is disabled';
  end if;
  if p_provider = 'korapay' and not v_settings.korapay_enabled then
    raise exception 'Korapay direct checkout is disabled';
  end if;

  v_rate := v_settings.direct_member_sell_rate_ngn;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Direct member TRC Coin rate is not configured';
  end if;
  if v_settings.min_order_qty is not null and p_coin_qty < v_settings.min_order_qty then
    raise exception 'Quantity is below the minimum direct purchase order';
  end if;
  if v_settings.max_order_qty is not null and p_coin_qty > v_settings.max_order_qty then
    raise exception 'Quantity is above the maximum direct purchase order';
  end if;

  v_fiat := round(p_coin_qty * v_rate, 2);
  if v_fiat <= 0 then
    raise exception 'Direct purchase amount must be positive';
  end if;
  if p_provider = 'paystack' and v_fiat < 50 then
    raise exception 'Paystack direct purchases must be at least ₦50.00';
  end if;
  if v_settings.high_value_approval_threshold is not null
     and v_fiat >= v_settings.high_value_approval_threshold then
    raise exception 'Direct purchase amount exceeds the automatic checkout approval threshold';
  end if;
  if p_provider = 'korapay' and v_fiat <> trunc(v_fiat) then
    raise exception 'Korapay requires a whole-naira amount at the direct TRC rate; adjust the coin quantity';
  end if;

  v_ref := 'MD-' ||
    to_char(now() at time zone 'utc', 'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':reserve',
    'reference', v_ref || '-RES',
    'reason', 'member_direct_purchase_reserve',
    'source_tag', 'member_direct_purchase',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'provider', p_provider,
      'coin_qty', p_coin_qty,
      'rate_ngn', v_rate,
      'fiat_amount_ngn', v_fiat
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', -p_coin_qty,
        'reason', 'reserve_direct_member_coin_purchase'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury_reservation',
        'amount', p_coin_qty,
        'reason', 'reserve_direct_member_coin_purchase'
      )
    )
  ));

  insert into public.trc_coin_member_purchase_orders (
    user_id, coin_qty, fiat_amount, rate_snapshot, provider,
    internal_reference, status, expires_at, reservation_txn_id,
    payment_mode_snapshot, metadata, idempotency_key
  ) values (
    v_uid, p_coin_qty, v_fiat, v_rate, p_provider,
    v_ref, 'inventory_reserved', now() + interval '45 minutes',
    (v_result->>'transaction_id')::uuid,
    v_settings.payment_mode,
    jsonb_build_object('checkout_kind', 'direct_member', 'provider', p_provider),
    p_idempotency_key
  )
  returning * into v_row;

  update public.trc_coin_member_purchase_orders
  set status = 'payment_pending'
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_coin_create_member_direct_purchase_order(numeric, text, text)
  from public, anon;
grant execute on function public.trc_coin_create_member_direct_purchase_order(numeric, text, text)
  to authenticated, service_role;

create or replace function public.trc_coin_stamp_member_direct_purchase_provider_reference(
  p_order_id uuid,
  p_provider_reference text,
  p_checkout_url text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_member_purchase_orders;
  v_reference text := nullif(trim(p_provider_reference), '');
  v_checkout_url text := nullif(trim(p_checkout_url), '');
begin
  if coalesce((select auth.jwt()->>'role'), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if v_reference is null then
    raise exception 'provider reference is required';
  end if;

  select * into v_order
  from public.trc_coin_member_purchase_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'direct purchase order not found'; end if;
  if v_order.status not in ('payment_pending', 'manual_review') then
    raise exception 'direct purchase order is not awaiting checkout or reconciliation';
  end if;
  if v_order.provider_reference is not null
     and v_order.provider_reference is distinct from v_reference then
    raise exception 'provider reference is already stamped differently';
  end if;
  if v_order.provider_reference is not null
     and v_order.checkout_url is not null then
    return v_order;
  end if;
  if exists (
    select 1
    from public.trc_coin_member_purchase_orders o
    where o.provider = v_order.provider
      and o.provider_reference = v_reference
      and o.id <> v_order.id
  ) then
    raise exception 'provider reference already belongs to another direct purchase';
  end if;

  update public.trc_coin_member_purchase_orders
  set provider_reference = v_reference,
      checkout_url = coalesce(v_checkout_url, checkout_url)
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.trc_coin_stamp_member_direct_purchase_provider_reference(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.trc_coin_stamp_member_direct_purchase_provider_reference(uuid, text, text)
  to service_role;

create or replace function public.trc_coin_release_member_direct_purchase_reservation(
  p_order_id uuid,
  p_terminal_status text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_member_purchase_orders;
  v_result jsonb;
begin
  if coalesce((select auth.jwt()->>'role'), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_terminal_status not in ('failed', 'expired', 'cancelled') then
    raise exception 'invalid terminal status for reservation release';
  end if;

  select * into v_order
  from public.trc_coin_member_purchase_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'direct purchase order not found'; end if;
  if v_order.status in ('failed', 'expired', 'cancelled') then
    return v_order;
  end if;
  if v_order.status = 'settled' then
    raise exception 'settled direct purchase cannot release its inventory reservation';
  end if;
  if v_order.status not in ('inventory_reserved', 'payment_pending', 'manual_review') then
    raise exception 'direct purchase order cannot be released from status %', v_order.status;
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':release',
    'reference', v_order.internal_reference || '-REL',
    'reason', 'member_direct_purchase_reservation_release',
    'source_tag', 'member_direct_purchase',
    'actor_user_id', v_order.user_id,
    'metadata', jsonb_build_object(
      'direct_purchase_order_id', v_order.id,
      'terminal_status', p_terminal_status
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury_reservation',
        'amount', -v_order.coin_qty,
        'reason', 'release_unsettled_direct_purchase_reservation'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', v_order.coin_qty,
        'reason', 'return_unsettled_direct_purchase_inventory'
      )
    )
  ));

  update public.trc_coin_member_purchase_orders
  set status = p_terminal_status
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.trc_coin_release_member_direct_purchase_reservation(uuid, text)
  from public, anon, authenticated;
grant execute on function public.trc_coin_release_member_direct_purchase_reservation(uuid, text)
  to service_role;

create or replace function public.trc_coin_settle_member_direct_purchase_order(
  p_order_id uuid,
  p_provider_reference text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_member_purchase_orders;
  v_accounts jsonb;
  v_result jsonb;
  v_reference text := nullif(trim(p_provider_reference), '');
begin
  if coalesce((select auth.jwt()->>'role'), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if v_reference is null then raise exception 'verified provider reference is required'; end if;

  select * into v_order
  from public.trc_coin_member_purchase_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'direct purchase order not found'; end if;
  if v_order.status = 'settled' then return v_order; end if;
  if v_order.status not in ('payment_pending', 'manual_review') then
    raise exception 'direct purchase order is not settleable from status %', v_order.status;
  end if;
  if v_order.provider_reference is null or v_order.provider_reference is distinct from v_reference then
    raise exception 'provider reference does not match this direct purchase';
  end if;
  if exists (
    select 1
    from public.trc_coin_member_purchase_orders o
    where o.provider = v_order.provider
      and o.provider_reference = v_reference
      and o.id <> v_order.id
      and o.status = 'settled'
  ) then
    raise exception 'provider reference already settled on another direct purchase';
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.user_id, false);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', v_order.internal_reference || '-SET',
    'reason', 'member_direct_coin_purchase',
    'source_tag', 'member_direct_purchase',
    'actor_user_id', v_order.user_id,
    'counterparty_user_id', v_order.user_id,
    'external_reference', v_reference,
    'metadata', jsonb_build_object(
      'direct_purchase_order_id', v_order.id,
      'provider', v_order.provider,
      'coin_qty', v_order.coin_qty,
      'rate_ngn', v_order.rate_snapshot,
      'fiat_amount_ngn', v_order.fiat_amount
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury_reservation',
        'amount', -v_order.coin_qty,
        'reason', 'settle_direct_member_coin_purchase'
      ),
      jsonb_build_object(
        'account_code', v_accounts->>'wallet_code',
        'amount', v_order.coin_qty,
        'reason', 'credit_member_ordinary_wallet_from_direct_purchase'
      )
    )
  ));

  update public.trc_coin_member_purchase_orders
  set status = 'settled',
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_settle_member_direct_purchase_order(uuid, text)
  from public, anon, authenticated;
grant execute on function public.trc_coin_settle_member_direct_purchase_order(uuid, text)
  to service_role;

comment on table public.trc_coin_member_purchase_orders is
  'Direct member TRC Coin purchases paid via Paystack or Korapay; separate from approved-trader wholesale orders and P2P escrow.';
