-- =============================================================================
-- TRC CONNECTIONS — monetisation (TRC Coin ledger), Blueprint, Blueprint Watch and the durable job queue
--
-- * No second wallet or payment gateway: purchases debit the member's existing TRC Coin wallet through the
--   canonical trc_coin_post_transaction, via the narrow wrapper trc_connections_post (service role only).
--   Nothing is minted; refunds are reversing postings with their own idempotency key.
-- * Entitlements are rows with expires_at; expiry is enforced at read time (expires_at > now()).
-- =============================================================================

-- 1. Products, purchases, entitlements ---------------------------------------------------------
create table if not exists public.connections_products (
  code text primary key,
  name text not null,
  category text not null check (category in ('premium', 'boost', 'spotlight', 'request', 'search', 'travel', 'blueprint')),
  description text not null default '',
  price_trc numeric(24, 4) not null check (price_trc > 0),
  duration_days integer not null check (duration_days between 1 and 366),
  entitlement_key text not null,
  limits jsonb not null default '{}'::jsonb,
  max_per_day smallint not null default 5 check (max_per_day between 1 and 50),
  refund_policy text not null default 'no_refund' check (refund_policy in ('no_refund', 'full_before_use', 'pro_rata')),
  -- Display-only fiat equivalents (NGN/GBP/USD/CAD). TRC has no fiat checkout for services; these never charge anyone.
  display_prices jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.connections_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  entitlement_key text not null,
  product_code text references public.connections_products(code) on delete set null,
  purchase_id uuid,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'refunded')),
  created_at timestamptz not null default now()
);
create index if not exists idx_connections_entitlements_user on public.connections_entitlements (user_id, entitlement_key, expires_at desc);

create table if not exists public.connections_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_code text not null references public.connections_products(code) on delete restrict,
  price_trc numeric(24, 4) not null check (price_trc > 0),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed', 'refunded')),
  idempotency_key text not null,
  ledger_reference text,
  ledger_txn_id uuid,
  refund_txn_id uuid,
  entitlement_id uuid,
  failure_reason text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  refunded_at timestamptz,
  unique (idempotency_key)
);
create index if not exists idx_connections_purchases_user on public.connections_purchases (user_id, created_at desc);

-- Seed products (prices are admin-editable; coin-priced). Fiat display values are indicative only.
insert into public.connections_products (code, name, category, description, price_trc, duration_days, entitlement_key, limits, max_per_day, refund_policy, display_prices) values
  ('premium_30d', 'Connections Premium', 'premium', 'See who liked you, rewind, more Blueprints and Blueprint Watch.', 300, 30, 'premium', '{}', 3, 'no_refund', '{"NGN":4500,"GBP":2.5,"USD":3,"CAD":4}'),
  ('boost_24h', 'Profile Boost', 'boost', 'Higher placement among members who already qualify to see you.', 60, 1, 'boost', '{}', 5, 'full_before_use', '{"NGN":900,"GBP":0.5,"USD":0.6,"CAD":0.8}'),
  ('spotlight_7d', 'Spotlight / Featured Profile', 'spotlight', 'Clearly labelled featured placement among eligible members for 7 days.', 250, 7, 'spotlight', '{}', 2, 'full_before_use', '{"NGN":3750,"GBP":2,"USD":2.5,"CAD":3.4}'),
  ('request_standard', 'Standard Request', 'request', 'Publish a request for 14 days.', 20, 14, 'request_standard', '{"extra_requests":1}', 10, 'full_before_use', '{"NGN":300,"GBP":0.2,"USD":0.25,"CAD":0.3}'),
  ('request_premium', 'Premium Request', 'request', 'Longer duration and priority in the request feed (eligible audience only).', 60, 30, 'request_premium', '{"extra_requests":1}', 10, 'full_before_use', '{"NGN":900,"GBP":0.5,"USD":0.6,"CAD":0.8}'),
  ('request_featured', 'Featured Request', 'request', 'Featured, labelled placement for 7 days (eligible audience only).', 120, 7, 'request_featured', '{"extra_requests":1}', 5, 'full_before_use', '{"NGN":1800,"GBP":1,"USD":1.2,"CAD":1.6}'),
  ('advanced_search_30d', 'Advanced Search', 'search', 'Unlock advanced filters and saved searches.', 100, 30, 'advanced_search', '{}', 3, 'no_refund', '{"NGN":1500,"GBP":0.8,"USD":1,"CAD":1.3}'),
  ('travel_mode_7d', 'Travel Mode', 'travel', 'Temporarily appear in another city.', 80, 7, 'travel_mode', '{}', 3, 'full_before_use', '{"NGN":1200,"GBP":0.7,"USD":0.8,"CAD":1.1}'),
  ('blueprint_plus_30d', 'Blueprint Plus', 'blueprint', 'More Blueprints, weighted preferences and instant Blueprint Watch.', 150, 30, 'blueprint_plus', '{}', 3, 'no_refund', '{"NGN":2250,"GBP":1.2,"USD":1.5,"CAD":2}')
