-- =============================================================================
-- 20261316: Lagos Property Tycoon
--   1. widen game_type CHECKs on trc_arena_matches / trc_tournaments (+ property_tycoon)
--   2. rooms, seats (server-issued session token hashes), ledger reference rows,
--      tournament tables (multi-player tables layered on trc_tournament_*)
--   3. chat channel column (players / spectators / public) with leak-proof read policies
--   4. escrow account + an escrow-scoped posting wrapper around trc_coin_post_transaction
--
-- Reuses: trc_arena_matches / events / participants / chat, trc_tournaments / stages / entries /
-- fixtures, trc_coin_* ledger. All writes go through the service-role server path; clients get
-- read-only, column-limited access to the non-secret room/seat columns.
--
-- ROLLBACK (manual, in this order):
--   drop function if exists public.trc_property_tycoon_post(jsonb);
--   drop table if exists public.trc_property_tournament_tables;
--   drop table if exists public.trc_property_tournament_meta;
--   drop table if exists public.trc_property_ledger_refs;
--   drop table if exists public.trc_property_room_seats;
--   drop table if exists public.trc_property_rooms;
--   alter table public.trc_arena_chat_messages drop column if exists channel;
--   -- restore the previous trc_arena_chat_read policy (see 20261273) and re-add the 8-value
--   -- game_type CHECKs from 20261296 (only possible when no property_tycoon rows exist).
--   -- The escrow account row is intentionally kept (ledger rows are immutable); it must hold 0.
-- =============================================================================

-- 1. game_type constraints -----------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where conrelid in (
      'public.trc_arena_matches'::regclass,
      'public.trc_tournaments'::regclass
    )
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%game_type%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.trc_tournaments
  add constraint trc_tournaments_game_type_check
  check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop',
    'penalty_clash', 'box_battle', 'chase', 'property_tycoon'
  ));

alter table public.trc_arena_matches
  add constraint trc_arena_matches_game_type_check
  check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop',
    'penalty_clash', 'box_battle', 'chase', 'property_tycoon'
  ));

-- 2. Rooms and seats -----------------------------------------------------------
create table if not exists public.trc_property_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6,8}$'),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  visibility text not null default 'public' check (visibility in ('public', 'private', 'invite')),
  mode text not null default 'FRIENDLY' check (mode in ('FRIENDLY', 'EQUAL_CAPITAL', 'CAPITALIST')),
  objective text not null default 'TIMED_CHAMPIONSHIP'
    check (objective in ('TIMED_CHAMPIONSHIP', 'BANKRUPTCY_CHAMPIONSHIP')),
  prize_structure text not null default 'WINNER_TAKES_ALL'
    check (prize_structure in ('WINNER_TAKES_ALL', 'TOP_THREE_SPLIT')),
  duration_sec integer not null default 1800 check (duration_sec between 0 and 14400),
  turn_timer_sec integer not null default 60 check (turn_timer_sec between 10 and 300),
  season_interval_sec integer not null default 120 check (season_interval_sec between 5 and 3600),
  entry_trc integer not null default 0 check (entry_trc between 0 and 100000),
  min_players smallint not null default 2 check (min_players between 2 and 6),
  max_players smallint not null default 6 check (max_players between 2 and 6),
  status text not null default 'lobby'
    check (status in ('lobby', 'starting', 'in_progress', 'completed', 'cancelled')),
  match_id uuid references public.trc_arena_matches(id) on delete set null,
  tournament_id uuid references public.trc_tournaments(id) on delete set null,
  invited_user_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  expires_at timestamptz not null default (now() + interval '2 hours'),
  settled_at timestamptz,
  check (max_players >= min_players),
  -- real-value rooms always carry a stake; Friendly never does
  check ((mode = 'FRIENDLY' and entry_trc = 0) or (mode <> 'FRIENDLY' and entry_trc >= 1))
);

create index if not exists idx_trc_property_rooms_public
  on public.trc_property_rooms (status, visibility, created_at desc);
create index if not exists idx_trc_property_rooms_host on public.trc_property_rooms (host_user_id);
create index if not exists idx_trc_property_rooms_match on public.trc_property_rooms (match_id)
  where match_id is not null;

