-- Phase 8.2 Gate B: treasury delegation daily exposure, concurrency, requester attribution

alter table public.trc_coin_treasury_pending_approvals
  add column if not exists permission_id uuid references public.trc_coin_treasury_permissions(id) on delete set null,
  add column if not exists approval_threshold_snapshot numeric(24, 4),
  add column if not exists max_transaction_snapshot numeric(24, 4),
  add column if not exists daily_limit_snapshot numeric(24, 4);

create or replace function private.trc_coin_treasury_daily_exposure(
  p_actor uuid,
  p_exclude_pending_id uuid default null
)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_posted numeric(24, 4) := 0;
  v_pending numeric(24, 4) := 0;
  v_day timestamptz := (date_trunc('day', (now() at time zone 'utc')) at time zone 'utc');
begin
  select coalesce(sum(-e.amount), 0) into v_posted
  from public.trc_coin_entries e
  join public.trc_coin_transactions t on t.id = e.transaction_id
  join public.trc_coin_accounts a on a.id = e.account_id
  where t.actor_user_id = p_actor
    and t.reason = 'treasury_transfer'
    and t.status = 'committed'
    and t.created_at >= v_day
    and a.code = 'platform:trc_coin:treasury'
    and e.amount < 0;

  select coalesce(sum(p.amount), 0) into v_pending
  from public.trc_coin_treasury_pending_approvals p
  where p.requested_by = p_actor
    and p.status = 'pending'
    and p.created_at >= v_day
    and (p_exclude_pending_id is null or p.id is distinct from p_exclude_pending_id);

  return v_posted + v_pending;
end;
$$;

revoke all on function private.trc_coin_treasury_daily_exposure(uuid, uuid) from public, anon, authenticated;
grant execute on function private.trc_coin_treasury_daily_exposure(uuid, uuid) to service_role;

-- Drop old 5-arg overload then recreate with optional on-behalf actor
drop function if exists public.trc_coin_treasury_transfer(uuid, numeric, text, text, boolean);

create or replace function public.trc_coin_treasury_transfer(
  p_to_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_as_trader boolean default false,
  p_on_behalf_of uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_perm public.trc_coin_treasury_permissions;
  v_caller_owner boolean := private.is_platform_owner() or coalesce(auth.role(), '') = 'service_role';
  v_amount numeric(24, 4) := p_amount;
  v_actor uuid;
  v_daily numeric(24, 4) := 0;
  v_dest jsonb;
  v_dest_code text;
  v_result jsonb;
  v_key text := nullif(trim(p_idempotency_key), '');
begin
  if auth.uid() is null and coalesce(auth.role(), '') is distinct from 'service_role' then
    raise exception 'sign in required';
  end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'transfer amount must be positive';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'transaction reason required';
  end if;

  if p_on_behalf_of is not null then
    if not v_caller_owner then
      raise exception 'on-behalf treasury transfer restricted to owner or service role';
    end if;
    v_actor := p_on_behalf_of;
  else
    v_actor := auth.uid();
  end if;
  if v_actor is null then
    raise exception 'treasury actor required';
  end if;

  -- Owner acting for self: no delegation limits. Delegates and on-behalf approvals always limited.
  if not (v_caller_owner and v_actor = auth.uid() and p_on_behalf_of is null) then
    select * into v_perm
    from public.trc_coin_treasury_permissions
    where grantee_user_id = v_actor
      and active = true
      and revoked_at is null
      and (expires_at is null or expires_at > now())
    for update;

    if v_perm.id is null or not v_perm.can_transfer then
      raise exception 'treasury transfer permission denied';
    end if;
    if v_perm.max_transaction_amount is not null and v_amount > v_perm.max_transaction_amount then
      raise exception 'amount exceeds granted max transaction limit';
    end if;
    -- Direct path (not on-behalf) still blocks above threshold
    if p_on_behalf_of is null
       and v_perm.approval_threshold is not null
       and v_amount >= v_perm.approval_threshold then
      raise exception 'amount requires platform owner approval';
    end if;
    if v_perm.daily_transfer_limit is not null then
      v_daily := private.trc_coin_treasury_daily_exposure(v_actor, null);
      if (v_daily + v_amount) > v_perm.daily_transfer_limit then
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
    'idempotency_key', v_key,
    'reference', 'TREASURY-XFER-' || substr(v_key, 1, 24),
    'reason', 'treasury_transfer',
    'source_tag', 'treasury_transfer',
    'actor_user_id', v_actor,
    'counterparty_user_id', p_to_user_id,
    'metadata', jsonb_build_object(
      'note', p_reason,
      'approver_user_id', case when p_on_behalf_of is not null then auth.uid() else null end,
      'on_behalf_of', p_on_behalf_of
    ),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', -v_amount),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_amount)
    )
  ));

  insert into public.trc_coin_audit_events(event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail)
  values (
    'treasury_transfer',
    coalesce(auth.uid(), v_actor),
    p_to_user_id,
    'trc_coin_transactions',
    v_result->>'transaction_id',
    jsonb_build_object(
      'amount', v_amount,
      'reason', p_reason,
      'idempotency_key', v_key,
      'ledger_actor_user_id', v_actor,
      'approver_user_id', case when p_on_behalf_of is not null then auth.uid() else null end
    )
  );

  return v_result;
end;
$$;