on conflict (code) do nothing;

-- Ledger accounts used by Connections revenue.
insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values ('platform:trc_coin:connections_revenue', null, 'system', 'trc_coin', false, jsonb_build_object('role', 'revenue', 'feature', 'connections'))
on conflict (code) do nothing;
insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a where a.code = 'platform:trc_coin:connections_revenue'
on conflict (account_id) do nothing;

-- The only way Connections posts money.
--   connections_purchase  user wallet (-) -> connections_revenue (+)
--   connections_refund    connections_revenue (-) -> user wallet (+)
create or replace function public.trc_connections_post(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_amount numeric(24, 4);
  v_has_rev boolean := false;
  v_has_user boolean := false;
  v_rev_amount numeric(24, 4) := 0;
  v_user_amount numeric(24, 4) := 0;
  v_uid uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;
  if v_reason is null or v_reason not in ('connections_purchase', 'connections_refund') then
    raise exception 'reason not permitted for connections posting';
  end if;
  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') <> 2 then
    raise exception 'exactly two postings required';
  end if;
  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24, 4);
    if v_code is null then raise exception 'account_code required'; end if;
    if v_code = 'platform:trc_coin:connections_revenue' then
      v_has_rev := true;
      v_rev_amount := v_rev_amount + v_amount;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for connections posting', v_code;
    end if;
  end loop;
  if v_reason = 'connections_purchase' and not (v_has_rev and v_has_user and v_user_amount < 0 and v_rev_amount > 0) then
    raise exception 'purchase must debit one user wallet and credit connections revenue';
  elsif v_reason = 'connections_refund' and not (v_has_rev and v_has_user and v_user_amount > 0 and v_rev_amount < 0) then
    raise exception 'refund must debit connections revenue and credit one user wallet';
  end if;
  if v_rev_amount + v_user_amount <> 0 then raise exception 'postings must balance'; end if;
  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$function$;
revoke all on function public.trc_connections_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_connections_post(jsonb) to service_role;

