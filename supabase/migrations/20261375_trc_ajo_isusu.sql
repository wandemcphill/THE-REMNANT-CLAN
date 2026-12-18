-- =============================================================================
-- 20261375: TRC AJO / ISUSU — Native Production Integration
--
-- Reuses TRC core authorities:
--   * public.profiles(id) & auth.users (authentication, ClanRole, is_verified)
--   * public.trc_coin_accounts / public.trc_coin_post_transaction (real TRC Coin wallet)
--   * public.trc_notifications / public.trc_notify (notifications)
--   * private.is_staff(), private.is_platform_owner(), private.trc_finance_worker_authorized()
--
-- Security & Financial Invariants:
--   * No second user wallet, no fabricated TRC Coin, no fiat conversion rate.
--   * All real coin movements run through public.trc_ajo_post(jsonb), which restricts
--     postings to platform:trc_coin:ajo_escrow <-> ordinary user:<uid>:trc_coin or fee
--     (fee strictly 3% = 300 bps, permitted only on verified full-pool payout release).
--   * Row-level FOR UPDATE locking across joins/final-slot locking, cancellations,
--     collections, payout releases, swaps, multi-way swaps, flex splits, rescue transfers,
--     and cycle renewals.
--   * Two-phase verifiable payout rotation: precommitment hash sealed at cycle creation
--     before final-slot entropy arrives; reveal uses unbiased 32-bit rejection sampling.
--   * Strict RLS & least-privilege grants across every table; cycle-isolated Realtime chat.
-- =============================================================================

-- 0. Expand trc_notifications.kind check constraint safely ----------------------
do $$
declare
  v_name text;
  v_def text;
  v_kinds text[] := array[
    'gift_received',
    'comment',
    'like',
    'vote',
    'follow',
    'entry_featured',
    'campaign_reward',
    'competition_status',
    'live_alert',
    'raffle_result',
    'arena_result',
    'sponsor_message',
    'communication',
    'milestone',
    'dm_request',
    'dm_accepted',
    'sticker_pack_gift',
    'challenge_invite',
    'level_up',
    'gifter_tier_up',
    'box_game_winner',
    'p2p_trade',
    'connections',
    'ajo'
  ];
  v_match text[];
begin
  for v_name, v_def in
    select con.conname, pg_get_constraintdef(con.oid)
    from pg_constraint con
    where con.conrelid = 'public.trc_notifications'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%competition_status%'
  loop
    for v_match in
      select regexp_matches(v_def, '''([a-z0-9_]+)''', 'g')
    loop
      if not (v_match[1] = any(v_kinds)) then
        v_kinds := array_append(v_kinds, v_match[1]);
      end if;
    end loop;
    execute format('alter table public.trc_notifications drop constraint %I', v_name);
  end loop;

  alter table public.trc_notifications
    drop constraint if exists trc_notifications_kind_check;

  execute format(
    'alter table public.trc_notifications add constraint trc_notifications_kind_check check (kind = any (%L::text[]))',
    v_kinds
  );
end $$;

-- 1. Operational settings & audit ----------------------------------------------
create table if not exists public.trc_ajo_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  -- Live TRC Coin movement stays OFF until legal/compliance and ledger sign-off.
  live_financials_enabled boolean not null default false,
  -- Service fee is locked at exactly 3% (300 bps).
  service_fee_bps integer not null default 300 check (service_fee_bps = 300),
  min_contribution_trc numeric(24, 4) not null default 100 check (min_contribution_trc > 0),
  max_contribution_trc numeric(24, 4) not null default 5000000 check (max_contribution_trc >= min_contribution_trc),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.trc_ajo_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_ajo_settings_audit (
  id bigserial primary key,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  before_state jsonb not null,
  after_state jsonb not null
);

create or replace function public.trc_ajo_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_ajo_settings_audit (changed_by, before_state, after_state)
  values (new.updated_by, to_jsonb(old), to_jsonb(new));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_trc_ajo_settings_audit on public.trc_ajo_settings;
create trigger trg_trc_ajo_settings_audit
  before update on public.trc_ajo_settings
  for each row execute function public.trc_ajo_settings_audit_fn();

-- 2. Rooms, Cycles, Precommitments, Members, Reservations ----------------------
create table if not exists public.ajo_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  name text not null check (char_length(btrim(name)) between 3 and 120),
  description text not null default '',
  category text not null check (category in (
    'weekly_savers', 'monthly_savers', 'business_traders', 'salary_earners',
    'high_value', 'diaspora_circle', 'community_project', 'starter_newbies'
  )),
  tier text not null check (tier in ('new_room', 'established', 'proven', 'trusted', 'longstanding')),
  parent_room_id uuid references public.ajo_rooms(id) on delete set null,
  visual_accent text not null default 'amber',
  contribution_amount_trc numeric(24, 4) not null check (contribution_amount_trc > 0),
  frequency text not null check (frequency in ('daily', 'weekly', 'biweekly', 'monthly', 'custom')),
  custom_interval_days integer check (custom_interval_days is null or custom_interval_days between 1 and 90),
  contribution_due_day_label text not null default 'Every cycle interval',
  proposed_start_date timestamptz,
  founding_member_ids uuid[] not null default '{}'::uuid[],
  member_count integer not null check (member_count between 3 and 24),
  grace_period_hours integer not null default 48 check (grace_period_hours between 1 and 168),
  requires_extra_attestation boolean not null default false,
  status text not null default 'OPEN_RECRUITING' check (status in (
    'DRAFT', 'OPEN_RECRUITING', 'LOCKED_ACTIVE', 'PAUSED_INTERVENTION', 'COMPLETED', 'ARCHIVED'
  )),
  created_by_user_id uuid not null references public.profiles(id) on delete restrict,
  current_cycle_number integer not null default 1 check (current_cycle_number >= 1),
  completed_clean_cycles integer not null default 0 check (completed_clean_cycles >= 0),
  is_public boolean not null default true,
  tags text[] not null default '{}'::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ajo_rooms_status_public on public.ajo_rooms (is_public, status, created_at desc);

create table if not exists public.ajo_cycles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  status text not null default 'RECRUITING' check (status in ('RECRUITING', 'ACTIVE', 'PAUSED', 'COMPLETED', 'RESTRUCTURED')),
  target_member_count integer not null check (target_member_count between 3 and 24),
  contribution_amount_trc numeric(24, 4) not null check (contribution_amount_trc > 0),
  frequency text not null check (frequency in ('daily', 'weekly', 'biweekly', 'monthly', 'custom')),
  custom_interval_days integer check (custom_interval_days is null or custom_interval_days between 1 and 90),
  service_fee_rate numeric(5, 4) not null default 0.0300 check (service_fee_rate = 0.0300),
  current_round integer not null default 1 check (current_round >= 1),
  locked_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  precommitment_hash text,
  precommitment_created_at timestamptz,
  allocation_commitment_hash text,
  allocation_entropy_seed text,
  allocation_client_entropy text,
  allocation_algorithm text not null default 'trc-ajo-unbiased-fy-sha256-v2',
  allocation_revealed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (room_id, cycle_number)
);
create index if not exists idx_ajo_cycles_room_status on public.ajo_cycles (room_id, status, cycle_number desc);

-- Server-sealed precommitment secret: NEVER readable by any client role.
create table if not exists public.ajo_cycle_precommit_secrets (
  cycle_id uuid primary key references public.ajo_cycles(id) on delete cascade,
  secret_hex text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.ajo_room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  user_id uuid not null references public.profiles(id) on delete restrict,
  status text not null check (status in ('RESERVED', 'ACTIVE', 'EXITED_RESCUED', 'COMPLETED', 'DEFAULTED')),
  assigned_turn integer check (assigned_turn is null or assigned_turn >= 1),
  payout_received boolean not null default false,
  auto_collect_consent boolean not null default false,
  returning_member boolean not null default false,
  joined_at timestamptz not null default now(),
  confirmed_at timestamptz,
  exited_at timestamptz,
  replaced_by_user_id uuid references public.profiles(id) on delete set null,
  unique (cycle_id, user_id)
);
create unique index if not exists uq_ajo_member_cycle_turn
  on public.ajo_room_members (cycle_id, assigned_turn)
  where assigned_turn is not null;
create index if not exists idx_ajo_room_members_user on public.ajo_room_members (user_id, status);

create table if not exists public.ajo_seat_reservations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  status text not null check (status in ('PENDING_HOLD', 'FUNDED_HOLD', 'CONFIRMED_IN_CYCLE', 'RELEASED', 'FAILED')),
  idempotency_key text not null unique,
  hold_ledger_ref text,
  hold_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  release_ledger_ref text,
  release_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_ajo_active_reservation
  on public.ajo_seat_reservations (cycle_id, user_id)
  where status in ('PENDING_HOLD', 'FUNDED_HOLD', 'CONFIRMED_IN_CYCLE');

-- 3. Obligations, Payout Schedules, Rotations ----------------------------------
create table if not exists public.ajo_contribution_obligations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  round_number integer not null check (round_number >= 1),
  user_id uuid not null references public.profiles(id) on delete restrict,
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  due_at timestamptz not null,
  grace_ends_at timestamptz not null,
  status text not null check (status in (
    'SCHEDULED', 'COLLECTING', 'PAID', 'RETRYING', 'OVERDUE_GRACE', 'DEFAULTED_YELLOW', 'DEFAULTED_RED', 'RECOVERED'
  )),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  idempotency_key text not null unique,
  ledger_ref text,
  ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  last_attempt_at timestamptz,
  paid_at timestamptz,
  failure_reason text,
  unique (cycle_id, round_number, user_id)
);
create index if not exists idx_ajo_obligations_due on public.ajo_contribution_obligations (status, due_at);
create index if not exists idx_ajo_obligations_user on public.ajo_contribution_obligations (user_id, cycle_id);

create table if not exists public.ajo_payout_schedules (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  round_number integer not null check (round_number >= 1),
  recipient_user_id uuid not null references public.profiles(id) on delete restrict,
  due_at timestamptz not null,
  gross_pool_trc numeric(24, 4) not null check (gross_pool_trc > 0),
  fee_trc numeric(24, 4) not null check (fee_trc >= 0),
  net_pool_trc numeric(24, 4) not null check (net_pool_trc > 0 and gross_pool_trc = fee_trc + net_pool_trc),
  status text not null check (status in ('SCHEDULED', 'HOLD_UNDERFUNDED', 'READY', 'RELEASED', 'CANCELLED')),
  hold_reason text,
  release_ledger_ref text,
  release_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  released_at timestamptz,
  allocations jsonb not null default '[]'::jsonb,
  unique (cycle_id, round_number)
);
create index if not exists idx_ajo_payout_schedules_cycle on public.ajo_payout_schedules (cycle_id, round_number);

create table if not exists public.ajo_payout_rotations (
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  turn_number integer not null check (turn_number >= 1),
  user_id uuid not null references public.profiles(id) on delete restrict,
  committed_at timestamptz not null default now(),
  primary key (cycle_id, turn_number),
  unique (cycle_id, user_id)
);

-- 4. Swaps, Ajo Flex, Deferrals, Rescue Seat, Renewals -------------------------
create table if not exists public.ajo_turn_swap_offers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  proposer_user_id uuid not null references public.profiles(id) on delete restrict,
  target_user_id uuid not null references public.profiles(id) on delete restrict,
  proposer_round integer not null check (proposer_round >= 1),
  target_round integer not null check (target_round >= 1),
  incentive_trc numeric(24, 4) not null default 0 check (incentive_trc >= 0),
  note text not null default '',
  status text not null check (status in ('PENDING', 'COUNTERED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED')),
  agreed_by_user_ids uuid[] not null default '{}'::uuid[],
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (proposer_user_id <> target_user_id)
);
create index if not exists idx_ajo_swap_offers_cycle on public.ajo_turn_swap_offers (cycle_id, created_at desc);

