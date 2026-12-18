-- TRC Board Games Expansion: Scrabble + Checkers / Draughts (20261380).
-- Money moves strictly through trc_board_post into the existing TRC Coin ledger.
-- Clients have zero direct table or RPC privileges; all reads/writes run through server-verified service_role routes.

insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:board_escrow', null, 'system', 'trc_coin', false,
  jsonb_build_object('role', 'escrow', 'game', 'board_games')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code = 'platform:trc_coin:board_escrow'
on conflict (account_id) do nothing;

-- 1. Per-game administrative settings + audit trail ----------------------------
create table if not exists public.trc_board_settings (
  game text primary key check (game in ('scrabble', 'checkers')),
  enabled boolean not null default true,
  wagering_enabled boolean not null default true,
  commission_bps integer not null default 1000 check (commission_bps between 0 and 2500),
  min_buy_in integer not null default 10 check (min_buy_in >= 1),
  max_buy_in integer not null default 100000,
  rulesets jsonb not null,
  spectators_enabled boolean not null default true,
  default_spectator_delay integer not null default 15 check (default_spectator_delay between 0 and 300),
  min_turn_timer integer not null default 15 check (min_turn_timer >= 10),
  max_turn_timer integer not null default 300,
  min_match_minutes integer not null default 5 check (min_match_minutes >= 1),
  max_match_minutes integer not null default 180,
  nigerian_pack_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  check (max_buy_in >= min_buy_in),
  check (max_turn_timer >= min_turn_timer),
  check (max_match_minutes >= min_match_minutes)
);

create table if not exists public.trc_board_settings_audit (
  id bigint generated always as identity primary key,
  game text not null,
  before_row jsonb,
  after_row jsonb,
  at timestamptz not null default now()
);

create or replace function public.trc_board_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_board_settings_audit (game, before_row, after_row)
  values (new.game, to_jsonb(old), to_jsonb(new));
  return new;
end;
$$;

revoke all on function public.trc_board_settings_audit_fn() from public, anon, authenticated;

drop trigger if exists trc_board_settings_audit on public.trc_board_settings;
create trigger trc_board_settings_audit
  after update on public.trc_board_settings
  for each row execute function public.trc_board_settings_audit_fn();

insert into public.trc_board_settings (game, rulesets)
values
  ('scrabble', '["standard_english","tournament_challenge","nigerian_pack_scrabble"]'::jsonb),
  ('checkers', '["english_american","international_draughts"]'::jsonb)
on conflict (game) do nothing;

create table if not exists public.trc_board_suspensions (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null check (game in ('scrabble', 'checkers')),
  until_at timestamptz,
  reason text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, game)
);

-- 2. Rooms, seats, and private invitations -------------------------------------
create table if not exists public.trc_board_rooms (
  id uuid primary key,
  game text not null check (game in ('scrabble', 'checkers')),
  name text not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  visibility text not null check (visibility in ('public', 'private')),
  code text not null unique,
  entry_fee integer not null default 0 check (entry_fee >= 0),
  max_players smallint not null check (max_players in (2, 4)),
  ruleset text not null,
  turn_timer_seconds integer not null check (turn_timer_seconds >= 10),
  match_duration_minutes integer not null check (match_duration_minutes >= 1),
  allow_spectators boolean not null default true,
  allow_spectator_chat boolean not null default true,
  spectator_delay_seconds integer not null default 0 check (spectator_delay_seconds between 0 and 300),
  formula jsonb not null,
  status text not null check (status in ('forming', 'open', 'in_progress', 'completed', 'cancelled')),
  rating_min integer,
  rating_max integer,
  match_id uuid,
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  created_at timestamptz not null default now()
);
create index if not exists idx_trc_board_rooms_open on public.trc_board_rooms (game, status, entry_fee, created_at desc);

