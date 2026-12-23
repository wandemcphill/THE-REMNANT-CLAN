-- =============================================================================
-- 20261317: TRC Ludo 3D (Classic one-die + Naija two-dice)
--   1. admin-editable settings (+ automatic audit trail), Ludo-scoped suspensions
--   2. authoritative matches, seats (session-token hashes), event log, atomic commit RPC
--   3. public matchmaking queue + atomic claim RPC (ruleset-partitioned)
--   4. private rooms, seats, invitations
--   5. tournaments (8/16/32), entries, tables
--   6. ledger references + escrow-scoped posting wrapper (trc_ludo_post)
--   7. statistics, match history, themes, ownership, purchases, equipped slots
--
-- Reuses: profiles, trc_coin_accounts / trc_coin_post_transaction (idempotent ledger),
-- private.is_staff(). All writes go through the service-role server path; clients get
-- read-only, column-limited access to their own non-secret rows.
--
-- ROLLBACK (manual, in this order):
--   drop function if exists public.trc_ludo_post(jsonb), public.trc_ludo_commit_match(uuid, integer, jsonb, text, jsonb, jsonb),
--     public.trc_ludo_claim_queue(text, text, integer, uuid), public.trc_ludo_bump_stats(uuid, text, boolean, boolean, integer, integer);
--   drop table if exists public.trc_ludo_equipped, public.trc_ludo_theme_purchases, public.trc_ludo_theme_ownership,
--     public.trc_ludo_themes, public.trc_ludo_match_history, public.trc_ludo_player_stats, public.trc_ludo_ledger_refs,
--     public.trc_ludo_tournament_tables, public.trc_ludo_tournament_entries, public.trc_ludo_tournaments,
--     public.trc_ludo_room_invites, public.trc_ludo_room_seats, public.trc_ludo_rooms, public.trc_ludo_queue_tickets,
--     public.trc_ludo_match_events, public.trc_ludo_match_players, public.trc_ludo_matches,
--     public.trc_ludo_suspensions, public.trc_ludo_settings_audit, public.trc_ludo_settings;
--   -- The ledger account platform:trc_coin:ludo_escrow is intentionally kept (ledger rows are immutable); it must hold 0.
-- =============================================================================

-- 1. Settings ------------------------------------------------------------------
create table if not exists public.trc_ludo_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  classic_enabled boolean not null default true,
  naija_enabled boolean not null default true,
  -- Hosting fees in TRC Coin, keyed by player count / tournament size. 0 disables the charge for that size.
  room_fee_trc jsonb not null default '{"2": 5, "3": 8, "4": 10}'::jsonb,
  tournament_fee_trc jsonb not null default '{"8": 50, "16": 90, "32": 160}'::jsonb,
  tournament_sizes integer[] not null default '{8,16,32}',
  -- Fee allocation (basis points, must total 10000): platform revenue / authorised treasury / permanent burn.
  revenue_bps integer not null default 10000 check (revenue_bps between 0 and 10000),
  treasury_bps integer not null default 0 check (treasury_bps between 0 and 10000),
  burn_bps integer not null default 0 check (burn_bps between 0 and 10000),
  -- Refund policy for held hosting fees (basis points returned to the host).
  cancel_refund_bps integer not null default 10000 check (cancel_refund_bps between 0 and 10000),
  expiry_refund_bps integer not null default 10000 check (expiry_refund_bps between 0 and 10000),
  abandoned_refund_bps integer not null default 0 check (abandoned_refund_bps between 0 and 10000),
  rental_durations_days integer[] not null default '{7,30}',
  room_ttl_minutes integer not null default 120 check (room_ttl_minutes between 10 and 1440),
  queue_ttl_seconds integer not null default 120 check (queue_ttl_seconds between 15 and 1800),
  turn_timer_seconds integer not null default 45 check (turn_timer_seconds between 10 and 300),
  reconnect_grace_seconds integer not null default 90 check (reconnect_grace_seconds between 10 and 900),
  tournament_ready_grace_seconds integer not null default 180 check (tournament_ready_grace_seconds between 30 and 3600),
  classic_overrides jsonb not null default '{}'::jsonb,
  naija_overrides jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (revenue_bps + treasury_bps + burn_bps = 10000)
);

insert into public.trc_ludo_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_ludo_settings_audit (
  id bigserial primary key,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  before_state jsonb not null,
  after_state jsonb not null
);

create or replace function public.trc_ludo_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_ludo_settings_audit (changed_by, before_state, after_state)
  values (new.updated_by, to_jsonb(old), to_jsonb(new));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trc_ludo_settings_audit_trg on public.trc_ludo_settings;
create trigger trc_ludo_settings_audit_trg
  before update on public.trc_ludo_settings
  for each row execute function public.trc_ludo_settings_audit_fn();

create table if not exists public.trc_ludo_suspensions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  reason text not null,
  suspended_by uuid references public.profiles(id) on delete set null,
  suspended_at timestamptz not null default now(),
  until_at timestamptz
);

-- 2. Matches -------------------------------------------------------------------
create table if not exists public.trc_ludo_matches (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('quick', 'room', 'tournament')),
  ruleset_id text not null check (ruleset_id in ('classic', 'naija')),
  ruleset_version text not null,
  player_count smallint not null check (player_count between 2 and 4),
  status text not null default 'waiting'
    check (status in ('waiting', 'live', 'completed', 'cancelled', 'abandoned')),
  state jsonb not null,
  state_version integer not null default 0,
  -- Server-only dice seed. Never granted to any client role; revealed in the audit record after completion.
  dice_seed text not null,
  room_id uuid,
  tournament_id uuid,
  tournament_table_id uuid,
  winner_user_id uuid references public.profiles(id) on delete set null,
  winner_color smallint,
  result jsonb,
  turn_deadline_at timestamptz,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists idx_trc_ludo_matches_status on public.trc_ludo_matches (status, updated_at desc);
create index if not exists idx_trc_ludo_matches_room on public.trc_ludo_matches (room_id) where room_id is not null;
create index if not exists idx_trc_ludo_matches_tournament on public.trc_ludo_matches (tournament_id) where tournament_id is not null;
create index if not exists idx_trc_ludo_matches_deadline on public.trc_ludo_matches (turn_deadline_at) where status = 'live';

