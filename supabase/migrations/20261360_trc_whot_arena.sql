-- =============================================================================
-- 20261360: TRC WHOT ARENA
--   1. settings (+ audit), Whot-scoped suspensions, paid-play eligibility
--   2. rooms (casual / competition), seats, waiting list, tournaments
--   3. authoritative matches (secret state), seats (token hashes), event log, atomic commit RPC
--   4. entries (one per paid/free admission), ledger references, escrow-scoped posting wrapper
--   5. matchmaking queue (exact-stake buckets) + atomic claim RPC
--   6. verified results -> history + statistics (idempotent RPC), leaderboard RPC
--   7. preferences, saved rulesets, social events, disputes
--
-- Reuses: profiles, trc_coin_accounts / trc_coin_post_transaction (idempotent ledger), private.is_staff(),
-- trc_simple_gift_catalog + trc_send_simple_gift (gifts are NOT re-implemented here).
-- All writes go through the service-role server path. Browsers never read the secret match state, the shuffle
-- entropy or seat-token hashes: those columns are not granted to any client role.
--
-- The 10% platform commission is deliberately NOT a setting. It is a constant in the application
-- (MANDATORY_HOUSE_COMMISSION_BPS) and trc_whot_post only accepts commission postings to the platform fee account.
--
-- ROLLBACK (manual, in this order):
--   drop function if exists public.trc_whot_post(jsonb), public.trc_whot_commit_match(uuid, integer, jsonb, text, jsonb, jsonb),
--     public.trc_whot_claim_queue(text, integer, uuid), public.trc_whot_take_room_seat(uuid, uuid, uuid),
--     public.trc_whot_take_tournament_slot(uuid, uuid, uuid), public.trc_whot_record_result(uuid, jsonb),
--     public.trc_whot_leaderboard(text, text, integer);
--   drop table if exists public.trc_whot_disputes, public.trc_whot_social_events, public.trc_whot_saved_rulesets,
--     public.trc_whot_preferences, public.trc_whot_player_stats, public.trc_whot_match_history,
--     public.trc_whot_queue_tickets, public.trc_whot_ledger_refs, public.trc_whot_entries,
--     public.trc_whot_match_events, public.trc_whot_match_players, public.trc_whot_spectators, public.trc_whot_matches,
--     public.trc_whot_tournament_tables, public.trc_whot_tournament_entries, public.trc_whot_tournaments,
--     public.trc_whot_room_waitlist, public.trc_whot_room_seats, public.trc_whot_rooms,
--     public.trc_whot_paid_eligibility, public.trc_whot_suspensions, public.trc_whot_settings_audit, public.trc_whot_settings;
--   -- The ledger account platform:trc_coin:whot_escrow is intentionally kept (ledger rows are immutable); it must hold 0.
-- =============================================================================

-- 1. Settings ------------------------------------------------------------------
create table if not exists public.trc_whot_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  -- Paid (stake) play is a second, explicit gate on top of the TRC_WHOT_REAL_VALUE environment flag.
  paid_enabled boolean not null default false,
  stake_tiers integer[] not null default '{100,500,1000,2000,5000,10000}',
  min_stake_trc integer not null default 50 check (min_stake_trc > 0),
  max_stake_trc integer not null default 100000 check (max_stake_trc >= min_stake_trc),
  turn_timer_seconds integer not null default 30 check (turn_timer_seconds between 10 and 300),
  reconnect_grace_seconds integer not null default 90 check (reconnect_grace_seconds between 10 and 900),
  max_missed_turns smallint not null default 3 check (max_missed_turns between 1 and 10),
  queue_ttl_seconds integer not null default 120 check (queue_ttl_seconds between 15 and 1800),
  room_ttl_minutes integer not null default 180 check (room_ttl_minutes between 10 and 1440),
  max_active_rooms_per_host smallint not null default 3 check (max_active_rooms_per_host between 1 and 20),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.trc_whot_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_whot_settings_audit (
  id bigserial primary key,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  before_state jsonb not null,
  after_state jsonb not null
);

create or replace function public.trc_whot_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_whot_settings_audit (changed_by, before_state, after_state)
  values (new.updated_by, to_jsonb(old), to_jsonb(new));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trc_whot_settings_audit_trg on public.trc_whot_settings;
create trigger trc_whot_settings_audit_trg
  before update on public.trc_whot_settings
  for each row execute function public.trc_whot_settings_audit_fn();

create table if not exists public.trc_whot_suspensions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text not null,
  suspended_by uuid references public.profiles(id) on delete set null,
  suspended_at timestamptz not null default now(),
  until_at timestamptz
);

