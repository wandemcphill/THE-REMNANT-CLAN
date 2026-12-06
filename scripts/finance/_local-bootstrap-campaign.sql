-- Disposable local schema for PR #17 campaign integrity tests.
create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists auth;
create schema if not exists private;

create or replace function auth.uid()
returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

create or replace function auth.role()
returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
$$;

create table if not exists public.profiles (
  id uuid primary key,
  role text not null default 'member',
  handle text,
  created_at timestamptz not null default now()
);

create or replace function private.is_staff()
returns boolean language sql stable as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('staff', 'admin', 'mumcy_imisi')
  );
$$;

create or replace function private.is_platform_owner()
returns boolean language sql stable as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'mumcy_imisi'
  );
$$;

-- Test-only ledger shape. Production also constrains asset_unit to trc_coin.
-- That check is intentionally omitted here so the reward matcher can reject a
-- stored non-trc_coin entry. Do not deploy this bootstrap.
create table if not exists public.trc_coin_transactions (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'committed', 'failed')),
  reason text not null default 'unspecified',
  actor_user_id uuid references public.profiles(id) on delete set null,
  counterparty_user_id uuid references public.profiles(id) on delete set null,
  source_tag text,
  external_reference text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  committed_at timestamptz
);

alter table public.trc_coin_transactions
  add column if not exists source_tag text;
alter table public.trc_coin_transactions
  add column if not exists external_reference text;

create table if not exists public.trc_coin_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  is_active boolean not null default true,
  allow_negative boolean not null default false
);

alter table public.trc_coin_accounts
  add column if not exists is_active boolean not null default true;
alter table public.trc_coin_accounts
  add column if not exists allow_negative boolean not null default false;

create table if not exists public.trc_coin_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.trc_coin_transactions(id) on delete restrict,
  account_id uuid not null references public.trc_coin_accounts(id) on delete restrict,
  asset_unit text not null default 'trc_coin',
  amount numeric(24,4) not null check (amount <> 0),
  reason text not null,
  source_tag text,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_coin_balance_projections (
  account_id uuid primary key references public.trc_coin_accounts(id) on delete cascade,
  balance numeric(24,4) not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.trc_coin_balance_projections
  add column if not exists updated_at timestamptz not null default now();

create table if not exists public.trc_promotional_campaigns (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  campaign_type text not null default 'other',
  reward_amount numeric(24,4) not null check (reward_amount > 0),
  budget_total numeric(24,4) not null check (budget_total > 0),
  budget_reserved numeric(24,4) not null default 0,
  max_recipients int not null check (max_recipients > 0),
  recipients_funded int not null default 0,
  status text not null default 'draft' check (status in ('draft', 'active', 'closed')),
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  instructions text,
  target_url text,
  starts_at timestamptz,
  ends_at timestamptz,
  evidence_requirements text,
  verification_method text not null default 'manual_evidence',
  reward_wallet_class text,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_promotional_campaign_receipts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  action_kind text not null default 'click',
  external_ref text,
  rewarded boolean not null default false,
  reward_amount numeric(24,4),
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);

create table if not exists public.trc_campaign_submissions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  receipt_id uuid references public.trc_promotional_campaign_receipts(id) on delete set null,
  evidence_text text,
  evidence_url text,
  status text not null default 'pending',
  review_notes text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  reward_granted boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);

create table if not exists public.trc_campaign_status_history (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  from_status text,
  to_status text,
  reason text,
  actor_user_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_campaign_review_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.trc_campaign_submissions(id) on delete cascade,
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  actor_user_id uuid,
  event_type text not null,
  from_status text,
  to_status text,
  notes text,
  created_at timestamptz not null default now()
);