-- 2. Blueprints --------------------------------------------------------------------------------------
create table if not exists public.connections_blueprints (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  pillar text not null check (pillar in ('love', 'friends', 'nikah')),
  criteria jsonb not null default '{}'::jsonb,
  threshold smallint not null default 70 check (threshold between 30 and 100),
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  watch_enabled boolean not null default false,
  watch_frequency text not null default 'instant' check (watch_frequency in ('instant', 'daily', 'weekly', 'off')),
  watch_status text not null default 'active' check (watch_status in ('active', 'paused')),
  quiet_hours_start smallint check (quiet_hours_start is null or quiet_hours_start between 0 and 23),
  quiet_hours_end smallint check (quiet_hours_end is null or quiet_hours_end between 0 and 23),
  -- Denormalised, indexed candidate-selection keys (extracted from criteria on every write).
  key_country text,
  key_genders text[] not null default '{}'::text[],
  version integer not null default 1,
  last_evaluated_at timestamptz,
  last_digest_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists idx_connections_blueprints_owner on public.connections_blueprints (owner_user_id) where deleted_at is null;
create index if not exists idx_connections_blueprints_watch on public.connections_blueprints (pillar, key_country) where watch_enabled and status = 'active' and watch_status = 'active' and deleted_at is null;
create index if not exists idx_connections_blueprints_genders on public.connections_blueprints using gin (key_genders);

-- Candidate state + stored score detail (re-validated on every read; never trusted as authorisation).
create table if not exists public.connections_blueprint_candidates (
  blueprint_id uuid not null references public.connections_blueprints(id) on delete cascade,
  candidate_user_id uuid not null references public.profiles(id) on delete cascade,
  action_state text not null default 'new' check (action_state in ('new', 'viewed', 'saved', 'liked', 'dismissed', 'muted', 'interest_submitted')),
  qualified boolean not null default false,
  fit smallint not null default 0 check (fit between 0 and 100),
  matched_count smallint not null default 0,
  assessable_count smallint not null default 0,
  must_have_passed boolean not null default false,
  score jsonb not null default '{}'::jsonb,
  candidate_version text not null default '',
  first_qualified_at timestamptz,
  last_qualified_at timestamptz,
  last_notified_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (blueprint_id, candidate_user_id)
);
create index if not exists idx_connections_bp_candidates_rank on public.connections_blueprint_candidates (blueprint_id, fit desc, last_qualified_at desc) where qualified;
create index if not exists idx_connections_bp_candidates_user on public.connections_blueprint_candidates (candidate_user_id);

-- Notification delivery ledger: the de-duplication authority.
create table if not exists public.connections_blueprint_deliveries (
  id uuid primary key default gen_random_uuid(),
  blueprint_id uuid not null references public.connections_blueprints(id) on delete cascade,
  owner_user_id uuid not null references public.profiles(id) on delete cascade,
  candidate_user_id uuid not null references public.profiles(id) on delete cascade,
  trigger_reason text not null check (trigger_reason in ('new_member', 'profile_updated', 'verification_changed', 'visibility_changed', 'blueprint_changed', 'reconciliation')),
  fit_at_alert smallint not null,
  candidate_version text not null,
  channel text not null default 'in_app',
  status text not null default 'queued' check (status in ('sent', 'queued_digest', 'suppressed_duplicate', 'suppressed_ineligible', 'failed')),
  attempts smallint not null default 0,
  last_error text,
  qualified_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  -- One alert per blueprint + candidate + material profile version: ordinary edits never re-notify.
  unique (blueprint_id, candidate_user_id, candidate_version)
);
create index if not exists idx_connections_bp_deliveries_digest on public.connections_blueprint_deliveries (owner_user_id, blueprint_id) where status = 'queued_digest';

-- 3. Durable job queue (profile events, reconciliation, digests) ---------------------------------------
create table if not exists public.connections_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('profile_event', 'blueprint_eval', 'reconcile', 'digest', 'expire')),
  dedupe_key text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed', 'dead')),
  attempts smallint not null default 0,
  max_attempts smallint not null default 5,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
-- Coalesces duplicate events: at most one PENDING job per dedupe key (rapid profile edits collapse to one).
create unique index if not exists uq_connections_jobs_pending_dedupe on public.connections_jobs (dedupe_key) where status = 'pending';
create index if not exists idx_connections_jobs_due on public.connections_jobs (run_after) where status = 'pending';
create index if not exists idx_connections_jobs_dead on public.connections_jobs (finished_at) where status in ('failed', 'dead');

-- Claims due jobs. SKIP LOCKED means concurrent workers never process the same job; stale 'running' jobs are
-- re-claimed after 10 minutes. Jobs exceeding max_attempts move to 'dead' (dead-letter, kept for inspection).
create or replace function public.connections_claim_jobs(p_limit integer, p_worker text default null)
returns setof public.connections_jobs
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'service role required' using errcode = '42501';
  end if;
  update public.connections_jobs
    set status = 'dead', finished_at = now(), last_error = coalesce(last_error, 'max attempts exceeded')
    where status = 'running' and locked_at < now() - interval '10 minutes' and attempts >= max_attempts;
  return query
  with due as (
    select j.id from public.connections_jobs j
    where (j.status = 'pending' and j.run_after <= now())
       or (j.status = 'running' and j.locked_at < now() - interval '10 minutes' and j.attempts < j.max_attempts)
    order by j.run_after
    limit greatest(1, least(p_limit, 200))
    for update skip locked
  )
  update public.connections_jobs j
    set status = 'running', locked_at = now(), attempts = j.attempts + 1
    from due where j.id = due.id
  returning j.*;
end;
$$;
revoke all on function public.connections_claim_jobs(integer, text) from public, anon, authenticated;
grant execute on function public.connections_claim_jobs(integer, text) to service_role;

-- 4. Lock everything to the service role ------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'connections_products', 'connections_entitlements', 'connections_purchases', 'connections_blueprints',
    'connections_blueprint_candidates', 'connections_blueprint_deliveries', 'connections_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_deny_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (false) with check (false)', t || '_deny_all', t);
  end loop;
end $$;