-- Paid play needs an explicit, staff-recorded eligibility (age + jurisdiction). Absent row = not eligible.
create table if not exists public.trc_whot_paid_eligibility (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  age_verified_at timestamptz,
  jurisdiction_ok boolean not null default false,
  notes text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 2. Rooms, seats, waiting list --------------------------------------------------
create table if not exists public.trc_whot_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6,8}$'),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('casual', 'competition')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 400),
  status text not null default 'open'
    check (status in ('open', 'registration_closed', 'live', 'completed', 'cancelled')),
  ruleset_id text not null,
  ruleset_version text not null,
  ruleset jsonb not null,
  ranked boolean not null default false,
  max_players smallint not null check (max_players between 2 and 6),
  min_players smallint not null default 2 check (min_players between 2 and 6),
  stake_trc numeric(24, 4) not null default 0 check (stake_trc >= 0),
  prize_formula jsonb not null default '{}'::jsonb,
  spectators_allowed boolean not null default true,
  waitlist_allowed boolean not null default true,
  card_theme text not null default 'classic_nigerian',
  table_theme text not null default 'obsidian_gold',
  passcode_hash text,
  starts_at timestamptz,
  reg_opens_at timestamptz,
  reg_closes_at timestamptz,
  match_id uuid,
  games_played integer not null default 0,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  check (min_players <= max_players),
  check (reg_closes_at is null or reg_opens_at is null or reg_closes_at > reg_opens_at),
  check (kind = 'casual' or starts_at is not null)
);
create index if not exists idx_trc_whot_rooms_host on public.trc_whot_rooms (host_user_id, created_at desc);
create index if not exists idx_trc_whot_rooms_dir on public.trc_whot_rooms (status, visibility, starts_at);

create table if not exists public.trc_whot_room_seats (
  room_id uuid not null references public.trc_whot_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 0 and 5),
  entry_id uuid,
  ready boolean not null default false,
  display_name text not null,
  avatar_id text not null default 'modern_male_young',
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id)
);
create unique index if not exists uq_trc_whot_room_active_seat on public.trc_whot_room_seats (room_id, seat) where left_at is null;
create index if not exists idx_trc_whot_room_seats_user on public.trc_whot_room_seats (user_id) where left_at is null;

create table if not exists public.trc_whot_room_waitlist (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.trc_whot_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  target text not null default 'next_game' check (target in ('next_game', 'next_round')),
  status text not null default 'queued'
    check (status in ('queued', 'admitted', 'cancelled', 'declined', 'rejected', 'expired')),
  terms_accepted_at timestamptz,
  display_name text not null,
  avatar_id text not null default 'modern_male_young',
  seq bigserial,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists uq_trc_whot_waitlist_active on public.trc_whot_room_waitlist (room_id, user_id) where status = 'queued';
create index if not exists idx_trc_whot_waitlist_room on public.trc_whot_room_waitlist (room_id, seq) where status = 'queued';

-- 2b. Tournaments ------------------------------------------------------------------
create table if not exists public.trc_whot_tournaments (
  id uuid primary key default gen_random_uuid(),
  organiser_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 400),
  status text not null default 'registration' check (status in ('registration', 'live', 'completed', 'cancelled')),
  ruleset_id text not null,
  ruleset_version text not null,
  ruleset jsonb not null,
  size smallint not null check (size between 4 and 32),
  min_players smallint not null default 4 check (min_players between 4 and 32),
  stake_trc numeric(24, 4) not null default 0 check (stake_trc >= 0),
  prize_formula jsonb not null default '{}'::jsonb,
  spectators_allowed boolean not null default true,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  code text not null unique check (code ~ '^[A-Z0-9]{6,8}$'),
  seed bigint not null default 0,
  state jsonb not null default '{}'::jsonb,
  current_round smallint not null default 0,
  champion_user_id uuid references public.profiles(id) on delete set null,
  starts_at timestamptz not null,
  reg_closes_at timestamptz,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  launched_at timestamptz,
  completed_at timestamptz,
  check (min_players <= size)
);
create index if not exists idx_trc_whot_tournaments_status on public.trc_whot_tournaments (status, starts_at);

create table if not exists public.trc_whot_tournament_entries (
  tournament_id uuid not null references public.trc_whot_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  slot smallint not null check (slot between 1 and 32),
  entry_id uuid,
  status text not null default 'registered'
    check (status in ('registered', 'active', 'eliminated', 'champion', 'withdrawn', 'no_show')),
  display_name text not null,
  avatar_id text not null default 'modern_male_young',
  eliminated_round smallint,
  registered_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
create unique index if not exists uq_trc_whot_tournament_slot on public.trc_whot_tournament_entries (tournament_id, slot);
create index if not exists idx_trc_whot_tournament_entries_user on public.trc_whot_tournament_entries (user_id);

create table if not exists public.trc_whot_tournament_tables (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_whot_tournaments(id) on delete cascade,
  round_number smallint not null check (round_number >= 1),
  table_number smallint not null check (table_number >= 1),
  table_key text not null,
  label text not null,
  player_ids uuid[] not null default '{}',
  qualifying_slots smallint not null default 1,
  match_id uuid,
  status text not null default 'pending' check (status in ('pending', 'live', 'completed')),
  standings jsonb,
  created_at timestamptz not null default now(),
  unique (tournament_id, round_number, table_number),
  check (cardinality(player_ids) between 2 and 6)
);

-- 3. Matches -------------------------------------------------------------------
create table if not exists public.trc_whot_matches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('quick', 'room', 'competition', 'tournament')),
  ranked boolean not null default false,
  title text not null default 'TRC Whot Arena',
  ruleset_id text not null,
  ruleset_version text not null,
  ruleset jsonb not null,
  player_count smallint not null check (player_count between 2 and 6),
  stake_trc numeric(24, 4) not null default 0 check (stake_trc >= 0),
  status text not null default 'waiting'
    check (status in ('waiting', 'live', 'completed', 'cancelled', 'abandoned')),
  -- Full authoritative state: every hand, market order and the shuffle entropy. SERVER ONLY.
  state jsonb not null,
  state_version integer not null default 0,
  event_seq integer not null default 0,
  room_id uuid references public.trc_whot_rooms(id) on delete set null,
  tournament_id uuid references public.trc_whot_tournaments(id) on delete set null,
  tournament_table_id uuid,
  card_theme text not null default 'classic_nigerian',
  table_theme text not null default 'obsidian_gold',
  spectators_allowed boolean not null default true,
  prize jsonb,
  winner_user_id uuid references public.profiles(id) on delete set null,
  result jsonb,
  settlement_status text not null default 'none'
    check (settlement_status in ('none', 'pending', 'settled', 'refunded', 'failed')),
  turn_deadline_at timestamptz,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists idx_trc_whot_matches_status on public.trc_whot_matches (status, updated_at desc);
