-- Phase 2: traders, treasury permissions, finance settings, buybacks
-- Target project: jjpuqygbteoqeutgvuab only
-- Does not create opening supply. No client writes. KYC paths are private.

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

create or replace function public.trc_coin_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_platform_owner();
$$;

revoke all on function public.trc_coin_is_owner() from public, anon;
grant execute on function public.trc_coin_is_owner() to authenticated, service_role;

create table if not exists public.trc_coin_finance_settings (
  id text primary key default 'trc' check (id = 'trc'),
  wholesale_sell_rate_ngn numeric(24, 8) not null default 0.80 check (wholesale_sell_rate_ngn > 0),
  wholesale_buyback_rate_ngn numeric(24, 8) check (wholesale_buyback_rate_ngn is null or wholesale_buyback_rate_ngn > 0),
  payment_mode text not null default 'paused' check (payment_mode in ('automatic', 'manual', 'paused')),
  paystack_enabled boolean not null default false,
  korapay_enabled boolean not null default false,
  high_value_approval_threshold numeric(24, 4),
  manual_bank_name text,
  manual_account_number text,
  manual_account_name text,
  manual_payment_instructions text,
  min_trader_buy_rate numeric(24, 8),
  max_trader_buy_rate numeric(24, 8),
  min_trader_sell_rate numeric(24, 8),
  max_trader_sell_rate numeric(24, 8),
  max_spread numeric(24, 8),
  min_order_qty numeric(24, 4) default 1,
  max_order_qty numeric(24, 4),
  rate_change_cooldown_seconds integer not null default 300,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.trc_coin_finance_settings (id)
values ('trc')
on conflict (id) do nothing;

create table if not exists public.trc_coin_treasury_permissions (
  id uuid primary key default gen_random_uuid(),
  grantee_user_id uuid not null references public.profiles(id) on delete cascade,
  can_transfer boolean not null default false,
  can_view_treasury boolean not null default false,
  can_view_history boolean not null default false,
  max_transaction_amount numeric(24, 4),
  daily_transfer_limit numeric(24, 4),
  approval_threshold numeric(24, 4),
  expires_at timestamptz,
  active boolean not null default true,
  revoked_at timestamptz,
  granted_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (grantee_user_id)
);

create table if not exists public.trc_trader_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  legal_name text not null,
  username text not null,
  nationality text not null,
  country_of_operation text not null,
  address text,
  contact_json jsonb not null default '{}'::jsonb,
  trading_experience text,
  payment_methods jsonb not null default '[]'::jsonb,
  settlement_json jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in (
    'draft', 'submitted', 'pending_review', 'approved', 'rejected', 'suspended', 'frozen'
  )),
  rejection_reason text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_trader_documents (
  id uuid primary key default gen_random_uuid(),
  trader_profile_id uuid not null references public.trc_trader_profiles(id) on delete cascade,
  doc_type text not null,
  storage_path text not null check (
    storage_path !~* '^https?://' and position('..' in storage_path) = 0
  ),
  mime_type text,
  uploaded_at timestamptz not null default now()
);