revoke all on function public.trc_coin_treasury_transfer(uuid, numeric, text, text, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.trc_coin_treasury_transfer(uuid, numeric, text, text, boolean, uuid)
  to service_role;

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
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount must be positive'; end if;
  if nullif(trim(p_reason), '') is null then raise exception 'reason required'; end if;

  select * into v_row
  from public.trc_coin_treasury_pending_approvals
  where idempotency_key = v_key
  for update;
  if found then
    if v_row.requested_by is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.to_user_id is distinct from p_to_user_id
       or v_row.amount is distinct from v_amount
       or v_row.as_trader is distinct from coalesce(p_as_trader, false)
       or v_row.reason is distinct from p_reason then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object('queued', true, 'replayed', true, 'id', v_row.id, 'status', v_row.status);
  end if;

  if private.is_platform_owner() then
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader, null
    ) || jsonb_build_object('queued', false);
  end if;

  select * into v_perm
  from public.trc_coin_treasury_permissions
  where grantee_user_id = v_uid
    and active = true
    and revoked_at is null
    and (expires_at is null or expires_at > now())
  for update;

  if v_perm.id is null or not v_perm.can_transfer then
    raise exception 'treasury transfer permission denied';
  end if;

  if v_perm.max_transaction_amount is not null and v_amount > v_perm.max_transaction_amount then
    raise exception 'amount exceeds granted max transaction limit';
  end if;

  if v_perm.daily_transfer_limit is not null then
    v_daily := private.trc_coin_treasury_daily_exposure(v_uid, null);
    if (v_daily + v_amount) > v_perm.daily_transfer_limit then
      raise exception 'daily transfer limit exceeded (including pending approvals)';
    end if;
  end if;

  if v_perm.approval_threshold is null or v_amount < v_perm.approval_threshold then
    return public.trc_coin_treasury_transfer(
      p_to_user_id, v_amount, p_reason, v_key, p_as_trader, null
    ) || jsonb_build_object('queued', false);
  end if;

  if p_as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is not an approved trader';
  end if;

  insert into public.trc_coin_treasury_pending_approvals (
    requested_by, to_user_id, amount, reason, as_trader, idempotency_key,
    permission_id, approval_threshold_snapshot, max_transaction_snapshot, daily_limit_snapshot
  ) values (
    v_uid, p_to_user_id, v_amount, p_reason, coalesce(p_as_trader, false), v_key,
    v_perm.id, v_perm.approval_threshold, v_perm.max_transaction_amount, v_perm.daily_transfer_limit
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
  v_perm public.trc_coin_treasury_permissions;
  v_result jsonb;
  v_daily numeric(24, 4) := 0;
  v_treasury numeric(24, 4) := 0;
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

  -- Revalidate delegation
  select * into v_perm
  from public.trc_coin_treasury_permissions
  where grantee_user_id = v_row.requested_by
    and active = true
    and revoked_at is null
    and (expires_at is null or expires_at > now())
  for update;

  if v_perm.id is null or not v_perm.can_transfer then
    update public.trc_coin_treasury_pending_approvals
    set status = 'rejected',
        decided_by = auth.uid(),
        decision_note = coalesce(p_note, 'delegation no longer active'),
        decided_at = now()
    where id = p_id;
    raise exception 'requester is no longer authorised for treasury transfers';
  end if;

  if v_perm.max_transaction_amount is not null and v_row.amount > v_perm.max_transaction_amount then
    raise exception 'amount exceeds current max transaction limit';
  end if;

  if v_perm.daily_transfer_limit is not null then
    v_daily := private.trc_coin_treasury_daily_exposure(v_row.requested_by, v_row.id);
    if (v_daily + v_row.amount) > v_perm.daily_transfer_limit then
      raise exception 'daily transfer limit exceeded at approval time';
    end if;
  end if;

  if v_row.as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = v_row.to_user_id and tp.status = 'approved'
  ) then
    raise exception 'recipient is no longer an approved trader';
  end if;

  select coalesce(p.balance, 0) into v_treasury
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:treasury';
  if v_treasury < v_row.amount then
    raise exception 'insufficient platform treasury inventory';
  end if;

  -- Attribute ledger actor to original requester; owner recorded as approver
  v_result := public.trc_coin_treasury_transfer(
    v_row.to_user_id,
    v_row.amount,
    v_row.reason,
    v_row.idempotency_key,
    v_row.as_trader,
    v_row.requested_by
  );

  update public.trc_coin_treasury_pending_approvals
  set status = 'approved',
      decided_by = auth.uid(),
      decision_note = p_note,
      decided_at = now(),
      transfer_txn_id = (v_result->>'transaction_id')::uuid,
      permission_id = coalesce(permission_id, v_perm.id),
      approval_threshold_snapshot = coalesce(approval_threshold_snapshot, v_perm.approval_threshold),
      max_transaction_snapshot = coalesce(max_transaction_snapshot, v_perm.max_transaction_amount),
      daily_limit_snapshot = coalesce(daily_limit_snapshot, v_perm.daily_transfer_limit)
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

insert into public.trc_coin_audit_events (event_type, entity_type, entity_id, detail)
values (
  'phase82_treasury_integrity',
  'trc_coin_treasury_pending_approvals',
  'trc',
  jsonb_build_object(
    'daily_exposure', 'posted_as_requester_plus_pending',
    'direct_transfer_execute', 'revoked_from_authenticated',
    'approval_attribution', 'ledger_actor_equals_requested_by'
  )
);