create index if not exists idx_trc_whot_matches_room on public.trc_whot_matches (room_id) where room_id is not null;
create index if not exists idx_trc_whot_matches_tournament on public.trc_whot_matches (tournament_id) where tournament_id is not null;
create index if not exists idx_trc_whot_matches_deadline on public.trc_whot_matches (turn_deadline_at) where status = 'live';
create index if not exists idx_trc_whot_matches_settlement on public.trc_whot_matches (settlement_status) where settlement_status in ('pending', 'failed');

alter table public.trc_whot_rooms
  add constraint trc_whot_rooms_match_fk foreign key (match_id) references public.trc_whot_matches(id) on delete set null;
alter table public.trc_whot_tournament_tables
  add constraint trc_whot_tournament_tables_match_fk foreign key (match_id) references public.trc_whot_matches(id) on delete set null;

create table if not exists public.trc_whot_match_players (
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  seat smallint not null check (seat between 0 and 5),
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  avatar_id text not null default 'modern_male_young',
  entry_id uuid,
  -- Only a SHA-256 hash of the server-issued seat token is stored.
  session_token_hash text,
  session_expires_at timestamptz,
  connected boolean not null default false,
  last_seen_at timestamptz,
  forfeited boolean not null default false,
  missed_turns smallint not null default 0,
  final_position smallint,
  primary key (match_id, seat),
  unique (match_id, user_id)
);
create index if not exists idx_trc_whot_match_players_user on public.trc_whot_match_players (user_id);

create table if not exists public.trc_whot_match_events (
  id bigserial primary key,
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  seq integer not null,
  type text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  client_action_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);
-- A replayed client action id can never be applied twice.
create unique index if not exists uq_trc_whot_events_client_action
  on public.trc_whot_match_events (match_id, client_action_id) where client_action_id is not null;