create table if not exists public.trc_trader_review_events (
  id uuid primary key default gen_random_uuid(),
  trader_profile_id uuid not null references public.trc_trader_profiles(id) on delete cascade,
  reviewer_id uuid references public.profiles(id) on delete set null,
  from_status text,
  to_status text not null,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_coin_buyback_orders (
  id uuid primary key default gen_random_uuid(),
  trader_user_id uuid not null references public.profiles(id) on delete restrict,
  coin_qty numeric(24, 4) not null check (coin_qty > 0),
  rate_snapshot numeric(24, 8) not null,
  fiat_amount numeric(24, 2) not null,
  status text not null default 'reserved' check (status in (
    'reserved', 'awaiting_bank_payment', 'paid', 'settled', 'cancelled', 'failed'
  )),
  bank_payment_ref text,
  reservation_txn_id uuid references public.trc_coin_transactions(id),
  settlement_txn_id uuid references public.trc_coin_transactions(id),
  idempotency_key text not null unique,
  confirmed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create or replace function private.trc_coin_active_treasury_perm(p_user_id uuid)
returns public.trc_coin_treasury_permissions
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row public.trc_coin_treasury_permissions;
begin
  select * into v_row
  from public.trc_coin_treasury_permissions
  where grantee_user_id = p_user_id
    and active = true
    and revoked_at is null
    and (expires_at is null or expires_at > now());
  return v_row;
end;
$$;

create or replace function public.trc_coin_grant_treasury_permission(
  p_grantee uuid,
  p_can_transfer boolean,
  p_can_view_treasury boolean,
  p_can_view_history boolean,
  p_max_transaction_amount numeric default null,
  p_daily_transfer_limit numeric default null,
  p_approval_threshold numeric default null,
  p_expires_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not private.is_platform_owner() then
    raise exception 'only the platform owner can grant treasury permissions';
  end if;

  insert into public.trc_coin_treasury_permissions (
    grantee_user_id, can_transfer, can_view_treasury, can_view_history,
    max_transaction_amount, daily_transfer_limit, approval_threshold,
    expires_at, active, granted_by
  ) values (
    p_grantee, p_can_transfer, p_can_view_treasury, p_can_view_history,
    p_max_transaction_amount, p_daily_transfer_limit, p_approval_threshold,
    p_expires_at, true, auth.uid()
  )
  on conflict (grantee_user_id) do update set
    can_transfer = excluded.can_transfer,
    can_view_treasury = excluded.can_view_treasury,
    can_view_history = excluded.can_view_history,
    max_transaction_amount = excluded.max_transaction_amount,
    daily_transfer_limit = excluded.daily_transfer_limit,
    approval_threshold = excluded.approval_threshold,
    expires_at = excluded.expires_at,
    active = true,
    revoked_at = null,
    granted_by = auth.uid()
  returning id into v_id;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values ('treasury_permission_granted', auth.uid(), p_grantee, 'trc_coin_treasury_permissions', v_id::text, '{}'::jsonb);

  return v_id;
end;
$$;

revoke all on function public.trc_coin_grant_treasury_permission(uuid, boolean, boolean, boolean, numeric, numeric, numeric, timestamptz) from public, anon;
grant execute on function public.trc_coin_grant_treasury_permission(uuid, boolean, boolean, boolean, numeric, numeric, numeric, timestamptz) to authenticated, service_role;

create or replace function public.trc_coin_revoke_treasury_permission(p_grantee uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_owner() then
    raise exception 'only the platform owner can revoke treasury permissions';
  end if;

  update public.trc_coin_treasury_permissions
  set active = false,
      revoked_at = now()
  where grantee_user_id = p_grantee;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values ('treasury_permission_revoked', auth.uid(), p_grantee, 'trc_coin_treasury_permissions', p_grantee::text, '{}'::jsonb);
end;
$$;

revoke all on function public.trc_coin_revoke_treasury_permission(uuid) from public, anon;
grant execute on function public.trc_coin_revoke_treasury_permission(uuid) to authenticated, service_role;

create or replace function public.trc_coin_treasury_transfer(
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
  v_is_owner boolean := private.is_platform_owner() or auth.role() = 'service_role';
  v_amount numeric(24, 4) := p_amount;
  v_daily numeric(24, 4) := 0;
  v_dest jsonb;
  v_dest_code text;
  v_result jsonb;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    raise exception 'sign in required';
  end if;

  if v_amount is null or v_amount <= 0 then
    raise exception 'transfer amount must be positive';
  end if;

  if nullif(trim(p_reason), '') is null then
    raise exception 'transaction reason required';
  end if;

  if not v_is_owner then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not v_perm.can_transfer then
      raise exception 'treasury transfer permission denied';
    end if;
    if v_perm.max_transaction_amount is not null and v_amount > v_perm.max_transaction_amount then
      raise exception 'amount exceeds granted max transaction limit';
    end if;
    if v_perm.approval_threshold is not null and v_amount >= v_perm.approval_threshold then
      raise exception 'amount requires platform owner approval';
    end if;
    if v_perm.daily_transfer_limit is not null then
      select coalesce(sum(e.amount), 0) into v_daily
      from public.trc_coin_entries e
      join public.trc_coin_transactions t on t.id = e.transaction_id
      join public.trc_coin_accounts a on a.id = e.account_id
      where t.actor_user_id = auth.uid()
        and t.reason = 'treasury_transfer'
        and t.status = 'committed'
        and t.created_at >= (date_trunc('day', (now() at time zone 'utc')) at time zone 'utc')
        and a.code = 'platform:trc_coin:treasury'
        and e.amount < 0;
      if (abs(v_daily) + v_amount) > v_perm.daily_transfer_limit then
        raise exception 'daily transfer limit exceeded';
      end if;
    end if;
  end if;

  if not exists (select 1 from public.profiles where id = p_to_user_id) then
    raise exception 'recipient profile not found';
  end if;
  if p_as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is not an approved trader';
  end if;

  v_dest := public.trc_coin_ensure_user_accounts(p_to_user_id, p_as_trader);
  v_dest_code := v_dest->>'wallet_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key,
    'reference', 'TREASURY-XFER-' || substr(p_idempotency_key, 1, 24),
    'reason', 'treasury_transfer',
    'source_tag', 'treasury_transfer',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', p_to_user_id,
    'metadata', jsonb_build_object('note', p_reason),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', -v_amount),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_amount)
    )
  ));

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values (
    'treasury_transfer',
    auth.uid(),
    p_to_user_id,
    'trc_coin_transactions',
    v_result->>'transaction_id',
    jsonb_build_object('amount', v_amount, 'reason', p_reason, 'idempotency_key', p_idempotency_key)
  );

  return v_result;
end;
$$;

revoke all on function public.trc_coin_treasury_transfer(uuid, numeric, text, text, boolean) from public, anon;
grant execute on function public.trc_coin_treasury_transfer(uuid, numeric, text, text, boolean) to authenticated, service_role;

create or replace function public.trc_trader_submit_application(p_payload jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_uid uuid;
begin
  v_uid := case
    when auth.role() = 'service_role' then nullif(p_payload->>'user_id', '')::uuid
    else auth.uid()
  end;
  if v_uid is null then
    raise exception 'sign in required';
  end if;
  if nullif(btrim(p_payload->>'legal_name'), '') is null
     or nullif(btrim(p_payload->>'username'), '') is null
     or nullif(btrim(p_payload->>'nationality'), '') is null
     or nullif(btrim(p_payload->>'country_of_operation'), '') is null then
    raise exception 'legal name, username, nationality, and country of operation are required';
  end if;

  insert into public.trc_trader_profiles (
    user_id, legal_name, username, nationality, country_of_operation,
    address, contact_json, trading_experience, payment_methods, settlement_json, status
  ) values (
    v_uid,
    p_payload->>'legal_name',
    p_payload->>'username',
    p_payload->>'nationality',
    p_payload->>'country_of_operation',
    coalesce(p_payload->>'address', p_payload->>'address_text'),
    coalesce(p_payload->'contact_json', '{}'::jsonb),
    p_payload->>'trading_experience',
    coalesce(p_payload->'payment_methods', '[]'::jsonb),
    coalesce(p_payload->'settlement_json', '{}'::jsonb),
    'submitted'
  )
  on conflict (user_id) do update set
    legal_name = excluded.legal_name,
    username = excluded.username,
    nationality = excluded.nationality,
    country_of_operation = excluded.country_of_operation,
    address = excluded.address,
    contact_json = excluded.contact_json,
    trading_experience = excluded.trading_experience,
    payment_methods = excluded.payment_methods,
    settlement_json = excluded.settlement_json,
    status = case
      when public.trc_trader_profiles.status in ('approved', 'suspended', 'frozen') then public.trc_trader_profiles.status
      else 'submitted'
    end,
    updated_at = now()
  where public.trc_trader_profiles.status in ('draft', 'submitted', 'pending_review', 'rejected')
  returning id into v_id;

  if v_id is null then
    raise exception 'trader application cannot be edited in its current status';
  end if;

  insert into public.trc_trader_review_events(trader_profile_id, reviewer_id, from_status, to_status, reason)
  values (v_id, v_uid, 'draft', 'submitted', 'application submitted');

  return v_id;
end;
$$;

revoke all on function public.trc_trader_submit_application(jsonb) from public, anon;
grant execute on function public.trc_trader_submit_application(jsonb) to authenticated, service_role;

create or replace function public.trc_trader_review_application(
  p_profile_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_trader_profiles;
  v_to text;
begin
  if auth.role() is distinct from 'service_role' and not private.trc_coin_is_finance_reviewer() then
    raise exception 'not authorised to review traders';
  end if;
  if p_decision in ('reject', 'rejected') and nullif(trim(p_reason), '') is null then
    raise exception 'rejection reason required';
  end if;

  select * into v_row from public.trc_trader_profiles where id = p_profile_id for update;
  if not found then raise exception 'trader profile not found'; end if;

  v_to := case lower(trim(p_decision))
    when 'approve' then 'approved'
    when 'approved' then 'approved'
    when 'reject' then 'rejected'
    when 'rejected' then 'rejected'
    when 'suspend' then 'suspended'
    when 'suspended' then 'suspended'
    when 'freeze' then 'frozen'
    when 'frozen' then 'frozen'
    when 'request_info' then 'pending_review'
    else null
  end;

  if v_to is null then raise exception 'invalid decision'; end if;

  update public.trc_trader_profiles
  set status = v_to,
      rejection_reason = case when v_to = 'rejected' then p_reason else rejection_reason end,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      verified_at = case when v_to = 'approved' then now() else verified_at end,
      updated_at = now()
  where id = p_profile_id;

  if v_to = 'approved' then
    perform public.trc_coin_ensure_user_accounts(v_row.user_id, true);
  end if;

  insert into public.trc_trader_review_events(trader_profile_id, reviewer_id, from_status, to_status, reason)
  values (p_profile_id, auth.uid(), v_row.status, v_to, p_reason);

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values ('trader_review', auth.uid(), v_row.user_id, 'trc_trader_profiles', p_profile_id::text,
    jsonb_build_object('decision', p_decision, 'to', v_to, 'reason', p_reason));
end;
$$;

revoke all on function public.trc_trader_review_application(uuid, text, text) from public, anon;
grant execute on function public.trc_trader_review_application(uuid, text, text) to authenticated, service_role;

create or replace function public.trc_coin_update_finance_settings(p_patch jsonb)
returns public.trc_coin_finance_settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_coin_finance_settings;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'only the platform owner can change finance settings';
  end if;
  if p_patch ? 'payment_mode'
     and coalesce(p_patch->>'payment_mode', '') not in ('automatic', 'manual', 'paused') then
    raise exception 'payment_mode must be automatic, manual, or paused';
  end if;

  update public.trc_coin_finance_settings s
  set wholesale_sell_rate_ngn = coalesce((p_patch->>'wholesale_sell_rate_ngn')::numeric, s.wholesale_sell_rate_ngn),
      wholesale_buyback_rate_ngn = case
        when p_patch ? 'wholesale_buyback_rate_ngn' then nullif(p_patch->>'wholesale_buyback_rate_ngn', '')::numeric
        else s.wholesale_buyback_rate_ngn
      end,
      payment_mode = coalesce(p_patch->>'payment_mode', s.payment_mode),
      paystack_enabled = coalesce((p_patch->>'paystack_enabled')::boolean, s.paystack_enabled),
      korapay_enabled = coalesce((p_patch->>'korapay_enabled')::boolean, s.korapay_enabled),
      high_value_approval_threshold = coalesce((p_patch->>'high_value_approval_threshold')::numeric, s.high_value_approval_threshold),
      manual_bank_name = coalesce(p_patch->>'manual_bank_name', s.manual_bank_name),
      manual_account_number = coalesce(p_patch->>'manual_account_number', s.manual_account_number),
      manual_account_name = coalesce(p_patch->>'manual_account_name', s.manual_account_name),
      manual_payment_instructions = coalesce(p_patch->>'manual_payment_instructions', s.manual_payment_instructions),
      min_trader_buy_rate = coalesce((p_patch->>'min_trader_buy_rate')::numeric, s.min_trader_buy_rate),
      max_trader_buy_rate = coalesce((p_patch->>'max_trader_buy_rate')::numeric, s.max_trader_buy_rate),
      min_trader_sell_rate = coalesce((p_patch->>'min_trader_sell_rate')::numeric, s.min_trader_sell_rate),
      max_trader_sell_rate = coalesce((p_patch->>'max_trader_sell_rate')::numeric, s.max_trader_sell_rate),
      max_spread = coalesce((p_patch->>'max_spread')::numeric, s.max_spread),
      min_order_qty = coalesce((p_patch->>'min_order_qty')::numeric, s.min_order_qty),
      max_order_qty = coalesce((p_patch->>'max_order_qty')::numeric, s.max_order_qty),
      updated_at = now(),
      updated_by = auth.uid()
  where id = 'trc'
  returning * into v_row;

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('finance_settings_updated', auth.uid(), 'trc_coin_finance_settings', 'trc', p_patch);

  return v_row;
end;
$$;

revoke all on function public.trc_coin_update_finance_settings(jsonb) from public, anon;
grant execute on function public.trc_coin_update_finance_settings(jsonb) to authenticated, service_role;

create or replace function public.trc_coin_create_buyback_order(
  p_coin_qty numeric,
  p_idempotency_key text,
  p_trader_user_id uuid default null
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  v_trader public.trc_trader_profiles;
  v_settings public.trc_coin_finance_settings;
  v_rate numeric(24, 8);
  v_fiat numeric(24, 2);
  v_accounts jsonb;
  v_result jsonb;
  v_row public.trc_coin_buyback_orders;
begin
  if auth.role() = 'service_role' then
    v_uid := p_trader_user_id;
  else
    v_uid := auth.uid();
    if p_trader_user_id is not null and p_trader_user_id is distinct from v_uid then
      raise exception 'cannot create a buyback for another user';
    end if;
  end if;
  if v_uid is null then
    raise exception 'sign in required';
  end if;
  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'coin quantity must be positive';
  end if;
  if nullif(btrim(p_idempotency_key), '') is null then
    raise exception 'idempotency key required';
  end if;

  select * into v_row
  from public.trc_coin_buyback_orders
  where idempotency_key = p_idempotency_key;
  if found then
    if v_row.trader_user_id is distinct from v_uid then
      raise exception 'idempotency key already used';
    end if;
    return v_row;
  end if;

  select * into v_trader from public.trc_trader_profiles where user_id = v_uid;
  if not found or v_trader.status <> 'approved' then
    raise exception 'approved trader required';
  end if;

  select * into v_settings from public.trc_coin_finance_settings where id = 'trc';
  if not found or v_settings.id is null or v_settings.wholesale_buyback_rate_ngn is null then
    raise exception 'buyback rate is not configured';
  end if;

  v_rate := v_settings.wholesale_buyback_rate_ngn;
  v_fiat := round(p_coin_qty * v_rate, 2);
  v_accounts := public.trc_coin_ensure_user_accounts(v_uid, true);

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':reserve',
    'reference', 'BUYBACK-RES-' || substr(p_idempotency_key, 1, 20),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback',
    'actor_user_id', v_uid,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', -p_coin_qty),
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', p_coin_qty)
    )
  ));

  insert into public.trc_coin_buyback_orders (
    trader_user_id, coin_qty, rate_snapshot, fiat_amount, status,
    reservation_txn_id, idempotency_key
  ) values (
    v_uid, p_coin_qty, v_rate, v_fiat, 'awaiting_bank_payment',
    (v_result->>'transaction_id')::uuid, p_idempotency_key
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_coin_create_buyback_order(numeric, text, uuid) from public, anon;
grant execute on function public.trc_coin_create_buyback_order(numeric, text, uuid) to authenticated, service_role;

create or replace function public.trc_coin_confirm_buyback_payment(
  p_order_id uuid,
  p_bank_payment_ref text
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_buyback_orders;
  v_accounts jsonb;
  v_result jsonb;
  v_perm public.trc_coin_treasury_permissions;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not v_perm.can_transfer then
      raise exception 'not authorised to confirm buyback';
    end if;
  end if;

  if nullif(trim(p_bank_payment_ref), '') is null then
    raise exception 'bank payment reference required';
  end if;

  select * into v_order from public.trc_coin_buyback_orders where id = p_order_id for update;
  if not found then raise exception 'buyback order not found'; end if;
  if v_order.status = 'settled' then
    if v_order.bank_payment_ref is distinct from btrim(p_bank_payment_ref) then
      raise exception 'buyback already settled with a different bank reference';
    end if;
    return v_order;
  end if;
  if v_order.status not in ('awaiting_bank_payment', 'reserved', 'paid') then
    raise exception 'buyback order not confirmable';
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', 'BUYBACK-SET-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', p_bank_payment_ref,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_buyback_orders
  set status = 'settled',
      bank_payment_ref = p_bank_payment_ref,
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      confirmed_by = auth.uid(),
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_confirm_buyback_payment(uuid, text) from public, anon;
grant execute on function public.trc_coin_confirm_buyback_payment(uuid, text) to authenticated, service_role;

create or replace function private.trc_coin_has_treasury_perm(p_user uuid, p_flag text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_perm public.trc_coin_treasury_permissions;
begin
  if p_user is null then
    return false;
  end if;
  if exists (
    select 1 from public.profiles p
    where p.id = p_user and p.role = 'mumcy_imisi'
  ) then
    return true;
  end if;
  if p_flag not in ('can_transfer', 'can_view_treasury', 'can_view_history') then
    return false;
  end if;
  v_perm := private.trc_coin_active_treasury_perm(p_user);
  if v_perm.id is null then
    return false;
  end if;
  return case p_flag
    when 'can_transfer' then v_perm.can_transfer
    when 'can_view_treasury' then v_perm.can_view_treasury
    when 'can_view_history' then v_perm.can_view_history
    else false
  end;
end;
$$;

revoke all on function private.trc_coin_has_treasury_perm(uuid, text) from public, anon;
grant execute on function private.trc_coin_has_treasury_perm(uuid, text) to authenticated, service_role;

create or replace function public.trc_trader_attach_document(
  p_doc_type text,
  p_storage_path text,
  p_mime_type text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.trc_trader_profiles;
  v_id uuid;
  v_prefix text;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;
  if nullif(btrim(p_doc_type), '') is null then
    raise exception 'document type required';
  end if;
  v_prefix := 'trader/' || auth.uid()::text || '/';
  if p_storage_path is null
     or p_storage_path !~ ('^' || v_prefix)
     or p_storage_path ~* '^https?://'
     or position('..' in p_storage_path) > 0 then
    raise exception 'document path must stay inside the private trader prefix';
  end if;

  select * into v_profile from public.trc_trader_profiles where user_id = auth.uid();
  if not found then
    raise exception 'submit a trader application before uploading documents';
  end if;
  if v_profile.status not in ('draft', 'submitted', 'pending_review', 'rejected') then
    raise exception 'documents cannot be changed in the current application status';
  end if;

  insert into public.trc_trader_documents (trader_profile_id, doc_type, storage_path, mime_type)
  values (v_profile.id, btrim(p_doc_type), p_storage_path, nullif(btrim(p_mime_type), ''))
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.trc_trader_attach_document(text, text, text) from public, anon;
grant execute on function public.trc_trader_attach_document(text, text, text) to authenticated, service_role;

-- RLS. No insert/update/delete policies: clients write only through the RPCs above.
alter table public.trc_coin_finance_settings enable row level security;
alter table public.trc_coin_treasury_permissions enable row level security;
alter table public.trc_trader_profiles enable row level security;
alter table public.trc_trader_documents enable row level security;
alter table public.trc_trader_review_events enable row level security;
alter table public.trc_coin_buyback_orders enable row level security;

create policy trc_finance_settings_select on public.trc_coin_finance_settings
  for select to authenticated
  using (
    private.trc_coin_is_finance_reviewer()
    or private.trc_coin_has_treasury_perm(auth.uid(), 'can_view_treasury')
    or private.trc_coin_has_treasury_perm(auth.uid(), 'can_transfer')
    or private.trc_coin_has_treasury_perm(auth.uid(), 'can_view_history')
    or exists (
      select 1 from public.trc_trader_profiles tp
      where tp.user_id = auth.uid() and tp.status = 'approved'
    )
  );

create policy trc_treasury_perm_select on public.trc_coin_treasury_permissions
  for select to authenticated
  using (grantee_user_id = auth.uid() or private.is_platform_owner());

create policy trc_trader_profiles_select on public.trc_trader_profiles
  for select to authenticated
  using (
    user_id = auth.uid()
    or private.trc_coin_is_finance_reviewer()
    or status = 'approved'
  );

-- KYC rows are visible to the platform owner and finance reviewers only. No public URL column.
create policy trc_trader_documents_select on public.trc_trader_documents
  for select to authenticated
  using (private.trc_coin_is_finance_reviewer());

create policy trc_trader_review_select on public.trc_trader_review_events
  for select to authenticated
  using (
    private.trc_coin_is_finance_reviewer()
    or exists (
      select 1 from public.trc_trader_profiles p
      where p.id = trader_profile_id and p.user_id = auth.uid()
    )
  );

create policy trc_buyback_select on public.trc_coin_buyback_orders
  for select to authenticated
  using (trader_user_id = auth.uid() or private.trc_coin_is_finance_reviewer());

create policy trc_coin_accounts_treasury_delegate_select on public.trc_coin_accounts
  for select to authenticated
  using (
    account_kind in ('treasury', 'treasury_reservation')
    and private.trc_coin_has_treasury_perm(auth.uid(), 'can_view_treasury')
  );

create policy trc_coin_transactions_treasury_history_select on public.trc_coin_transactions
  for select to authenticated
  using (
    private.trc_coin_has_treasury_perm(auth.uid(), 'can_view_history')
    and reason in (
      'treasury_transfer',
      'opening_inventory',
      'wholesale_reserve',
      'wholesale_release',
      'wholesale_purchase',
      'treasury_buyback'
    )
  );

revoke all on public.trc_coin_finance_settings from public, anon;
revoke insert, update, delete on public.trc_coin_finance_settings from authenticated;
grant select on public.trc_coin_finance_settings to authenticated;
grant all on public.trc_coin_finance_settings to service_role;

revoke all on public.trc_coin_treasury_permissions from public, anon;
revoke insert, update, delete on public.trc_coin_treasury_permissions from authenticated;
grant select on public.trc_coin_treasury_permissions to authenticated;
grant all on public.trc_coin_treasury_permissions to service_role;

revoke all on public.trc_trader_profiles from public, anon;
revoke insert, update, delete on public.trc_trader_profiles from authenticated;
grant select on public.trc_trader_profiles to authenticated;
grant all on public.trc_trader_profiles to service_role;

revoke all on public.trc_trader_documents from public, anon;
revoke insert, update, delete on public.trc_trader_documents from authenticated;
grant select on public.trc_trader_documents to authenticated;
grant all on public.trc_trader_documents to service_role;

revoke all on public.trc_trader_review_events from public, anon;
revoke insert, update, delete on public.trc_trader_review_events from authenticated;
grant select on public.trc_trader_review_events to authenticated;
grant all on public.trc_trader_review_events to service_role;

revoke all on public.trc_coin_buyback_orders from public, anon;
revoke insert, update, delete on public.trc_coin_buyback_orders from authenticated;
grant select on public.trc_coin_buyback_orders to authenticated;
grant all on public.trc_coin_buyback_orders to service_role;

-- Private KYC bucket. Objects are not public. Store storage_path only; never a public URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trc-trader-kyc',
  'trc-trader-kyc',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists trc_trader_kyc_reviewer_select on storage.objects;
create policy trc_trader_kyc_reviewer_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'trc-trader-kyc'
    and private.trc_coin_is_finance_reviewer()
  );

drop policy if exists trc_trader_kyc_trader_insert on storage.objects;
create policy trc_trader_kyc_trader_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trc-trader-kyc'
    and (storage.foldername(name))[1] = 'trader'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );
