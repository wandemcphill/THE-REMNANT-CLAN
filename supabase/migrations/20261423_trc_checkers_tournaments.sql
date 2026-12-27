-- TRC Checkers single-elimination tournaments: registration, brackets, byes and escrowed prize progression.
-- Tournament entry stakes reuse the board-game escrow ledger; individual bracket matches remain free 1v1 Checkers rooms.

alter table public.trc_board_entries
  drop constraint if exists trc_board_entries_source_type_check;

alter table public.trc_board_entries
  add constraint trc_board_entries_source_type_check
  check (source_type in ('room', 'queue', 'tournament'));

create table if not exists public.trc_board_tournaments (
  id uuid primary key,
  organiser_user_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (length(btrim(name)) between 3 and 80),
  visibility text not null check (visibility in ('public', 'private')),
  access_code text unique,
  ruleset text not null,
  entry_fee integer not null default 0 check (entry_fee >= 0),
  max_entrants smallint not null check (max_entrants between 2 and 64),
  prize_formula jsonb not null,
  status text not null check (status in ('registration', 'live', 'settling', 'completed', 'cancelled')),
  current_round smallint not null default 0 check (current_round >= 0),
  champion_user_id uuid references public.profiles(id) on delete set null,
  settlement_status text not null default 'none' check (settlement_status in ('none', 'pending', 'settled')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  check (
    (visibility = 'public' and access_code is null)
    or
    (visibility = 'private' and nullif(btrim(access_code), '') is not null)
  )
);

create index if not exists idx_trc_board_tournaments_discovery
  on public.trc_board_tournaments (status, visibility, created_at desc);

create table if not exists public.trc_board_tournament_entries (
  id uuid primary key,
  tournament_id uuid not null references public.trc_board_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  entry_id uuid not null references public.trc_board_entries(id) on delete restrict,
  seed smallint not null check (seed between 1 and 64),
  rating integer not null default 1500,
  status text not null check (status in ('registered', 'active', 'eliminated', 'champion', 'withdrawn')),
  joined_at timestamptz not null default now(),
  final_place smallint check (final_place between 1 and 64),
  unique (tournament_id, user_id),
  unique (tournament_id, seed),
  unique (entry_id)
);

create index if not exists idx_trc_board_tournament_entries_tournament
  on public.trc_board_tournament_entries (tournament_id, seed);

create table if not exists public.trc_board_tournament_matches (
  id uuid primary key,
  tournament_id uuid not null references public.trc_board_tournaments(id) on delete cascade,
  match_key text not null,
  round_number smallint not null check (round_number between 1 and 7),
  match_number smallint not null check (match_number between 1 and 64),
  label text not null,
  status text not null check (status in ('pending', 'ready', 'creating', 'live', 'completed', 'bye', 'cancelled')),
  slot_one_user_id uuid references public.profiles(id) on delete set null,
  slot_two_user_id uuid references public.profiles(id) on delete set null,
  slot_one_ready boolean not null default false,
  slot_two_ready boolean not null default false,
  winner_user_id uuid references public.profiles(id) on delete set null,
  loser_user_id uuid references public.profiles(id) on delete set null,
  winner_next_match_id uuid references public.trc_board_tournament_matches(id) on delete set null,
  winner_next_slot smallint check (winner_next_slot in (1, 2)),
  loser_next_match_id uuid references public.trc_board_tournament_matches(id) on delete set null,
  loser_next_slot smallint check (loser_next_slot in (1, 2)),
  board_room_id uuid references public.trc_board_rooms(id) on delete set null,
  board_match_id uuid unique references public.trc_board_matches(id) on delete set null,
  room_code text,
  progression_advanced boolean not null default false,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (tournament_id, match_key),
  check (slot_one_user_id is null or slot_one_user_id <> slot_two_user_id),
  check (
    status <> 'live'
    or (board_match_id is not null and slot_one_user_id is not null and slot_two_user_id is not null)
  )
);

create index if not exists idx_trc_board_tournament_matches_order
  on public.trc_board_tournament_matches (tournament_id, round_number, match_number);
create index if not exists idx_trc_board_tournament_matches_live
  on public.trc_board_tournament_matches (status)
  where status in ('creating', 'live');

alter table public.trc_board_tournaments enable row level security;
alter table public.trc_board_tournament_entries enable row level security;
alter table public.trc_board_tournament_matches enable row level security;

revoke all on public.trc_board_tournaments from anon, authenticated;
revoke all on public.trc_board_tournament_entries from anon, authenticated;
revoke all on public.trc_board_tournament_matches from anon, authenticated;
grant all on public.trc_board_tournaments to service_role;
grant all on public.trc_board_tournament_entries to service_role;
grant all on public.trc_board_tournament_matches to service_role;

-- Capacity reservation is serialized by locking the tournament row. The entry
-- ledger hold is created first; if this function rejects, the server refunds it.
create or replace function public.trc_board_register_tournament_entry(
  p_tournament_id uuid,
  p_user_id uuid,
  p_entry jsonb,
  p_access_code text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tournament public.trc_board_tournaments%rowtype;
  v_count integer;
  v_seed smallint;
begin
  select * into v_tournament
  from public.trc_board_tournaments
  where id = p_tournament_id
  for update;

  if not found or v_tournament.status <> 'registration' then
    return jsonb_build_object('ok', false, 'reason', 'closed');
  end if;
  if v_tournament.visibility = 'private'
     and upper(coalesce(p_access_code, '')) <> v_tournament.access_code then
    return jsonb_build_object('ok', false, 'reason', 'code');
  end if;
  if exists (
    select 1 from public.trc_board_tournament_entries
    where tournament_id = p_tournament_id and user_id = p_user_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;

  select count(*) into v_count
  from public.trc_board_tournament_entries
  where tournament_id = p_tournament_id and status <> 'withdrawn';
  if v_count >= v_tournament.max_entrants then
    return jsonb_build_object('ok', false, 'reason', 'full');
  end if;

  select (coalesce(max(seed), 0) + 1)::smallint into v_seed
  from public.trc_board_tournament_entries
  where tournament_id = p_tournament_id;

  insert into public.trc_board_tournament_entries (
    id, tournament_id, user_id, entry_id, seed, rating, status, joined_at, final_place
  )
  values (
    (p_entry->>'id')::uuid,
    p_tournament_id,
    p_user_id,
    (p_entry->>'entry_id')::uuid,
    v_seed,
    coalesce((p_entry->>'rating')::integer, 1500),
    coalesce(p_entry->>'status', 'registered'),
    coalesce((p_entry->>'joined_at')::timestamptz, now()),
    null
  );

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.trc_board_register_tournament_entry(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.trc_board_register_tournament_entry(uuid, uuid, jsonb, text) to service_role;