create table if not exists public.trc_whot_spectators (
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

-- Atomic compare-and-set commit: state + status + event rows in ONE transaction.
-- Returns {ok:true,version:n} or {ok:false,reason:'version_conflict'|'duplicate_action'|'not_found'|'terminal'}.
create or replace function public.trc_whot_commit_match(
  p_match_id uuid,
  p_expected_version integer,
  p_new_state jsonb,
  p_status text,
  p_events jsonb,
  p_patch jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_whot_matches%rowtype;
  v_ev jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if p_status not in ('waiting', 'live', 'completed', 'cancelled', 'abandoned') then
    raise exception 'invalid status';
  end if;

  select * into v_row from public.trc_whot_matches where id = p_match_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_row.state_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict', 'version', v_row.state_version);
  end if;
  if v_row.status in ('completed', 'cancelled', 'abandoned') and p_status <> v_row.status then
    return jsonb_build_object('ok', false, 'reason', 'terminal');
  end if;

  begin
    for v_ev in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
      insert into public.trc_whot_match_events (match_id, seq, type, actor_user_id, client_action_id, payload)
      values (
        p_match_id, (v_ev->>'seq')::integer, v_ev->>'type',
        nullif(v_ev->>'actor_user_id', '')::uuid,
        nullif(v_ev->>'client_action_id', ''),
        coalesce(v_ev->'payload', '{}'::jsonb)
      );
    end loop;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_action');
  end;

  update public.trc_whot_matches
  set state = p_new_state,
      state_version = state_version + 1,
      status = p_status,
      event_seq = coalesce(nullif(p_patch->>'event_seq', '')::integer, event_seq),
      turn_deadline_at = nullif(p_patch->>'turn_deadline_at', '')::timestamptz,
      winner_user_id = coalesce(nullif(p_patch->>'winner_user_id', '')::uuid, winner_user_id),
      result = coalesce(p_patch->'result', result),
      prize = coalesce(p_patch->'prize', prize),
      settlement_status = coalesce(nullif(p_patch->>'settlement_status', ''), settlement_status),
      started_at = case when p_status = 'live' and started_at is null then now() else started_at end,
      completed_at = case when p_status in ('completed', 'cancelled', 'abandoned') and completed_at is null then now() else completed_at end,
      updated_at = now()
  where id = p_match_id;

  return jsonb_build_object('ok', true, 'version', p_expected_version + 1);
end;
$$;
revoke all on function public.trc_whot_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.trc_whot_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) to service_role;

-- 4. Entries + ledger references + escrow wrapper ------------------------------------
create table if not exists public.trc_whot_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_type text not null check (source_type in ('queue', 'room', 'tournament')),
  source_id uuid not null,
  stake_trc numeric(24, 4) not null default 0 check (stake_trc >= 0),
  status text not null default 'held'
    check (status in ('pending', 'held', 'free', 'in_match', 'settled', 'refunded', 'failed')),
  hold_key text unique,
  match_id uuid references public.trc_whot_matches(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One live entry per player per source: a double click or a replayed request can never admit (or charge) twice.
create unique index if not exists uq_trc_whot_entries_active
  on public.trc_whot_entries (source_type, source_id, user_id) where status in ('pending', 'held', 'free', 'in_match');
create index if not exists idx_trc_whot_entries_user on public.trc_whot_entries (user_id, created_at desc);
create index if not exists idx_trc_whot_entries_match on public.trc_whot_entries (match_id) where match_id is not null;

alter table public.trc_whot_room_seats
  add constraint trc_whot_room_seats_entry_fk foreign key (entry_id) references public.trc_whot_entries(id) on delete set null;
alter table public.trc_whot_match_players
  add constraint trc_whot_match_players_entry_fk foreign key (entry_id) references public.trc_whot_entries(id) on delete set null;
alter table public.trc_whot_tournament_entries
  add constraint trc_whot_tournament_entries_entry_fk foreign key (entry_id) references public.trc_whot_entries(id) on delete set null;

insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:whot_escrow', null, 'system', 'trc_coin', false,
  jsonb_build_object('role', 'escrow', 'game', 'whot')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code in ('platform:trc_coin:whot_escrow', 'platform:trc_coin:fee')
on conflict (account_id) do nothing;

create table if not exists public.trc_whot_ledger_refs (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('entry', 'match', 'tournament', 'room')),
  scope_id text not null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('entry_hold', 'entry_refund', 'prize_payout', 'commission')),
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'posted', 'failed')),
  txn_id uuid,
  meta jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trc_whot_ledger_refs_scope on public.trc_whot_ledger_refs (scope_type, scope_id);
create index if not exists idx_trc_whot_ledger_refs_user on public.trc_whot_ledger_refs (user_id, created_at desc);
create index if not exists idx_trc_whot_ledger_refs_pending on public.trc_whot_ledger_refs (status) where status = 'pending';

-- The only way the app posts Whot money. Allowed shapes:
--   whot_entry_hold    user wallet (-)  -> whot_escrow (+)
--   whot_entry_refund  whot_escrow (-)  -> user wallet (+)
--   whot_prize_payout  whot_escrow (-)  -> user wallet (+)
--   whot_commission    whot_escrow (-)  -> platform fee (+)       (the fixed 10% platform commission)
create or replace function public.trc_whot_post(p_payload jsonb)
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
  v_has_escrow boolean := false;
  v_has_user boolean := false;
  v_has_fee boolean := false;
  v_escrow_amount numeric(24, 4) := 0;
  v_user_amount numeric(24, 4) := 0;
  v_uid uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;
  if v_reason is null or v_reason not in ('whot_entry_hold', 'whot_entry_refund', 'whot_prize_payout', 'whot_commission') then
    raise exception 'reason not permitted for whot posting';
  end if;
  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') <> 2 then
    raise exception 'exactly two postings required';
  end if;

  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24, 4);
    if v_code is null then
      raise exception 'account_code required (account_id postings are not permitted)';
    end if;
    if v_code = 'platform:trc_coin:whot_escrow' then
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    elsif v_code = 'platform:trc_coin:fee' then
      v_has_fee := true;
      if v_amount <= 0 then raise exception 'platform fee account may only be credited'; end if;
      if v_reason <> 'whot_commission' then raise exception 'platform fee only permitted for commission'; end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for whot posting', v_code;
    end if;
  end loop;

  if v_reason = 'whot_entry_hold' and not (v_has_escrow and v_has_user and v_user_amount < 0 and v_escrow_amount > 0) then
    raise exception 'entry hold must debit one user wallet and credit escrow';
  elsif v_reason in ('whot_entry_refund', 'whot_prize_payout') and not (v_has_escrow and v_has_user and v_user_amount > 0 and v_escrow_amount < 0) then
    raise exception '% must debit escrow and credit one user wallet', v_reason;
  elsif v_reason = 'whot_commission' and not (v_has_escrow and v_has_fee and not v_has_user and v_escrow_amount < 0) then
    raise exception 'commission must debit escrow and credit the platform fee account only';
  end if;
  if v_escrow_amount + v_user_amount + (case when v_has_fee then -v_escrow_amount else 0 end) <> 0 then
    raise exception 'postings must balance';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$function$;
revoke all on function public.trc_whot_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_whot_post(jsonb) to service_role;