create table if not exists public.trc_property_room_seats (
  room_id uuid not null references public.trc_property_rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 1 and 6),
  display_name text not null,
  ready boolean not null default false,
  connected boolean not null default true,
  forfeited boolean not null default false,
  entry_posted boolean not null default false,
  last_heartbeat_at timestamptz not null default now(),
  -- Only a SHA-256 hash of the server-issued seat token is stored; the token itself is never persisted.
  session_token_hash text,
  session_expires_at timestamptz,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (room_id, user_id)
);

create unique index if not exists uq_trc_property_seats_active_seat
  on public.trc_property_room_seats (room_id, seat) where left_at is null;

create index if not exists idx_trc_property_seats_user on public.trc_property_room_seats (user_id)
  where left_at is null;

-- Multi-player tournament tables layered on the existing trc_tournament_* tables
-- (entries = registration, stages = heats/final, fixtures = one row per table for bracket display).
create table if not exists public.trc_property_tournament_tables (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_tournaments(id) on delete cascade,
  stage_id uuid references public.trc_tournament_stages(id) on delete set null,
  fixture_id uuid references public.trc_tournament_fixtures(id) on delete set null,
  round_number smallint not null check (round_number >= 1),
  table_number smallint not null check (table_number >= 1),
  player_ids uuid[] not null,
  advancing_count smallint not null check (advancing_count >= 1),
  room_id uuid references public.trc_property_rooms(id) on delete set null,
  arena_match_id uuid references public.trc_arena_matches(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'live', 'completed')),
  advanced_user_ids uuid[] not null default '{}',
  unique (tournament_id, round_number, table_number),
  check (cardinality(player_ids) between 2 and 6)
);

create table if not exists public.trc_property_tournament_meta (
  tournament_id uuid primary key references public.trc_tournaments(id) on delete cascade,
  max_entrants smallint not null default 32 check (max_entrants between 2 and 32),
  current_round smallint not null default 0,
  final_ranking uuid[]
);
create table if not exists public.trc_property_ledger_refs (
  id uuid primary key default gen_random_uuid(),
  match_id text not null,
  user_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('entry', 'topup', 'settle', 'refund')),
  request_id text not null,
  amount_trc numeric(24, 4) not null check (amount_trc > 0),
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'posted', 'failed')),
  txn_id uuid,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trc_property_ledger_refs_match on public.trc_property_ledger_refs (match_id);

-- RLS: server (service role) writes; clients may read only non-secret room/seat columns.
alter table public.trc_property_rooms enable row level security;
alter table public.trc_property_room_seats enable row level security;
alter table public.trc_property_tournament_tables enable row level security;
alter table public.trc_property_tournament_meta enable row level security;
alter table public.trc_property_ledger_refs enable row level security;

revoke all on public.trc_property_rooms, public.trc_property_room_seats,
  public.trc_property_tournament_tables, public.trc_property_tournament_meta,
  public.trc_property_ledger_refs from public, anon, authenticated;
grant all on public.trc_property_rooms, public.trc_property_room_seats,
  public.trc_property_tournament_tables, public.trc_property_tournament_meta,
  public.trc_property_ledger_refs to service_role;

grant select (id, code, host_user_id, visibility, mode, objective, prize_structure, duration_sec,
  turn_timer_sec, season_interval_sec, entry_trc, min_players, max_players, status, match_id,
  tournament_id, created_at, started_at)
  on public.trc_property_rooms to authenticated;
grant select (room_id, user_id, seat, display_name, ready, connected, joined_at, left_at)
  on public.trc_property_room_seats to authenticated;
grant select on public.trc_property_tournament_tables to authenticated;
grant select on public.trc_property_tournament_meta to authenticated;

drop policy if exists trc_property_rooms_read on public.trc_property_rooms;
create policy trc_property_rooms_read on public.trc_property_rooms
  for select to authenticated
  using (
    visibility = 'public'
    or host_user_id = (select auth.uid())
    or (select auth.uid()) = any (invited_user_ids)
    or exists (
      select 1 from public.trc_property_room_seats s
      where s.room_id = trc_property_rooms.id and s.user_id = (select auth.uid()) and s.left_at is null
    )
    or (select private.is_staff())
  );