create table if not exists public.trc_ludo_match_players (
  match_id uuid not null references public.trc_ludo_matches(id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  color smallint not null check (color between 0 and 3),
  user_id uuid references public.profiles(id) on delete set null,
  display_name text not null,
  is_ai boolean not null default false,
  ai_difficulty text check (ai_difficulty in ('easy', 'normal', 'hard')),
  -- Only a SHA-256 hash of the server-issued seat token is stored.
  session_token_hash text,
  session_expires_at timestamptz,
  connected boolean not null default false,
  last_seen_at timestamptz,
  forfeited boolean not null default false,
  missed_turns smallint not null default 0,
  primary key (match_id, seat),
  unique (match_id, color),
  check ((is_ai and user_id is null) or (not is_ai and user_id is not null))
);
create unique index if not exists uq_trc_ludo_match_players_user on public.trc_ludo_match_players (match_id, user_id) where user_id is not null;
create index if not exists idx_trc_ludo_match_players_user on public.trc_ludo_match_players (user_id) where user_id is not null;

create table if not exists public.trc_ludo_match_events (
  id bigserial primary key,
  match_id uuid not null references public.trc_ludo_matches(id) on delete cascade,
  seq integer not null,
  type text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  client_action_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);
-- A replayed client action id can never be applied twice.
create unique index if not exists uq_trc_ludo_events_client_action
  on public.trc_ludo_match_events (match_id, client_action_id) where client_action_id is not null;

-- Atomic compare-and-set commit: state + status + seat patches + event rows in ONE transaction.
-- Returns {ok:true,version:n} or {ok:false,reason:'version_conflict'|'duplicate_action'|'not_found'}.
create or replace function public.trc_ludo_commit_match(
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
  v_row public.trc_ludo_matches%rowtype;
  v_ev jsonb;
  v_seq integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if p_status not in ('waiting', 'live', 'completed', 'cancelled', 'abandoned') then
    raise exception 'invalid status';
  end if;

  select * into v_row from public.trc_ludo_matches where id = p_match_id for update;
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
      v_seq := (v_ev->>'seq')::integer;
      insert into public.trc_ludo_match_events (match_id, seq, type, actor_user_id, client_action_id, payload)
      values (
        p_match_id, v_seq, v_ev->>'type',
        nullif(v_ev->>'actor_user_id', '')::uuid,
        nullif(v_ev->>'client_action_id', ''),
        coalesce(v_ev->'payload', '{}'::jsonb)
      );
    end loop;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_action');
  end;

  update public.trc_ludo_matches
  set state = p_new_state,
      state_version = state_version + 1,
      status = p_status,
      turn_deadline_at = nullif(p_patch->>'turn_deadline_at', '')::timestamptz,
      winner_user_id = coalesce(nullif(p_patch->>'winner_user_id', '')::uuid, winner_user_id),
      winner_color = coalesce(nullif(p_patch->>'winner_color', '')::smallint, winner_color),
      result = coalesce(p_patch->'result', result),
      started_at = case when p_status = 'live' and started_at is null then now() else started_at end,
      completed_at = case when p_status in ('completed', 'cancelled', 'abandoned') and completed_at is null then now() else completed_at end,
      updated_at = now()
  where id = p_match_id;

  return jsonb_build_object('ok', true, 'version', p_expected_version + 1);
end;
$$;
revoke all on function public.trc_ludo_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.trc_ludo_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) to service_role;

-- 3. Matchmaking queue ---------------------------------------------------------
create table if not exists public.trc_ludo_queue_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  ruleset_id text not null check (ruleset_id in ('classic', 'naija')),
  ruleset_version text not null,
  player_count smallint not null check (player_count between 2 and 4),
  status text not null default 'queued' check (status in ('queued', 'matched', 'cancelled', 'expired')),
  match_id uuid references public.trc_ludo_matches(id) on delete set null,
  enqueued_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
-- A player can have at most one active ticket: no duplicated player assignment.
create unique index if not exists uq_trc_ludo_queue_active_user on public.trc_ludo_queue_tickets (user_id) where status = 'queued';
create index if not exists idx_trc_ludo_queue_bucket on public.trc_ludo_queue_tickets (ruleset_id, ruleset_version, player_count, enqueued_at) where status = 'queued';

-- Claims exactly p_count queued tickets of ONE (ruleset, version, size) bucket for a pre-created match id.
-- Different rulesets / versions / sizes can never be combined because the bucket is part of the predicate.
create or replace function public.trc_ludo_claim_queue(
  p_ruleset text,
  p_version text,
  p_count integer,
  p_match_id uuid
)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_users uuid[];
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select array_agg(id), array_agg(user_id) into v_ids, v_users
  from (
    select id, user_id from public.trc_ludo_queue_tickets
    where status = 'queued' and expires_at > now()
      and ruleset_id = p_ruleset and ruleset_version = p_version and player_count = p_count
    order by enqueued_at
    limit p_count
    for update skip locked
  ) t;
  if v_ids is null or array_length(v_ids, 1) < p_count then
    return '{}'::uuid[];
  end if;
  update public.trc_ludo_queue_tickets set status = 'matched', match_id = p_match_id where id = any (v_ids);
  return v_users;
end;
$$;
revoke all on function public.trc_ludo_claim_queue(text, text, integer, uuid) from public, anon, authenticated;
grant execute on function public.trc_ludo_claim_queue(text, text, integer, uuid) to service_role;

-- 4. Private rooms -------------------------------------------------------------
create table if not exists public.trc_ludo_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6,8}$'),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  ruleset_id text not null check (ruleset_id in ('classic', 'naija')),
  ruleset_version text not null,
  player_count smallint not null check (player_count between 2 and 4),
  ai_fill boolean not null default false,
  ai_difficulty text not null default 'normal' check (ai_difficulty in ('easy', 'normal', 'hard')),
  status text not null default 'lobby' check (status in ('lobby', 'in_progress', 'completed', 'cancelled', 'expired')),
  fee_trc numeric(24, 4) not null default 0 check (fee_trc >= 0),
  fee_state text not null default 'none' check (fee_state in ('none', 'held', 'settled', 'refunded', 'partial_refund')),
  match_id uuid references public.trc_ludo_matches(id) on delete set null,
  rematch_of uuid references public.trc_ludo_rooms(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  started_at timestamptz,
  closed_at timestamptz
);
create index if not exists idx_trc_ludo_rooms_host on public.trc_ludo_rooms (host_user_id, created_at desc);
create index if not exists idx_trc_ludo_rooms_status on public.trc_ludo_rooms (status, expires_at);

create table if not exists public.trc_ludo_room_seats (
  room_id uuid not null references public.trc_ludo_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  display_name text not null,
  ready boolean not null default false,
  connected boolean not null default true,
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id)
);
create unique index if not exists uq_trc_ludo_room_active_seat on public.trc_ludo_room_seats (room_id, seat) where left_at is null;
create index if not exists idx_trc_ludo_room_seats_user on public.trc_ludo_room_seats (user_id) where left_at is null;

create table if not exists public.trc_ludo_room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.trc_ludo_rooms(id) on delete cascade,
  invited_user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (room_id, invited_user_id)
);
create index if not exists idx_trc_ludo_room_invites_user on public.trc_ludo_room_invites (invited_user_id, status);

-- 5. Tournaments ---------------------------------------------------------------
create table if not exists public.trc_ludo_tournaments (
  id uuid primary key default gen_random_uuid(),
  organiser_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  ruleset_id text not null check (ruleset_id in ('classic', 'naija')),
  ruleset_version text not null,
  size smallint not null check (size in (8, 16, 32)),
  status text not null default 'registration'
    check (status in ('registration', 'live', 'completed', 'cancelled')),
  starts_at timestamptz not null,
  fee_trc numeric(24, 4) not null default 0 check (fee_trc >= 0),
  fee_state text not null default 'none' check (fee_state in ('none', 'held', 'settled', 'refunded', 'partial_refund')),
  current_round smallint not null default 0,
  champion_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  launched_at timestamptz,
  completed_at timestamptz
);
create index if not exists idx_trc_ludo_tournaments_status on public.trc_ludo_tournaments (status, starts_at);
create index if not exists idx_trc_ludo_tournaments_organiser on public.trc_ludo_tournaments (organiser_user_id);

create table if not exists public.trc_ludo_tournament_entries (
  tournament_id uuid not null references public.trc_ludo_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'invited'
    check (status in ('invited', 'registered', 'ready', 'active', 'eliminated', 'champion', 'no_show', 'withdrawn', 'declined')),
  slot smallint check (slot between 1 and 32),
  invited_by uuid references public.profiles(id) on delete set null,
  invited_at timestamptz not null default now(),
  registered_at timestamptz,
  ready_at timestamptz,
  eliminated_round smallint,
  primary key (tournament_id, user_id)
);
create unique index if not exists uq_trc_ludo_tournament_slot on public.trc_ludo_tournament_entries (tournament_id, slot) where slot is not null;
create index if not exists idx_trc_ludo_tournament_entries_user on public.trc_ludo_tournament_entries (user_id);

create table if not exists public.trc_ludo_tournament_tables (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_ludo_tournaments(id) on delete cascade,
  round_number smallint not null check (round_number >= 1),
  table_number smallint not null check (table_number >= 1),
  label text not null,
  is_final boolean not null default false,
  player_ids uuid[] not null default '{}',
  seats_expected smallint not null check (seats_expected between 2 and 4),
  match_id uuid references public.trc_ludo_matches(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'ready', 'live', 'completed')),
  winner_user_id uuid references public.profiles(id) on delete set null,
  ready_deadline_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tournament_id, round_number, table_number),
  check (cardinality(player_ids) <= 4)
);
create index if not exists idx_trc_ludo_tournament_tables_match on public.trc_ludo_tournament_tables (match_id) where match_id is not null;

-- 6. Ledger references + escrow-scoped posting wrapper ------------------------------
insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:ludo_escrow', null, 'system', 'trc_coin', false,
  jsonb_build_object('role', 'escrow', 'game', 'ludo')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code in ('platform:trc_coin:ludo_escrow', 'platform:trc_coin:treasury', 'platform:trc_coin:fee', 'platform:trc_coin:burned')
on conflict (account_id) do nothing;

create table if not exists public.trc_ludo_ledger_refs (
  id uuid primary key default gen_random_uuid(),
  scope_type text not null check (scope_type in ('room', 'tournament', 'theme')),
  scope_id text not null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('fee_hold', 'fee_settle', 'fee_refund', 'theme_purchase')),
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'posted', 'failed')),
  txn_id uuid,
  allocation jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_trc_ludo_ledger_refs_scope on public.trc_ludo_ledger_refs (scope_type, scope_id);
create index if not exists idx_trc_ludo_ledger_refs_user on public.trc_ludo_ledger_refs (user_id, created_at desc);

-- The only way the app posts Ludo money. Allowed shapes:
--   ludo_fee_hold       user wallet (-)            -> ludo_escrow (+)
--   ludo_fee_settle     ludo_escrow (-)            -> platform fee / treasury / burned (+)
--   ludo_fee_refund     ludo_escrow (-)            -> user wallet (+)
--   ludo_theme_purchase user wallet (-)            -> platform fee / treasury / burned (+)
-- Burned supply and treasury are explicit, separate postings: ordinary revenue is never labelled a burn.
create or replace function public.trc_ludo_post(p_payload jsonb)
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
  v_escrow_amount numeric(24, 4) := 0;
  v_user_amount numeric(24, 4) := 0;
  v_uid uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;
  if v_reason is null or v_reason not in ('ludo_fee_hold', 'ludo_fee_settle', 'ludo_fee_refund', 'ludo_theme_purchase') then
    raise exception 'reason not permitted for ludo posting';
  end if;
  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') < 2 then
    raise exception 'at least two postings required';
  end if;

  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24, 4);
    if v_code is null then
      raise exception 'account_code required (account_id postings are not permitted)';
    end if;
    if v_code = 'platform:trc_coin:ludo_escrow' then
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    elsif v_code in ('platform:trc_coin:fee', 'platform:trc_coin:treasury', 'platform:trc_coin:burned') then
      if v_amount <= 0 then raise exception 'platform accounts may only be credited'; end if;
      if v_reason not in ('ludo_fee_settle', 'ludo_theme_purchase') then
        raise exception 'platform accounts only permitted for settlement or theme purchase';
      end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for ludo posting', v_code;
    end if;
  end loop;

  if v_reason = 'ludo_fee_hold' and not (v_has_escrow and v_has_user and v_user_amount < 0 and v_escrow_amount > 0) then
    raise exception 'fee hold must debit one user wallet and credit escrow';
  elsif v_reason = 'ludo_fee_refund' and not (v_has_escrow and v_has_user and v_user_amount > 0 and v_escrow_amount < 0) then
    raise exception 'fee refund must debit escrow and credit user wallets';
  elsif v_reason = 'ludo_fee_settle' and not (v_has_escrow and not v_has_user and v_escrow_amount < 0) then
    raise exception 'fee settlement must debit escrow and credit platform accounts only';
  elsif v_reason = 'ludo_theme_purchase' and not (v_has_user and not v_has_escrow and v_user_amount < 0) then
    raise exception 'theme purchase must debit user wallets and credit platform accounts only';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$function$;
revoke all on function public.trc_ludo_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_ludo_post(jsonb) to service_role;

-- 7. Statistics, history, themes --------------------------------------------------
create table if not exists public.trc_ludo_player_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  games_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  forfeits integer not null default 0,
  classic_played integer not null default 0,
  classic_wins integer not null default 0,
  naija_played integer not null default 0,
  naija_wins integer not null default 0,
  captures integer not null default 0,
  tokens_home integer not null default 0,
  tournaments_played integer not null default 0,
  tournaments_won integer not null default 0,
  updated_at timestamptz not null default now()
);

create or replace function public.trc_ludo_bump_stats(
  p_user uuid, p_ruleset text, p_won boolean, p_forfeit boolean, p_captures integer, p_tokens_home integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  insert into public.trc_ludo_player_stats as s (
    user_id, games_played, wins, losses, forfeits,
    classic_played, classic_wins, naija_played, naija_wins, captures, tokens_home
  ) values (
    p_user, 1, case when p_won then 1 else 0 end, case when p_won then 0 else 1 end, case when p_forfeit then 1 else 0 end,
    case when p_ruleset = 'classic' then 1 else 0 end, case when p_ruleset = 'classic' and p_won then 1 else 0 end,
    case when p_ruleset = 'naija' then 1 else 0 end, case when p_ruleset = 'naija' and p_won then 1 else 0 end,
    greatest(p_captures, 0), greatest(p_tokens_home, 0)
  )
  on conflict (user_id) do update set
    games_played = s.games_played + 1,
    wins = s.wins + case when p_won then 1 else 0 end,
    losses = s.losses + case when p_won then 0 else 1 end,
    forfeits = s.forfeits + case when p_forfeit then 1 else 0 end,
    classic_played = s.classic_played + case when p_ruleset = 'classic' then 1 else 0 end,
    classic_wins = s.classic_wins + case when p_ruleset = 'classic' and p_won then 1 else 0 end,
    naija_played = s.naija_played + case when p_ruleset = 'naija' then 1 else 0 end,
    naija_wins = s.naija_wins + case when p_ruleset = 'naija' and p_won then 1 else 0 end,
    captures = s.captures + greatest(p_captures, 0),
    tokens_home = s.tokens_home + greatest(p_tokens_home, 0),
    updated_at = now();
end;
$$;
revoke all on function public.trc_ludo_bump_stats(uuid, text, boolean, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.trc_ludo_bump_stats(uuid, text, boolean, boolean, integer, integer) to service_role;

create table if not exists public.trc_ludo_match_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null references public.trc_ludo_matches(id) on delete cascade,
  ruleset_id text not null,
  ruleset_version text not null,
  player_count smallint not null,
  kind text not null,
  result text not null check (result in ('win', 'loss', 'forfeit')),
  tokens_home smallint not null default 0,
  captures smallint not null default 0,
  finished_at timestamptz not null default now(),
  unique (user_id, match_id)
);
create index if not exists idx_trc_ludo_history_user on public.trc_ludo_match_history (user_id, finished_at desc);

create table if not exists public.trc_ludo_themes (
  id text primary key check (id ~ '^[a-z0-9_]{2,40}$'),
  name text not null,
  description text not null default '',
  kind text not null check (kind in ('board', 'dice', 'tokens', 'background', 'sfx', 'animation', 'bundle')),
  price_trc numeric(24, 4) not null default 0 check (price_trc >= 0),
  rental_price_trc numeric(24, 4) check (rental_price_trc is null or rental_price_trc > 0),
  is_free_starter boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 100,
  season_tag text,
  bundle_items text[] not null default '{}',
  palette jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_free_starter = false or price_trc = 0)
);