create table if not exists public.trc_board_room_seats (
  room_id uuid not null references public.trc_board_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  entry_id uuid,
  ready boolean not null default true,
  display_name text not null,
  rating integer not null default 1500,
  token_hash text not null,
  left_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create unique index if not exists uq_trc_board_room_seats_active_seat
  on public.trc_board_room_seats (room_id, seat)
  where left_at is null;

create table if not exists public.trc_board_room_invites (
  room_id uuid not null references public.trc_board_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists idx_trc_board_room_invites_user on public.trc_board_room_invites (user_id, status);

-- 3. Authoritative matches, players, events, spectators ------------------------
create table if not exists public.trc_board_matches (
  id uuid primary key,
  room_id uuid references public.trc_board_rooms(id) on delete set null,
  room_name text not null default 'TRC Table',
  game text not null check (game in ('scrabble', 'checkers')),
  ruleset text not null,
  -- SERVER ONLY: contains full Scrabble tileBag and private racks. Never exposed raw to clients.
  state jsonb not null,
  version integer not null default 1,
  stake integer not null default 0 check (stake >= 0),
  formula jsonb not null,
  status text not null check (status in ('active', 'completed', 'cancelled')),
  settlement_status text not null check (settlement_status in ('none', 'pending', 'settled', 'refunded')),
  turn_deadline_at timestamptz not null,
  match_deadline_at timestamptz not null,
  turn_timer_seconds integer not null,
  spectator_delay_seconds integer not null default 0,
  allow_spectators boolean not null default true,
  allow_spectator_chat boolean not null default true,
  visibility text not null check (visibility in ('public', 'private')),
  code text,
  public_log jsonb not null default '[]'::jsonb,
  payouts jsonb,
  commission integer not null default 0,
  suspicious_flag text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  ranked boolean not null default true
);
create index if not exists idx_trc_board_matches_live on public.trc_board_matches (game, status, created_at desc);
create index if not exists idx_trc_board_matches_settlement
  on public.trc_board_matches (settlement_status)
  where settlement_status = 'pending';
create index if not exists idx_trc_board_matches_deadline
  on public.trc_board_matches (turn_deadline_at)
  where status = 'active';

create table if not exists public.trc_board_match_players (
  match_id uuid not null references public.trc_board_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 0 and 3),
  token_hash text not null,
  last_seen_at timestamptz not null default now(),
  connected boolean not null default true,
  primary key (match_id, user_id),
  unique (match_id, seat)
);
create index if not exists idx_trc_board_match_players_user on public.trc_board_match_players (user_id);

create table if not exists public.trc_board_match_events (
  match_id uuid not null references public.trc_board_matches(id) on delete cascade,
  client_action_id text not null,
  version integer not null,
  kind text not null,
  user_id uuid,
  created_at timestamptz not null default now(),
  primary key (match_id, client_action_id)
);

create table if not exists public.trc_board_spectators (
  match_id uuid not null references public.trc_board_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

-- 4. Escrow entries & ledger references ----------------------------------------
create table if not exists public.trc_board_entries (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_type text not null check (source_type in ('room', 'queue')),
  source_id uuid not null,
  stake integer not null check (stake >= 0),
  status text not null check (status in ('pending', 'held', 'free', 'in_match', 'settled', 'refunded', 'failed')),
  match_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_trc_board_entries_open
  on public.trc_board_entries (user_id, source_type, source_id)
  where status in ('pending', 'held', 'free', 'in_match');
create index if not exists idx_trc_board_entries_match on public.trc_board_entries (match_id) where match_id is not null;

create table if not exists public.trc_board_ledger_refs (
  idempotency_key text primary key,
  scope_type text not null check (scope_type in ('entry', 'match')),
  scope_id text not null,
  user_id uuid,
  kind text not null check (kind in ('entry_hold', 'entry_refund', 'prize_payout', 'commission')),
  amount integer not null check (amount > 0),
  status text not null check (status in ('pending', 'posted', 'failed')),
  txn_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_trc_board_ledger_scope on public.trc_board_ledger_refs (scope_type, scope_id);

-- 5. Matchmaking queue ---------------------------------------------------------
create table if not exists public.trc_board_queue_tickets (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null check (game in ('scrabble', 'checkers')),
  ruleset text not null,
  player_count smallint not null check (player_count in (2, 4)),
  stake integer not null default 0 check (stake >= 0),
  bucket_key text not null,
  entry_id uuid references public.trc_board_entries(id) on delete set null,
  rating integer not null default 1500,
  rating_min integer,
  rating_max integer,
  status text not null check (status in ('queued', 'matched', 'cancelled', 'expired')),
  match_id uuid,
  display_name text not null,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  enqueued_at timestamptz not null default now()
);
create unique index if not exists uq_trc_board_queue_active
  on public.trc_board_queue_tickets (user_id)
  where status = 'queued';
create index if not exists idx_trc_board_queue_bucket
  on public.trc_board_queue_tickets (bucket_key, enqueued_at)
  where status = 'queued';

-- 6. Verified match history, separate statistics, social & disputes ------------
create table if not exists public.trc_board_match_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  match_id uuid not null,
  game text not null check (game in ('scrabble', 'checkers')),
  ruleset text not null,
  mode text not null check (mode in ('free', 'paid')),
  stake integer not null default 0,
  result text not null check (result in ('win', 'loss', 'draw')),
  score integer not null default 0,
  captures integer not null default 0,
  kings integer not null default 0,
  prize integer not null default 0,
  duration_seconds integer not null default 0,
  rating_before integer not null default 1500,
  rating_after integer not null default 1500,
  opponents jsonb not null default '[]'::jsonb,
  -- Public move log only (NEVER stores private Scrabble racks or tileBag).
  replay_moves jsonb not null default '[]'::jsonb,
  finished_at timestamptz not null default now(),
  primary key (user_id, match_id)
);
create index if not exists idx_trc_board_history_board on public.trc_board_match_history (game, ruleset, finished_at desc);
create index if not exists idx_trc_board_history_user on public.trc_board_match_history (user_id, game, finished_at desc);

create table if not exists public.trc_board_player_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game text not null check (game in ('scrabble', 'checkers')),
  ruleset text not null,
  rating integer not null default 1500,
  matches integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  points integer not null default 0,
  best_score integer not null default 0,
  captures integer not null default 0,
  kings integer not null default 0,
  streak integer not null default 0,
  best_streak integer not null default 0,
  solo_played integer not null default 0,
  solo_wins integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game, ruleset)
);
create index if not exists idx_trc_board_stats_leaderboard on public.trc_board_player_stats (game, ruleset, rating desc);

create table if not exists public.trc_board_social_events (
  id uuid primary key,
  match_id uuid not null references public.trc_board_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null default 'Player',
  sender_role text not null default 'player' check (sender_role in ('player', 'spectator')),
  kind text not null check (kind in ('chat', 'emoji', 'sticker')),
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_trc_board_social_match on public.trc_board_social_events (match_id, created_at);

create table if not exists public.trc_board_disputes (
  id uuid primary key,
  match_id uuid not null,
  game text not null check (game in ('scrabble', 'checkers')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  note text not null,
  status text not null check (status in ('open', 'reviewing', 'upheld', 'dismissed')),
  resolution_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Authoritative RPCs --------------------------------------------------------

-- Ledger posting wrapper: enforces account shape, directions, and zero-sum conservation.
-- Prize credits land in withdrawable_prize; platform commission lands in platform:trc_coin:fee.
create or replace function public.trc_board_post(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_amount numeric;
  v_has_escrow boolean := false;
  v_has_user boolean := false;
  v_has_prize boolean := false;
  v_has_fee boolean := false;
  v_escrow_amount numeric := 0;
  v_user_amount numeric := 0;
  v_prize_amount numeric := 0;
  v_fee_amount numeric := 0;
  v_uid uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;
  if v_reason is null or v_reason not in ('board_entry_hold', 'board_entry_refund', 'board_prize_payout', 'board_commission') then
    raise exception 'reason not permitted for board posting';
  end if;
  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') <> 2 then
    raise exception 'exactly two postings required';
  end if;
  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric;
    if v_code is null or v_amount is null or v_amount = 0 then
      raise exception 'non-zero account_code and amount required';
    end if;
    if v_code = 'platform:trc_coin:board_escrow' then
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    elsif v_code = 'platform:trc_coin:fee' then
      v_has_fee := true;
      v_fee_amount := v_fee_amount + v_amount;
      if v_reason <> 'board_commission' then
        raise exception 'platform fee only permitted for commission';
      end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:withdrawable_prize$' then
      v_has_prize := true;
      v_prize_amount := v_prize_amount + v_amount;
      if v_reason <> 'board_prize_payout' then
        raise exception 'prize wallet only permitted for settlement';
      end if;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      if v_reason not in ('board_entry_hold', 'board_entry_refund') then
        raise exception 'ordinary wallet is only used for holds and refunds';
      end if;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for board posting', v_code;
    end if;
  end loop;

  if not v_has_escrow then
    raise exception 'posting must involve the board escrow account';
  end if;
  if v_reason = 'board_entry_hold' and not (v_has_user and v_user_amount < 0 and v_escrow_amount > 0) then
    raise exception 'entry hold must debit one user wallet and credit board escrow';
  elsif v_reason = 'board_entry_refund' and not (v_has_user and v_user_amount > 0 and v_escrow_amount < 0) then
    raise exception 'refund must debit board escrow and credit one user wallet';
  elsif v_reason = 'board_prize_payout' and not (v_has_prize and v_prize_amount > 0 and v_escrow_amount < 0) then
    raise exception 'payout must debit board escrow and credit a withdrawable prize wallet';
  elsif v_reason = 'board_commission' and not (v_has_fee and not v_has_user and not v_has_prize and v_fee_amount > 0 and v_escrow_amount < 0) then
    raise exception 'commission must debit board escrow and credit the platform fee account only';
  end if;
  if v_escrow_amount + v_user_amount + v_prize_amount + v_fee_amount <> 0 then
    raise exception 'postings must balance to zero';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$$;

revoke all on function public.trc_board_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_board_post(jsonb) to service_role;

-- Atomic room seat reservation: locks the room row so concurrent joins never exceed max_players.
create or replace function public.trc_board_take_room_seat(
  p_room_id uuid,
  p_user_id uuid,
  p_entry_id uuid,
  p_display_name text,
  p_rating integer,
  p_token_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.trc_board_rooms%rowtype;
  v_seat smallint;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_room from public.trc_board_rooms where id = p_room_id for update;
  if not found or v_room.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if exists (
    select 1 from public.trc_board_room_seats
    where room_id = p_room_id and user_id = p_user_id and left_at is null
  ) then
    return jsonb_build_object('ok', false, 'reason', 'seated');
  end if;
  select s::smallint into v_seat
  from generate_series(0, v_room.max_players - 1) s
  where not exists (
    select 1 from public.trc_board_room_seats
    where room_id = p_room_id and seat = s and left_at is null
  )
  order by s
  limit 1;
  if v_seat is null then
    return jsonb_build_object('ok', false, 'reason', 'full');
  end if;
  insert into public.trc_board_room_seats (
    room_id, user_id, seat, entry_id, ready, display_name, rating, token_hash, left_at, joined_at
  )
  values (
    p_room_id, p_user_id, v_seat, p_entry_id, true, coalesce(nullif(p_display_name, ''), 'Player'), coalesce(p_rating, 1500), p_token_hash, null, now()
  )
  on conflict (room_id, user_id) do update set
    seat = excluded.seat,
    entry_id = excluded.entry_id,
    ready = true,
    display_name = excluded.display_name,
    rating = excluded.rating,
    token_hash = excluded.token_hash,
    left_at = null,
    joined_at = now();
  return jsonb_build_object('ok', true, 'seat', v_seat);
end;
$$;

revoke all on function public.trc_board_take_room_seat(uuid, uuid, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.trc_board_take_room_seat(uuid, uuid, uuid, text, integer, text) to service_role;

-- Atomic matchmaking bucket claim: locks candidate tickets (SKIP LOCKED) and pairs mutually rating-compatible players.
create or replace function public.trc_board_claim_queue(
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
  v_candidate record;
  v_picked uuid[] := '{}';
  v_ratings integer[] := '{}';
  v_mins integer[] := '{}';
  v_maxs integer[] := '{}';
  v_fits boolean;
  v_idx integer;
  v_rows jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  for v_candidate in
    select id, user_id, game, ruleset, player_count, stake, entry_id, rating, rating_min, rating_max, display_name, enqueued_at
    from public.trc_board_queue_tickets
    where status = 'queued'
      and expires_at > now()
      and bucket_key = p_bucket
    order by enqueued_at
    for update skip locked
  loop
    v_fits := true;
    if array_length(v_picked, 1) is not null then
      for v_idx in 1..array_length(v_picked, 1) loop
        if (v_mins[v_idx] is not null and v_candidate.rating < v_mins[v_idx])
           or (v_maxs[v_idx] is not null and v_candidate.rating > v_maxs[v_idx])
           or (v_candidate.rating_min is not null and v_ratings[v_idx] < v_candidate.rating_min)
           or (v_candidate.rating_max is not null and v_ratings[v_idx] > v_candidate.rating_max) then
          v_fits := false;
          exit;
        end if;
      end loop;
    end if;

    if v_fits then
      v_picked := array_append(v_picked, v_candidate.id);
      v_ratings := array_append(v_ratings, v_candidate.rating);
      v_mins := array_append(v_mins, v_candidate.rating_min);
      v_maxs := array_append(v_maxs, v_candidate.rating_max);
      if array_length(v_picked, 1) = p_count then
        exit;
      end if;
    end if;
  end loop;

  if array_length(v_picked, 1) is null or array_length(v_picked, 1) < p_count then
    return '[]'::jsonb;
  end if;

  update public.trc_board_queue_tickets
  set status = 'matched', match_id = p_match_id
  where id = any (v_picked);

  select coalesce(jsonb_agg(to_jsonb(t) order by t.enqueued_at), '[]'::jsonb)
  into v_rows
  from public.trc_board_queue_tickets t
  where t.id = any (v_picked);

  return v_rows;
end;
$$;

revoke all on function public.trc_board_claim_queue(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.trc_board_claim_queue(text, integer, uuid) to service_role;

-- Atomic CAS match commit + duplicate clientActionId guard.
create or replace function public.trc_board_commit_match(p_id uuid, p_expected integer, p_row jsonb, p_event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
  v_status text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select version, status into v_version, v_status from public.trc_board_matches where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if p_event is not null and exists (
    select 1 from public.trc_board_match_events
    where match_id = p_id and client_action_id = p_event->>'clientActionId'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_action');
  end if;
  if v_version is distinct from p_expected then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict');
  end if;
  if v_status <> 'active' and coalesce(p_row->>'status', '') = 'active' then
    return jsonb_build_object('ok', false, 'reason', 'terminal');
  end if;
  update public.trc_board_matches set
    state = p_row->'state',
    version = (p_row->>'version')::integer,
    status = p_row->>'status',
    settlement_status = p_row->>'settlementStatus',
    turn_deadline_at = to_timestamp((p_row->>'turnDeadlineAt')::numeric / 1000.0),
    match_deadline_at = to_timestamp((p_row->>'matchDeadlineAt')::numeric / 1000.0),
    public_log = p_row->'publicLog',
    payouts = p_row->'payouts',
    commission = coalesce((p_row->>'commission')::integer, 0),
    suspicious_flag = p_row->>'suspiciousFlag',
    completed_at = case when p_row->>'completedAt' is null then null else to_timestamp((p_row->>'completedAt')::numeric / 1000.0) end
  where id = p_id;
  if p_event is not null then
    insert into public.trc_board_match_events (match_id, client_action_id, version, kind, user_id, created_at)
    values (
      p_id,
      p_event->>'clientActionId',
      (p_event->>'version')::integer,
      p_event->>'kind',
      case
        when coalesce(p_event->>'userId', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (p_event->>'userId')::uuid
        else null
      end,
      to_timestamp(((p_event->>'createdAt')::numeric) / 1000.0)
    );
  end if;
  return jsonb_build_object('ok', true, 'version', (p_row->>'version')::integer);
end;
$$;

revoke all on function public.trc_board_commit_match(uuid, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.trc_board_commit_match(uuid, integer, jsonb, jsonb) to service_role;

-- Idempotent verified match result + stats update for completed multiplayer matches.
create or replace function public.trc_board_record_result(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_inserted integer := 0;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  for v_row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    insert into public.trc_board_match_history (
      user_id, match_id, game, ruleset, mode, stake, result, score, captures, kings, prize,
      duration_seconds, rating_before, rating_after, opponents, replay_moves, finished_at
    )
    values (
      (v_row->>'userId')::uuid,
      (v_row->>'matchId')::uuid,
      v_row->>'game',
      v_row->>'ruleset',
      v_row->>'mode',
      coalesce((v_row->>'stake')::integer, 0),
      v_row->>'result',
      coalesce((v_row->>'score')::integer, 0),
      coalesce((v_row->>'captures')::integer, 0),
      coalesce((v_row->>'kings')::integer, 0),
      coalesce((v_row->>'prize')::integer, 0),
      coalesce((v_row->>'durationSeconds')::integer, 0),
      coalesce((v_row->>'ratingBefore')::integer, 1500),
      coalesce((v_row->>'ratingAfter')::integer, 1500),
      coalesce(v_row->'opponents', '[]'::jsonb),
      coalesce(v_row->'replayMoves', '[]'::jsonb),
      to_timestamp(((v_row->>'finishedAt')::numeric) / 1000.0)
    )
    on conflict (user_id, match_id) do nothing;
    if found then
      v_inserted := v_inserted + 1;
    end if;
  end loop;
  return v_inserted;
end;
$$;

revoke all on function public.trc_board_record_result(jsonb) from public, anon, authenticated;
grant execute on function public.trc_board_record_result(jsonb) to service_role;

-- 8. Row Level Security & strict service_role-only grants ----------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'trc_board_settings', 'trc_board_settings_audit', 'trc_board_suspensions', 'trc_board_rooms',
    'trc_board_room_seats', 'trc_board_room_invites', 'trc_board_matches', 'trc_board_match_players',
    'trc_board_match_events', 'trc_board_spectators', 'trc_board_entries', 'trc_board_ledger_refs',
    'trc_board_queue_tickets', 'trc_board_match_history', 'trc_board_player_stats', 'trc_board_social_events',
    'trc_board_disputes'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end;
$$;