create table if not exists public.ajo_multiway_swaps (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  initiator_user_id uuid not null references public.profiles(id) on delete restrict,
  legs jsonb not null default '[]'::jsonb,
  required_user_ids uuid[] not null,
  accepted_user_ids uuid[] not null default '{}'::uuid[],
  status text not null check (status in ('PENDING', 'EXECUTED', 'REJECTED', 'CANCELLED')),
  created_at timestamptz not null default now(),
  executed_at timestamptz
);
create index if not exists idx_ajo_multiway_swaps_cycle on public.ajo_multiway_swaps (cycle_id, created_at desc);

create table if not exists public.ajo_payout_share_offers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  proposer_user_id uuid not null references public.profiles(id) on delete restrict,
  partner_user_id uuid not null references public.profiles(id) on delete restrict,
  proposer_round integer not null check (proposer_round >= 1),
  partner_round integer check (partner_round is null or partner_round >= 1),
  mode text not null check (mode in ('RECIPROCAL_SWAP_SPLIT', 'ONE_SIDED_SHARE')),
  proposer_round_share_pct numeric(5, 2) not null check (proposer_round_share_pct > 0 and proposer_round_share_pct < 100),
  partner_round_share_pct numeric(5, 2) check (
    partner_round_share_pct is null or (partner_round_share_pct > 0 and partner_round_share_pct < 100)
  ),
  status text not null check (status in ('PENDING', 'COUNTERED', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
  counter_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  check (proposer_user_id <> partner_user_id)
);
create index if not exists idx_ajo_flex_cycle on public.ajo_payout_share_offers (cycle_id, status);

create table if not exists public.ajo_deferral_requests (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  requester_user_id uuid not null references public.profiles(id) on delete restrict,
  current_round integer not null check (current_round >= 1),
  preferred_target_round integer check (preferred_target_round is null or preferred_target_round > current_round),
  reason text not null default '',
  status text not null check (status in ('OPEN_FOR_VOLUNTEERS', 'VOLUNTEER_ACCEPTED', 'RETAINED_BY_ORIGINAL', 'CANCELLED')),
  volunteer_user_id uuid references public.profiles(id) on delete set null,
  volunteer_round integer check (volunteer_round is null or volunteer_round >= 1),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists idx_ajo_deferrals_cycle on public.ajo_deferral_requests (cycle_id, created_at desc);

create table if not exists public.ajo_rescue_seat_listings (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  outgoing_user_id uuid not null references public.profiles(id) on delete restrict,
  current_turn integer not null check (current_turn >= 1),
  contributions_paid_so_far_trc numeric(24, 4) not null check (contributions_paid_so_far_trc >= 0),
  future_contributions_remaining_trc numeric(24, 4) not null check (future_contributions_remaining_trc >= 0),
  asked_settlement_trc numeric(24, 4) not null check (asked_settlement_trc >= 0),
  payout_entitlement_trc numeric(24, 4) not null check (payout_entitlement_trc > 0),
  outgoing_payout_received boolean not null default false,
  reason text not null default '',
  status text not null check (status in ('OPEN', 'PROPOSED', 'BOTH_ACCEPTED', 'COMPLETED', 'CANCELLED', 'OPS_RESTRUCTURED')),
  proposed_to_user_id uuid references public.profiles(id) on delete set null,
  incoming_accepted boolean not null default false,
  outgoing_accepted boolean not null default false,
  settlement_ledger_ref text,
  settlement_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists idx_ajo_rescue_status on public.ajo_rescue_seat_listings (status, created_at desc);

create table if not exists public.ajo_renewals (
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  from_cycle_number integer not null check (from_cycle_number >= 1),
  to_cycle_number integer not null check (to_cycle_number = from_cycle_number + 1),
  previous_cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  new_cycle_id uuid references public.ajo_cycles(id) on delete set null,
  proposed_contribution_trc numeric(24, 4) not null check (proposed_contribution_trc > 0),
  proposed_frequency text not null check (proposed_frequency in ('daily', 'weekly', 'biweekly', 'monthly', 'custom')),
  proposed_custom_interval_days integer check (proposed_custom_interval_days is null or proposed_custom_interval_days between 1 and 90),
  proposed_member_count integer not null check (proposed_member_count between 3 and 24),
  returning_user_ids uuid[] not null default '{}'::uuid[],
  opted_out_user_ids uuid[] not null default '{}'::uuid[],
  status text not null check (status in ('OPEN_FOR_RESPONSES', 'CONTINUING_RECRUITING', 'LAUNCHED', 'CLOSED')),
  created_at timestamptz not null default now(),
  launched_at timestamptz,
  primary key (room_id, from_cycle_number)
);

-- 5. Trust, Restrictions, Appeals, Verification Reference ----------------------
create table if not exists public.ajo_trust_metrics (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  completed_clean_cycles integer not null default 0 check (completed_clean_cycles >= 0),
  ajo_stars integer not null default 0 check (ajo_stars >= 0),
  active_rooms_count integer not null default 0 check (active_rooms_count >= 0),
  total_contributions_paid integer not null default 0 check (total_contributions_paid >= 0),
  on_time_payment_rate numeric(5, 2) not null default 100.00 check (on_time_payment_rate between 0 and 100),
  yellow_defaults_history integer not null default 0 check (yellow_defaults_history >= 0),
  red_defaults_history integer not null default 0 check (red_defaults_history >= 0),
  active_yellow_restrictions integer not null default 0 check (active_yellow_restrictions >= 0),
  active_red_defaults integer not null default 0 check (active_red_defaults >= 0),
  highest_completed_amount_trc numeric(24, 4) not null default 0 check (highest_completed_amount_trc >= 0),
  highest_completed_frequency text check (highest_completed_frequency is null or highest_completed_frequency in ('daily', 'weekly', 'biweekly', 'monthly', 'custom')),
  highest_completed_custom_days integer check (highest_completed_custom_days is null or highest_completed_custom_days between 1 and 90),
  trust_score integer not null default 75 check (trust_score between 0 and 100),
  updated_at timestamptz not null default now()
);

create table if not exists public.ajo_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  level text not null check (level in ('YELLOW', 'RED')),
  reason_code text not null default 'PRE_PAYOUT_INCOMPLETE' check (reason_code in ('PRE_PAYOUT_INCOMPLETE', 'POST_PAYOUT_UNRESOLVED_DEFAULT', 'OPS_RESTRICTION')),
  status text not null check (status in ('ACTIVE', 'RESOLVED_HISTORY_KEPT', 'APPEAL_PENDING', 'OVERRIDDEN_BY_OPS')),
  room_id uuid references public.ajo_rooms(id) on delete set null,
  cycle_number integer,
  round_number integer,
  reason text not null,
  previous_commitment_trc numeric(24, 4) not null default 0 check (previous_commitment_trc >= 0),
  max_allowed_contribution_trc numeric(24, 4),
  amount_owed_trc numeric(24, 4) not null default 0 check (amount_owed_trc >= 0),
  amount_recovered_trc numeric(24, 4) not null default 0 check (amount_recovered_trc >= 0),
  visible_on_trc_and_dating boolean not null default true,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  note text
);
create index if not exists idx_ajo_restrictions_user on public.ajo_restrictions (user_id, level, status);

create table if not exists public.ajo_appeals (
  id uuid primary key default gen_random_uuid(),
  restriction_id uuid not null references public.ajo_restrictions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  statement text not null check (char_length(btrim(statement)) >= 5),
  evidence_note text not null default '',
  status text not null default 'PENDING' check (status in ('PENDING', 'UNDER_REVIEW', 'APPROVED', 'REJECTED')),
  reviewer_user_id uuid references public.profiles(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists idx_ajo_appeals_user on public.ajo_appeals (user_id, status);

-- Stores ONLY verification state & opaque TRC/Didit reference; never raw BVN/NIN or biometrics.
create table if not exists public.ajo_verification_references (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'UNVERIFIED' check (status in ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')),
  source text not null default 'NONE' check (source in ('NONE', 'TRC_DATING', 'TRC_ADMIN', 'AJO_LIVENESS', 'BVN_NIN_ATTESTED')),
  liveness_verified boolean not null default false,
  bvn_nin_attested boolean not null default false,
  opaque_provider_ref text,
  verified_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 6. Cycle-isolated Chat, Ajo Notifications, Subledger, Outbox, Audit ----------
create table if not exists public.ajo_room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.ajo_rooms(id) on delete cascade,
  cycle_id uuid not null references public.ajo_cycles(id) on delete cascade,
  cycle_number integer not null check (cycle_number >= 1),
  sender_user_id uuid references public.profiles(id) on delete set null,
  sender_display_name text not null,
  message_type text not null check (message_type in ('USER_CHAT', 'SYSTEM_EVENT')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  reactions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_ajo_room_messages_cycle on public.ajo_room_messages (room_id, cycle_number, created_at);
create index if not exists idx_ajo_room_messages_cycle_id on public.ajo_room_messages (cycle_id, created_at);

create table if not exists public.ajo_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  room_id uuid references public.ajo_rooms(id) on delete set null,
  cycle_number integer,
  action_url text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_ajo_notifications_user on public.ajo_notifications (user_id, read_at, created_at desc);

create table if not exists public.ajo_notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  in_app_enabled boolean not null default true,
  collection_reminders boolean not null default true,
  swap_and_flex_alerts boolean not null default true,
  rescue_seat_alerts boolean not null default true,
  renewal_alerts boolean not null default true,
  quiet_hours_start integer check (quiet_hours_start is null or quiet_hours_start between 0 and 23),
  quiet_hours_end integer check (quiet_hours_end is null or quiet_hours_end between 0 and 23),
  updated_at timestamptz not null default now()
);

create table if not exists public.ajo_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  transaction_ref text not null,
  trc_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  account_code text not null,
  account_scope text not null check (account_scope in ('USER', 'ROOM_ESCROW', 'PLATFORM_FEE', 'RESCUE_SETTLEMENT')),
  direction text not null check (direction in ('DEBIT', 'CREDIT')),
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  description text not null,
  room_id uuid references public.ajo_rooms(id) on delete set null,
  cycle_number integer,
  round_number integer,
  user_id uuid references public.profiles(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_ajo_ledger_entries_ref on public.ajo_ledger_entries (transaction_ref);
create index if not exists idx_ajo_ledger_entries_room on public.ajo_ledger_entries (room_id, created_at desc);

create or replace function public.verify_ajo_double_entry_balance()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  debits numeric(24, 4);
  credits numeric(24, 4);
begin
  select
    coalesce(sum(case when direction = 'DEBIT' then amount_trc else 0 end), 0),
    coalesce(sum(case when direction = 'CREDIT' then amount_trc else 0 end), 0)
  into debits, credits
  from public.ajo_ledger_entries
  where transaction_ref = new.transaction_ref;

  if debits <> credits then
    raise exception 'Ajo double-entry invariant violated for % (debits %, credits %)',
      new.transaction_ref, debits, credits;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_verify_ajo_double_entry on public.ajo_ledger_entries;
create constraint trigger trg_verify_ajo_double_entry
  after insert on public.ajo_ledger_entries
  deferrable initially deferred
  for each row execute function public.verify_ajo_double_entry_balance();

create or replace function public.ajo_immutable_row_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only and cannot be modified or deleted', tg_table_name
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_ajo_ledger_immutable on public.ajo_ledger_entries;
create trigger trg_ajo_ledger_immutable
  before update or delete on public.ajo_ledger_entries
  for each row execute function public.ajo_immutable_row_guard();

create table if not exists public.ajo_ops_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text not null,
  reason text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_ajo_ops_audit_created on public.ajo_ops_audit_logs (created_at desc);

drop trigger if exists trg_ajo_ops_audit_immutable on public.ajo_ops_audit_logs;
create trigger trg_ajo_ops_audit_immutable
  before update or delete on public.ajo_ops_audit_logs
  for each row execute function public.ajo_immutable_row_guard();

-- Durable outbox & ledger reconciliation references (mirrors Property Tycoon / Whot Arena)
create table if not exists public.trc_ajo_ledger_refs (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  cycle_id uuid not null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in (
    'reservation', 'release', 'contribution', 'payout', 'fee', 'rescue_settlement', 'rescue_refund', 'default_recovery'
  )),
  request_id text not null,
  idempotency_key text not null unique,
  amount_trc numeric(24, 4) not null check (amount_trc >= 0),
  status text not null default 'pending' check (status in ('pending', 'posted', 'failed')),
  ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  ledger_reference text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trc_ajo_ledger_refs_room on public.trc_ajo_ledger_refs (room_id, created_at desc);

create table if not exists public.trc_ajo_worker_runs (
  id uuid primary key default gen_random_uuid(),
  trigger_source text not null default 'cron',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  due_checked integer not null default 0,
  collected_count integer not null default 0,
  failed_count integer not null default 0,
  defaulted_count integer not null default 0,
  payouts_marked_ready integer not null default 0,
  errors jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb
);

-- 7. System Escrow Account + Scoped TRC Coin Posting Wrapper ------------------
insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:ajo_escrow',
  null,
  'system',
  'trc_coin',
  false,
  jsonb_build_object('role', 'escrow', 'feature', 'ajo')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code = 'platform:trc_coin:ajo_escrow'
on conflict (account_id) do nothing;

-- Dedicated scoped ledger posting gateway for TRC Ajo.
-- Refuses any posting that bypasses platform:trc_coin:ajo_escrow, refuses arbitrary fee postings
-- outside verified payout release, and keeps user movements strictly in Ordinary user wallets.
create or replace function public.trc_ajo_post(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_has_escrow boolean := false;
  v_uid uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_reason is null or v_reason not in (
    'ajo_seat_reservation',
    'ajo_seat_release',
    'ajo_obligation_collection',
    'ajo_payout_release',
    'ajo_rescue_settlement',
    'ajo_rescue_refund',
    'ajo_default_recovery'
  ) then
    raise exception 'reason not permitted for ajo posting';
  end if;

  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') < 2 then
    raise exception 'at least two postings required';
  end if;

  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    if v_code is null then
      raise exception 'account_code required';
    end if;

    if v_code = 'platform:trc_coin:ajo_escrow' then
      v_has_escrow := true;
    elsif v_code = 'platform:trc_coin:fee' then
      if v_reason <> 'ajo_payout_release' then
        raise exception 'platform fee account only permitted for payout release';
      end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for ajo posting', v_code;
    end if;
  end loop;

  if not v_has_escrow then
    raise exception 'posting must involve platform:trc_coin:ajo_escrow';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$function$;

revoke all on function public.trc_ajo_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_ajo_post(jsonb) to service_role;

-- 8. Private Membership Helper & Atomic RPC Functions -------------------------
create or replace function private.ajo_is_cycle_member(p_cycle_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null and exists (
    select 1
    from public.ajo_room_members m
    where m.cycle_id = p_cycle_id
      and m.user_id = p_user_id
      and m.status in ('RESERVED', 'ACTIVE', 'COMPLETED')
  );
$$;
revoke all on function private.ajo_is_cycle_member(uuid, uuid) from public, anon;
grant execute on function private.ajo_is_cycle_member(uuid, uuid) to authenticated, service_role;

create or replace function private.ajo_interval_offset(p_frequency text, p_steps integer, p_custom_days integer default null)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_frequency
    when 'daily' then make_interval(days => p_steps)
    when 'weekly' then make_interval(days => p_steps * 7)
    when 'biweekly' then make_interval(days => p_steps * 14)
    when 'monthly' then make_interval(months => p_steps)
    when 'custom' then make_interval(days => p_steps * greatest(1, coalesce(p_custom_days, 30)))
    else make_interval(days => p_steps * 7)
  end;
$$;
revoke all on function private.ajo_interval_offset(text, integer, integer) from public, anon, authenticated;

-- Unbiased Fisher-Yates shuffle over ordered user UUIDs using 32-bit rejection sampling.
create or replace function private.ajo_unbiased_shuffle(p_users uuid[], p_seed_hex text)
returns uuid[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_arr uuid[] := p_users;
  v_n integer := coalesce(array_length(p_users, 1), 0);
  v_i integer;
  v_range bigint;
  v_limit bigint;
  v_ctr bigint := 0;
  v_hash bytea;
  v_u32 bigint;
  v_j integer;
  v_tmp uuid;
begin
  if v_n <= 1 then
    return v_arr;
  end if;
  -- Sort input deterministically first so ordering depends strictly on seed + sorted member set
  select array_agg(u order by u::text asc) into v_arr from unnest(v_arr) as u;

  for v_i in reverse v_n..2 loop
    v_range := v_i::bigint;
    v_limit := (4294967296::bigint / v_range) * v_range;
    loop
      v_hash := extensions.digest(p_seed_hex || ':' || v_ctr::text, 'sha256');
      v_ctr := v_ctr + 1;
      v_u32 := (get_byte(v_hash, 0)::bigint << 24)
             | (get_byte(v_hash, 1)::bigint << 16)
             | (get_byte(v_hash, 2)::bigint << 8)
             | get_byte(v_hash, 3)::bigint;
      exit when v_u32 < v_limit;
    end loop;
    v_j := (v_u32 % v_range)::integer + 1; -- 1-based pg array index
    if v_j <> v_i then
      v_tmp := v_arr[v_i];
      v_arr[v_i] := v_arr[v_j];
      v_arr[v_j] := v_tmp;
    end if;
  end loop;
  return v_arr;
end;
$$;
revoke all on function private.ajo_unbiased_shuffle(uuid[], text) from public, anon, authenticated;

-- Atomically create room + cycle 1 + seal precommitment secret before any seat is taken.
create or replace function public.trc_ajo_create_room_with_cycle(
  p_room_code text,
  p_name text,
  p_description text,
  p_category text,
  p_tier text,
  p_contribution_trc numeric,
  p_frequency text,
  p_member_count integer,
  p_grace_hours integer,
  p_requires_extra boolean,
  p_created_by uuid,
  p_is_public boolean default true,
  p_tags text[] default '{}'::text[],
  p_parent_room_id uuid default null,
  p_custom_days integer default null,
  p_visual_accent text default 'amber',
  p_due_label text default 'Every cycle interval'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid := gen_random_uuid();
  v_cycle_id uuid := gen_random_uuid();
  v_secret text := encode(extensions.gen_random_bytes(32), 'hex');
  v_now timestamptz := date_trunc('milliseconds', now());
  v_precommit text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  v_precommit := encode(
    extensions.digest(
      v_cycle_id::text || '|' || v_secret || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'sha256'
    ),
    'hex'
  );

  insert into public.ajo_rooms (
    id, room_code, name, description, category, tier, parent_room_id, visual_accent,
    contribution_amount_trc, frequency, custom_interval_days, contribution_due_day_label,
    member_count, grace_period_hours, requires_extra_attestation,
    status, created_by_user_id, current_cycle_number, completed_clean_cycles,
    is_public, tags, created_at, updated_at
  ) values (
    v_room_id, p_room_code, p_name, coalesce(p_description, ''), p_category, p_tier, p_parent_room_id,
    coalesce(nullif(p_visual_accent, ''), 'amber'),
    p_contribution_trc, p_frequency, p_custom_days, coalesce(nullif(p_due_label, ''), 'Every cycle interval'),
    p_member_count, p_grace_hours, coalesce(p_requires_extra, false),
    'OPEN_RECRUITING', p_created_by, 1, 0,
    coalesce(p_is_public, true), coalesce(p_tags, '{}'::text[]), v_now, v_now
  );

  insert into public.ajo_cycles (
    id, room_id, cycle_number, status, target_member_count, contribution_amount_trc,
    frequency, custom_interval_days, service_fee_rate, current_round, precommitment_hash, precommitment_created_at,
    allocation_algorithm, created_at
  ) values (
    v_cycle_id, v_room_id, 1, 'RECRUITING', p_member_count, p_contribution_trc,
    p_frequency, p_custom_days, 0.0300, 1, v_precommit, v_now,
    'trc-ajo-unbiased-fy-sha256-v2', v_now
  );

  insert into public.ajo_cycle_precommit_secrets (cycle_id, secret_hex, created_at)
  values (v_cycle_id, v_secret, v_now);

  return jsonb_build_object(
    'ok', true,
    'room_id', v_room_id,
    'cycle_id', v_cycle_id,
    'precommitment_hash', v_precommit
  );
end;
$$;
revoke all on function public.trc_ajo_create_room_with_cycle(text, text, text, text, text, numeric, text, integer, integer, boolean, uuid, boolean, text[], uuid, integer, text, text) from public, anon, authenticated;
grant execute on function public.trc_ajo_create_room_with_cycle(text, text, text, text, text, numeric, text, integer, integer, boolean, uuid, boolean, text[], uuid, integer, text, text) to service_role;

-- Internal cycle lock & schedule generator (caller MUST hold FOR UPDATE on cycle row).
create or replace function private.ajo_lock_cycle_internal(
  p_cycle_id uuid,
  p_client_entropy text default '',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cycle public.ajo_cycles%rowtype;
  v_room public.ajo_rooms%rowtype;
  v_secret text;
  v_members uuid[];
  v_sorted uuid[];
  v_ordered uuid[];
  v_combined_seed text;
  v_final_commit text;
  v_idx integer;
  v_round integer;
  v_uid uuid;
  v_due timestamptz;
  v_grace timestamptz;
  v_gross numeric(24, 4);
  v_fee numeric(24, 4);
  v_net numeric(24, 4);
begin
  select * into v_cycle from public.ajo_cycles where id = p_cycle_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_FOUND');
  end if;
  if v_cycle.status <> 'RECRUITING' or v_cycle.allocation_commitment_hash is not null then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_ALREADY_LOCKED');
  end if;

  select * into v_room from public.ajo_rooms where id = v_cycle.room_id for update;

  select array_agg(m.user_id order by m.user_id::text asc)
  into v_members
  from public.ajo_room_members m
  where m.cycle_id = p_cycle_id and m.status = 'RESERVED';

  if coalesce(array_length(v_members, 1), 0) <> v_cycle.target_member_count then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_FULL', 'count', coalesce(array_length(v_members, 1), 0));
  end if;

  select secret_hex into v_secret
  from public.ajo_cycle_precommit_secrets
  where cycle_id = p_cycle_id
  for update;

  if v_secret is null then
    raise exception 'missing precommitment secret for cycle %', p_cycle_id;
  end if;

  v_sorted := v_members;
  v_combined_seed := encode(
    extensions.digest(
      v_secret || '|' || coalesce(p_client_entropy, '') || '|' || array_to_string(v_sorted, ',') || '|' || p_cycle_id::text,
      'sha256'
    ),
    'hex'
  );
  v_ordered := private.ajo_unbiased_shuffle(v_sorted, v_combined_seed);
  v_final_commit := encode(
    extensions.digest(
      coalesce(v_cycle.precommitment_hash, '') || '|' || v_combined_seed || '|' || array_to_string(v_ordered, ','),
      'sha256'
    ),
    'hex'
  );

  update public.ajo_cycles
  set status = 'ACTIVE',
      locked_at = p_now,
      started_at = p_now,
      current_round = 1,
      allocation_commitment_hash = v_final_commit,
      allocation_entropy_seed = v_secret,
      allocation_client_entropy = coalesce(p_client_entropy, ''),
      allocation_algorithm = 'trc-ajo-unbiased-fy-sha256-v2',
      allocation_revealed_at = p_now
  where id = p_cycle_id
    and allocation_commitment_hash is null;

  update public.ajo_rooms
  set status = 'LOCKED_ACTIVE',
      updated_at = p_now
  where id = v_cycle.room_id;

  update public.ajo_seat_reservations
  set status = 'CONFIRMED_IN_CYCLE',
      updated_at = p_now
  where cycle_id = p_cycle_id
    and status = 'FUNDED_HOLD';

  v_gross := round(v_cycle.contribution_amount_trc * v_cycle.target_member_count, 4);
  v_fee := round(v_gross * 0.0300, 4);
  v_net := v_gross - v_fee;

  for v_idx in 1..array_length(v_ordered, 1) loop
    v_uid := v_ordered[v_idx];
    update public.ajo_room_members
    set status = 'ACTIVE',
        assigned_turn = v_idx,
        confirmed_at = p_now
    where cycle_id = p_cycle_id and user_id = v_uid;

    insert into public.ajo_payout_rotations (cycle_id, turn_number, user_id, committed_at)
    values (p_cycle_id, v_idx, v_uid, p_now);

    v_due := p_now + private.ajo_interval_offset(v_cycle.frequency, v_idx - 1, v_cycle.custom_interval_days);
    insert into public.ajo_payout_schedules (
      room_id, cycle_id, cycle_number, round_number, recipient_user_id,
      due_at, gross_pool_trc, fee_trc, net_pool_trc, status, allocations
    ) values (
      v_cycle.room_id, p_cycle_id, v_cycle.cycle_number, v_idx, v_uid,
      v_due, v_gross, v_fee, v_net,
      case when v_idx = 1 then 'READY' else 'SCHEDULED' end,
      jsonb_build_array(jsonb_build_object('recipientUserId', v_uid, 'amountTrc', v_net, 'reason', 'PRIMARY_TURN'))
    );

    -- Create obligations for rounds 1..N for each member. Round 1 is covered by the confirmed seat hold!
    for v_round in 1..v_cycle.target_member_count loop
      v_due := p_now + private.ajo_interval_offset(v_cycle.frequency, v_round - 1, v_cycle.custom_interval_days);
      v_grace := v_due + make_interval(hours => v_room.grace_period_hours);

      insert into public.ajo_contribution_obligations (
        room_id, cycle_id, cycle_number, round_number, user_id, amount_trc,
        due_at, grace_ends_at, status, attempt_count, idempotency_key, paid_at
      ) values (
        v_cycle.room_id, p_cycle_id, v_cycle.cycle_number, v_round, v_uid, v_cycle.contribution_amount_trc,
        v_due, v_grace,
        case when v_round = 1 then 'PAID' else 'SCHEDULED' end,
        case when v_round = 1 then 1 else 0 end,
        'ajo:ob:' || p_cycle_id::text || ':r' || v_round::text || ':' || v_uid::text,
        case when v_round = 1 then p_now else null end
      );
    end loop;

    insert into public.ajo_trust_metrics (user_id, active_rooms_count, total_contributions_paid, updated_at)
    values (v_uid, 1, 1, p_now)
    on conflict (user_id) do update
      set active_rooms_count = public.ajo_trust_metrics.active_rooms_count + 1,
          total_contributions_paid = public.ajo_trust_metrics.total_contributions_paid + 1,
          updated_at = p_now;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'locked', true,
    'cycle_id', p_cycle_id,
    'allocation_commitment_hash', v_final_commit,
    'ordered_user_ids', to_jsonb(v_ordered),
    'gross_pool_trc', v_gross,
    'fee_trc', v_fee,
    'net_pool_trc', v_net
  );
end;
$$;
revoke all on function private.ajo_lock_cycle_internal(uuid, text, timestamptz) from public, anon, authenticated;

-- Atomically reserve a seat, debit Ordinary wallet via trc_ajo_post, and lock if final seat.
create or replace function public.trc_ajo_join_reserve_seat(
  p_room_id uuid,
  p_user_id uuid,
  p_auto_collect boolean,
  p_idempotency_key text,
  p_client_entropy text default '',
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_room public.ajo_rooms%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_existing public.ajo_seat_reservations%rowtype;
  v_active_seats integer;
  v_res_id uuid := gen_random_uuid();
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_lock_res jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) < 8 then
    raise exception 'idempotency_key required';
  end if;

  -- Replay check first
  select * into v_existing from public.ajo_seat_reservations where idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reservation_id', v_existing.id,
      'status', v_existing.status,
      'ledger_txn_id', v_existing.hold_ledger_txn_id
    );
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_room from public.ajo_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_cycle
  from public.ajo_cycles
  where room_id = p_room_id and cycle_number = v_room.current_cycle_number
  for update;

  if not found or v_cycle.status <> 'RECRUITING' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_RECRUITING');
  end if;

  if exists (select 1 from public.ajo_restrictions where user_id = p_user_id and level = 'RED' and status = 'ACTIVE') then
    return jsonb_build_object('ok', false, 'code', 'RED_RESTRICTION_ACTIVE');
  end if;

  if exists (
    select 1 from public.ajo_room_members
    where cycle_id = v_cycle.id and user_id = p_user_id and status in ('RESERVED', 'ACTIVE', 'COMPLETED')
  ) then
    return jsonb_build_object('ok', false, 'code', 'ALREADY_IN_CYCLE');
  end if;

  select count(*) into v_active_seats
  from public.ajo_room_members
  where cycle_id = v_cycle.id and status in ('RESERVED', 'ACTIVE');

  if v_active_seats >= v_cycle.target_member_count then
    return jsonb_build_object('ok', false, 'code', 'ROOM_FULL');
  end if;

  v_txn_ref := 'AJO-HOLD-' || replace(v_res_id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    p_room_id, v_cycle.id, p_user_id, 'reservation', p_idempotency_key,
    'ajo:hold:' || p_idempotency_key, v_cycle.contribution_amount_trc, 'pending', v_txn_ref
  );

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', 'ajo:hold:' || p_idempotency_key,
    'actor_user_id', p_user_id,
    'reason', 'ajo_seat_reservation',
    'source_tag', 'ajo_reservation',
    'metadata', jsonb_build_object('room_id', p_room_id, 'cycle_id', v_cycle.id, 'cycle_number', v_cycle.cycle_number),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || p_user_id::text || ':trc_coin', 'amount', -v_cycle.contribution_amount_trc, 'reason', 'ajo_seat_reservation'),
      jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_cycle.contribution_amount_trc, 'reason', 'ajo_seat_reservation')
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = 'ajo:hold:' || p_idempotency_key;

  insert into public.ajo_seat_reservations (
    id, room_id, cycle_id, user_id, amount_trc, status, idempotency_key,
    hold_ledger_ref, hold_ledger_txn_id, created_at, updated_at
  ) values (
    v_res_id, p_room_id, v_cycle.id, p_user_id, v_cycle.contribution_amount_trc, 'FUNDED_HOLD',
    p_idempotency_key, v_txn_ref, v_txn_id, p_now, p_now
  );

  insert into public.ajo_room_members (
    room_id, cycle_id, cycle_number, user_id, status, auto_collect_consent, returning_member, joined_at
  ) values (
    p_room_id, v_cycle.id, v_cycle.cycle_number, p_user_id, 'RESERVED', p_auto_collect,
    exists (
      select 1 from public.ajo_renewals r
      where r.room_id = p_room_id and r.to_cycle_number = v_cycle.cycle_number and p_user_id = any(r.returning_user_ids)
    ),
    p_now
  );

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'user:' || p_user_id::text || ':trc_coin', 'USER', 'DEBIT', v_cycle.contribution_amount_trc, 'Seat reservation hold', p_room_id, v_cycle.cycle_number, 1, p_user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'CREDIT', v_cycle.contribution_amount_trc, 'Seat reservation hold in Ajo escrow', p_room_id, v_cycle.cycle_number, 1, p_user_id);

  if (v_active_seats + 1) = v_cycle.target_member_count then
    v_lock_res := private.ajo_lock_cycle_internal(v_cycle.id, p_client_entropy, p_now);
  else
    v_lock_res := jsonb_build_object('locked', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'reservation_id', v_res_id,
    'cycle_id', v_cycle.id,
    'ledger_txn_id', v_txn_id,
    'ledger_ref', v_txn_ref,
    'seats_filled', v_active_seats + 1,
    'target_member_count', v_cycle.target_member_count,
    'lock_result', v_lock_res
  );
end;
$$;
revoke all on function public.trc_ajo_join_reserve_seat(uuid, uuid, boolean, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_join_reserve_seat(uuid, uuid, boolean, text, text, timestamptz) to service_role;

-- Cancel reservation strictly before cycle lock and refund Ordinary wallet via ledger.
create or replace function public.trc_ajo_cancel_reservation(
  p_room_id uuid,
  p_user_id uuid,
  p_idempotency_key text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.ajo_rooms%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_res public.ajo_seat_reservations%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_room from public.ajo_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_cycle from public.ajo_cycles
  where room_id = p_room_id and cycle_number = v_room.current_cycle_number for update;

  if not found or v_cycle.status <> 'RECRUITING' then
    return jsonb_build_object('ok', false, 'code', 'CANNOT_CANCEL_AFTER_LOCK');
  end if;

  select * into v_res from public.ajo_seat_reservations
  where cycle_id = v_cycle.id and user_id = p_user_id and status in ('PENDING_HOLD', 'FUNDED_HOLD')
  for update;

  if not found then
    -- Check idempotent replay if already released under same key
    if exists (select 1 from public.ajo_seat_reservations where cycle_id = v_cycle.id and user_id = p_user_id and status = 'RELEASED' and release_ledger_ref = 'AJO-REL-' || p_idempotency_key) then
      return jsonb_build_object('ok', true, 'replayed', true);
    end if;
    return jsonb_build_object('ok', false, 'code', 'RESERVATION_NOT_FOUND');
  end if;

  v_txn_ref := 'AJO-REL-' || p_idempotency_key;

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    p_room_id, v_cycle.id, p_user_id, 'release', p_idempotency_key,
    'ajo:release:' || p_idempotency_key, v_res.amount_trc, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', 'ajo:release:' || p_idempotency_key,
    'actor_user_id', p_user_id,
    'reason', 'ajo_seat_release',
    'source_tag', 'ajo_release',
    'metadata', jsonb_build_object('room_id', p_room_id, 'cycle_id', v_cycle.id, 'reservation_id', v_res.id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_res.amount_trc, 'reason', 'ajo_seat_release'),
      jsonb_build_object('account_code', 'user:' || p_user_id::text || ':trc_coin', 'amount', v_res.amount_trc, 'reason', 'ajo_seat_release')
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = 'ajo:release:' || p_idempotency_key;

  update public.ajo_seat_reservations
  set status = 'RELEASED', release_ledger_ref = v_txn_ref, release_ledger_txn_id = v_txn_id, updated_at = p_now
  where id = v_res.id;

  delete from public.ajo_room_members
  where cycle_id = v_cycle.id and user_id = p_user_id and status = 'RESERVED';

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'DEBIT', v_res.amount_trc, 'Pre-lock reservation release', p_room_id, v_cycle.cycle_number, 1, p_user_id),
    (v_txn_ref, v_txn_id, 'user:' || p_user_id::text || ':trc_coin', 'USER', 'CREDIT', v_res.amount_trc, 'Pre-lock reservation refunded', p_room_id, v_cycle.cycle_number, 1, p_user_id);

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'reservation_id', v_res.id,
    'released_trc', v_res.amount_trc,
    'ledger_txn_id', v_txn_id
  );
end;
$$;
revoke all on function public.trc_ajo_cancel_reservation(uuid, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_cancel_reservation(uuid, uuid, text, timestamptz) to service_role;

-- Collect a single contribution obligation with idempotency and failure/default tracking.
create or replace function public.trc_ajo_collect_obligation(
  p_obligation_id uuid,
  p_idempotency_key text,
  p_require_consent boolean default true,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_ob public.ajo_contribution_obligations%rowtype;
  v_mem public.ajo_room_members%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_err text;
  v_unpaid integer;
  v_new_status text;
  v_default_level text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_ob from public.ajo_contribution_obligations where id = p_obligation_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'OBLIGATION_NOT_FOUND');
  end if;

  if v_ob.status = 'PAID' then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', 'PAID', 'ledger_txn_id', v_ob.ledger_txn_id);
  end if;

  select * into v_mem from public.ajo_room_members
  where cycle_id = v_ob.cycle_id and user_id = v_ob.user_id and status in ('ACTIVE', 'DEFAULTED')
  for update;

  if p_require_consent and (not found or not v_mem.auto_collect_consent) then
    return jsonb_build_object('ok', false, 'code', 'CONSENT_REQUIRED');
  end if;

  v_txn_ref := 'AJO-COL-' || replace(v_ob.id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    v_ob.room_id, v_ob.cycle_id, v_ob.user_id, 'contribution', p_idempotency_key,
    v_ob.idempotency_key, v_ob.amount_trc, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  begin
    v_txn := public.trc_ajo_post(jsonb_build_object(
      'reference', v_txn_ref,
      'idempotency_key', v_ob.idempotency_key,
      'actor_user_id', v_ob.user_id,
      'reason', 'ajo_obligation_collection',
      'source_tag', 'ajo_collection',
      'metadata', jsonb_build_object('obligation_id', v_ob.id, 'room_id', v_ob.room_id, 'cycle_id', v_ob.cycle_id, 'round', v_ob.round_number),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_ob.user_id::text || ':trc_coin', 'amount', -v_ob.amount_trc, 'reason', 'ajo_obligation_collection'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_ob.amount_trc, 'reason', 'ajo_obligation_collection')
      )
    ));
  exception when others then
    v_err := left(sqlerrm, 300);
    update public.trc_ajo_ledger_refs
    set status = 'failed', error = v_err, updated_at = p_now
    where idempotency_key = v_ob.idempotency_key;

    if p_now > v_ob.grace_ends_at then
      v_default_level := case when coalesce(v_mem.payout_received, false) then 'RED' else 'YELLOW' end;
      v_new_status := case when v_default_level = 'RED' then 'DEFAULTED_RED' else 'DEFAULTED_YELLOW' end;

      insert into public.ajo_restrictions (
        user_id, level, status, room_id, cycle_number, round_number, reason, amount_owed_trc
      )
      select v_ob.user_id, v_default_level, 'ACTIVE', v_ob.room_id, v_ob.cycle_number, v_ob.round_number,
             'Unpaid contribution after grace expiry: ' || v_err, v_ob.amount_trc
      where not exists (
        select 1 from public.ajo_restrictions r
        where r.user_id = v_ob.user_id and r.room_id = v_ob.room_id
          and r.cycle_number = v_ob.cycle_number and r.round_number = v_ob.round_number and r.status = 'ACTIVE'
      );

      update public.ajo_trust_metrics
      set yellow_defaults_history = yellow_defaults_history + case when v_default_level = 'YELLOW' then 1 else 0 end,
          red_defaults_history = red_defaults_history + case when v_default_level = 'RED' then 1 else 0 end,
          active_yellow_restrictions = active_yellow_restrictions + case when v_default_level = 'YELLOW' then 1 else 0 end,
          active_red_defaults = active_red_defaults + case when v_default_level = 'RED' then 1 else 0 end,
          trust_score = greatest(0, trust_score - case when v_default_level = 'RED' then 30 else 12 end),
          updated_at = p_now
      where user_id = v_ob.user_id;

      update public.ajo_payout_schedules
      set status = 'HOLD_UNDERFUNDED',
          hold_reason = 'Member contribution defaulted in round ' || v_ob.round_number
      where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status <> 'RELEASED';
    elsif p_now > v_ob.due_at then
      v_new_status := 'OVERDUE_GRACE';
    else
      v_new_status := 'RETRYING';
    end if;

    update public.ajo_contribution_obligations
    set status = v_new_status,
        attempt_count = attempt_count + 1,
        last_attempt_at = p_now,
        failure_reason = v_err
    where id = v_ob.id;

    return jsonb_build_object(
      'ok', false,
      'code', 'COLLECTION_FAILED',
      'status', v_new_status,
      'default_level', v_default_level,
      'reason', v_err
    );
  end;

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, error = null, updated_at = p_now
  where idempotency_key = v_ob.idempotency_key;

  update public.ajo_contribution_obligations
  set status = 'PAID',
      attempt_count = attempt_count + 1,
      last_attempt_at = p_now,
      paid_at = p_now,
      ledger_ref = v_txn_ref,
      ledger_txn_id = v_txn_id,
      failure_reason = null
  where id = v_ob.id;

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'user:' || v_ob.user_id::text || ':trc_coin', 'USER', 'DEBIT', v_ob.amount_trc, 'Round contribution debit', v_ob.room_id, v_ob.cycle_number, v_ob.round_number, v_ob.user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'CREDIT', v_ob.amount_trc, 'Round contribution escrow credit', v_ob.room_id, v_ob.cycle_number, v_ob.round_number, v_ob.user_id);

  update public.ajo_trust_metrics
  set total_contributions_paid = total_contributions_paid + 1,
      updated_at = p_now
  where user_id = v_ob.user_id;

  select count(*) into v_unpaid
  from public.ajo_contribution_obligations
  where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status not in ('PAID', 'RECOVERED');

  if v_unpaid = 0 then
    update public.ajo_payout_schedules
    set status = 'READY', hold_reason = null
    where cycle_id = v_ob.cycle_id and round_number = v_ob.round_number and status in ('SCHEDULED', 'HOLD_UNDERFUNDED');
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'obligation_id', v_ob.id,
    'status', 'PAID',
    'ledger_txn_id', v_txn_id,
    'round_fully_funded', v_unpaid = 0
  );
end;
$$;
revoke all on function public.trc_ajo_collect_obligation(uuid, text, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_collect_obligation(uuid, text, boolean, timestamptz) to service_role;

-- Release full-pool payout respecting 3% fee and accepted Ajo Flex splits.
-- Blocks ANY payout release unless 100% of obligations for that round are PAID or RECOVERED.
create or replace function public.trc_ajo_release_payout(
  p_cycle_id uuid,
  p_round_number integer,
  p_idempotency_key text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_sched public.ajo_payout_schedules%rowtype;
  v_unpaid integer;
  v_gross numeric(24, 4);
  v_fee numeric(24, 4);
  v_net numeric(24, 4);
  v_alloc_item jsonb;
  v_alloc_sum numeric(24, 4) := 0;
  v_alloc_amt numeric(24, 4);
  v_postings jsonb := '[]'::jsonb;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
  v_has_defaults boolean := false;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_settings from public.trc_ajo_settings where id = 1;
  if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
    return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
  end if;

  select * into v_cycle from public.ajo_cycles where id = p_cycle_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_FOUND');
  end if;

  select * into v_sched
  from public.ajo_payout_schedules
  where cycle_id = p_cycle_id and round_number = p_round_number
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'SCHEDULE_NOT_FOUND');
  end if;

  if v_sched.status = 'RELEASED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'ledger_txn_id', v_sched.release_ledger_txn_id);
  end if;

  select count(*) into v_unpaid
  from public.ajo_contribution_obligations
  where cycle_id = p_cycle_id and round_number = p_round_number and status not in ('PAID', 'RECOVERED');

  if v_unpaid > 0 then
    update public.ajo_payout_schedules
    set status = 'HOLD_UNDERFUNDED',
        hold_reason = 'Underfunded: ' || v_unpaid::text || ' contribution(s) pending'
    where id = v_sched.id;
    return jsonb_build_object('ok', false, 'code', 'UNDERFUNDED_POOL', 'unpaid_count', v_unpaid);
  end if;

  select coalesce(sum(amount_trc), 0) into v_gross
  from public.ajo_contribution_obligations
  where cycle_id = p_cycle_id and round_number = p_round_number and status in ('PAID', 'RECOVERED');

  if v_gross <> v_sched.gross_pool_trc then
    raise exception 'pool sum mismatch (% vs scheduled %)', v_gross, v_sched.gross_pool_trc;
  end if;

  v_fee := round(v_gross * 0.0300, 4);
  v_net := v_gross - v_fee;

  v_postings := v_postings || jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_gross, 'reason', 'ajo_payout_release');
  v_postings := v_postings || jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee, 'reason', 'ajo_service_fee_3pct');

  for v_alloc_item in select * from jsonb_array_elements(v_sched.allocations) loop
    v_alloc_amt := round((v_alloc_item->>'amountTrc')::numeric, 4);
    if v_alloc_amt <= 0 then
      raise exception 'positive allocation amount required';
    end if;
    v_alloc_sum := v_alloc_sum + v_alloc_amt;
    v_postings := v_postings || jsonb_build_object(
      'account_code', 'user:' || (v_alloc_item->>'recipientUserId') || ':trc_coin',
      'amount', v_alloc_amt,
      'reason', coalesce(v_alloc_item->>'reason', 'ajo_payout_credit')
    );
  end loop;

  if v_alloc_sum <> v_net then
    raise exception 'allocations sum % does not match net payout %', v_alloc_sum, v_net;
  end if;

  v_txn_ref := 'AJO-PAY-' || replace(v_sched.id::text, '-', '');

  insert into public.trc_ajo_ledger_refs (
    room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
  ) values (
    v_cycle.room_id, p_cycle_id, v_sched.recipient_user_id, 'payout', p_idempotency_key,
    'ajo:payout:' || v_sched.id::text, v_gross, 'pending', v_txn_ref
  ) on conflict (idempotency_key) do nothing;

  v_txn := public.trc_ajo_post(jsonb_build_object(
    'reference', v_txn_ref,
    'idempotency_key', 'ajo:payout:' || v_sched.id::text,
    'actor_user_id', v_sched.recipient_user_id,
    'reason', 'ajo_payout_release',
    'source_tag', 'ajo_payout',
    'metadata', jsonb_build_object('room_id', v_cycle.room_id, 'cycle_id', p_cycle_id, 'round', p_round_number, 'fee_trc', v_fee),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_ajo_ledger_refs
  set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
  where idempotency_key = 'ajo:payout:' || v_sched.id::text;

  update public.ajo_payout_schedules
  set status = 'RELEASED',
      hold_reason = null,
      release_ledger_ref = v_txn_ref,
      release_ledger_txn_id = v_txn_id,
      released_at = p_now
  where id = v_sched.id;

  update public.ajo_room_members
  set payout_received = true
  where cycle_id = p_cycle_id and user_id = v_sched.recipient_user_id;

  insert into public.ajo_ledger_entries (
    transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
    description, room_id, cycle_number, round_number, user_id
  ) values
    (v_txn_ref, v_txn_id, 'platform:trc_coin:ajo_escrow', 'ROOM_ESCROW', 'DEBIT', v_gross, 'Gross payout pool release', v_cycle.room_id, v_cycle.cycle_number, p_round_number, v_sched.recipient_user_id),
    (v_txn_ref, v_txn_id, 'platform:trc_coin:fee', 'PLATFORM_FEE', 'CREDIT', v_fee, 'TRC Ajo 3% service fee', v_cycle.room_id, v_cycle.cycle_number, p_round_number, null);

  for v_alloc_item in select * from jsonb_array_elements(v_sched.allocations) loop
    v_alloc_amt := round((v_alloc_item->>'amountTrc')::numeric, 4);
    insert into public.ajo_ledger_entries (
      transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
      description, room_id, cycle_number, round_number, user_id
    ) values (
      v_txn_ref, v_txn_id,
      'user:' || (v_alloc_item->>'recipientUserId') || ':trc_coin', 'USER', 'CREDIT', v_alloc_amt,
      'Net payout credit', v_cycle.room_id, v_cycle.cycle_number, p_round_number, (v_alloc_item->>'recipientUserId')::uuid
    );
  end loop;

  if p_round_number >= v_cycle.target_member_count then
    select exists (
      select 1 from public.ajo_contribution_obligations
      where cycle_id = p_cycle_id and status in ('DEFAULTED_YELLOW', 'DEFAULTED_RED')
    ) into v_has_defaults;

    update public.ajo_cycles
    set status = 'COMPLETED', completed_at = p_now
    where id = p_cycle_id;

    update public.ajo_rooms
    set status = 'COMPLETED',
        completed_clean_cycles = completed_clean_cycles + case when not v_has_defaults then 1 else 0 end,
        tier = case
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 0 then 'new_room'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 2 then 'established'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) = 3 then 'proven'
          when (completed_clean_cycles + case when not v_has_defaults then 1 else 0 end) <= 5 then 'trusted'
          else 'longstanding'
        end,
        updated_at = p_now
    where id = v_cycle.room_id;

    update public.ajo_room_members
    set status = 'COMPLETED'
    where cycle_id = p_cycle_id and status = 'ACTIVE';

    update public.ajo_trust_metrics tm
    set active_rooms_count = greatest(0, tm.active_rooms_count - 1),
        completed_clean_cycles = tm.completed_clean_cycles + case when not v_has_defaults then 1 else 0 end,
        ajo_stars = tm.ajo_stars + case when not v_has_defaults then 1 else 0 end,
        trust_score = least(100, tm.trust_score + case when not v_has_defaults then 5 else 1 end),
        highest_completed_amount_trc = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.contribution_amount_trc
          else tm.highest_completed_amount_trc
        end,
        highest_completed_frequency = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.frequency
          else tm.highest_completed_frequency
        end,
        highest_completed_custom_days = case
          when not v_has_defaults and (
            (v_cycle.contribution_amount_trc * 30.0) / greatest(1, case v_cycle.frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(v_cycle.custom_interval_days, 30) end)
            >= coalesce((tm.highest_completed_amount_trc * 30.0) / greatest(1, case tm.highest_completed_frequency
              when 'daily' then 1 when 'weekly' then 7 when 'biweekly' then 14 when 'monthly' then 30
              else coalesce(tm.highest_completed_custom_days, 30) end), 0)
          ) then v_cycle.custom_interval_days
          else tm.highest_completed_custom_days
        end,
        updated_at = p_now
    from public.ajo_room_members m
    where m.cycle_id = p_cycle_id and m.user_id = tm.user_id and m.status = 'COMPLETED';
  else
    update public.ajo_cycles
    set current_round = p_round_number + 1
    where id = p_cycle_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'gross_pool_trc', v_gross,
    'fee_trc', v_fee,
    'net_pool_trc', v_net,
    'ledger_txn_id', v_txn_id,
    'cycle_completed', p_round_number >= v_cycle.target_member_count
  );
end;
$$;
revoke all on function public.trc_ajo_release_payout(uuid, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_release_payout(uuid, integer, text, timestamptz) to service_role;

-- Atomically finalize mutually consented Rescue Seat transfer & escrow settlement.
create or replace function public.trc_ajo_execute_rescue_transfer(
  p_listing_id uuid,
  p_idempotency_key text,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_ajo_settings%rowtype;
  v_lst public.ajo_rescue_seat_listings%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_ref text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'service role required';
  end if;

  select * into v_lst from public.ajo_rescue_seat_listings where id = p_listing_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'LISTING_NOT_FOUND');
  end if;

  if v_lst.status = 'COMPLETED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'ledger_txn_id', v_lst.settlement_ledger_txn_id);
  end if;

  if not (v_lst.incoming_accepted and v_lst.outgoing_accepted and v_lst.proposed_to_user_id is not null) then
    return jsonb_build_object('ok', false, 'code', 'DUAL_CONSENT_REQUIRED');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_lst.cycle_id for update;

  if exists (
    select 1 from public.ajo_room_members
    where cycle_id = v_lst.cycle_id and user_id = v_lst.proposed_to_user_id and status in ('RESERVED', 'ACTIVE', 'COMPLETED')
  ) then
    return jsonb_build_object('ok', false, 'code', 'INCOMING_ALREADY_IN_CYCLE');
  end if;

  if exists (select 1 from public.ajo_restrictions where user_id = v_lst.proposed_to_user_id and level = 'RED' and status = 'ACTIVE') then
    return jsonb_build_object('ok', false, 'code', 'INCOMING_RED_RESTRICTED');
  end if;

  if v_lst.asked_settlement_trc > 0 then
    select * into v_settings from public.trc_ajo_settings where id = 1;
    if not found or not v_settings.enabled or not v_settings.live_financials_enabled then
      return jsonb_build_object('ok', false, 'code', 'AJO_REAL_VALUE_DISABLED');
    end if;

    v_txn_ref := 'AJO-RSC-' || replace(v_lst.id::text, '-', '');

    insert into public.trc_ajo_ledger_refs (
      room_id, cycle_id, user_id, kind, request_id, idempotency_key, amount_trc, status, ledger_reference
    ) values (
      v_lst.room_id, v_lst.cycle_id, v_lst.proposed_to_user_id, 'rescue_settlement', p_idempotency_key,
      'ajo:rescue:' || v_lst.id::text, v_lst.asked_settlement_trc, 'pending', v_txn_ref
    ) on conflict (idempotency_key) do nothing;

    -- Pass through ajo_escrow so escrow remains the sole settlement conduit in trc_ajo_post.
    v_txn := public.trc_ajo_post(jsonb_build_object(
      'reference', v_txn_ref,
      'idempotency_key', 'ajo:rescue:' || v_lst.id::text,
      'actor_user_id', v_lst.proposed_to_user_id,
      'counterparty_user_id', v_lst.outgoing_user_id,
      'reason', 'ajo_rescue_settlement',
      'source_tag', 'ajo_rescue',
      'metadata', jsonb_build_object('listing_id', v_lst.id, 'room_id', v_lst.room_id, 'cycle_id', v_lst.cycle_id),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_lst.proposed_to_user_id::text || ':trc_coin', 'amount', -v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_settlement_debit'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_escrow_in'),
        jsonb_build_object('account_code', 'platform:trc_coin:ajo_escrow', 'amount', -v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_escrow_out'),
        jsonb_build_object('account_code', 'user:' || v_lst.outgoing_user_id::text || ':trc_coin', 'amount', v_lst.asked_settlement_trc, 'reason', 'ajo_rescue_settlement_credit')
      )
    ));

    v_txn_id := (v_txn->>'transaction_id')::uuid;

    update public.trc_ajo_ledger_refs
    set status = 'posted', ledger_txn_id = v_txn_id, updated_at = p_now
    where idempotency_key = 'ajo:rescue:' || v_lst.id::text;

    insert into public.ajo_ledger_entries (
      transaction_ref, trc_ledger_txn_id, account_code, account_scope, direction, amount_trc,
      description, room_id, cycle_number, round_number, user_id
    ) values
      (v_txn_ref, v_txn_id, 'user:' || v_lst.proposed_to_user_id::text || ':trc_coin', 'RESCUE_SETTLEMENT', 'DEBIT', v_lst.asked_settlement_trc, 'Rescue seat takeover settlement paid', v_lst.room_id, v_cycle.cycle_number, v_lst.current_turn, v_lst.proposed_to_user_id),
      (v_txn_ref, v_txn_id, 'user:' || v_lst.outgoing_user_id::text || ':trc_coin', 'RESCUE_SETTLEMENT', 'CREDIT', v_lst.asked_settlement_trc, 'Rescue seat settlement received', v_lst.room_id, v_cycle.cycle_number, v_lst.current_turn, v_lst.outgoing_user_id);
  end if;

  -- Swap seat cleanly (remove outgoing turn first so uq_ajo_member_cycle_turn stays clean)
  update public.ajo_room_members
  set status = 'EXITED_RESCUED',
      assigned_turn = null,
      exited_at = p_now,
      replaced_by_user_id = v_lst.proposed_to_user_id
  where cycle_id = v_lst.cycle_id and user_id = v_lst.outgoing_user_id;

  insert into public.ajo_room_members (
    room_id, cycle_id, cycle_number, user_id, status, assigned_turn, payout_received,
    auto_collect_consent, joined_at, confirmed_at
  ) values (
    v_lst.room_id, v_lst.cycle_id, v_cycle.cycle_number, v_lst.proposed_to_user_id, 'ACTIVE',
    v_lst.current_turn, v_lst.outgoing_payout_received, true, p_now, p_now
  );

  update public.ajo_payout_rotations
  set user_id = v_lst.proposed_to_user_id
  where cycle_id = v_lst.cycle_id and turn_number = v_lst.current_turn;

  -- Reassign ONLY unpaid future obligations & un-released future schedules
  update public.ajo_contribution_obligations
  set user_id = v_lst.proposed_to_user_id,
      idempotency_key = 'ajo:ob:' || v_lst.cycle_id::text || ':r' || round_number::text || ':' || v_lst.proposed_to_user_id::text
  where cycle_id = v_lst.cycle_id and user_id = v_lst.outgoing_user_id and status <> 'PAID';

  update public.ajo_payout_schedules
  set recipient_user_id = v_lst.proposed_to_user_id,
      allocations = jsonb_build_array(jsonb_build_object('recipientUserId', v_lst.proposed_to_user_id, 'amountTrc', net_pool_trc, 'reason', 'RESCUE_TAKEOVER'))
  where cycle_id = v_lst.cycle_id and recipient_user_id = v_lst.outgoing_user_id and status <> 'RELEASED';

  update public.ajo_rescue_seat_listings
  set status = 'COMPLETED',
      settlement_ledger_ref = v_txn_ref,
      settlement_ledger_txn_id = v_txn_id,
      completed_at = p_now
  where id = v_lst.id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'listing_id', v_lst.id,
    'ledger_txn_id', v_txn_id
  );
end;
$$;
revoke all on function public.trc_ajo_execute_rescue_transfer(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_rescue_transfer(uuid, text, timestamptz) to service_role;

-- Atomically execute a mutually-agreed 1:1 turn swap under cycle row lock.
create or replace function public.trc_ajo_execute_swap(
  p_offer_id uuid,
  p_actor_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.ajo_turn_swap_offers%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_sched_a public.ajo_payout_schedules%rowtype;
  v_sched_b public.ajo_payout_schedules%rowtype;
  v_agreed uuid[];
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_offer from public.ajo_turn_swap_offers where id = p_offer_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'SWAP_NOT_FOUND');
  end if;
  if v_offer.status = 'ACCEPTED' then
    return jsonb_build_object('ok', true, 'replayed', true);
  end if;
  if v_offer.status not in ('PENDING', 'COUNTERED') then
    return jsonb_build_object('ok', false, 'code', 'SWAP_NOT_ACTIVE');
  end if;
  if p_actor_user_id not in (v_offer.proposer_user_id, v_offer.target_user_id) then
    return jsonb_build_object('ok', false, 'code', 'NOT_SWAP_PARTY');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_offer.cycle_id for update;
  if not found or v_cycle.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_ACTIVE');
  end if;

  v_agreed := case
    when p_actor_user_id = any(v_offer.agreed_by_user_ids) then v_offer.agreed_by_user_ids
    else array_append(v_offer.agreed_by_user_ids, p_actor_user_id)
  end;

  if not (v_offer.proposer_user_id = any(v_agreed) and v_offer.target_user_id = any(v_agreed)) then
    update public.ajo_turn_swap_offers set agreed_by_user_ids = v_agreed where id = v_offer.id;
    return jsonb_build_object('ok', true, 'executed', false, 'awaiting_other_party', true);
  end if;

  select * into v_sched_a from public.ajo_payout_schedules
  where cycle_id = v_offer.cycle_id and round_number = v_offer.proposer_round for update;
  select * into v_sched_b from public.ajo_payout_schedules
  where cycle_id = v_offer.cycle_id and round_number = v_offer.target_round for update;

  if not found or v_sched_a.status = 'RELEASED' or v_sched_b.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'ROUND_ALREADY_RELEASED');
  end if;

  -- Clear turns first to respect unique (cycle_id, assigned_turn) and PK (cycle_id, turn_number)
  update public.ajo_room_members
  set assigned_turn = null
  where cycle_id = v_offer.cycle_id and user_id in (v_offer.proposer_user_id, v_offer.target_user_id);

  update public.ajo_room_members
  set assigned_turn = v_offer.target_round
  where cycle_id = v_offer.cycle_id and user_id = v_offer.proposer_user_id;

  update public.ajo_room_members
  set assigned_turn = v_offer.proposer_round
  where cycle_id = v_offer.cycle_id and user_id = v_offer.target_user_id;

  delete from public.ajo_payout_rotations
  where cycle_id = v_offer.cycle_id and turn_number in (v_offer.proposer_round, v_offer.target_round);

  insert into public.ajo_payout_rotations (cycle_id, turn_number, user_id, committed_at) values
    (v_offer.cycle_id, v_offer.target_round, v_offer.proposer_user_id, p_now),
    (v_offer.cycle_id, v_offer.proposer_round, v_offer.target_user_id, p_now);

  update public.ajo_payout_schedules
  set recipient_user_id = v_offer.target_user_id,
      allocations = jsonb_build_array(jsonb_build_object('recipientUserId', v_offer.target_user_id, 'amountTrc', net_pool_trc, 'reason', 'TURN_SWAP'))
  where id = v_sched_a.id;

  update public.ajo_payout_schedules
  set recipient_user_id = v_offer.proposer_user_id,
      allocations = jsonb_build_array(jsonb_build_object('recipientUserId', v_offer.proposer_user_id, 'amountTrc', net_pool_trc, 'reason', 'TURN_SWAP'))
  where id = v_sched_b.id;

  update public.ajo_turn_swap_offers
  set status = 'ACCEPTED',
      agreed_by_user_ids = v_agreed,
      resolved_at = p_now
  where id = v_offer.id;

  return jsonb_build_object('ok', true, 'executed', true, 'offer_id', v_offer.id);
end;
$$;
revoke all on function public.trc_ajo_execute_swap(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_swap(uuid, uuid, timestamptz) to service_role;

-- Atomically collect multi-way swap consent and execute permutation only when unanimous.
create or replace function public.trc_ajo_execute_multiway_swap(
  p_swap_id uuid,
  p_actor_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_swap public.ajo_multiway_swaps%rowtype;
  v_cycle public.ajo_cycles%rowtype;
  v_accepted uuid[];
  v_req uuid;
  v_all_accepted boolean := true;
  v_leg jsonb;
  v_users uuid[] := '{}'::uuid[];
  v_rounds integer[] := '{}'::integer[];
  v_uid uuid;
  v_to_round integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_swap from public.ajo_multiway_swaps where id = p_swap_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'MULTIWAY_NOT_FOUND');
  end if;
  if v_swap.status = 'EXECUTED' then
    return jsonb_build_object('ok', true, 'replayed', true, 'executed', true);
  end if;
  if v_swap.status <> 'PENDING' then
    return jsonb_build_object('ok', false, 'code', 'MULTIWAY_NOT_PENDING');
  end if;
  if not (p_actor_user_id = any(v_swap.required_user_ids)) then
    return jsonb_build_object('ok', false, 'code', 'NOT_REQUIRED_PARTICIPANT');
  end if;

  select * into v_cycle from public.ajo_cycles where id = v_swap.cycle_id for update;
  if not found or v_cycle.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'code', 'CYCLE_NOT_ACTIVE');
  end if;

  v_accepted := case
    when p_actor_user_id = any(v_swap.accepted_user_ids) then v_swap.accepted_user_ids
    else array_append(v_swap.accepted_user_ids, p_actor_user_id)
  end;

  foreach v_req in array v_swap.required_user_ids loop
    if not (v_req = any(v_accepted)) then
      v_all_accepted := false;
    end if;
  end loop;

  if not v_all_accepted then
    update public.ajo_multiway_swaps set accepted_user_ids = v_accepted where id = v_swap.id;
    return jsonb_build_object('ok', true, 'executed', false, 'accepted_user_ids', v_accepted);
  end if;

  for v_leg in select * from jsonb_array_elements(v_swap.legs) loop
    v_users := array_append(v_users, (v_leg->>'userId')::uuid);
    v_rounds := array_append(v_rounds, (v_leg->>'toRound')::integer);
  end loop;

  if exists (
    select 1 from public.ajo_payout_schedules
    where cycle_id = v_swap.cycle_id and round_number = any(v_rounds) and status = 'RELEASED'
  ) then
    return jsonb_build_object('ok', false, 'code', 'ROUND_ALREADY_RELEASED');
  end if;

  update public.ajo_room_members set assigned_turn = null
  where cycle_id = v_swap.cycle_id and user_id = any(v_users);

  delete from public.ajo_payout_rotations
  where cycle_id = v_swap.cycle_id and turn_number = any(v_rounds);

  for v_leg in select * from jsonb_array_elements(v_swap.legs) loop
    v_uid := (v_leg->>'userId')::uuid;
    v_to_round := (v_leg->>'toRound')::integer;

    update public.ajo_room_members set assigned_turn = v_to_round
    where cycle_id = v_swap.cycle_id and user_id = v_uid;

    insert into public.ajo_payout_rotations (cycle_id, turn_number, user_id, committed_at)
    values (v_swap.cycle_id, v_to_round, v_uid, p_now);

    update public.ajo_payout_schedules
    set recipient_user_id = v_uid,
        allocations = jsonb_build_array(jsonb_build_object('recipientUserId', v_uid, 'amountTrc', net_pool_trc, 'reason', 'MULTIWAY_SWAP'))
    where cycle_id = v_swap.cycle_id and round_number = v_to_round;
  end loop;

  update public.ajo_multiway_swaps
  set accepted_user_ids = v_accepted, status = 'EXECUTED', executed_at = p_now
  where id = v_swap.id;

  return jsonb_build_object('ok', true, 'executed', true, 'swap_id', v_swap.id);
end;
$$;
revoke all on function public.trc_ajo_execute_multiway_swap(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_execute_multiway_swap(uuid, uuid, timestamptz) to service_role;

-- Atomically accept an Ajo Flex payout-sharing agreement under schedule row lock,
-- ensuring total allocated shares for any round never exceed 100% of net_pool_trc.
create or replace function public.trc_ajo_accept_flex(
  p_offer_id uuid,
  p_actor_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.ajo_payout_share_offers%rowtype;
  v_sched1 public.ajo_payout_schedules%rowtype;
  v_sched2 public.ajo_payout_schedules%rowtype;
  v_partner_amt numeric(24, 4);
  v_owner_amt numeric(24, 4);
  v_other_allocated numeric(24, 4);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_offer from public.ajo_payout_share_offers where id = p_offer_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'FLEX_NOT_FOUND');
  end if;
  if v_offer.status = 'ACCEPTED' then
    return jsonb_build_object('ok', true, 'replayed', true);
  end if;
  if v_offer.status not in ('PENDING', 'COUNTERED') then
    return jsonb_build_object('ok', false, 'code', 'FLEX_NOT_ACTIVE');
  end if;
  if p_actor_user_id <> v_offer.partner_user_id then
    return jsonb_build_object('ok', false, 'code', 'PARTNER_APPROVAL_REQUIRED');
  end if;

  select * into v_sched1 from public.ajo_payout_schedules
  where cycle_id = v_offer.cycle_id and round_number = v_offer.proposer_round for update;
  if not found or v_sched1.status = 'RELEASED' then
    return jsonb_build_object('ok', false, 'code', 'ROUND_ALREADY_RELEASED');
  end if;

  select coalesce(sum((a->>'amountTrc')::numeric), 0) into v_other_allocated
  from jsonb_array_elements(v_sched1.allocations) as a
  where (a->>'recipientUserId')::uuid <> v_sched1.recipient_user_id;

  v_partner_amt := round(v_sched1.net_pool_trc * (v_offer.proposer_round_share_pct / 100.0), 4);
  if v_other_allocated + v_partner_amt >= v_sched1.net_pool_trc then
    return jsonb_build_object('ok', false, 'code', 'FLEX_EXCEEDS_NET_POOL');
  end if;

  v_owner_amt := v_sched1.net_pool_trc - v_other_allocated - v_partner_amt;

  update public.ajo_payout_schedules
  set allocations = (
    select jsonb_agg(item)
    from (
      select item from jsonb_array_elements(v_sched1.allocations) as item
      where (item->>'recipientUserId')::uuid <> v_sched1.recipient_user_id
      union all
      select jsonb_build_object('recipientUserId', v_sched1.recipient_user_id, 'amountTrc', v_owner_amt, 'reason', 'PRIMARY_TURN')
      union all
      select jsonb_build_object('recipientUserId', v_offer.partner_user_id, 'amountTrc', v_partner_amt, 'reason', 'AJO_FLEX_SHARE')
    ) rows
  )
  where id = v_sched1.id;

  if v_offer.mode = 'RECIPROCAL_SWAP_SPLIT' and v_offer.partner_round is not null and v_offer.partner_round_share_pct is not null then
    select * into v_sched2 from public.ajo_payout_schedules
    where cycle_id = v_offer.cycle_id and round_number = v_offer.partner_round for update;
    if not found or v_sched2.status = 'RELEASED' then
      raise exception 'partner round % already released', v_offer.partner_round;
    end if;

    select coalesce(sum((a->>'amountTrc')::numeric), 0) into v_other_allocated
    from jsonb_array_elements(v_sched2.allocations) as a
    where (a->>'recipientUserId')::uuid <> v_sched2.recipient_user_id;

    v_partner_amt := round(v_sched2.net_pool_trc * (v_offer.partner_round_share_pct / 100.0), 4);
    if v_other_allocated + v_partner_amt >= v_sched2.net_pool_trc then
      raise exception 'partner round % allocation exceeds net pool', v_offer.partner_round;
    end if;
    v_owner_amt := v_sched2.net_pool_trc - v_other_allocated - v_partner_amt;

    update public.ajo_payout_schedules
    set allocations = (
      select jsonb_agg(item)
      from (
        select item from jsonb_array_elements(v_sched2.allocations) as item
        where (item->>'recipientUserId')::uuid <> v_sched2.recipient_user_id
        union all
        select jsonb_build_object('recipientUserId', v_sched2.recipient_user_id, 'amountTrc', v_owner_amt, 'reason', 'PRIMARY_TURN')
        union all
        select jsonb_build_object('recipientUserId', v_offer.proposer_user_id, 'amountTrc', v_partner_amt, 'reason', 'AJO_FLEX_SHARE')
      ) rows
    )
    where id = v_sched2.id;
  end if;

  update public.ajo_payout_share_offers
  set status = 'ACCEPTED', accepted_at = p_now
  where id = v_offer.id;

  return jsonb_build_object('ok', true, 'accepted', true, 'offer_id', v_offer.id);
end;
$$;
revoke all on function public.trc_ajo_accept_flex(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_accept_flex(uuid, uuid, timestamptz) to service_role;

-- Volunteer deferral turnaround swap (volunteer chooses to swap earlier/later turn voluntarily).
create or replace function public.trc_ajo_accept_deferral(
  p_deferral_id uuid,
  p_volunteer_user_id uuid,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_def public.ajo_deferral_requests%rowtype;
  v_vol public.ajo_room_members%rowtype;
  v_req public.ajo_room_members%rowtype;
  v_vol_round integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_def from public.ajo_deferral_requests where id = p_deferral_id for update;
  if not found or v_def.status <> 'OPEN_FOR_VOLUNTEERS' then
    return jsonb_build_object('ok', false, 'code', 'DEFERRAL_NOT_OPEN');
  end if;
  if p_volunteer_user_id = v_def.requester_user_id then
    return jsonb_build_object('ok', false, 'code', 'CANNOT_VOLUNTEER_OWN');
  end if;

  select * into v_req from public.ajo_room_members
  where cycle_id = v_def.cycle_id and user_id = v_def.requester_user_id and status = 'ACTIVE' for update;
  select * into v_vol from public.ajo_room_members
  where cycle_id = v_def.cycle_id and user_id = p_volunteer_user_id and status = 'ACTIVE' for update;

  if not found or v_vol.assigned_turn is null or v_vol.payout_received then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_NOT_ELIGIBLE');
  end if;
  v_vol_round := v_vol.assigned_turn;
  if v_vol_round <= v_def.current_round then
    return jsonb_build_object('ok', false, 'code', 'VOLUNTEER_TURN_NOT_LATER');
  end if;

  update public.ajo_room_members set assigned_turn = null
  where cycle_id = v_def.cycle_id and user_id in (v_def.requester_user_id, p_volunteer_user_id);

  update public.ajo_room_members set assigned_turn = v_vol_round
  where cycle_id = v_def.cycle_id and user_id = v_def.requester_user_id;

  update public.ajo_room_members set assigned_turn = v_def.current_round
  where cycle_id = v_def.cycle_id and user_id = p_volunteer_user_id;

  delete from public.ajo_payout_rotations
  where cycle_id = v_def.cycle_id and turn_number in (v_def.current_round, v_vol_round);

  insert into public.ajo_payout_rotations (cycle_id, turn_number, user_id, committed_at) values
    (v_def.cycle_id, v_def.current_round, p_volunteer_user_id, p_now),
    (v_def.cycle_id, v_vol_round, v_def.requester_user_id, p_now);

  update public.ajo_payout_schedules
  set recipient_user_id = p_volunteer_user_id,
      allocations = jsonb_build_array(jsonb_build_object('recipientUserId', p_volunteer_user_id, 'amountTrc', net_pool_trc, 'reason', 'DEFERRAL_VOLUNTEER'))
  where cycle_id = v_def.cycle_id and round_number = v_def.current_round and status <> 'RELEASED';

  update public.ajo_payout_schedules
  set recipient_user_id = v_def.requester_user_id,
      allocations = jsonb_build_array(jsonb_build_object('recipientUserId', v_def.requester_user_id, 'amountTrc', net_pool_trc, 'reason', 'DEFERRED_TURN'))
  where cycle_id = v_def.cycle_id and round_number = v_vol_round and status <> 'RELEASED';

  update public.ajo_deferral_requests
  set status = 'VOLUNTEER_ACCEPTED',
      volunteer_user_id = p_volunteer_user_id,
      volunteer_round = v_vol_round,
      resolved_at = p_now
  where id = v_def.id;

  return jsonb_build_object('ok', true, 'volunteer_round', v_vol_round, 'current_round', v_def.current_round);
end;
$$;
revoke all on function public.trc_ajo_accept_deferral(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_accept_deferral(uuid, uuid, timestamptz) to service_role;

-- Atomically launch the next recruiting cycle for a room preserving permanent identity & history.
create or replace function public.trc_ajo_launch_renewal(
  p_room_id uuid,
  p_from_cycle_number integer,
  p_now timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.ajo_rooms%rowtype;
  v_ren public.ajo_renewals%rowtype;
  v_new_cycle_id uuid := gen_random_uuid();
  v_secret text := encode(extensions.gen_random_bytes(32), 'hex');
  v_now timestamptz := date_trunc('milliseconds', p_now);
  v_precommit text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_room from public.ajo_rooms where id = p_room_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'ROOM_NOT_FOUND');
  end if;

  select * into v_ren from public.ajo_renewals
  where room_id = p_room_id and from_cycle_number = p_from_cycle_number for update;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'RENEWAL_NOT_FOUND');
  end if;
  if v_ren.status = 'LAUNCHED' and v_ren.new_cycle_id is not null then
    return jsonb_build_object('ok', true, 'replayed', true, 'new_cycle_id', v_ren.new_cycle_id);
  end if;
  if coalesce(array_length(v_ren.returning_user_ids, 1), 0) < 1 then
    return jsonb_build_object('ok', false, 'code', 'NO_RETURNING_MEMBERS');
  end if;

  v_precommit := encode(
    extensions.digest(
      v_new_cycle_id::text || '|' || v_secret || '|' || to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'sha256'
    ),
    'hex'
  );

  insert into public.ajo_cycles (
    id, room_id, cycle_number, status, target_member_count, contribution_amount_trc,
    frequency, service_fee_rate, current_round, precommitment_hash, precommitment_created_at,
    allocation_algorithm, created_at
  ) values (
    v_new_cycle_id, p_room_id, v_ren.to_cycle_number, 'RECRUITING', v_ren.proposed_member_count,
    v_ren.proposed_contribution_trc, v_ren.proposed_frequency, 0.0300, 1, v_precommit, v_now,
    'trc-ajo-unbiased-fy-sha256-v2', v_now
  );

  insert into public.ajo_cycle_precommit_secrets (cycle_id, secret_hex, created_at)
  values (v_new_cycle_id, v_secret, v_now);

  update public.ajo_rooms
  set current_cycle_number = v_ren.to_cycle_number,
      contribution_amount_trc = v_ren.proposed_contribution_trc,
      frequency = v_ren.proposed_frequency,
      member_count = v_ren.proposed_member_count,
      status = 'OPEN_RECRUITING',
      updated_at = v_now
  where id = p_room_id;

  update public.ajo_renewals
  set new_cycle_id = v_new_cycle_id,
      status = 'LAUNCHED',
      launched_at = v_now
  where room_id = p_room_id and from_cycle_number = p_from_cycle_number;

  return jsonb_build_object(
    'ok', true,
    'new_cycle_id', v_new_cycle_id,
    'cycle_number', v_ren.to_cycle_number,
    'precommitment_hash', v_precommit,
    'returning_user_ids', to_jsonb(v_ren.returning_user_ids)
  );
end;
$$;
revoke all on function public.trc_ajo_launch_renewal(uuid, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.trc_ajo_launch_renewal(uuid, integer, timestamptz) to service_role;

-- Safe public trust badge projection for profiles & Connections (no financial/identity data).
create or replace function public.trc_ajo_public_trust_summaries(p_user_ids uuid[])
returns table (
  user_id uuid,
  completed_clean_cycles integer,
  ajo_stars integer,
  trust_score integer,
  active_red_defaults integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.user_id,
    t.completed_clean_cycles,
    t.ajo_stars,
    t.trust_score,
    t.active_red_defaults
  from public.ajo_trust_metrics t
  where t.user_id = any(p_user_ids);
$$;
revoke all on function public.trc_ajo_public_trust_summaries(uuid[]) from public, anon, authenticated;
grant execute on function public.trc_ajo_public_trust_summaries(uuid[]) to service_role;

-- 9. Strict RLS, Role Grants & Realtime Publication ---------------------------
do $$
declare
  t text;
begin
  -- Private/server-only tables: zero client table access.
  foreach t in array array[
    'trc_ajo_settings',
    'trc_ajo_settings_audit',
    'ajo_rooms',
    'ajo_cycles',
    'ajo_cycle_precommit_secrets',
    'ajo_room_members',
    'ajo_payout_schedules',
    'ajo_payout_rotations',
    'ajo_turn_swap_offers',
    'ajo_multiway_swaps',
    'ajo_payout_share_offers',
    'ajo_deferral_requests',
    'ajo_rescue_seat_listings',
    'ajo_trust_metrics',
    'ajo_renewals',
    'ajo_ledger_entries',
    'ajo_ops_audit_logs',
    'trc_ajo_ledger_refs',
    'trc_ajo_worker_runs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_deny_clients', t);
    execute format('create policy %I on public.%I for all to authenticated using (false) with check (false)', t || '_deny_clients', t);
  end loop;
end $$;

-- Own-row authenticated read-only tables (still written strictly by service_role).
do $$
declare
  t text;
begin
  foreach t in array array[
    'ajo_seat_reservations',
    'ajo_contribution_obligations',
    'ajo_restrictions',
    'ajo_appeals',
    'ajo_verification_references',
    'ajo_notifications',
    'ajo_notification_preferences'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_select_own', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t || '_select_own', t);
  end loop;
end $$;

-- Cycle-isolated private room chat (Realtime subscription protected at WAL/RLS boundary).
alter table public.ajo_room_messages enable row level security;
revoke all on public.ajo_room_messages from public, anon, authenticated;
grant select on public.ajo_room_messages to authenticated;
grant all on public.ajo_room_messages to service_role;

drop policy if exists ajo_room_messages_cycle_member_read on public.ajo_room_messages;
create policy ajo_room_messages_cycle_member_read
  on public.ajo_room_messages
  for select
  to authenticated
  using (private.ajo_is_cycle_member(cycle_id, (select auth.uid())));

-- Publish only cycle-isolated messages to supabase_realtime (never private financial rows).
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ajo_room_messages'
  ) then
    alter publication supabase_realtime add table public.ajo_room_messages;
  end if;
exception
  when undefined_object then
    null;
end $$;
