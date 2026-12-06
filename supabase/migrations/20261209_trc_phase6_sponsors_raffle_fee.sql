-- ============================================================================
-- TRC Phase 6: Company Sponsors, raffle sponsorship, intermediary permissions,
-- configurable per-draw raffle platform fee (default 10%, frozen when sales open)
-- ============================================================================

create table if not exists public.trc_sponsors (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  slug text not null unique,
  logo_url text,
  description text,
  website text,
  social_links jsonb not null default '{}'::jsonb,
  products jsonb not null default '[]'::jsonb,
  business_details jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_sponsor_operators (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.trc_sponsors(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'operator' check (role in ('owner', 'operator')),
  created_at timestamptz not null default now(),
  unique (sponsor_id, user_id)
);

create table if not exists public.trc_raffle_sponsor_permissions (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles(id) on delete cascade,
  permission text not null check (permission in (
    'sponsor_own',
    'post_for_sponsor',
    'grant_chief_mod_intermediary'
  )),
  raffle_draw_id uuid,
  scope text not null default 'global' check (scope in ('global', 'draw')),
  granted_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_raffle_sponsorships (
  id uuid primary key default gen_random_uuid(),
  raffle_draw_id uuid not null references public.trc_raffle_draws(id) on delete restrict,
  sponsor_id uuid references public.trc_sponsors(id) on delete set null,
  sponsor_profile_id uuid references public.profiles(id) on delete set null,
  funded_by_user_id uuid not null references public.profiles(id) on delete restrict,
  submitted_by_user_id uuid not null references public.profiles(id) on delete restrict,
  permission_used text not null,
  amount numeric(24,4) not null check (amount > 0),
  public_anonymous boolean not null default false,
  is_lead boolean not null default false,
  reference text not null unique,
  idempotency_key text not null unique,
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  check (sponsor_id is not null or sponsor_profile_id is not null)
);

create index if not exists idx_trc_raffle_sponsorships_draw
  on public.trc_raffle_sponsorships (raffle_draw_id, created_at desc);

-- Affiliate gifter placements (max 5)
create table if not exists public.trc_affiliate_gifter_placements (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_communities(id) on delete cascade,
  gifter_profile_id uuid not null references public.profiles(id) on delete cascade,
  sort_order int not null default 0,
  social_links jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (affiliate_id, gifter_profile_id)
);

create or replace function private.guard_affiliate_gifter_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  select count(*) into v_count
  from public.trc_affiliate_gifter_placements
  where affiliate_id = new.affiliate_id
    and id is distinct from new.id;
  if v_count >= 5 then
    raise exception 'affiliate may have at most 5 Gifter placements';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_affiliate_gifter_cap on public.trc_affiliate_gifter_placements;
create trigger trg_guard_affiliate_gifter_cap
  before insert or update on public.trc_affiliate_gifter_placements
  for each row execute function private.guard_affiliate_gifter_cap();

-- Configurable raffle fee columns (bps); freeze when sales leave draft
alter table public.trc_raffle_draws
  add column if not exists platform_fee_bps int,
  add column if not exists fee_frozen_at timestamptz,
  add column if not exists sponsorship_pool numeric(24,4) not null default 0;

update public.trc_raffle_draws
set platform_fee_bps = coalesce(platform_fee_bps, 1000)
where platform_fee_bps is null;

do $$
begin
  alter table public.trc_raffle_draws
    alter column platform_fee_bps set default 1000;
exception when others then null;
end $$;

create or replace function public.trc_raffle_set_fee_bps(
  p_draw_id uuid,
  p_fee_bps int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
begin
  if not private.is_platform_owner() and not private.is_staff() then
    raise exception 'not authorised';
  end if;
  if p_fee_bps is null or p_fee_bps < 0 or p_fee_bps > 5000 then
    raise exception 'fee bps out of allowed range';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  if v_draw.fee_frozen_at is not null or v_draw.status not in ('draft', 'scheduled') then
    raise exception 'raffle fee is frozen for this draw';
  end if;

  update public.trc_raffle_draws
  set platform_fee_bps = p_fee_bps
  where id = p_draw_id;

  return jsonb_build_object('draw_id', p_draw_id, 'platform_fee_bps', p_fee_bps);
end;
$$;

revoke all on function public.trc_raffle_set_fee_bps(uuid, int) from public, anon;
grant execute on function public.trc_raffle_set_fee_bps(uuid, int) to authenticated;

-- Freeze fee helper when sales open / publish
create or replace function public.trc_raffle_freeze_fee(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.trc_raffle_draws
  set fee_frozen_at = coalesce(fee_frozen_at, now()),
      platform_fee_bps = coalesce(platform_fee_bps, 1000)
  where id = p_draw_id;
end;
$$;

-- Lead sponsor recalculation
create or replace function public.trc_raffle_recompute_lead_sponsors(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max numeric(24,4);
begin
  select max(total_amt) into v_max
  from (
    select coalesce(sponsor_id::text, sponsor_profile_id::text) as sid,
           sum(amount) as total_amt
    from public.trc_raffle_sponsorships
    where raffle_draw_id = p_draw_id
    group by 1
  ) s;

  update public.trc_raffle_sponsorships x
  set is_lead = false
  where raffle_draw_id = p_draw_id;

  update public.trc_raffle_sponsorships x
  set is_lead = true
  where raffle_draw_id = p_draw_id
    and (
      select sum(y.amount)
      from public.trc_raffle_sponsorships y
      where y.raffle_draw_id = p_draw_id
        and coalesce(y.sponsor_id::text, y.sponsor_profile_id::text)
          = coalesce(x.sponsor_id::text, x.sponsor_profile_id::text)
    ) = v_max;
end;
$$;

create or replace function public.trc_raffle_sponsor_contribute(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_draw_id uuid := (p_payload->>'raffle_draw_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_sponsor_profile uuid := nullif(p_payload->>'sponsor_profile_id', '')::uuid;
  v_funded_by uuid := coalesce(nullif(p_payload->>'funded_by_user_id', '')::uuid, v_uid);
  v_role text;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  perform public.trc_raffle_freeze_fee(v_draw_id);

  select role into v_role from public.profiles where id = v_uid;
  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  -- Permission model:
  -- Gifter / Destiny Helper: may sponsor in own name; may post for another when authorised
  -- Platform host / Administrator: may post on behalf of a sponsor, not as themselves
  -- Chief Moderator: intermediary only when explicitly granted
  -- Ordinary Moderator: never
  if v_role = 'gifter'
     and v_funded_by = v_uid
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
  elsif exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.is_destiny_helper = true
    )
    and v_funded_by = v_uid
    and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter')
        or exists (select 1 from public.profiles p where p.id = v_uid and p.is_destiny_helper) then
    v_perm := 'post_for_sponsor';
    if v_role = 'mumcy_imisi' and v_funded_by = v_uid and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;
    if v_role = 'chief_moderator' and not exists (
      select 1 from public.trc_raffle_sponsor_permissions p
      where p.actor_user_id = v_uid
        and p.permission = 'post_for_sponsor'
        and p.revoked_at is null
        and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
    ) then
      raise exception 'chief moderator intermediary power not granted';
    end if;
  else
    raise exception 'not authorised to sponsor';
  end if;

  perform public.trc_coin_ensure_member_classifications(v_funded_by);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_funded_by::text || ':trc_coin'
  for update of a;

  if v_bal < v_amount then
    raise exception 'insufficient Ordinary TRC for sponsorship';
  end if;

  v_ref := 'raffle-sponsor:' || v_draw_id::text || ':' || v_idem;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'raffle_sponsor:' || v_idem,
    'actor_user_id', v_funded_by,
    'reason', 'raffle_sponsorship',
    'metadata', jsonb_build_object(
      'submitted_by_user_id', v_uid,
      'permission_used', v_perm,
      'sponsor_id', v_sponsor_id,
      'sponsor_profile_id', v_sponsor_profile,
      'raffle_draw_id', v_draw_id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_funded_by::text || ':trc_coin',
        'amount', -v_amount,
        'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount,
        'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_raffle_sponsorships (
    raffle_draw_id, sponsor_id, sponsor_profile_id, funded_by_user_id,
    submitted_by_user_id, permission_used, amount, public_anonymous,
    reference, idempotency_key, ledger_transaction_id
  ) values (
    v_draw_id, v_sponsor_id, v_sponsor_profile, v_funded_by,
    v_uid, v_perm, v_amount, coalesce((p_payload->>'public_anonymous')::boolean, false),
    v_ref, v_idem, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  update public.trc_raffle_draws
  set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
      prize_pool = coalesce(prize_pool, 0) + v_amount
  where id = v_draw_id;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm
  );
end;
$$;

revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated;

alter table public.trc_sponsors enable row level security;
alter table public.trc_sponsor_operators enable row level security;
alter table public.trc_raffle_sponsorships enable row level security;
alter table public.trc_affiliate_gifter_placements enable row level security;

drop policy if exists trc_sponsors_select on public.trc_sponsors;
create policy trc_sponsors_select on public.trc_sponsors
  for select to authenticated, anon using (is_active);

drop policy if exists trc_raffle_sponsorships_select on public.trc_raffle_sponsorships;
create policy trc_raffle_sponsorships_select on public.trc_raffle_sponsorships
  for select to authenticated, anon using (true);

drop policy if exists trc_affiliate_gifter_placements_select on public.trc_affiliate_gifter_placements;
create policy trc_affiliate_gifter_placements_select on public.trc_affiliate_gifter_placements
  for select to authenticated, anon using (true);

grant select on public.trc_sponsors to authenticated, anon;
grant select on public.trc_raffle_sponsorships to authenticated, anon;
grant select on public.trc_affiliate_gifter_placements to authenticated, anon;
grant all on public.trc_sponsors to service_role;
grant all on public.trc_sponsor_operators to service_role;
grant all on public.trc_raffle_sponsorships to service_role;
grant all on public.trc_affiliate_gifter_placements to service_role;
grant all on public.trc_raffle_sponsor_permissions to service_role;