-- TEST-ONLY stub ledger helpers for disposable local integrity harnesses.
-- Not production ledger acceptance; do not deploy this bootstrap SQL remotely.
create or replace function public.trc_coin_ensure_member_classifications(p_user_id uuid)
returns void language plpgsql as $$
begin
  insert into public.trc_coin_accounts (code)
  values ('user:' || p_user_id::text || ':trc_coin:promotional')
  on conflict (code) do nothing;
  insert into public.trc_coin_balance_projections (account_id, balance)
  select id, 0 from public.trc_coin_accounts
  where code = 'user:' || p_user_id::text || ':trc_coin:promotional'
  on conflict (account_id) do nothing;
end;
$$;

create or replace function public.trc_coin_post_transaction(p_payload jsonb)
returns jsonb
language plpgsql
as $$
declare
  v_ref text := nullif(p_payload->>'reference', '');
  v_key text := nullif(p_payload->>'idempotency_key', '');
  v_id uuid;
  v_existing_status text;
  v_posting jsonb;
  v_amount numeric(24,4);
  v_sum numeric(24,4) := 0;
  v_account_id uuid;
  v_count integer := 0;
begin
  -- TEST-ONLY poster. It is not public.trc_coin_post_transaction from
  -- 20261205_trc_coin_ledger_foundation.sql and must not be deployed.
  if v_ref is null or v_key is null then
    raise exception 'idempotency_key, reference and reason are required';
  end if;

  select id, status into v_id, v_existing_status
  from public.trc_coin_transactions
  where idempotency_key = v_key;

  if found then
    if v_existing_status = 'committed' then
      return jsonb_build_object('id', v_id, 'replayed', true, 'status', 'committed');
    end if;
    raise exception 'idempotency key is locked by a non-committed transaction';
  end if;

  insert into public.trc_coin_transactions (
    reference, idempotency_key, status, reason, actor_user_id, metadata
  ) values (
    v_ref,
    v_key,
    'pending',
    coalesce(nullif(p_payload->>'reason', ''), 'unspecified'),
    nullif(p_payload->>'actor_user_id', '')::uuid,
    coalesce(p_payload->'metadata', '{}'::jsonb)
  )
  returning id into v_id;

  for v_posting in select value from jsonb_array_elements(coalesce(p_payload->'postings', '[]'::jsonb))
  loop
    v_amount := (v_posting->>'amount')::numeric(24,4);
    if v_amount is null or v_amount = 0 then
      raise exception 'posting amount must be non-zero';
    end if;
    select id into v_account_id
    from public.trc_coin_accounts
    where code = v_posting->>'account_code';
    if v_account_id is null then
      raise exception 'account not found';
    end if;
    insert into public.trc_coin_entries (
      transaction_id, account_id, asset_unit, amount, reason
    ) values (
      v_id,
      v_account_id,
      coalesce(nullif(v_posting->>'asset_unit', ''), 'trc_coin'),
      v_amount,
      coalesce(nullif(v_posting->>'reason', ''), 'unspecified')
    );
    update public.trc_coin_balance_projections
    set balance = balance + v_amount
    where account_id = v_account_id;
    v_sum := v_sum + v_amount;
    v_count := v_count + 1;
  end loop;

  if v_count < 2 or v_sum <> 0 then
    raise exception 'transaction is unbalanced for trc_coin (sum=%)', v_sum;
  end if;

  update public.trc_coin_transactions
  set status = 'committed',
      committed_at = now()
  where id = v_id;

  return jsonb_build_object('id', v_id, 'replayed', false, 'status', 'committed');
end;
$$;

create or replace function public.trc_notify(
  p_user_id uuid, p_a text, p_type text, p_title text, p_body text,
  p_entity text, p_entity_id uuid, p_meta jsonb, p_dedupe text
)
returns void language plpgsql as $$
begin
  null;
end;
$$;

insert into public.trc_coin_accounts (code)
values ('platform:trc_coin:promotional_allocation')
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select id, 100000 from public.trc_coin_accounts
where code = 'platform:trc_coin:promotional_allocation'
on conflict (account_id) do update set balance = excluded.balance;

grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
