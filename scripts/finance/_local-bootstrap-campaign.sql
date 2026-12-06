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

create table if not exists public.trc_coin_transactions (
  id uuid primary key default gen_random_uuid(),
  reference text unique,
  idempotency_key text,
  status text not null default 'committed' check (status in ('pending', 'committed', 'failed')),
  created_at timestamptz not null default now()
);

alter table public.trc_coin_transactions
  add column if not exists status text not null default 'committed';

create table if not exists public.trc_coin_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
);

create table if not exists public.trc_coin_balance_projections (
  account_id uuid primary key references public.trc_coin_accounts(id) on delete cascade,
  balance numeric(24,4) not null default 0
);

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
  v_ref text := p_payload->>'reference';
  v_id uuid;
  v_debit numeric := -((p_payload->'postings'->0->>'amount')::numeric);
  v_credit numeric := (p_payload->'postings'->1->>'amount')::numeric;
begin
  select id into v_id from public.trc_coin_transactions where reference = v_ref;
  if v_id is not null then
    return jsonb_build_object('id', v_id, 'replayed', true);
  end if;

  insert into public.trc_coin_transactions (reference, idempotency_key)
  values (v_ref, coalesce(p_payload->>'idempotency_key', v_ref))
  returning id into v_id;

  update public.trc_coin_balance_projections p
  set balance = balance - v_debit
  from public.trc_coin_accounts a
  where a.id = p.account_id
    and a.code = 'platform:trc_coin:promotional_allocation';

  update public.trc_coin_balance_projections p
  set balance = balance + v_credit
  from public.trc_coin_accounts a
  where a.id = p.account_id
    and a.code = (p_payload->'postings'->1->>'account_code');

  return jsonb_build_object('id', v_id, 'replayed', false);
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
