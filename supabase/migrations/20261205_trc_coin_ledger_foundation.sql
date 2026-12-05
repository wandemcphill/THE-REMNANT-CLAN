-- =============================================================================
-- 20261205: TRC Coin ledger foundation (Phase 1)
-- Project ref must be jjpuqygbteoqeutgvuab (THE-REMNANT-CLAN) only.
-- No ordinary mint path. Opening inventory is the sole supply creation.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'mumcy_imisi'
  );
$$;

revoke all on function private.is_platform_owner() from public, anon, authenticated;
grant execute on function private.is_platform_owner() to authenticated, service_role;

create or replace function private.trc_finance_trusted()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.role() = 'service_role'
      or coalesce(current_setting('trc.finance_rpc', true), '') = '1';
$$;

-- ---------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------
create table if not exists public.trc_coin_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  owner_user_id uuid references public.profiles(id) on delete restrict,
  account_kind text not null check (account_kind in (
    'treasury',
    'treasury_reservation',
    'user',
    'user_escrow',
    'trader',
    'trader_escrow',
    'p2p_escrow',
    'raffle_pool',
    'prize_payable',
    'platform_fee',
    'opening_contra',
    'system'
  )),
  asset_unit text not null default 'trc_coin' check (asset_unit in ('trc_coin')),
  allow_negative boolean not null default false,
  is_active boolean not null default true,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists trc_coin_accounts_owner_kind_uidx
  on public.trc_coin_accounts (owner_user_id, asset_unit, account_kind)
  where owner_user_id is not null;

create table if not exists public.trc_coin_transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'committed', 'failed')),
  reason text not null,
  source_tag text,
  actor_user_id uuid references public.profiles(id) on delete set null,
  counterparty_user_id uuid references public.profiles(id) on delete set null,
  external_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  committed_at timestamptz
);

create table if not exists public.trc_coin_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.trc_coin_transactions(id) on delete restrict,
  account_id uuid not null references public.trc_coin_accounts(id) on delete restrict,
  asset_unit text not null default 'trc_coin' check (asset_unit = 'trc_coin'),
  amount numeric(24, 4) not null check (amount <> 0),
  reason text not null,
  source_tag text,
  created_at timestamptz not null default now()
);

create index if not exists trc_coin_entries_txn_idx on public.trc_coin_entries(transaction_id);
create index if not exists trc_coin_entries_account_idx on public.trc_coin_entries(account_id);

