-- =============================================================================
-- 20261298: Shared Member-to-Member Messaging, Progressive DM Access,
-- Paid Recipient Unlocks/Bundles, Recipient Consent, Refunds & Real Coin Burn
-- Preserves all protected-role DM walls (Tier 1) strictly in SQL/RLS/Triggers.
-- =============================================================================

-- 1. Ledger Account Extensions: DM Escrow & Genuine Burn Account
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_coin_accounts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%account_kind%';

  if v_con is not null then
    execute format('alter table public.trc_coin_accounts drop constraint %I', v_con);
  end if;

  alter table public.trc_coin_accounts
    add constraint trc_coin_accounts_account_kind_chk check (account_kind in (
      'treasury',
      'treasury_reservation',
      'user',
      'user_escrow',
      'user_promotional',
      'user_withdrawable_prize',
      'trader',
      'trader_escrow',
      'p2p_escrow',
      'raffle_pool',
      'prize_payable',
      'platform_fee',
      'promotional_allocation',
      'opening_contra',
      'mint_contra',
      'system',
      'company',
      'ad_prize_reserve',
      'dm_escrow',
      'burned'
    ));
exception when duplicate_object then null;
end $$;

insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values
  ('platform:trc_coin:dm_escrow', null, 'dm_escrow', 'trc_coin', false, jsonb_build_object('role', 'dm_escrow')),
  ('platform:trc_coin:burned', null, 'burned', 'trc_coin', false, jsonb_build_object('role', 'burned_supply'))
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0
from public.trc_coin_accounts a
where a.code in ('platform:trc_coin:dm_escrow', 'platform:trc_coin:burned')
on conflict (account_id) do nothing;

-- Update trc_coin_reconcile_supply preserving every existing bucket/key while
-- explicitly accounting for ad_prize_reserve, dm_escrow, and burned_supply.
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
  v_users_promo numeric(24, 4) := 0;
  v_users_prize numeric(24, 4) := 0;
  v_traders numeric(24, 4) := 0;
  v_company numeric(24, 4) := 0;
  v_escrow numeric(24, 4) := 0;
  v_raffle numeric(24, 4) := 0;
  v_prize numeric(24, 4) := 0;
  v_fee numeric(24, 4) := 0;
  v_promo_alloc numeric(24, 4) := 0;
  v_ad_prize numeric(24, 4) := 0;
  v_dm_escrow numeric(24, 4) := 0;
  v_burned numeric(24, 4) := 0;
  v_other numeric(24, 4) := 0;
  v_contra numeric(24, 4) := 0;
  v_sum_non_contra numeric(24, 4) := 0;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.is_platform_owner() then
    raise exception 'reconciliation restricted';
  end if;

  select coalesce(quantity, 0) into v_opening
  from public.trc_coin_opening_inventory
  where id = 'trc';

  select
    coalesce(sum(case when a.account_kind = 'treasury' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'treasury_reservation' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user'
                       and coalesce(a.metadata->>'role', '') is distinct from 'escrow'
                       and a.code not like '%:escrow'
                      then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user_promotional' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user_withdrawable_prize' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'trader' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'company' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind in ('user_escrow', 'trader_escrow', 'p2p_escrow')
                       or (a.account_kind in ('user', 'system')
                           and (coalesce(a.metadata->>'role', '') = 'escrow' or a.code like '%:escrow'))
                      then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'raffle_pool' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'prize_payable' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'platform_fee' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'promotional_allocation' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'ad_prize_reserve' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'dm_escrow' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'burned' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'opening_contra' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind <> 'opening_contra' then p.balance else 0 end), 0)
  into
    v_treasury,
    v_reserved,
    v_users,
    v_users_promo,
    v_users_prize,
    v_traders,
    v_company,
    v_escrow,
    v_raffle,
    v_prize,
    v_fee,
    v_promo_alloc,
    v_ad_prize,
    v_dm_escrow,
    v_burned,
    v_contra,
    v_sum_non_contra
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id;

  v_other := v_sum_non_contra - (
    v_treasury + v_reserved + v_users + v_users_promo + v_users_prize +
    v_traders + v_company + v_escrow + v_raffle + v_prize + v_fee +
    v_promo_alloc + v_ad_prize + v_dm_escrow + v_burned
  );

  return jsonb_build_object(
    'opening_inventory', v_opening,
    'treasury', v_treasury,
    'treasury_reserved', v_reserved,
    'user_wallets', v_users,
    'user_promotional_wallets', v_users_promo,
    'user_withdrawable_prize_wallets', v_users_prize,
    'trader_wallets', v_traders,
    'company_sponsor_wallets', v_company,
    'escrow', v_escrow,
    'raffle_pool', v_raffle,
    'prize_payable', v_prize,
    'platform_fee', v_fee,
    'promotional_allocation', v_promo_alloc,
    'ad_prize_reserve', v_ad_prize,
    'dm_escrow', v_dm_escrow,
    'burned_supply', v_burned,
    'active_supply_ex_burned', v_sum_non_contra - v_burned,
    'other_non_contra', v_other,
    'opening_contra', v_contra,
    'circulating_plus_treasury', v_sum_non_contra,
    'balanced', (v_sum_non_contra + v_contra) = 0 and (v_opening = 0 or v_sum_non_contra = v_opening)
  );
end;
$$;

revoke all on function public.trc_coin_reconcile_supply() from public, anon;
grant execute on function public.trc_coin_reconcile_supply() to authenticated, service_role;