-- 5. Matchmaking queue -------------------------------------------------------------
create table if not exists public.trc_whot_queue_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Exact bucket: ruleset id + version + player count + stake. Different stakes/rulesets/sizes never share a bucket.
  bucket_key text not null,
  ruleset_id text not null,
  ruleset_version text not null,
  player_count smallint not null check (player_count between 2 and 6),
  stake_trc numeric(24, 4) not null default 0 check (stake_trc >= 0),
  entry_id uuid references public.trc_whot_entries(id) on delete set null,
  status text not null default 'queued' check (status in ('queued', 'matched', 'cancelled', 'expired')),
  -- Informational only (no FK): the claim happens BEFORE the match row is created, so a crash between the two
  -- steps leaves a 'matched' ticket whose id the sweeper can recover from.
  match_id uuid,
  display_name text not null,
  avatar_id text not null default 'modern_male_young',
  enqueued_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
-- A player can have at most one active ticket: no duplicated player assignment.
create unique index if not exists uq_trc_whot_queue_active_user on public.trc_whot_queue_tickets (user_id) where status = 'queued';
create index if not exists idx_trc_whot_queue_bucket on public.trc_whot_queue_tickets (bucket_key, enqueued_at) where status = 'queued';

-- Claims exactly p_count queued tickets of ONE bucket for a pre-created match id (skip locked => no two
-- matchers can take the same ticket). Returns [{ticket_id,user_id,entry_id,display_name,avatar_id}] or [].
create or replace function public.trc_whot_claim_queue(
  p_bucket text,
  p_count integer,
  p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_ids uuid[];
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select jsonb_agg(to_jsonb(t) order by t.enqueued_at), array_agg(t.ticket_id order by t.enqueued_at)
  into v_rows, v_ids
  from (
    select id as ticket_id, user_id, entry_id, display_name, avatar_id, enqueued_at
    from public.trc_whot_queue_tickets
    where status = 'queued' and expires_at > now() and bucket_key = p_bucket
    order by enqueued_at
    limit p_count
    for update skip locked
  ) t;
  if v_ids is null or array_length(v_ids, 1) < p_count then
    return '[]'::jsonb;
  end if;
  update public.trc_whot_queue_tickets set status = 'matched', match_id = p_match_id where id = any (v_ids);
  return v_rows;
end;
$$;
revoke all on function public.trc_whot_claim_queue(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.trc_whot_claim_queue(text, integer, uuid) to service_role;

-- Atomic seat / slot claims (capacity can never be exceeded by concurrent requests).
create or replace function public.trc_whot_take_room_seat(p_room uuid, p_user uuid, p_entry uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.trc_whot_rooms%rowtype;
  v_seat smallint;
  v_name text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_room from public.trc_whot_rooms where id = p_room for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_room.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  if v_room.reg_opens_at is not null and v_room.reg_opens_at > now() then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;
  if v_room.reg_closes_at is not null and v_room.reg_closes_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if exists (select 1 from public.trc_whot_room_seats where room_id = p_room and user_id = p_user and left_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'already_seated');
  end if;
  select s into v_seat
  from generate_series(0, v_room.max_players - 1) s
  where not exists (select 1 from public.trc_whot_room_seats where room_id = p_room and seat = s and left_at is null)
  order by s limit 1;
  if v_seat is null then return jsonb_build_object('ok', false, 'reason', 'full'); end if;
  select coalesce(nullif(display_name, ''), username, 'Player') into v_name from public.profiles where id = p_user;
  -- A player who left earlier can come back: revive their row instead of violating the primary key.
  insert into public.trc_whot_room_seats as rs (room_id, user_id, seat, entry_id, ready, display_name)
  values (p_room, p_user, v_seat, p_entry, false, coalesce(v_name, 'Player'))
  on conflict (room_id, user_id) do update
    set seat = excluded.seat, entry_id = excluded.entry_id, ready = false, left_at = null, joined_at = now();
  update public.trc_whot_rooms set version = version + 1, updated_at = now() where id = p_room;
  return jsonb_build_object('ok', true, 'seat', v_seat);
end;
$$;
revoke all on function public.trc_whot_take_room_seat(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.trc_whot_take_room_seat(uuid, uuid, uuid) to service_role;

create or replace function public.trc_whot_take_tournament_slot(p_tournament uuid, p_user uuid, p_entry uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.trc_whot_tournaments%rowtype;
  v_slot smallint;
  v_name text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_t from public.trc_whot_tournaments where id = p_tournament for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_t.status <> 'registration' or (v_t.reg_closes_at is not null and v_t.reg_closes_at <= now()) then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if exists (select 1 from public.trc_whot_tournament_entries where tournament_id = p_tournament and user_id = p_user and status <> 'withdrawn') then
    return jsonb_build_object('ok', false, 'reason', 'already_registered');
  end if;
  select s into v_slot
  from generate_series(1, v_t.size) s
  where not exists (select 1 from public.trc_whot_tournament_entries where tournament_id = p_tournament and slot = s)
  order by s limit 1;
  if v_slot is null then return jsonb_build_object('ok', false, 'reason', 'full'); end if;
  select coalesce(nullif(display_name, ''), username, 'Player') into v_name from public.profiles where id = p_user;
  delete from public.trc_whot_tournament_entries where tournament_id = p_tournament and user_id = p_user and status = 'withdrawn';
  insert into public.trc_whot_tournament_entries (tournament_id, user_id, slot, entry_id, display_name)
  values (p_tournament, p_user, v_slot, p_entry, coalesce(v_name, 'Player'));
  update public.trc_whot_tournaments set version = version + 1 where id = p_tournament;
  return jsonb_build_object('ok', true, 'slot', v_slot);
end;
$$;
revoke all on function public.trc_whot_take_tournament_slot(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.trc_whot_take_tournament_slot(uuid, uuid, uuid) to service_role;

-- 6. Verified results, statistics, leaderboard ------------------------------------------
create table if not exists public.trc_whot_match_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  kind text not null,
  ranked boolean not null default false,
  mode text not null check (mode in ('free', 'paid')),
  stake_trc numeric(24, 4) not null default 0,
  player_count smallint not null,
  position smallint not null check (position >= 1),
  won boolean not null default false,
  forfeited boolean not null default false,
  score integer not null default 0,
  prize_trc numeric(24, 4) not null default 0,
  ruleset_id text not null,
  tournament_champion boolean not null default false,
  rank_points integer not null default 0,
  finished_at timestamptz not null default now(),
  unique (user_id, match_id)
);
create index if not exists idx_trc_whot_history_user on public.trc_whot_match_history (user_id, finished_at desc);
create index if not exists idx_trc_whot_history_period on public.trc_whot_match_history (finished_at desc);

create table if not exists public.trc_whot_player_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  games_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  forfeits integer not null default 0,
  ranked_played integer not null default 0,
  ranked_wins integer not null default 0,
  paid_played integer not null default 0,
  paid_wins integer not null default 0,
  tournaments_played integer not null default 0,
  tournaments_won integer not null default 0,
  rank_points integer not null default 0,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  last_played_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Records the verified result of ONE match for all participants, exactly once. The unique (user_id, match_id)
-- history row is the idempotency guard: a replay inserts nothing and therefore bumps nothing.
-- p_rows: [{user_id, position, won, forfeited, score, prize_trc, tournament_champion, tournament_played, rank_points}]
-- tournament_played is true once per player per tournament (their first-round table), so tournaments_played counts tournaments, not tables.
create or replace function public.trc_whot_record_result(p_match uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.trc_whot_matches%rowtype;
  v_r jsonb;
  v_inserted integer := 0;
  v_rc integer;
  v_uid uuid;
  v_won boolean;
  v_forfeit boolean;
  v_champ boolean;
  v_tplay boolean;
  v_pts integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_m from public.trc_whot_matches where id = p_match;
  if not found then raise exception 'match not found'; end if;
  if v_m.status <> 'completed' then raise exception 'only completed matches can be recorded'; end if;

  for v_r in select * from jsonb_array_elements(p_rows) loop
    v_uid := (v_r->>'user_id')::uuid;
    v_won := coalesce((v_r->>'won')::boolean, false);
    v_forfeit := coalesce((v_r->>'forfeited')::boolean, false);
    v_champ := coalesce((v_r->>'tournament_champion')::boolean, false);
    v_tplay := coalesce((v_r->>'tournament_played')::boolean, false);
    v_pts := coalesce((v_r->>'rank_points')::integer, 0);
    insert into public.trc_whot_match_history (
      user_id, match_id, kind, ranked, mode, stake_trc, player_count, position, won, forfeited, score,
      prize_trc, ruleset_id, tournament_champion, rank_points, finished_at
    ) values (
      v_uid, p_match, v_m.kind, v_m.ranked, case when v_m.stake_trc > 0 then 'paid' else 'free' end, v_m.stake_trc,
      v_m.player_count, (v_r->>'position')::smallint, v_won, v_forfeit, coalesce((v_r->>'score')::integer, 0),
      coalesce((v_r->>'prize_trc')::numeric, 0), v_m.ruleset_id, v_champ, v_pts, coalesce(v_m.completed_at, now())
    ) on conflict (user_id, match_id) do nothing;
    get diagnostics v_rc = row_count;
    if v_rc > 0 then
      v_inserted := v_inserted + 1;
      insert into public.trc_whot_player_stats as s (
        user_id, games_played, wins, losses, forfeits, ranked_played, ranked_wins, paid_played, paid_wins,
        tournaments_played, tournaments_won, rank_points, current_streak, best_streak, last_played_at
      ) values (
        v_uid, 1, case when v_won then 1 else 0 end, case when v_won then 0 else 1 end, case when v_forfeit then 1 else 0 end,
        case when v_m.ranked then 1 else 0 end, case when v_m.ranked and v_won then 1 else 0 end,
        case when v_m.stake_trc > 0 then 1 else 0 end, case when v_m.stake_trc > 0 and v_won then 1 else 0 end,
        case when v_tplay then 1 else 0 end, case when v_champ then 1 else 0 end,
        greatest(v_pts, 0), case when v_won then 1 else 0 end, case when v_won then 1 else 0 end, now()
      )
      on conflict (user_id) do update set
        games_played = s.games_played + 1,
        wins = s.wins + case when v_won then 1 else 0 end,
        losses = s.losses + case when v_won then 0 else 1 end,
        forfeits = s.forfeits + case when v_forfeit then 1 else 0 end,
        ranked_played = s.ranked_played + case when v_m.ranked then 1 else 0 end,
        ranked_wins = s.ranked_wins + case when v_m.ranked and v_won then 1 else 0 end,
        paid_played = s.paid_played + case when v_m.stake_trc > 0 then 1 else 0 end,
        paid_wins = s.paid_wins + case when v_m.stake_trc > 0 and v_won then 1 else 0 end,
        tournaments_played = s.tournaments_played + case when v_tplay then 1 else 0 end,
        tournaments_won = s.tournaments_won + case when v_champ then 1 else 0 end,
        rank_points = greatest(0, s.rank_points + v_pts),
        current_streak = case when v_won then s.current_streak + 1 else 0 end,
        best_streak = greatest(s.best_streak, case when v_won then s.current_streak + 1 else 0 end),
        last_played_at = now(),
        updated_at = now();
    end if;
  end loop;
  return v_inserted;
end;
$$;
revoke all on function public.trc_whot_record_result(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.trc_whot_record_result(uuid, jsonb) to service_role;

-- Leaderboard over VERIFIED results only (history rows exist only for completed, settled matches).
-- Categories: overall, most_wins, win_rate, games_played, competitive, tournament_champions.
-- Public output never includes coin amounts.
create or replace function public.trc_whot_leaderboard(p_category text, p_period text, p_limit integer default 50)
returns table (user_id uuid, display_name text, username text, rank_value numeric, games_played bigint, wins bigint, win_rate numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  v_since := case p_period
    when 'daily' then date_trunc('day', now())
    when 'weekly' then date_trunc('week', now())
    when 'monthly' then date_trunc('month', now())
    when 'all_time' then '-infinity'::timestamptz
    else null end;
  if v_since is null then raise exception 'invalid period'; end if;
  if p_category not in ('overall', 'most_wins', 'win_rate', 'games_played', 'competitive', 'tournament_champions') then
    raise exception 'invalid category';
  end if;
  return query
  with agg as (
    select h.user_id,
           count(*)::bigint as played,
           count(*) filter (where h.won)::bigint as won,
           coalesce(sum(h.rank_points), 0)::numeric as pts,
           count(*) filter (where h.won and (h.ranked or h.mode = 'paid' or h.kind = 'tournament'))::bigint as comp_wins,
           count(*) filter (where h.tournament_champion)::bigint as champs
    from public.trc_whot_match_history h
    where h.finished_at >= v_since
    group by h.user_id
  )
  select a.user_id,
         coalesce(nullif(p.display_name, ''), p.username, 'Player'),
         p.username,
         case p_category
           when 'overall' then a.pts
           when 'most_wins' then a.won::numeric
           when 'win_rate' then round(100.0 * a.won / nullif(a.played, 0), 2)
           when 'games_played' then a.played::numeric
           when 'competitive' then a.comp_wins::numeric
           else a.champs::numeric end,
         a.played, a.won,
         round(100.0 * a.won / nullif(a.played, 0), 2)
  from agg a
  join public.profiles p on p.id = a.user_id
  where (p_category <> 'win_rate' or a.played >= 5)
    and (p_category <> 'tournament_champions' or a.champs > 0)
    and (p_category <> 'competitive' or a.comp_wins > 0)
  order by 4 desc nulls last, a.won desc, a.played asc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;
revoke all on function public.trc_whot_leaderboard(text, text, integer) from public, anon, authenticated;
grant execute on function public.trc_whot_leaderboard(text, text, integer) to service_role;

-- 7. Preferences, saved rulesets, social events, disputes ---------------------------------
create table if not exists public.trc_whot_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) <= 32768),
  highest_ai_level smallint not null default 1 check (highest_ai_level between 1 and 20),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_whot_saved_rulesets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  ruleset jsonb not null check (pg_column_size(ruleset) <= 16384),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table if not exists public.trc_whot_social_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('player', 'spectator')),
  kind text not null check (kind in ('chat', 'emoji', 'sticker')),
  body text not null check (char_length(body) <= 300),
  target_user_id uuid references public.profiles(id) on delete set null,
  client_event_id text,
  created_at timestamptz not null default now()
);
create index if not exists idx_trc_whot_social_match on public.trc_whot_social_events (match_id, created_at desc);
create unique index if not exists uq_trc_whot_social_client on public.trc_whot_social_events (match_id, user_id, client_event_id) where client_event_id is not null;

create table if not exists public.trc_whot_disputes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_whot_matches(id) on delete cascade,
  raised_by uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewing', 'upheld', 'refunded', 'dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, raised_by)
);

-- RLS: the server (service role) writes everything; clients read only their own non-secret rows.
alter table public.trc_whot_settings enable row level security;
alter table public.trc_whot_settings_audit enable row level security;
alter table public.trc_whot_suspensions enable row level security;
alter table public.trc_whot_paid_eligibility enable row level security;
alter table public.trc_whot_rooms enable row level security;
alter table public.trc_whot_room_seats enable row level security;
alter table public.trc_whot_room_waitlist enable row level security;
alter table public.trc_whot_tournaments enable row level security;
alter table public.trc_whot_tournament_entries enable row level security;
alter table public.trc_whot_tournament_tables enable row level security;
alter table public.trc_whot_matches enable row level security;
alter table public.trc_whot_match_players enable row level security;
alter table public.trc_whot_match_events enable row level security;
alter table public.trc_whot_spectators enable row level security;
alter table public.trc_whot_entries enable row level security;
alter table public.trc_whot_ledger_refs enable row level security;
alter table public.trc_whot_queue_tickets enable row level security;
alter table public.trc_whot_match_history enable row level security;
alter table public.trc_whot_player_stats enable row level security;
alter table public.trc_whot_preferences enable row level security;
alter table public.trc_whot_saved_rulesets enable row level security;
alter table public.trc_whot_social_events enable row level security;
alter table public.trc_whot_disputes enable row level security;

revoke all on
  public.trc_whot_settings, public.trc_whot_settings_audit, public.trc_whot_suspensions, public.trc_whot_paid_eligibility,
  public.trc_whot_rooms, public.trc_whot_room_seats, public.trc_whot_room_waitlist, public.trc_whot_tournaments,
  public.trc_whot_tournament_entries, public.trc_whot_tournament_tables, public.trc_whot_matches,
  public.trc_whot_match_players, public.trc_whot_match_events, public.trc_whot_spectators, public.trc_whot_entries,
  public.trc_whot_ledger_refs, public.trc_whot_queue_tickets, public.trc_whot_match_history,
  public.trc_whot_player_stats, public.trc_whot_preferences, public.trc_whot_saved_rulesets,
  public.trc_whot_social_events, public.trc_whot_disputes
  from public, anon, authenticated;
grant all on
  public.trc_whot_settings, public.trc_whot_settings_audit, public.trc_whot_suspensions, public.trc_whot_paid_eligibility,
  public.trc_whot_rooms, public.trc_whot_room_seats, public.trc_whot_room_waitlist, public.trc_whot_tournaments,
  public.trc_whot_tournament_entries, public.trc_whot_tournament_tables, public.trc_whot_matches,
  public.trc_whot_match_players, public.trc_whot_match_events, public.trc_whot_spectators, public.trc_whot_entries,
  public.trc_whot_ledger_refs, public.trc_whot_queue_tickets, public.trc_whot_match_history,
  public.trc_whot_player_stats, public.trc_whot_preferences, public.trc_whot_saved_rulesets,
  public.trc_whot_social_events, public.trc_whot_disputes
  to service_role;
grant usage, select on sequence public.trc_whot_match_events_id_seq, public.trc_whot_settings_audit_id_seq,
  public.trc_whot_room_waitlist_seq_seq to service_role;

-- Column-limited client reads of OWN rows only. state, entropy, token hashes, raw ledger rows are never granted.
grant select (id, kind, ranked, title, ruleset_id, ruleset_version, player_count, stake_trc, status, state_version,
  room_id, tournament_id, spectators_allowed, winner_user_id, settlement_status, created_at, started_at, completed_at)
  on public.trc_whot_matches to authenticated;
grant select (match_id, seat, user_id, display_name, avatar_id, connected, forfeited, final_position)
  on public.trc_whot_match_players to authenticated;
grant select (id, source_type, source_id, stake_trc, status, match_id, created_at) on public.trc_whot_entries to authenticated;
grant select on public.trc_whot_match_history to authenticated;
grant select on public.trc_whot_player_stats to authenticated;
grant select on public.trc_whot_preferences to authenticated;
grant select on public.trc_whot_saved_rulesets to authenticated;

create or replace function private.whot_is_match_player(p_match uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_whot_match_players where match_id = p_match and user_id = p_user);
$$;
revoke all on function private.whot_is_match_player(uuid, uuid) from public, anon;
grant execute on function private.whot_is_match_player(uuid, uuid) to authenticated, service_role;

drop policy if exists trc_whot_matches_read on public.trc_whot_matches;
create policy trc_whot_matches_read on public.trc_whot_matches for select to authenticated
  using (private.whot_is_match_player(id, (select auth.uid())) or (select private.is_staff()));

drop policy if exists trc_whot_match_players_read on public.trc_whot_match_players;
create policy trc_whot_match_players_read on public.trc_whot_match_players for select to authenticated
  using (private.whot_is_match_player(match_id, (select auth.uid())) or (select private.is_staff()));

drop policy if exists trc_whot_entries_read on public.trc_whot_entries;
create policy trc_whot_entries_read on public.trc_whot_entries for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_whot_history_read on public.trc_whot_match_history;
create policy trc_whot_history_read on public.trc_whot_match_history for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_whot_stats_read on public.trc_whot_player_stats;
create policy trc_whot_stats_read on public.trc_whot_player_stats for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_whot_prefs_read on public.trc_whot_preferences;
create policy trc_whot_prefs_read on public.trc_whot_preferences for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists trc_whot_saved_rulesets_read on public.trc_whot_saved_rulesets;
create policy trc_whot_saved_rulesets_read on public.trc_whot_saved_rulesets for select to authenticated
  using (user_id = (select auth.uid()));