create table if not exists public.trc_coin_balance_projections (
  account_id uuid primary key references public.trc_coin_accounts(id) on delete cascade,
  balance numeric(24, 4) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_coin_audit_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  subject_user_id uuid references public.profiles(id) on delete set null,
  entity_type text,
  entity_id text,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_coin_opening_inventory (
  id text primary key default 'trc' check (id = 'trc'),
  quantity numeric(24, 4) not null check (quantity > 0),
  approved_by uuid not null references public.profiles(id) on delete restrict,
  ledger_transaction_id uuid not null references public.trc_coin_transactions(id) on delete restrict,
  approval_note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Immutable ledger guards
-- ---------------------------------------------------------------------------
create or replace function private.trc_coin_forbid_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'Posted TRC Coin ledger rows are immutable';
end;
$$;

drop trigger if exists trg_trc_coin_transactions_no_update on public.trc_coin_transactions;
create trigger trg_trc_coin_transactions_no_update
  before update on public.trc_coin_transactions
  for each row
  when (old.status = 'committed' and coalesce(current_setting('trc.finance_rpc', true), '') <> '1')
  execute function private.trc_coin_forbid_mutation();

drop trigger if exists trg_trc_coin_transactions_no_delete on public.trc_coin_transactions;
create trigger trg_trc_coin_transactions_no_delete
  before delete on public.trc_coin_transactions
  for each row
  execute function private.trc_coin_forbid_mutation();

drop trigger if exists trg_trc_coin_entries_no_update on public.trc_coin_entries;
create trigger trg_trc_coin_entries_no_update
  before update on public.trc_coin_entries
  for each row
  execute function private.trc_coin_forbid_mutation();

drop trigger if exists trg_trc_coin_entries_no_delete on public.trc_coin_entries;
create trigger trg_trc_coin_entries_no_delete
  before delete on public.trc_coin_entries
  for each row
  execute function private.trc_coin_forbid_mutation();

drop trigger if exists trg_trc_coin_opening_no_update on public.trc_coin_opening_inventory;
create trigger trg_trc_coin_opening_no_update
  before update or delete on public.trc_coin_opening_inventory
  for each row
  execute function private.trc_coin_forbid_mutation();

-- ---------------------------------------------------------------------------
-- System account bootstrap
-- ---------------------------------------------------------------------------
create or replace function private.trc_coin_ensure_system_accounts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codes text[] := array[
    'platform:trc_coin:treasury',
    'platform:trc_coin:treasury_reservation',
    'platform:trc_coin:fee',
    'platform:trc_coin:raffle_pool',
    'platform:trc_coin:prize_payable',
    'platform:trc_coin:opening_contra'
  ];
  v_kinds text[] := array[
    'treasury',
    'treasury_reservation',
    'platform_fee',
    'raffle_pool',
    'prize_payable',
    'opening_contra'
  ];
  v_allow boolean[] := array[false, false, false, false, false, true];
  i int;
  v_id uuid;
begin
  for i in 1..array_length(v_codes, 1) loop
    insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative)
    values (v_codes[i], null, v_kinds[i], 'trc_coin', v_allow[i])
    on conflict (code) do nothing;

    select id into v_id from public.trc_coin_accounts where code = v_codes[i];
    insert into public.trc_coin_balance_projections (account_id, balance)
    values (v_id, 0)
    on conflict (account_id) do nothing;
  end loop;
end;
$$;

select private.trc_coin_ensure_system_accounts();

create or replace function public.trc_coin_ensure_user_accounts(p_user_id uuid, p_as_trader boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet_code text;
  v_escrow_code text;
  v_wallet_kind text;
  v_escrow_kind text;
  v_wallet_id uuid;
  v_escrow_id uuid;
begin
  if p_user_id is null then
    raise exception 'user id required';
  end if;

  if p_as_trader then
    v_wallet_code := 'trader:' || p_user_id::text || ':trc_coin';
    v_escrow_code := 'trader:' || p_user_id::text || ':trc_coin:escrow';
    v_wallet_kind := 'trader';
    v_escrow_kind := 'trader_escrow';
  else
    v_wallet_code := 'user:' || p_user_id::text || ':trc_coin';
    v_escrow_code := 'user:' || p_user_id::text || ':trc_coin:escrow';
    v_wallet_kind := 'user';
    v_escrow_kind := 'user_escrow';
  end if;

  insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative)
  values (v_wallet_code, p_user_id, v_wallet_kind, 'trc_coin', false)
  on conflict (code) do nothing;

  insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  values (
    v_escrow_code,
    p_user_id,
    v_escrow_kind,
    'trc_coin',
    false,
    jsonb_build_object('role', 'escrow')
  )
  on conflict (code) do nothing;

  select id into v_wallet_id from public.trc_coin_accounts where code = v_wallet_code;
  select id into v_escrow_id from public.trc_coin_accounts where code = v_escrow_code;

  insert into public.trc_coin_balance_projections (account_id, balance)
  values (v_wallet_id, 0)
  on conflict (account_id) do nothing;

  insert into public.trc_coin_balance_projections (account_id, balance)
  values (v_escrow_id, 0)
  on conflict (account_id) do nothing;

  return jsonb_build_object(
    'wallet_account_id', v_wallet_id,
    'escrow_account_id', v_escrow_id,
    'wallet_code', v_wallet_code,
    'escrow_code', v_escrow_code
  );
end;
$$;

revoke all on function public.trc_coin_ensure_user_accounts(uuid, boolean) from public, anon;
grant execute on function public.trc_coin_ensure_user_accounts(uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Canonical posting
-- ---------------------------------------------------------------------------
create or replace function public.trc_coin_post_transaction(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_idempotency text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_reference text := nullif(trim(p_payload->>'reference'), '');
  v_reason text := nullif(trim(p_payload->>'reason'), '');
  v_source_tag text := nullif(trim(p_payload->>'source_tag'), '');
  v_actor uuid := nullif(p_payload->>'actor_user_id', '')::uuid;
  v_counterparty uuid := nullif(p_payload->>'counterparty_user_id', '')::uuid;
  v_external text := nullif(trim(p_payload->>'external_reference'), '');
  v_metadata jsonb := coalesce(p_payload->'metadata', '{}'::jsonb);
  v_postings jsonb := p_payload->'postings';
  v_existing public.trc_coin_transactions%rowtype;
  v_txn_id uuid;
  v_posting jsonb;
  v_account public.trc_coin_accounts%rowtype;
  v_amount numeric(24, 4);
  v_sum numeric(24, 4) := 0;
  v_account_ids uuid[] := '{}';
  v_sorted uuid[];
  v_acc_id uuid;
  v_proj numeric(24, 4);
  v_new_bal numeric(24, 4);
  v_entries jsonb := '[]'::jsonb;
begin
  if auth.role() is distinct from 'service_role'
     and coalesce(current_setting('trc.finance_rpc', true), '') <> '1' then
    raise exception 'TRC Coin posting is not available to clients';
  end if;

  if v_idempotency is null or v_reference is null or v_reason is null then
    raise exception 'idempotency_key, reference and reason are required';
  end if;

  if v_postings is null or jsonb_typeof(v_postings) <> 'array' or jsonb_array_length(v_postings) < 2 then
    raise exception 'at least two postings are required';
  end if;

  select * into v_existing
  from public.trc_coin_transactions
  where idempotency_key = v_idempotency;

  if found then
    if v_existing.status = 'committed' then
      return jsonb_build_object(
        'ok', true,
        'replayed', true,
        'transaction_id', v_existing.id,
        'reference', v_existing.reference,
        'status', v_existing.status
      );
    end if;
    raise exception 'idempotency key is locked by a non-committed transaction';
  end if;

  -- Pre-validate and collect account ids
  for v_posting in select * from jsonb_array_elements(v_postings)
  loop
    v_amount := (v_posting->>'amount')::numeric(24, 4);
    if v_amount is null or v_amount = 0 then
      raise exception 'posting amount must be non-zero';
    end if;
    if coalesce(v_posting->>'asset_unit', 'trc_coin') <> 'trc_coin' then
      raise exception 'unsupported asset unit';
    end if;

    if v_posting ? 'account_id' and nullif(v_posting->>'account_id', '') is not null then
      select * into v_account from public.trc_coin_accounts where id = (v_posting->>'account_id')::uuid;
    elsif v_posting ? 'account_code' then
      select * into v_account from public.trc_coin_accounts where code = v_posting->>'account_code';
    else
      raise exception 'each posting needs account_id or account_code';
    end if;

    if not found then
      raise exception 'account not found';
    end if;
    if not v_account.is_active then
      raise exception 'account % is inactive', v_account.code;
    end if;

    v_sum := v_sum + v_amount;
    v_account_ids := array_append(v_account_ids, v_account.id);
  end loop;

  if v_sum <> 0 then
    raise exception 'transaction is unbalanced for trc_coin (sum=%)', v_sum;
  end if;

  -- Stable lock order
  select array_agg(x order by x) into v_sorted
  from (select distinct unnest(v_account_ids) as x) s;

  foreach v_acc_id in array v_sorted
  loop
    perform 1
    from public.trc_coin_balance_projections
    where account_id = v_acc_id
    for update;

    if not found then
      insert into public.trc_coin_balance_projections (account_id, balance)
      values (v_acc_id, 0)
      on conflict (account_id) do nothing;

      perform 1
      from public.trc_coin_balance_projections
      where account_id = v_acc_id
      for update;
    end if;
  end loop;

  insert into public.trc_coin_transactions (
    reference, idempotency_key, status, reason, source_tag,
    actor_user_id, counterparty_user_id, external_reference, metadata
  ) values (
    v_reference, v_idempotency, 'pending', v_reason, v_source_tag,
    v_actor, v_counterparty, v_external, v_metadata
  )
  returning id into v_txn_id;

  for v_posting in select * from jsonb_array_elements(v_postings)
  loop
    v_amount := (v_posting->>'amount')::numeric(24, 4);

    if v_posting ? 'account_id' and nullif(v_posting->>'account_id', '') is not null then
      select * into v_account from public.trc_coin_accounts where id = (v_posting->>'account_id')::uuid;
    else
      select * into v_account from public.trc_coin_accounts where code = v_posting->>'account_code';
    end if;

    select balance into v_proj
    from public.trc_coin_balance_projections
    where account_id = v_account.id
    for update;

    v_new_bal := coalesce(v_proj, 0) + v_amount;
    if v_new_bal < 0 and not v_account.allow_negative then
      raise exception 'insufficient balance on account %', v_account.code;
    end if;

    insert into public.trc_coin_entries (
      transaction_id, account_id, asset_unit, amount, reason, source_tag
    ) values (
      v_txn_id,
      v_account.id,
      'trc_coin',
      v_amount,
      coalesce(nullif(v_posting->>'reason', ''), v_reason),
      coalesce(nullif(v_posting->>'source_tag', ''), v_source_tag)
    );

    update public.trc_coin_balance_projections
    set balance = v_new_bal,
        updated_at = now()
    where account_id = v_account.id;

    v_entries := v_entries || jsonb_build_object(
      'account_id', v_account.id,
      'account_code', v_account.code,
      'amount', v_amount
    );
  end loop;

  perform set_config('trc.finance_rpc', '1', true);

  update public.trc_coin_transactions
  set status = 'committed',
      committed_at = now()
  where id = v_txn_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'transaction_id', v_txn_id,
    'reference', v_reference,
    'status', 'committed',
    'entries', v_entries
  );
exception
  when unique_violation then
    select * into v_existing
    from public.trc_coin_transactions
    where idempotency_key = v_idempotency;
    if found and v_existing.status = 'committed' then
      return jsonb_build_object(
        'ok', true,
        'replayed', true,
        'transaction_id', v_existing.id,
        'reference', v_existing.reference,
        'status', v_existing.status
      );
    end if;
    raise;
end;
$$;

revoke all on function public.trc_coin_post_transaction(jsonb) from public, anon, authenticated;
grant execute on function public.trc_coin_post_transaction(jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Opening inventory (owner only; single shot)
-- ---------------------------------------------------------------------------
create or replace function public.trc_coin_approve_opening_inventory(
  p_quantity numeric,
  p_approval_note text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qty numeric(24, 4) := p_quantity;
  v_key text := coalesce(nullif(trim(p_idempotency_key), ''), 'opening-inventory:trc');
  v_ref text := 'OPEN-INV-' || to_char(now() at time zone 'utc', 'YYYYMMDDHH24MISS');
  v_result jsonb;
  v_txn_id uuid;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'only the platform owner can approve opening inventory';
  end if;

  if v_qty is null or v_qty <= 0 then
    raise exception 'opening quantity must be a positive number supplied by the owner';
  end if;

  if exists (select 1 from public.trc_coin_opening_inventory where id = 'trc') then
    raise exception 'opening inventory already established';
  end if;

  perform private.trc_coin_ensure_system_accounts();
  perform set_config('trc.finance_rpc', '1', true);

  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', v_ref,
    'reason', 'opening_inventory',
    'source_tag', 'opening_inventory',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object('approval_note', p_approval_note),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', v_qty,
        'reason', 'opening_inventory'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:opening_contra',
        'amount', -v_qty,
        'reason', 'opening_inventory'
      )
    )
  ));

  v_txn_id := (v_result->>'transaction_id')::uuid;

  if auth.uid() is null then
    raise exception 'platform owner session required to approve opening inventory';
  end if;

  if not coalesce((v_result->>'replayed')::boolean, false) then
    insert into public.trc_coin_opening_inventory (id, quantity, approved_by, ledger_transaction_id, approval_note)
    values ('trc', v_qty, auth.uid(), v_txn_id, p_approval_note);
  end if;

  insert into public.trc_coin_audit_events (event_type, actor_user_id, entity_type, entity_id, detail)
  values (
    'opening_inventory_approved',
    auth.uid(),
    'trc_coin_opening_inventory',
    'trc',
    jsonb_build_object('quantity', v_qty, 'transaction_id', v_txn_id, 'note', p_approval_note)
  );

  return v_result || jsonb_build_object('quantity', v_qty);