-- 2. DM Access Configuration & Paid Unlock Catalogue
create table if not exists public.trc_dm_access_config (
  id text primary key default 'default',
  gifter_tier_weight smallint not null default 5 check (gifter_tier_weight between 1 and 20),
  stage1_min_score smallint not null default 12 check (stage1_min_score >= 1),
  stage1_quota integer not null default 3 check (stage1_quota >= 1),
  stage1_window_days integer not null default 7 check (stage1_window_days >= 1),
  stage2_min_score smallint not null default 25 check (stage2_min_score >= 2),
  stage2_quota integer not null default 10 check (stage2_quota >= 1),
  stage2_window_days integer not null default 7 check (stage2_window_days >= 1),
  stage3_min_score smallint not null default 40 check (stage3_min_score >= 3),
  stage3_quota integer not null default 50 check (stage3_quota >= 1),
  stage3_window_days integer not null default 30 check (stage3_window_days >= 1),
  stage4_min_score smallint not null default 60 check (stage4_min_score >= 4),
  stage4_min_player_level smallint not null default 35 check (stage4_min_player_level between 1 and 70),
  stage4_min_gifter_tier smallint not null default 3 check (stage4_min_gifter_tier between 0 and 6),
  request_expiry_hours integer not null default 72 check (request_expiry_hours between 1 and 720),
  decline_cooldown_hours integer not null default 72 check (decline_cooldown_hours between 1 and 720),
  timed_pass_days integer not null default 7 check (timed_pass_days between 1 and 90),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.trc_dm_access_config (id)
values ('default')
on conflict (id) do nothing;

alter table public.trc_dm_access_config enable row level security;
revoke all on public.trc_dm_access_config from public;
grant select on public.trc_dm_access_config to authenticated;
grant update on public.trc_dm_access_config to authenticated;
grant all on public.trc_dm_access_config to service_role;

drop policy if exists trc_dm_access_config_select on public.trc_dm_access_config;
create policy trc_dm_access_config_select on public.trc_dm_access_config
  for select to authenticated using (true);

drop policy if exists trc_dm_access_config_admin_update on public.trc_dm_access_config;
create policy trc_dm_access_config_admin_update on public.trc_dm_access_config
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create table if not exists public.trc_dm_products (
  code text primary key,
  title text not null,
  description text not null default '',
  recipient_slots smallint not null check (recipient_slots in (1, 5, 10)),
  duration_type text not null check (duration_type in ('timed', 'permanent')),
  duration_days smallint,
  price_trc numeric(24, 4) not null check (price_trc > 0),
  promo_price_trc numeric(24, 4) check (promo_price_trc is null or promo_price_trc > 0),
  promo_expires_at timestamptz,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((duration_type = 'permanent' and duration_days is null) or (duration_type = 'timed' and duration_days >= 1))
);

insert into public.trc_dm_products (
  code, title, description, recipient_slots, duration_type, duration_days, price_trc, sort_order
) values
  ('single_7d', '1-Person 7-Day Pass', 'Unlock messaging with 1 member for 7 days starting once they accept.', 1, 'timed', 7, 100, 1),
  ('single_permanent', '1-Person Permanent Pass', 'Unlock permanent 1-on-1 messaging with 1 member once they accept.', 1, 'permanent', null, 350, 2),
  ('bundle5_7d', '5-Person 7-Day Bundle', '5 separate recipient 7-day messaging slots assignable one member at a time.', 5, 'timed', 7, 400, 3),
  ('bundle5_permanent', '5-Person Permanent Bundle', '5 separate permanent recipient messaging slots assignable one member at a time.', 5, 'permanent', null, 1400, 4),
  ('bundle10_7d', '10-Person 7-Day Bundle', '10 separate recipient 7-day messaging slots assignable one member at a time.', 10, 'timed', 7, 700, 5),
  ('bundle10_permanent', '10-Person Permanent Bundle', '10 separate permanent recipient messaging slots assignable one member at a time.', 10, 'permanent', null, 2450, 6)
on conflict (code) do nothing;

alter table public.trc_dm_products enable row level security;
revoke all on public.trc_dm_products from public;
grant select on public.trc_dm_products to anon, authenticated;
grant update on public.trc_dm_products to authenticated;
grant all on public.trc_dm_products to service_role;

drop policy if exists trc_dm_products_select on public.trc_dm_products;
create policy trc_dm_products_select on public.trc_dm_products
  for select to anon, authenticated
  using (is_active = true or (select private.is_admin()));

drop policy if exists trc_dm_products_admin_update on public.trc_dm_products;
create policy trc_dm_products_admin_update on public.trc_dm_products
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 3. Safety Tables: Blocks, Mutes & Reports
create table if not exists public.trc_dm_blocks (
  blocker_user_id uuid not null references public.profiles(id) on delete cascade,
  blocked_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  check (blocker_user_id <> blocked_user_id),
  primary key (blocker_user_id, blocked_user_id)
);

alter table public.trc_dm_blocks enable row level security;
revoke all on public.trc_dm_blocks from public, anon;
grant select, insert, delete on public.trc_dm_blocks to authenticated;
grant all on public.trc_dm_blocks to service_role;

drop policy if exists trc_dm_blocks_own on public.trc_dm_blocks;
create policy trc_dm_blocks_own on public.trc_dm_blocks
  for all to authenticated
  using (blocker_user_id = (select auth.uid()) or (select private.is_staff()))
  with check (blocker_user_id = (select auth.uid()));

create table if not exists public.trc_dm_mutes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid not null references public.dm_threads(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, thread_id)
);

alter table public.trc_dm_mutes enable row level security;
revoke all on public.trc_dm_mutes from public, anon;
grant select, insert, delete on public.trc_dm_mutes to authenticated;
grant all on public.trc_dm_mutes to service_role;