create table if not exists public.trc_ludo_theme_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  theme_id text not null references public.trc_ludo_themes(id),
  mode text not null check (mode in ('permanent', 'rental')),
  rental_days integer check (rental_days is null or rental_days > 0),
  price_trc numeric(24, 4) not null check (price_trc > 0),
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'posted', 'failed')),
  txn_id uuid,
  allocation jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_trc_ludo_theme_purchases_user on public.trc_ludo_theme_purchases (user_id, created_at desc);

create table if not exists public.trc_ludo_theme_ownership (
  user_id uuid not null references public.profiles(id) on delete cascade,
  theme_id text not null references public.trc_ludo_themes(id),
  source text not null check (source in ('starter', 'purchase', 'rental', 'admin')),
  acquired_at timestamptz not null default now(),
  -- null = permanent. Cosmetics are non-transferable: there is intentionally no transfer path.
  expires_at timestamptz,
  purchase_id uuid references public.trc_ludo_theme_purchases(id) on delete set null,
  primary key (user_id, theme_id)
);

create table if not exists public.trc_ludo_equipped (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  slots jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.trc_ludo_themes (id, name, description, kind, price_trc, rental_price_trc, is_free_starter, sort_order, season_tag, palette) values
  ('classic', 'Classic', 'The traditional painted Ludo board.', 'board', 0, null, true, 10, null,
   '{"board":"#f4efe2","frame":"#7a4a21","red":"#d63a3a","green":"#2fa84f","yellow":"#f2c230","blue":"#2d6fd6"}'),
  ('wooden', 'Wooden', 'Warm polished hardwood with brass inlay.', 'board', 0, null, true, 20, null,
   '{"board":"#c9a06b","frame":"#5a3414","red":"#b53a2f","green":"#4b7f3c","yellow":"#d9a62b","blue":"#35629e"}'),
  ('african_heritage', 'African Heritage', 'Kente-inspired borders and earthy tones.', 'board', 0, null, true, 30, null,
   '{"board":"#f1dcb2","frame":"#3b2a14","red":"#b23a1d","green":"#1f7a3a","yellow":"#e8a317","blue":"#1c4f8a"}'),
  ('marble', 'Marble', 'Cool white marble with veined stone frame.', 'board', 60, 12, false, 40, null,
   '{"board":"#eef0f2","frame":"#8b8f96","red":"#c9423f","green":"#3f9a64","yellow":"#e3b93c","blue":"#3d6fb8"}'),
  ('royal_gold', 'Royal Gold', 'Gilded frame and deep jewel tones.', 'board', 120, 25, false, 50, null,
   '{"board":"#fff4d6","frame":"#b8891b","red":"#a8202a","green":"#0f6b3a","yellow":"#e9b422","blue":"#1b3f8f"}'),
  ('neon', 'Neon', 'Dark glass board with glowing tracks.', 'board', 90, 18, false, 60, null,
   '{"board":"#0e0f1a","frame":"#2b2f4a","red":"#ff3b6b","green":"#3bff9c","yellow":"#ffe53b","blue":"#3b9bff"}'),
  ('luxury', 'Luxury', 'Black lacquer and champagne metal.', 'board', 150, 30, false, 70, null,
   '{"board":"#1a1a1e","frame":"#c8b57a","red":"#c23b3b","green":"#2e8f5a","yellow":"#d8b13a","blue":"#3a63b5"}'),
  ('seasonal', 'Seasonal: Detty December', 'Limited festive board for the season.', 'board', 80, 16, false, 80, 'detty-december',
   '{"board":"#fdf1e0","frame":"#8a1c2b","red":"#d0202f","green":"#12803f","yellow":"#f5b800","blue":"#1f5fbf"}')
on conflict (id) do nothing;

-- RLS: the server (service role) writes; clients may read only their own non-secret rows.
alter table public.trc_ludo_settings enable row level security;
alter table public.trc_ludo_settings_audit enable row level security;
alter table public.trc_ludo_suspensions enable row level security;
alter table public.trc_ludo_matches enable row level security;
alter table public.trc_ludo_match_players enable row level security;
alter table public.trc_ludo_match_events enable row level security;
alter table public.trc_ludo_queue_tickets enable row level security;
alter table public.trc_ludo_rooms enable row level security;
alter table public.trc_ludo_room_seats enable row level security;
alter table public.trc_ludo_room_invites enable row level security;
alter table public.trc_ludo_tournaments enable row level security;
alter table public.trc_ludo_tournament_entries enable row level security;
alter table public.trc_ludo_tournament_tables enable row level security;
alter table public.trc_ludo_ledger_refs enable row level security;
alter table public.trc_ludo_player_stats enable row level security;
alter table public.trc_ludo_match_history enable row level security;
alter table public.trc_ludo_themes enable row level security;
alter table public.trc_ludo_theme_purchases enable row level security;
alter table public.trc_ludo_theme_ownership enable row level security;
alter table public.trc_ludo_equipped enable row level security;

revoke all on
  public.trc_ludo_settings, public.trc_ludo_settings_audit, public.trc_ludo_suspensions, public.trc_ludo_matches,
  public.trc_ludo_match_players, public.trc_ludo_match_events, public.trc_ludo_queue_tickets, public.trc_ludo_rooms,
  public.trc_ludo_room_seats, public.trc_ludo_room_invites, public.trc_ludo_tournaments,
  public.trc_ludo_tournament_entries, public.trc_ludo_tournament_tables, public.trc_ludo_ledger_refs,
  public.trc_ludo_player_stats, public.trc_ludo_match_history, public.trc_ludo_themes,
  public.trc_ludo_theme_purchases, public.trc_ludo_theme_ownership, public.trc_ludo_equipped
  from public, anon, authenticated;
grant all on
  public.trc_ludo_settings, public.trc_ludo_settings_audit, public.trc_ludo_suspensions, public.trc_ludo_matches,
  public.trc_ludo_match_players, public.trc_ludo_match_events, public.trc_ludo_queue_tickets, public.trc_ludo_rooms,
  public.trc_ludo_room_seats, public.trc_ludo_room_invites, public.trc_ludo_tournaments,
  public.trc_ludo_tournament_entries, public.trc_ludo_tournament_tables, public.trc_ludo_ledger_refs,
  public.trc_ludo_player_stats, public.trc_ludo_match_history, public.trc_ludo_themes,
  public.trc_ludo_theme_purchases, public.trc_ludo_theme_ownership, public.trc_ludo_equipped
  to service_role;
grant usage, select on sequence public.trc_ludo_match_events_id_seq, public.trc_ludo_settings_audit_id_seq to service_role;

-- Column-limited client reads. dice_seed, session hashes and raw ledger rows are never granted.
grant select (id, kind, ruleset_id, ruleset_version, player_count, status, state, state_version, room_id,
  tournament_id, winner_user_id, winner_color, created_at, started_at, completed_at)
  on public.trc_ludo_matches to authenticated;
grant select (match_id, seat, color, user_id, display_name, is_ai, ai_difficulty, connected, forfeited)
  on public.trc_ludo_match_players to authenticated;
grant select (id, code, host_user_id, name, ruleset_id, ruleset_version, player_count, ai_fill, ai_difficulty, status,
  match_id, created_at, expires_at, started_at)
  on public.trc_ludo_rooms to authenticated;
grant select (room_id, user_id, seat, display_name, ready, connected, joined_at, left_at)
  on public.trc_ludo_room_seats to authenticated;
grant select on public.trc_ludo_room_invites to authenticated;
grant select on public.trc_ludo_tournaments to authenticated;
grant select on public.trc_ludo_tournament_entries to authenticated;
grant select on public.trc_ludo_tournament_tables to authenticated;
grant select on public.trc_ludo_player_stats to authenticated;
grant select on public.trc_ludo_match_history to authenticated;
grant select on public.trc_ludo_themes to authenticated;
grant select on public.trc_ludo_theme_ownership to authenticated;
grant select on public.trc_ludo_theme_purchases to authenticated;
grant select on public.trc_ludo_equipped to authenticated;

-- Membership helpers are SECURITY DEFINER so policies never recurse through each other's RLS.
create or replace function private.ludo_is_match_player(p_match uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_match_players where match_id = p_match and user_id = p_user);
$$;
create or replace function private.ludo_is_room_member(p_room uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_room_seats where room_id = p_room and user_id = p_user and left_at is null);
$$;
create or replace function private.ludo_is_room_host(p_room uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_rooms where id = p_room and host_user_id = p_user);
$$;
create or replace function private.ludo_has_pending_room_invite(p_room uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_room_invites where room_id = p_room and invited_user_id = p_user and status = 'pending');
$$;
create or replace function private.ludo_is_tournament_organiser(p_t uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_tournaments where id = p_t and organiser_user_id = p_user);
$$;
create or replace function private.ludo_is_tournament_participant(p_t uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_tournament_entries where tournament_id = p_t and user_id = p_user and status <> 'invited');
$$;
create or replace function private.ludo_is_tournament_entrant(p_t uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.trc_ludo_tournament_entries where tournament_id = p_t and user_id = p_user);
$$;
revoke all on function private.ludo_is_match_player(uuid, uuid), private.ludo_is_room_member(uuid, uuid),
  private.ludo_is_room_host(uuid, uuid), private.ludo_has_pending_room_invite(uuid, uuid),
  private.ludo_is_tournament_organiser(uuid, uuid), private.ludo_is_tournament_participant(uuid, uuid),
  private.ludo_is_tournament_entrant(uuid, uuid) from public, anon;
grant execute on function private.ludo_is_match_player(uuid, uuid), private.ludo_is_room_member(uuid, uuid),
  private.ludo_is_room_host(uuid, uuid), private.ludo_has_pending_room_invite(uuid, uuid),
  private.ludo_is_tournament_organiser(uuid, uuid), private.ludo_is_tournament_participant(uuid, uuid),
  private.ludo_is_tournament_entrant(uuid, uuid) to authenticated, service_role;

drop policy if exists trc_ludo_matches_read on public.trc_ludo_matches;
create policy trc_ludo_matches_read on public.trc_ludo_matches for select to authenticated
  using (private.ludo_is_match_player(id, (select auth.uid())) or (select private.is_staff()));

drop policy if exists trc_ludo_match_players_read on public.trc_ludo_match_players;
create policy trc_ludo_match_players_read on public.trc_ludo_match_players for select to authenticated
  using (private.ludo_is_match_player(match_id, (select auth.uid())) or (select private.is_staff()));

drop policy if exists trc_ludo_rooms_read on public.trc_ludo_rooms;
create policy trc_ludo_rooms_read on public.trc_ludo_rooms for select to authenticated
  using (
    host_user_id = (select auth.uid())
    or private.ludo_is_room_member(id, (select auth.uid()))
    or private.ludo_has_pending_room_invite(id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists trc_ludo_room_seats_read on public.trc_ludo_room_seats;
create policy trc_ludo_room_seats_read on public.trc_ludo_room_seats for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.ludo_is_room_host(room_id, (select auth.uid()))
    or private.ludo_is_room_member(room_id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists trc_ludo_room_invites_read on public.trc_ludo_room_invites;
create policy trc_ludo_room_invites_read on public.trc_ludo_room_invites for select to authenticated
  using (invited_user_id = (select auth.uid()) or invited_by = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_ludo_tournaments_read on public.trc_ludo_tournaments;
create policy trc_ludo_tournaments_read on public.trc_ludo_tournaments for select to authenticated
  using (
    organiser_user_id = (select auth.uid())
    or private.ludo_is_tournament_entrant(id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists trc_ludo_tournament_entries_read on public.trc_ludo_tournament_entries;
create policy trc_ludo_tournament_entries_read on public.trc_ludo_tournament_entries for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.ludo_is_tournament_organiser(tournament_id, (select auth.uid()))
    or private.ludo_is_tournament_participant(tournament_id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists trc_ludo_tournament_tables_read on public.trc_ludo_tournament_tables;
create policy trc_ludo_tournament_tables_read on public.trc_ludo_tournament_tables for select to authenticated
  using (
    (select auth.uid()) = any (player_ids)
    or private.ludo_is_tournament_organiser(tournament_id, (select auth.uid()))
    or (select private.is_staff())
  );
drop policy if exists trc_ludo_player_stats_read on public.trc_ludo_player_stats;
create policy trc_ludo_player_stats_read on public.trc_ludo_player_stats for select to authenticated using (true);

drop policy if exists trc_ludo_match_history_read on public.trc_ludo_match_history;
create policy trc_ludo_match_history_read on public.trc_ludo_match_history for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_ludo_themes_read on public.trc_ludo_themes;
create policy trc_ludo_themes_read on public.trc_ludo_themes for select to authenticated
  using (is_active or (select private.is_staff()));

drop policy if exists trc_ludo_theme_ownership_read on public.trc_ludo_theme_ownership;
create policy trc_ludo_theme_ownership_read on public.trc_ludo_theme_ownership for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_ludo_theme_purchases_read on public.trc_ludo_theme_purchases;
create policy trc_ludo_theme_purchases_read on public.trc_ludo_theme_purchases for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists trc_ludo_equipped_read on public.trc_ludo_equipped;
create policy trc_ludo_equipped_read on public.trc_ludo_equipped for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

 
-- Add 36-player Ludo tournaments (new installs and existing installs).
alter table public.trc_ludo_settings
  alter column tournament_fee_trc set default '{"8": 50, "16": 90, "32": 160, "36": 0}'::jsonb,
  alter column tournament_sizes set default '{8,16,32,36}';
update public.trc_ludo_settings
set tournament_sizes = array(select distinct unnest(tournament_sizes || array[36]) order by 1),
    tournament_fee_trc = tournament_fee_trc || '{"36": 0}'::jsonb
where id = 1;
alter table public.trc_ludo_tournaments
  drop constraint if exists trc_ludo_tournaments_size_check;
alter table public.trc_ludo_tournaments
  add constraint trc_ludo_tournaments_size_check check (size in (8, 16, 32, 36));