drop policy if exists trc_property_seats_read on public.trc_property_room_seats;
create policy trc_property_seats_read on public.trc_property_room_seats
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.trc_property_rooms r
      where r.id = trc_property_room_seats.room_id and r.visibility = 'public'
    )
    or (select private.is_staff())
  );

drop policy if exists trc_property_tables_read on public.trc_property_tournament_tables;
create policy trc_property_tables_read on public.trc_property_tournament_tables
  for select to authenticated using (true);

-- 3. Chat channels -------------------------------------------------------------
alter table public.trc_arena_chat_messages
  add column if not exists channel text not null default 'public'
  check (channel in ('public', 'players', 'spectators'));

create index if not exists idx_trc_arena_chat_channel
  on public.trc_arena_chat_messages (match_id, channel, created_at desc);

-- 'players' chat is visible ONLY to seated participants (and staff): never to spectators or anon.
-- 'spectators' chat is visible to signed-in NON-participants only; 'public' keeps the pre-existing behaviour.
drop policy if exists trc_arena_chat_read on public.trc_arena_chat_messages;
create policy trc_arena_chat_read on public.trc_arena_chat_messages
  for select to anon, authenticated
  using (
    (is_deleted = false or (select private.is_staff()))
    and (
      channel = 'public'
      or (channel = 'spectators' and (select auth.uid()) is not null and not exists (
        select 1 from public.trc_arena_participants p2
        where p2.match_id = trc_arena_chat_messages.match_id and p2.user_id = (select auth.uid())
      ))
      or (channel = 'players' and (
        (select private.is_staff())
        or exists (
          select 1 from public.trc_arena_participants p
          where p.match_id = trc_arena_chat_messages.match_id and p.user_id = (select auth.uid())
        )
      ))
    )
  );

-- Direct client inserts stay limited to the public channel; players/spectators channels are
-- written only by the server route (service role), which enforces the role split.
drop policy if exists trc_arena_chat_insert on public.trc_arena_chat_messages;
create policy trc_arena_chat_insert on public.trc_arena_chat_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and channel = 'public'
    and is_commentary = false
    and is_deleted = false
    and deleted_by is null
    and not exists (
      select 1 from public.trc_arena_chat_bans b
      where b.match_id = trc_arena_chat_messages.match_id
        and b.user_id = (select auth.uid())
        and (b.expires_at is null or b.expires_at > now())
    )
  );

-- 4. Escrow account + escrow-scoped posting wrapper ---------------------------------
insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:property_tycoon_escrow', null, 'system', 'trc_coin', false,
  jsonb_build_object('role', 'escrow', 'game', 'property_tycoon')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code = 'platform:trc_coin:property_tycoon_escrow'
on conflict (account_id) do nothing;

-- The only way the app posts Property Tycoon money. Refuses anything that is not
--   user wallet <-> property_tycoon_escrow  or  escrow -> platform fee / winners' prize wallets
-- and anything outside an allow-list of reasons. Service-role/finance worker only.
create or replace function public.trc_property_tycoon_post(p_payload jsonb)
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
  v_txn jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_reason is null or v_reason not in (
    'property_tycoon_entry', 'property_tycoon_topup', 'property_tycoon_topup_reversal',
    'property_tycoon_settlement', 'property_tycoon_refund'
  ) then
    raise exception 'reason not permitted for property tycoon posting';
  end if;

  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') < 2 then
    raise exception 'at least two postings required';
  end if;

  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    if v_code is null then
      raise exception 'account_code required (account_id postings are not permitted)';
    end if;
    if v_code = 'platform:trc_coin:property_tycoon_escrow' then
      v_has_escrow := true;
    elsif v_code = 'platform:trc_coin:fee' then
      if v_reason <> 'property_tycoon_settlement' then
        raise exception 'fee account only permitted for settlement';
      end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin(:withdrawable_prize)?$' then
      if v_code like '%:withdrawable_prize' and v_reason <> 'property_tycoon_settlement' then
        raise exception 'prize wallet only permitted for settlement';
      end if;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for property tycoon posting', v_code;
    end if;
  end loop;

  if not v_has_escrow then
    raise exception 'posting must involve the property tycoon escrow account';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(p_payload);
  return v_txn;
end;
$function$;

revoke all on function public.trc_property_tycoon_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_property_tycoon_post(jsonb) to service_role;