drop policy if exists trc_dm_mutes_own on public.trc_dm_mutes;
create policy trc_dm_mutes_own on public.trc_dm_mutes
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.trc_dm_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_user_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid references public.dm_threads(id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_dm_reports enable row level security;
revoke all on public.trc_dm_reports from public, anon;
grant select, insert on public.trc_dm_reports to authenticated;
grant all on public.trc_dm_reports to service_role;

drop policy if exists trc_dm_reports_insert_own on public.trc_dm_reports;
create policy trc_dm_reports_insert_own on public.trc_dm_reports
  for insert to authenticated
  with check (reporter_user_id = (select auth.uid()) and reported_user_id <> (select auth.uid()));

drop policy if exists trc_dm_reports_select_own_or_staff on public.trc_dm_reports;
create policy trc_dm_reports_select_own_or_staff on public.trc_dm_reports
  for select to authenticated
  using (reporter_user_id = (select auth.uid()) or (select private.is_staff()));

-- 4. Extend dm_threads & dm_messages preserving historical data
alter table public.dm_threads
  add column if not exists thread_kind text not null default 'protected_tier',
  add column if not exists request_status text not null default 'accepted',
  add column if not exists requester_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists recipient_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists access_mode text not null default 'protected_role',
  add column if not exists access_expires_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists declined_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'dm_threads_kind_chk') then
    alter table public.dm_threads
      add constraint dm_threads_kind_chk check (thread_kind in ('protected_tier', 'member_social'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dm_threads_req_status_chk') then
    alter table public.dm_threads
      add constraint dm_threads_req_status_chk check (request_status in ('pending', 'accepted', 'declined'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'dm_threads_access_mode_chk') then
    alter table public.dm_threads
      add constraint dm_threads_access_mode_chk check (access_mode in ('protected_role', 'earned_stage', 'paid_timed', 'paid_permanent'));
  end if;
end $$;

alter table public.dm_messages
  add column if not exists message_kind text not null default 'text',
  add column if not exists sticker_id uuid references public.trc_stickers(id) on delete set null,
  add column if not exists gift_id uuid references public.trc_gifts(id) on delete set null,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'dm_messages_kind_chk') then
    alter table public.dm_messages
      add constraint dm_messages_kind_chk check (message_kind in ('text', 'sticker', 'gift_notice', 'sticker_pack_gift_notice', 'system'));
  end if;
end $$;

-- 5. Paid Bundle Purchases, Recipient Unlocks & Earned Initiation Quota Log
create table if not exists public.trc_dm_bundle_purchases (
  id uuid primary key default gen_random_uuid(),
  buyer_user_id uuid not null references public.profiles(id) on delete cascade,
  product_code text not null references public.trc_dm_products(code) on delete restrict,
  duration_type text not null check (duration_type in ('timed', 'permanent')),
  duration_days smallint,
  slots_total smallint not null check (slots_total in (5, 10)),
  slots_available smallint not null check (slots_available >= 0 and slots_available <= slots_total),
  slots_burned smallint not null default 0 check (slots_burned >= 0 and slots_burned <= slots_total),
  total_price_trc numeric(24, 4) not null check (total_price_trc > 0),
  unit_escrow_trc numeric(24, 4) not null check (unit_escrow_trc > 0),
  escrow_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

alter table public.trc_dm_bundle_purchases enable row level security;
revoke all on public.trc_dm_bundle_purchases from public, anon, authenticated;
grant select on public.trc_dm_bundle_purchases to authenticated;
grant all on public.trc_dm_bundle_purchases to service_role;

drop policy if exists trc_dm_bundles_select_own on public.trc_dm_bundle_purchases;
create policy trc_dm_bundles_select_own on public.trc_dm_bundle_purchases
  for select to authenticated
  using (buyer_user_id = (select auth.uid()) or (select private.is_staff()));

create table if not exists public.trc_dm_recipient_unlocks (
  id uuid primary key default gen_random_uuid(),
  buyer_user_id uuid not null references public.profiles(id) on delete cascade,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  bundle_purchase_id uuid references public.trc_dm_bundle_purchases(id) on delete set null,
  product_code text not null references public.trc_dm_products(code) on delete restrict,
  duration_type text not null check (duration_type in ('timed', 'permanent')),
  duration_days smallint,
  price_trc numeric(24, 4) not null check (price_trc > 0),
  status text not null default 'escrowed_pending'
    check (status in ('escrowed_pending', 'active', 'expired', 'refunded_declined', 'refunded_expired', 'blocked')),
  thread_id uuid references public.dm_threads(id) on delete set null,
  escrow_txn_id uuid references public.trc_coin_transactions(id) on delete set null,
  burn_txn_id uuid references public.trc_coin_transactions(id) on delete set null,
  refund_txn_id uuid references public.trc_coin_transactions(id) on delete set null,
  request_expires_at timestamptz not null,
  activated_at timestamptz,
  expires_at timestamptz,
  idempotency_key text not null unique,
  created_at timestamptz not null default now(),
  check (buyer_user_id <> recipient_user_id)
);

create index if not exists idx_trc_dm_unlocks_pair
  on public.trc_dm_recipient_unlocks (buyer_user_id, recipient_user_id, status);
create index if not exists idx_trc_dm_unlocks_pending_exp
  on public.trc_dm_recipient_unlocks (request_expires_at)
  where status = 'escrowed_pending';

alter table public.trc_dm_recipient_unlocks enable row level security;
revoke all on public.trc_dm_recipient_unlocks from public, anon, authenticated;
grant select on public.trc_dm_recipient_unlocks to authenticated;
grant all on public.trc_dm_recipient_unlocks to service_role;

drop policy if exists trc_dm_unlocks_select_own on public.trc_dm_recipient_unlocks;
create policy trc_dm_unlocks_select_own on public.trc_dm_recipient_unlocks
  for select to authenticated
  using (buyer_user_id = (select auth.uid()) or recipient_user_id = (select auth.uid()) or (select private.is_staff()));

create table if not exists public.trc_dm_initiation_events (
  id uuid primary key default gen_random_uuid(),
  sender_user_id uuid not null references public.profiles(id) on delete cascade,
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  thread_id uuid references public.dm_threads(id) on delete set null,
  stage_at_send smallint not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_dm_initiations_window
  on public.trc_dm_initiation_events (sender_user_id, created_at desc);

alter table public.trc_dm_initiation_events enable row level security;
revoke all on public.trc_dm_initiation_events from public, anon, authenticated;
grant all on public.trc_dm_initiation_events to service_role;

-- 6. Strict Protected-Role & Member-Social Boundaries in Postgres
create or replace function private.is_ordinary_member_role(p_role public.clan_role)
returns boolean
language sql
immutable
as $$
  select p_role = 'member'::public.clan_role;
$$;

revoke execute on function private.is_ordinary_member_role(public.clan_role) from public;
grant execute on function private.is_ordinary_member_role(public.clan_role) to authenticated, service_role;

-- Ordinary member <-> ordinary member boundary: NEVER permits protected roles, ALWAYS respects blocks
create or replace function private.can_member_dm_pair(p_user_a uuid, p_user_b uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role_a public.clan_role;
  v_role_b public.clan_role;
begin
  if p_user_a is null or p_user_b is null or p_user_a = p_user_b then
    return false;
  end if;

  select role into v_role_a from public.profiles where id = p_user_a;
  select role into v_role_b from public.profiles where id = p_user_b;

  if not private.is_ordinary_member_role(v_role_a)
     or not private.is_ordinary_member_role(v_role_b) then
    return false;
  end if;

  if exists (
    select 1 from public.trc_dm_blocks b
    where (b.blocker_user_id = p_user_a and b.blocked_user_id = p_user_b)
       or (b.blocker_user_id = p_user_b and b.blocked_user_id = p_user_a)
  ) then
    return false;
  end if;

  return true;
end;
$$;

revoke execute on function private.can_member_dm_pair(uuid, uuid) from public, anon;
grant execute on function private.can_member_dm_pair(uuid, uuid) to authenticated, service_role;

-- Checks whether p_sender_id may currently post a message in p_thread_id
create or replace function private.can_send_dm_in_thread(
  p_thread_id uuid,
  p_sender_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.dm_threads%rowtype;
begin
  if p_thread_id is null or p_sender_id is null then
    return false;
  end if;

  select * into v_t from public.dm_threads where id = p_thread_id;
  if not found then
    return false;
  end if;

  if p_sender_id <> v_t.founder_id and p_sender_id <> v_t.counterpart_id then
    return false;
  end if;

  if v_t.thread_kind = 'protected_tier' then
    return private.can_dm_pair(v_t.founder_id, v_t.counterpart_id, v_t.affiliate_id);
  end if;

  -- member_social branch: strictly ordinary member pair, accepted, not blocked, not expired
  if not private.can_member_dm_pair(v_t.founder_id, v_t.counterpart_id) then
    return false;
  end if;

  if v_t.request_status <> 'accepted' then
    return false;
  end if;

  if v_t.access_mode in ('earned_stage', 'paid_permanent') then
    return true;
  end if;

  if v_t.access_mode = 'paid_timed' then
    return v_t.access_expires_at is not null and v_t.access_expires_at > now();
  end if;

  return false;
end;
$$;

revoke execute on function private.can_send_dm_in_thread(uuid, uuid) from public, anon;
grant execute on function private.can_send_dm_in_thread(uuid, uuid) to authenticated, service_role;

-- Preserve Tier 1 enforcement while safely supporting RPC-managed member_social threads
create or replace function private.enforce_dm_thread_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_a public.clan_role;
  v_role_b public.clan_role;
  v_tmp uuid;
  v_rpc_flag text := current_setting('trc.dm_rpc', true);
begin
  select role into v_role_a from public.profiles where id = new.founder_id;
  select role into v_role_b from public.profiles where id = new.counterpart_id;

  if new.thread_kind = 'member_social' then
    if (
      tg_op = 'INSERT'
      or new.thread_kind is distinct from old.thread_kind
      or new.request_status is distinct from old.request_status
      or new.access_mode is distinct from old.access_mode
      or new.access_expires_at is distinct from old.access_expires_at
      or new.founder_id is distinct from old.founder_id
      or new.counterpart_id is distinct from old.counterpart_id
    )
    and v_rpc_flag is distinct from '1'
    and (select auth.role()) is distinct from 'service_role' then
      raise exception 'Member social threads must be managed through authorized TRC messaging RPCs.' using errcode = '42501';
    end if;
    if not private.is_ordinary_member_role(v_role_a)
       or not private.is_ordinary_member_role(v_role_b) then
      raise exception 'Protected leadership, gifter, partner and affiliate roles cannot enter ordinary member social DM threads.' using errcode = '42501';
    end if;
    if new.founder_id > new.counterpart_id then
      v_tmp := new.founder_id;
      new.founder_id := new.counterpart_id;
      new.counterpart_id := v_tmp;
    end if;
    return new;
  end if;

  -- Tier 1 protected-role thread (exact PRD boundary preserved)
  if (v_role_a = 'affiliate' and v_role_b in ('gifter', 'partner'))
     or (v_role_b = 'affiliate' and v_role_a in ('gifter', 'partner')) then
    raise exception 'Affiliates are barred from direct messaging TRC Gifters and Corporate Sponsors/Partners.';
  end if;

  if not private.can_dm_pair(new.founder_id, new.counterpart_id, new.affiliate_id) then
    raise exception 'Direct messages on protected lines are restricted to authorized TRC Leadership, Gifters, Partners and Affiliates.';
  end if;

  if v_role_b = 'mumcy_imisi' then
    v_tmp := new.founder_id;
    new.founder_id := new.counterpart_id;
    new.counterpart_id := v_tmp;
  end if;

  return new;
end;
$$;

drop policy if exists dm_messages_insert on public.dm_messages;
create policy dm_messages_insert on public.dm_messages
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and (select private.can_send_dm_in_thread(dm_messages.thread_id, (select auth.uid())))
  );

-- 7. Progressive Access Calculator RPC
create or replace function public.trc_dm_get_access_status(
  p_user_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := coalesce(p_user_id, (select auth.uid()));
  v_prof public.profiles%rowtype;
  v_cfg public.trc_dm_access_config%rowtype;
  v_score integer;
  v_stage smallint := 0;
  v_quota_limit integer := 0;
  v_window_days integer := 7;
  v_quota_used integer := 0;
  v_bundle_slots integer := 0;
  v_stage4_gates_met boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if (select auth.role()) is distinct from 'service_role'
     and v_uid <> (select auth.uid())
     and not private.is_staff() then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select * into v_prof from public.profiles where id = v_uid;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  select * into v_cfg from public.trc_dm_access_config where id = 'default';

  v_score := coalesce(v_prof.player_level, 0) + (coalesce(v_cfg.gifter_tier_weight, 5) * coalesce(v_prof.gifter_tier, 0));
  v_stage4_gates_met :=
    coalesce(v_prof.player_level, 0) >= v_cfg.stage4_min_player_level
    and coalesce(v_prof.gifter_tier, 0) >= v_cfg.stage4_min_gifter_tier;

  if v_score >= v_cfg.stage4_min_score and v_stage4_gates_met then
    v_stage := 4;
    v_quota_limit := -1; -- unlimited new member-member requests (safety controls still apply)
    v_window_days := 30;
  elsif v_score >= v_cfg.stage3_min_score then
    v_stage := 3;
    v_quota_limit := v_cfg.stage3_quota;
    v_window_days := v_cfg.stage3_window_days;
  elsif v_score >= v_cfg.stage2_min_score then
    v_stage := 2;
    v_quota_limit := v_cfg.stage2_quota;
    v_window_days := v_cfg.stage2_window_days;
  elsif v_score >= v_cfg.stage1_min_score then
    v_stage := 1;
    v_quota_limit := v_cfg.stage1_quota;
    v_window_days := v_cfg.stage1_window_days;
  else
    v_stage := 0;
    v_quota_limit := 0;
    v_window_days := v_cfg.stage1_window_days;
  end if;

  select count(*)::integer into v_quota_used
  from public.trc_dm_initiation_events
  where sender_user_id = v_uid
    and created_at >= now() - (v_window_days::text || ' days')::interval;

  select coalesce(sum(slots_available), 0)::integer into v_bundle_slots
  from public.trc_dm_bundle_purchases
  where buyer_user_id = v_uid
    and slots_available > 0;

  return jsonb_build_object(
    'user_id', v_uid,
    'role', v_prof.role,
    'is_ordinary_member', private.is_ordinary_member_role(v_prof.role),
    'player_level', coalesce(v_prof.player_level, 0),
    'gifter_tier', coalesce(v_prof.gifter_tier, 0),
    'access_score', v_score,
    'stage', v_stage,
    'stage4_gates_met', v_stage4_gates_met,
    'quota_limit', v_quota_limit,
    'quota_used', v_quota_used,
    'quota_remaining', case when v_quota_limit < 0 then -1 else greatest(0, v_quota_limit - v_quota_used) end,
    'window_days', v_window_days,
    'available_bundle_slots', v_bundle_slots
  );
end;
$$;

revoke all on function public.trc_dm_get_access_status(uuid) from public, anon;
grant execute on function public.trc_dm_get_access_status(uuid) to authenticated, service_role;

-- Internal helper to open/reset canonical member_social thread + insert opening message
create or replace function private.open_member_social_request_thread(
  p_sender_id uuid,
  p_recipient_id uuid,
  p_access_mode text,
  p_initial_message text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a uuid := least(p_sender_id, p_recipient_id);
  v_b uuid := greatest(p_sender_id, p_recipient_id);
  v_thread public.dm_threads%rowtype;
  v_tid uuid;
  v_body text := btrim(coalesce(p_initial_message, ''));
begin
  if length(v_body) < 1 or length(v_body) > 2000 then
    raise exception 'Initial message must be between 1 and 2000 characters' using errcode = '22023';
  end if;

  perform set_config('trc.dm_rpc', '1', true);

  select * into v_thread
  from public.dm_threads
  where founder_id = v_a and counterpart_id = v_b
  for update;

  if not found then
    insert into public.dm_threads (
      founder_id, counterpart_id, subject, thread_kind, request_status,
      requester_user_id, recipient_user_id, access_mode, last_message_preview, last_message_at
    ) values (
      v_a, v_b, 'Member Chat', 'member_social', 'pending',
      p_sender_id, p_recipient_id, p_access_mode, left(v_body, 120), now()
    )
    returning id into v_tid;
  else
    if v_thread.thread_kind <> 'member_social' then
      raise exception 'Protected leadership channel cannot be converted' using errcode = '42501';
    end if;
    if v_thread.request_status = 'pending' then
      raise exception 'A message request is already pending with this member' using errcode = 'P0001';
    end if;
    if v_thread.request_status = 'accepted'
       and (v_thread.access_mode in ('earned_stage', 'paid_permanent')
            or (v_thread.access_mode = 'paid_timed' and v_thread.access_expires_at > now())) then
      raise exception 'Conversation with this member is already active' using errcode = 'P0001';
    end if;

    update public.dm_threads
      set request_status = 'pending',
          requester_user_id = p_sender_id,
          recipient_user_id = p_recipient_id,
          access_mode = p_access_mode,
          access_expires_at = null,
          accepted_at = null,
          declined_at = null,
          last_message_preview = left(v_body, 120),
          last_message_at = now()
      where id = v_thread.id
      returning id into v_tid;
  end if;

  insert into public.dm_messages (thread_id, sender_id, body, message_kind)
  values (v_tid, p_sender_id, v_body, 'text');

  return v_tid;
end;
$$;

revoke execute on function private.open_member_social_request_thread(uuid, uuid, text, text) from public, anon, authenticated;

-- 8. Earned Stage 1-4 Initiation Request RPC
create or replace function public.trc_dm_create_request(
  p_recipient_user_id uuid,
  p_initial_message text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec public.profiles%rowtype;
  v_cfg public.trc_dm_access_config%rowtype;
  v_status jsonb;
  v_stage smallint;
  v_remaining integer;
  v_tid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_recipient_user_id is null or p_recipient_user_id = v_uid then
    raise exception 'Valid recipient required' using errcode = '22023';
  end if;

  if not private.can_member_dm_pair(v_uid, p_recipient_user_id) then
    raise exception 'Member messaging applies strictly to unblocked ordinary member accounts (protected staff, gifter, partner and affiliate boundaries remain restricted)' using errcode = '42501';
  end if;

  select * into v_rec from public.profiles where id = p_recipient_user_id;
  if coalesce((v_rec.privacy_settings->>'allow_dm_requests')::boolean, true) = false then
    raise exception 'This member is not currently accepting new message requests' using errcode = '42501';
  end if;

  select * into v_cfg from public.trc_dm_access_config where id = 'default';

  -- Enforce decline cooldown
  if exists (
    select 1 from public.dm_threads t
    where t.founder_id = least(v_uid, p_recipient_user_id)
      and t.counterpart_id = greatest(v_uid, p_recipient_user_id)
      and t.request_status = 'declined'
      and t.declined_at is not null
      and t.declined_at > now() - (v_cfg.decline_cooldown_hours::text || ' hours')::interval
  ) then
    raise exception 'Recipient declined recently; please wait before requesting again' using errcode = 'P0001';
  end if;

  v_status := public.trc_dm_get_access_status(v_uid);
  v_stage := (v_status->>'stage')::smallint;
  v_remaining := (v_status->>'quota_remaining')::integer;

  if v_stage = 0 or v_remaining = 0 then
    raise exception 'DM initiation quota not unlocked (Stage %); purchase a recipient pass or earn higher Player Level / Gifter Tier', v_stage using errcode = '42501';
  end if;

  v_tid := private.open_member_social_request_thread(v_uid, p_recipient_user_id, 'earned_stage', p_initial_message);

  insert into public.trc_dm_initiation_events (sender_user_id, recipient_user_id, thread_id, stage_at_send)
  values (v_uid, p_recipient_user_id, v_tid, v_stage);

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'dm_request',
    'New Message Request',
    'A community member sent you a new message request.',
    'dm_threads',
    v_tid,
    jsonb_build_object('thread_id', v_tid, 'access_mode', 'earned_stage'),
    coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'dm_req:' || v_tid::text || ':' || extract(epoch from now())::bigint::text)
  );

  return jsonb_build_object(
    'thread_id', v_tid,
    'status', 'pending',
    'access_mode', 'earned_stage',
    'stage', v_stage
  );
end;
$$;

revoke all on function public.trc_dm_create_request(uuid, text, text) from public, anon;
grant execute on function public.trc_dm_create_request(uuid, text, text) to authenticated, service_role;

-- 9. Purchase Single Recipient Pass (Ordinary TRC -> dm_escrow; burns ONLY when recipient accepts!)
create or replace function public.trc_dm_purchase_recipient_unlock(
  p_recipient_user_id uuid,
  p_product_code text,
  p_initial_message text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing public.trc_dm_recipient_unlocks%rowtype;
  v_prod public.trc_dm_products%rowtype;
  v_cfg public.trc_dm_access_config%rowtype;
  v_rec public.profiles%rowtype;
  v_price numeric(24, 4);
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_tid uuid;
  v_unlock_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_recipient_user_id is null or p_recipient_user_id = v_uid or v_idem is null or length(v_idem) < 8 then
    raise exception 'recipient_user_id, product_code and valid idempotency_key are required' using errcode = '22023';
  end if;

  select * into v_existing from public.trc_dm_recipient_unlocks where idempotency_key = 'dm_pass:' || v_idem;
  if found then
    return jsonb_build_object(
      'unlock_id', v_existing.id,
      'thread_id', v_existing.thread_id,
      'idempotent', true,
      'status', v_existing.status
    );
  end if;

  select * into v_prod
  from public.trc_dm_products
  where code = p_product_code
    and is_active = true
    and recipient_slots = 1;
  if not found then
    raise exception 'Single-recipient DM pass product not found or inactive' using errcode = 'P0002';
  end if;

  if not private.can_member_dm_pair(v_uid, p_recipient_user_id) then
    raise exception 'Protected leadership, gifter, partner and affiliate accounts cannot be unlocked via paid member passes; blocks also prevent unlock purchases' using errcode = '42501';
  end if;

  select * into v_rec from public.profiles where id = p_recipient_user_id;
  if coalesce((v_rec.privacy_settings->>'allow_dm_requests')::boolean, true) = false then
    raise exception 'This member is not accepting new DM requests' using errcode = '42501';
  end if;

  select * into v_cfg from public.trc_dm_access_config where id = 'default';
  if exists (
    select 1 from public.dm_threads t
    where t.founder_id = least(v_uid, p_recipient_user_id)
      and t.counterpart_id = greatest(v_uid, p_recipient_user_id)
      and t.request_status = 'declined'
      and t.declined_at is not null
      and t.declined_at > now() - (v_cfg.decline_cooldown_hours::text || ' hours')::interval
  ) then
    raise exception 'Recipient declined recently; wait for cooldown before paying for a new request' using errcode = 'P0001';
  end if;

  v_price := case
    when v_prod.promo_price_trc is not null and (v_prod.promo_expires_at is null or v_prod.promo_expires_at > now())
    then v_prod.promo_price_trc
    else v_prod.price_trc
  end;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_price then
    raise exception 'Insufficient Ordinary TRC Coin for DM unlock pass (Promotional/Prize coins cannot buy DM passes)' using errcode = 'P0001';
  end if;

  v_tid := private.open_member_social_request_thread(
    v_uid,
    p_recipient_user_id,
    case when v_prod.duration_type = 'permanent' then 'paid_permanent' else 'paid_timed' end,
    p_initial_message
  );

  v_ref := 'dm_escrow:' || v_uid::text || ':' || v_idem;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'counterparty_user_id', p_recipient_user_id,
    'reason', 'dm_unlock_escrow',
    'metadata', jsonb_build_object('product_code', v_prod.code, 'thread_id', v_tid, 'recipient_user_id', p_recipient_user_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_price, 'reason', 'dm_unlock_reserve'),
      jsonb_build_object('account_code', 'platform:trc_coin:dm_escrow', 'amount', v_price, 'reason', 'dm_unlock_escrow_hold')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_dm_recipient_unlocks (
    buyer_user_id, recipient_user_id, product_code, duration_type, duration_days,
    price_trc, status, thread_id, escrow_txn_id, request_expires_at, idempotency_key
  ) values (
    v_uid, p_recipient_user_id, v_prod.code, v_prod.duration_type, v_prod.duration_days,
    v_price, 'escrowed_pending', v_tid, v_txn_id,
    now() + (v_cfg.request_expiry_hours::text || ' hours')::interval,
    'dm_pass:' || v_idem
  )
  returning id into v_unlock_id;

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'dm_request',
    'New Message Request',
    'A member requested to connect with you via a ' || v_prod.title || '.',
    'dm_threads',
    v_tid,
    jsonb_build_object('thread_id', v_tid, 'unlock_id', v_unlock_id, 'duration_type', v_prod.duration_type),
    'dm_pass_notify:' || v_unlock_id::text
  );

  return jsonb_build_object(
    'unlock_id', v_unlock_id,
    'thread_id', v_tid,
    'idempotent', false,
    'status', 'escrowed_pending',
    'price_trc', v_price
  );
end;
$$;

revoke all on function public.trc_dm_purchase_recipient_unlock(uuid, text, text, text) from public, anon;
grant execute on function public.trc_dm_purchase_recipient_unlock(uuid, text, text, text) to authenticated, service_role;

-- 10. Purchase Multi-Recipient Bundle (5-Pack / 10-Pack -> slots escrowed until individual accept)
create or replace function public.trc_dm_purchase_bundle(
  p_product_code text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing public.trc_dm_bundle_purchases%rowtype;
  v_prod public.trc_dm_products%rowtype;
  v_prof public.profiles%rowtype;
  v_price numeric(24, 4);
  v_unit numeric(24, 4);
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_bid uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if v_idem is null or length(v_idem) < 8 then
    raise exception 'Valid idempotency_key is required' using errcode = '22023';
  end if;

  select * into v_existing from public.trc_dm_bundle_purchases where idempotency_key = 'dm_bundle:' || v_idem;
  if found then
    return jsonb_build_object(
      'bundle_id', v_existing.id,
      'idempotent', true,
      'slots_available', v_existing.slots_available
    );
  end if;

  select * into v_prof from public.profiles where id = v_uid;
  if not private.is_ordinary_member_role(v_prof.role) then
    raise exception 'DM bundles apply to ordinary member accounts only' using errcode = '42501';
  end if;

  select * into v_prod
  from public.trc_dm_products
  where code = p_product_code
    and is_active = true
    and recipient_slots in (5, 10);
  if not found then
    raise exception '5- or 10-recipient DM bundle product not found' using errcode = 'P0002';
  end if;

  v_price := case
    when v_prod.promo_price_trc is not null and (v_prod.promo_expires_at is null or v_prod.promo_expires_at > now())
    then v_prod.promo_price_trc
    else v_prod.price_trc
  end;
  v_unit := round(v_price / v_prod.recipient_slots::numeric, 4);

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_price then
    raise exception 'Insufficient Ordinary TRC Coin for DM bundle' using errcode = 'P0001';
  end if;

  v_ref := 'dm_bundle_escrow:' || v_uid::text || ':' || v_idem;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'reason', 'dm_bundle_escrow',
    'metadata', jsonb_build_object('product_code', v_prod.code, 'slots', v_prod.recipient_slots),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_price, 'reason', 'dm_bundle_reserve'),
      jsonb_build_object('account_code', 'platform:trc_coin:dm_escrow', 'amount', v_price, 'reason', 'dm_bundle_escrow_hold')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_dm_bundle_purchases (
    buyer_user_id, product_code, duration_type, duration_days,
    slots_total, slots_available, total_price_trc, unit_escrow_trc,
    escrow_ledger_txn_id, idempotency_key
  ) values (
    v_uid, v_prod.code, v_prod.duration_type, v_prod.duration_days,
    v_prod.recipient_slots, v_prod.recipient_slots, v_price, v_unit,
    v_txn_id, 'dm_bundle:' || v_idem
  )
  returning id into v_bid;

  return jsonb_build_object(
    'bundle_id', v_bid,
    'idempotent', false,
    'product_code', v_prod.code,
    'slots_total', v_prod.recipient_slots,
    'slots_available', v_prod.recipient_slots,
    'total_price_trc', v_price
  );
end;
$$;

revoke all on function public.trc_dm_purchase_bundle(text, text) from public, anon;
grant execute on function public.trc_dm_purchase_bundle(text, text) to authenticated, service_role;

-- 11. Assign Unused Bundle Slot to a Distinct Eligible Ordinary Member
create or replace function public.trc_dm_assign_bundle_slot(
  p_bundle_purchase_id uuid,
  p_recipient_user_id uuid,
  p_initial_message text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_existing public.trc_dm_recipient_unlocks%rowtype;
  v_bundle public.trc_dm_bundle_purchases%rowtype;
  v_cfg public.trc_dm_access_config%rowtype;
  v_rec public.profiles%rowtype;
  v_tid uuid;
  v_unlock_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_bundle_purchase_id is null or p_recipient_user_id is null or p_recipient_user_id = v_uid or v_idem is null or length(v_idem) < 8 then
    raise exception 'bundle_purchase_id, recipient_user_id and valid idempotency_key required' using errcode = '22023';
  end if;

  select * into v_existing from public.trc_dm_recipient_unlocks where idempotency_key = 'dm_slot:' || v_idem;
  if found then
    return jsonb_build_object(
      'unlock_id', v_existing.id,
      'thread_id', v_existing.thread_id,
      'idempotent', true,
      'status', v_existing.status
    );
  end if;

  select * into v_bundle
  from public.trc_dm_bundle_purchases
  where id = p_bundle_purchase_id and buyer_user_id = v_uid
  for update;

  if not found then
    raise exception 'Bundle not found' using errcode = 'P0002';
  end if;
  if v_bundle.slots_available < 1 then
    raise exception 'No unused recipient slots remaining in this bundle' using errcode = 'P0001';
  end if;

  if not private.can_member_dm_pair(v_uid, p_recipient_user_id) then
    raise exception 'Protected leadership, gifter, partner and affiliate accounts cannot be assigned bundle slots; blocks also prevent assignment' using errcode = '42501';
  end if;

  select * into v_rec from public.profiles where id = p_recipient_user_id;
  if coalesce((v_rec.privacy_settings->>'allow_dm_requests')::boolean, true) = false then
    raise exception 'Recipient is not accepting new DM requests' using errcode = '42501';
  end if;

  -- Enforce distinct recipient per bundle
  if exists (
    select 1 from public.trc_dm_recipient_unlocks
    where bundle_purchase_id = v_bundle.id
      and recipient_user_id = p_recipient_user_id
      and status in ('escrowed_pending', 'active')
  ) then
    raise exception 'A slot in this bundle is already assigned to this recipient' using errcode = 'P0001';
  end if;

  select * into v_cfg from public.trc_dm_access_config where id = 'default';
  if exists (
    select 1 from public.dm_threads t
    where t.founder_id = least(v_uid, p_recipient_user_id)
      and t.counterpart_id = greatest(v_uid, p_recipient_user_id)
      and t.request_status = 'declined'
      and t.declined_at is not null
      and t.declined_at > now() - (v_cfg.decline_cooldown_hours::text || ' hours')::interval
  ) then
    raise exception 'Recipient declined recently; wait before reassigning' using errcode = 'P0001';
  end if;

  v_tid := private.open_member_social_request_thread(
    v_uid,
    p_recipient_user_id,
    case when v_bundle.duration_type = 'permanent' then 'paid_permanent' else 'paid_timed' end,
    p_initial_message
  );

  update public.trc_dm_bundle_purchases
    set slots_available = slots_available - 1
    where id = v_bundle.id;

  insert into public.trc_dm_recipient_unlocks (
    buyer_user_id, recipient_user_id, bundle_purchase_id, product_code,
    duration_type, duration_days, price_trc, status, thread_id,
    escrow_txn_id, request_expires_at, idempotency_key
  ) values (
    v_uid, p_recipient_user_id, v_bundle.id, v_bundle.product_code,
    v_bundle.duration_type, v_bundle.duration_days, v_bundle.unit_escrow_trc,
    'escrowed_pending', v_tid, v_bundle.escrow_ledger_txn_id,
    now() + (v_cfg.request_expiry_hours::text || ' hours')::interval,
    'dm_slot:' || v_idem
  )
  returning id into v_unlock_id;

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'dm_request',
    'New Message Request',
    'A member assigned a recipient messaging pass slot to message you.',
    'dm_threads',
    v_tid,
    jsonb_build_object('thread_id', v_tid, 'unlock_id', v_unlock_id, 'bundle_id', v_bundle.id),
    'dm_slot_notify:' || v_unlock_id::text
  );

  return jsonb_build_object(
    'unlock_id', v_unlock_id,
    'thread_id', v_tid,
    'idempotent', false,
    'slots_remaining', v_bundle.slots_available - 1,
    'status', 'escrowed_pending'
  );
end;
$$;

revoke all on function public.trc_dm_assign_bundle_slot(uuid, uuid, text, text) from public, anon;
grant execute on function public.trc_dm_assign_bundle_slot(uuid, uuid, text, text) to authenticated, service_role;

-- 12. Recipient Response RPC: ACCEPT (starts 7d clock & BURNS TRC!) or DECLINE/BLOCK (Refund / Restore Slot!)
create or replace function public.trc_dm_respond_request(
  p_thread_id uuid,
  p_action text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_t public.dm_threads%rowtype;
  v_unlock public.trc_dm_recipient_unlocks%rowtype;
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), p_thread_id::text || ':' || p_action);
  v_txn jsonb;
  v_txn_id uuid;
  v_expires_at timestamptz := null;
  v_other uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_action not in ('accept', 'decline', 'block') then
    raise exception 'Action must be accept, decline, or block' using errcode = '22023';
  end if;

  perform set_config('trc.dm_rpc', '1', true);

  select * into v_t from public.dm_threads where id = p_thread_id for update;
  if not found or v_t.thread_kind <> 'member_social' then
    raise exception 'Member DM request thread not found' using errcode = 'P0002';
  end if;
  if v_t.recipient_user_id <> v_uid then
    raise exception 'Only the intended recipient may accept, decline, or block this request' using errcode = '42501';
  end if;
  if v_t.request_status <> 'pending' then
    return jsonb_build_object('thread_id', v_t.id, 'request_status', v_t.request_status, 'idempotent', true);
  end if;

  v_other := v_t.requester_user_id;

  select * into v_unlock
  from public.trc_dm_recipient_unlocks
  where thread_id = v_t.id and status = 'escrowed_pending'
  order by created_at desc
  limit 1
  for update;

  if p_action = 'accept' then
    if not private.can_member_dm_pair(v_t.founder_id, v_t.counterpart_id) then
      raise exception 'Block or role restriction prevents accepting this request' using errcode = '42501';
    end if;

    if v_unlock.id is not null then
      if v_unlock.duration_type = 'timed' then
        v_expires_at := now() + (coalesce(v_unlock.duration_days, 7)::text || ' days')::interval;
      end if;

      perform set_config('trc.finance_rpc', '1', true);
      v_txn := public.trc_coin_post_transaction(jsonb_build_object(
        'reference', 'dm_burn:' || v_unlock.id::text,
        'idempotency_key', 'dm_burn:' || v_unlock.id::text || ':' || v_idem,
        'actor_user_id', v_unlock.buyer_user_id,
        'counterparty_user_id', v_uid,
        'reason', 'dm_unlock_accepted_burn',
        'metadata', jsonb_build_object('unlock_id', v_unlock.id, 'thread_id', v_t.id, 'product_code', v_unlock.product_code),
        'postings', jsonb_build_array(
          jsonb_build_object('account_code', 'platform:trc_coin:dm_escrow', 'amount', -v_unlock.price_trc, 'reason', 'dm_escrow_release_to_burn'),
          jsonb_build_object('account_code', 'platform:trc_coin:burned', 'amount', v_unlock.price_trc, 'reason', 'dm_access_permanent_burn')
        )
      ));
      v_txn_id := (v_txn->>'transaction_id')::uuid;

      update public.trc_dm_recipient_unlocks
        set status = 'active',
            activated_at = now(),
            expires_at = v_expires_at,
            burn_txn_id = v_txn_id
        where id = v_unlock.id;

      if v_unlock.bundle_purchase_id is not null then
        update public.trc_dm_bundle_purchases
          set slots_burned = slots_burned + 1
          where id = v_unlock.bundle_purchase_id;
      end if;
    end if;

    update public.dm_threads
      set request_status = 'accepted',
          accepted_at = now(),
          access_expires_at = v_expires_at
      where id = v_t.id;

    perform public.trc_notify(
      v_other,
      v_uid,
      'dm_accepted',
      'Message Request Accepted',
      'Your DM request was accepted. You can now chat cleanly in Messages.',
      'dm_threads',
      v_t.id,
      jsonb_build_object('thread_id', v_t.id, 'access_expires_at', v_expires_at),
      'dm_acc:' || v_t.id::text || ':' || extract(epoch from now())::bigint::text
    );

    return jsonb_build_object(
      'thread_id', v_t.id,
      'request_status', 'accepted',
      'access_expires_at', v_expires_at,
      'burned_trc', coalesce(v_unlock.price_trc, 0)
    );
  end if;

  -- Decline or Block: refund single pass from dm_escrow OR restore unused bundle slot
  update public.dm_threads
    set request_status = 'declined',
        declined_at = now(),
        access_expires_at = null
    where id = v_t.id;

  if p_action = 'block' and v_other is not null then
    insert into public.trc_dm_blocks (blocker_user_id, blocked_user_id, reason)
    values (v_uid, v_other, 'blocked_on_dm_request')
    on conflict (blocker_user_id, blocked_user_id) do nothing;
  end if;

  if v_unlock.id is not null then
    if v_unlock.bundle_purchase_id is null then
      perform set_config('trc.finance_rpc', '1', true);
      perform public.trc_coin_ensure_member_classifications(v_unlock.buyer_user_id);

      v_txn := public.trc_coin_post_transaction(jsonb_build_object(
        'reference', 'dm_refund_dec:' || v_unlock.id::text,
        'idempotency_key', 'dm_refund_dec:' || v_unlock.id::text,
        'actor_user_id', v_uid,
        'counterparty_user_id', v_unlock.buyer_user_id,
        'reason', 'dm_unlock_declined_refund',
        'metadata', jsonb_build_object('unlock_id', v_unlock.id, 'action', p_action),
        'postings', jsonb_build_array(
          jsonb_build_object('account_code', 'platform:trc_coin:dm_escrow', 'amount', -v_unlock.price_trc, 'reason', 'dm_escrow_refund'),
          jsonb_build_object('account_code', 'user:' || v_unlock.buyer_user_id::text || ':trc_coin', 'amount', v_unlock.price_trc, 'reason', 'dm_unlock_declined_credit')
        )
      ));
      v_txn_id := (v_txn->>'transaction_id')::uuid;
    else
      update public.trc_dm_bundle_purchases
        set slots_available = least(slots_total, slots_available + 1)
        where id = v_unlock.bundle_purchase_id;
    end if;

    update public.trc_dm_recipient_unlocks
      set status = case when p_action = 'block' then 'blocked' else 'refunded_declined' end,
          refund_txn_id = v_txn_id
      where id = v_unlock.id;
  end if;

  return jsonb_build_object(
    'thread_id', v_t.id,
    'request_status', 'declined',
    'blocked', p_action = 'block',
    'refunded_or_restored', v_unlock.id is not null
  );
end;
$$;

revoke all on function public.trc_dm_respond_request(uuid, text, text) from public, anon;
grant execute on function public.trc_dm_respond_request(uuid, text, text) to authenticated, service_role;

-- 13. Stale Unaccepted Request Expiry & Refund/Slot-Restore Sweep
create or replace function public.trc_dm_expire_stale_requests()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_dm_recipient_unlocks%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_refunded integer := 0;
  v_restored integer := 0;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.is_admin() then
    raise exception 'service_role or admin required' using errcode = '42501';
  end if;

  perform set_config('trc.dm_rpc', '1', true);
  perform set_config('trc.finance_rpc', '1', true);

  for v_row in
    select *
    from public.trc_dm_recipient_unlocks
    where status = 'escrowed_pending'
      and request_expires_at < now()
    for update skip locked
  loop
    v_txn_id := null;
    if v_row.bundle_purchase_id is null then
      perform public.trc_coin_ensure_member_classifications(v_row.buyer_user_id);
      v_txn := public.trc_coin_post_transaction(jsonb_build_object(
        'reference', 'dm_refund_exp:' || v_row.id::text,
        'idempotency_key', 'dm_refund_exp:' || v_row.id::text,
        'actor_user_id', v_row.buyer_user_id,
        'reason', 'dm_unlock_expired_refund',
        'metadata', jsonb_build_object('unlock_id', v_row.id),
        'postings', jsonb_build_array(
          jsonb_build_object('account_code', 'platform:trc_coin:dm_escrow', 'amount', -v_row.price_trc, 'reason', 'dm_escrow_expired_release'),
          jsonb_build_object('account_code', 'user:' || v_row.buyer_user_id::text || ':trc_coin', 'amount', v_row.price_trc, 'reason', 'dm_unlock_expired_credit')
        )
      ));
      v_txn_id := (v_txn->>'transaction_id')::uuid;
      v_refunded := v_refunded + 1;
    else
      update public.trc_dm_bundle_purchases
        set slots_available = least(slots_total, slots_available + 1)
        where id = v_row.bundle_purchase_id;
      v_restored := v_restored + 1;
    end if;

    update public.trc_dm_recipient_unlocks
      set status = 'refunded_expired',
          refund_txn_id = v_txn_id
      where id = v_row.id;

    if v_row.thread_id is not null then
      update public.dm_threads
        set request_status = 'declined',
            declined_at = now()
        where id = v_row.thread_id
          and request_status = 'pending';
    end if;
  end loop;

  return jsonb_build_object('refunded_single', v_refunded, 'restored_slots', v_restored);
end;
$$;

revoke all on function public.trc_dm_expire_stale_requests() from public, anon, authenticated;
grant execute on function public.trc_dm_expire_stale_requests() to authenticated, service_role;