end;
$$;

revoke all on function public.trc_coin_approve_opening_inventory(numeric, text, text) from public, anon;
grant execute on function public.trc_coin_approve_opening_inventory(numeric, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Wallet summary (read)
-- ---------------------------------------------------------------------------
create or replace function public.trc_coin_wallet_summary(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_available numeric(24, 4) := 0;
  v_escrow numeric(24, 4) := 0;
  v_purchased numeric(24, 4) := 0;
  v_received numeric(24, 4) := 0;
  v_transferred numeric(24, 4) := 0;
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;

  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from v_uid
     and not private.is_platform_owner() then
    raise exception 'cannot view another user wallet';
  end if;

  perform public.trc_coin_ensure_user_accounts(v_uid, false);

  select coalesce(p.balance, 0) into v_available
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin';

  select coalesce(p.balance, 0) into v_escrow
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:escrow';

  select coalesce(sum(e.amount), 0) into v_purchased
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount > 0
    and e.reason in ('wholesale_purchase', 'purchase_settlement');

  select coalesce(sum(e.amount), 0) into v_received
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount > 0
    and e.reason in ('p2p_release', 'treasury_transfer', 'raffle_prize', 'trade_settlement');

  select coalesce(sum(-e.amount), 0) into v_transferred
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount < 0
    and e.reason in ('p2p_escrow_lock', 'raffle_entry', 'treasury_buyback', 'trade_settlement');

  return jsonb_build_object(
    'user_id', v_uid,
    'asset_unit', 'trc_coin',
    'available', coalesce(v_available, 0),
    'escrow_locked', coalesce(v_escrow, 0),
    'reserved', 0,
    'lifetime_purchased', coalesce(v_purchased, 0),
    'lifetime_received', coalesce(v_received, 0),
    'lifetime_transferred', coalesce(v_transferred, 0)
  );
end;
$$;

revoke all on function public.trc_coin_wallet_summary(uuid) from public, anon;
grant execute on function public.trc_coin_wallet_summary(uuid) to authenticated, service_role;

create or replace function public.trc_coin_reconcile_supply()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opening numeric(24, 4) := 0;
  v_treasury numeric(24, 4) := 0;
  v_reserved numeric(24, 4) := 0;
  v_users numeric(24, 4) := 0;
  v_traders numeric(24, 4) := 0;
  v_escrow numeric(24, 4) := 0;
  v_raffle numeric(24, 4) := 0;
  v_prize numeric(24, 4) := 0;
  v_fee numeric(24, 4) := 0;
  v_contra numeric(24, 4) := 0;
  v_sum_non_contra numeric(24, 4);
begin
  if auth.role() is distinct from 'service_role'
     and not private.is_platform_owner() then
    raise exception 'reconciliation restricted';
  end if;

  select coalesce(quantity, 0) into v_opening from public.trc_coin_opening_inventory where id = 'trc';

  select coalesce(sum(p.balance), 0) into v_treasury
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'treasury';

  select coalesce(sum(p.balance), 0) into v_reserved
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'treasury_reservation';

  select coalesce(sum(p.balance), 0) into v_users
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'user' and coalesce(a.metadata->>'role', '') is distinct from 'escrow';

  select coalesce(sum(p.balance), 0) into v_traders
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'trader';

  select coalesce(sum(p.balance), 0) into v_escrow
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind in ('trader_escrow', 'p2p_escrow')
     or (a.account_kind = 'system' and a.metadata->>'role' = 'escrow')
     or a.code like '%:escrow';

  select coalesce(sum(p.balance), 0) into v_raffle
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'raffle_pool';

  select coalesce(sum(p.balance), 0) into v_prize
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'prize_payable';

  select coalesce(sum(p.balance), 0) into v_fee
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'platform_fee';

  select coalesce(sum(p.balance), 0) into v_contra
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.account_kind = 'opening_contra';

  v_sum_non_contra := v_treasury + v_reserved + v_users + v_traders + v_escrow + v_raffle + v_prize + v_fee;

  return jsonb_build_object(
    'opening_inventory', v_opening,
    'treasury', v_treasury,
    'treasury_reserved', v_reserved,
    'user_wallets', v_users,
    'trader_wallets', v_traders,
    'escrow', v_escrow,
    'raffle_pool', v_raffle,
    'prize_payable', v_prize,
    'platform_fee', v_fee,
    'opening_contra', v_contra,
    'circulating_plus_treasury', v_sum_non_contra,
    'balanced', (v_sum_non_contra + v_contra) = 0 and (v_opening = 0 or v_sum_non_contra = v_opening)
  );
end;
$$;

revoke all on function public.trc_coin_reconcile_supply() from public, anon;
grant execute on function public.trc_coin_reconcile_supply() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.trc_coin_accounts enable row level security;
alter table public.trc_coin_transactions enable row level security;
alter table public.trc_coin_entries enable row level security;
alter table public.trc_coin_balance_projections enable row level security;
alter table public.trc_coin_audit_events enable row level security;
alter table public.trc_coin_opening_inventory enable row level security;

drop policy if exists trc_coin_accounts_select on public.trc_coin_accounts;
create policy trc_coin_accounts_select on public.trc_coin_accounts
  for select to authenticated
  using (
    owner_user_id = auth.uid()
    or private.is_platform_owner()
    or account_kind in ('treasury', 'treasury_reservation', 'raffle_pool', 'prize_payable', 'platform_fee')
       and private.is_platform_owner()
  );

drop policy if exists trc_coin_transactions_select on public.trc_coin_transactions;
create policy trc_coin_transactions_select on public.trc_coin_transactions
  for select to authenticated
  using (
    actor_user_id = auth.uid()
    or counterparty_user_id = auth.uid()
    or private.is_platform_owner()
  );

drop policy if exists trc_coin_entries_select on public.trc_coin_entries;
create policy trc_coin_entries_select on public.trc_coin_entries
  for select to authenticated
  using (
    exists (
      select 1 from public.trc_coin_accounts a
      where a.id = account_id
        and (a.owner_user_id = auth.uid() or private.is_platform_owner())
    )
  );

drop policy if exists trc_coin_projections_select on public.trc_coin_balance_projections;
create policy trc_coin_projections_select on public.trc_coin_balance_projections
  for select to authenticated
  using (
    exists (
      select 1 from public.trc_coin_accounts a
      where a.id = account_id
        and (a.owner_user_id = auth.uid() or private.is_platform_owner())
    )
  );

drop policy if exists trc_coin_audit_select on public.trc_coin_audit_events;
create policy trc_coin_audit_select on public.trc_coin_audit_events
  for select to authenticated
  using (private.is_platform_owner());

drop policy if exists trc_coin_opening_select on public.trc_coin_opening_inventory;
create policy trc_coin_opening_select on public.trc_coin_opening_inventory
  for select to authenticated
  using (private.is_platform_owner());

-- No INSERT/UPDATE/DELETE policies for authenticated on ledger tables.
-- Writes only via SECURITY DEFINER RPCs / service_role.

grant select on public.trc_coin_accounts to authenticated;
grant select on public.trc_coin_transactions to authenticated;
grant select on public.trc_coin_entries to authenticated;
grant select on public.trc_coin_balance_projections to authenticated;
grant select on public.trc_coin_audit_events to authenticated;
grant select on public.trc_coin_opening_inventory to authenticated;

grant all on public.trc_coin_accounts to service_role;
grant all on public.trc_coin_transactions to service_role;
grant all on public.trc_coin_entries to service_role;
grant all on public.trc_coin_balance_projections to service_role;
grant all on public.trc_coin_audit_events to service_role;
grant all on public.trc_coin_opening_inventory to service_role;
