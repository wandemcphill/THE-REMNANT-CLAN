-- Durable TRC Danfo Multiplayer Road Challenge Race Rooms & Participants
-- Additive migration; does NOT modify trc_coin wallets or existing career/season tables.

create table if not exists public.trc_danfo_races (
  room_id text primary key,
  room_code text not null unique check (char_length(room_code) = 6),
  preset_id text not null,
  title text not null,
  from_node_id text not null,
  to_node_id text not null,
  host_player_id uuid not null references public.profiles(id) on delete cascade,
  seed integer not null,
  weather text not null default 'clear',
  season_label text not null default 'Dry Season',
  status text not null default 'lobby' check (status in ('lobby', 'countdown', 'racing', 'completed')),
  total_distance_m integer not null default 0 check (total_distance_m >= 0),
  created_at timestamptz not null default now(),
  starts_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_trc_danfo_races_status_created
  on public.trc_danfo_races (status, created_at desc);

create index if not exists idx_trc_danfo_races_host
  on public.trc_danfo_races (host_player_id);

create table if not exists public.trc_danfo_race_participants (
  room_id text not null references public.trc_danfo_races(room_id) on delete cascade,
  player_id text not null,
  auth_user_id uuid references public.profiles(id) on delete cascade,
  driver_name text not null,
  vehicle_class text not null default 'yellow_danfo',
  route_label text not null default '',
  distance_remaining_m integer not null default 0 check (distance_remaining_m >= 0),
  eta_minutes integer not null default 0 check (eta_minutes >= 0),
  speed_kmh double precision not null default 0 check (speed_kmh >= 0),
  connected boolean not null default true,
  is_simulated_ai boolean not null default false,
  joined_at timestamptz not null default now(),
  last_sync_at timestamptz not null default now(),
  finished_at timestamptz,
  rank integer check (rank is null or rank >= 1),
  primary key (room_id, player_id)
);

create index if not exists idx_trc_danfo_race_participants_room_rank
  on public.trc_danfo_race_participants (room_id, rank);

create index if not exists idx_trc_danfo_race_participants_auth_user
  on public.trc_danfo_race_participants (auth_user_id);

alter table public.trc_danfo_races enable row level security;
alter table public.trc_danfo_race_participants enable row level security;

revoke all on public.trc_danfo_races from public;
revoke all on public.trc_danfo_race_participants from public;

grant select, insert, update, delete on public.trc_danfo_races to authenticated;
grant select, insert, update, delete on public.trc_danfo_race_participants to authenticated;

grant all on public.trc_danfo_races to service_role;
grant all on public.trc_danfo_race_participants to service_role;

drop policy if exists trc_danfo_races_select on public.trc_danfo_races;
create policy trc_danfo_races_select on public.trc_danfo_races
  for select to authenticated
  using (true);

drop policy if exists trc_danfo_races_insert_host on public.trc_danfo_races;
create policy trc_danfo_races_insert_host on public.trc_danfo_races
  for insert to authenticated
  with check (host_player_id = (select auth.uid()));

drop policy if exists trc_danfo_races_update_participant_or_host on public.trc_danfo_races;
create policy trc_danfo_races_update_participant_or_host on public.trc_danfo_races
  for update to authenticated
  using (
    host_player_id = (select auth.uid())
    or exists (
      select 1 from public.trc_danfo_race_participants p
      where p.room_id = trc_danfo_races.room_id
        and p.auth_user_id = (select auth.uid())
    )
  )
  with check (
    host_player_id = (select auth.uid())
    or exists (
      select 1 from public.trc_danfo_race_participants p
      where p.room_id = trc_danfo_races.room_id
        and p.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists trc_danfo_races_delete_host on public.trc_danfo_races;
create policy trc_danfo_races_delete_host on public.trc_danfo_races
  for delete to authenticated
  using (host_player_id = (select auth.uid()));

drop policy if exists trc_danfo_race_participants_select on public.trc_danfo_race_participants;
create policy trc_danfo_race_participants_select on public.trc_danfo_race_participants
  for select to authenticated
  using (true);

drop policy if exists trc_danfo_race_participants_insert on public.trc_danfo_race_participants;
create policy trc_danfo_race_participants_insert on public.trc_danfo_race_participants
  for insert to authenticated
  with check (
    (not is_simulated_ai and auth_user_id = (select auth.uid()) and player_id = (select auth.uid())::text)
    or (
      is_simulated_ai
      and auth_user_id is null
      and exists (
        select 1 from public.trc_danfo_races r
        where r.room_id = trc_danfo_race_participants.room_id
          and r.host_player_id = (select auth.uid())
      )
    )
  );

drop policy if exists trc_danfo_race_participants_update on public.trc_danfo_race_participants;
create policy trc_danfo_race_participants_update on public.trc_danfo_race_participants
  for update to authenticated
  using (
    (not is_simulated_ai and auth_user_id = (select auth.uid()))
    or exists (
      select 1 from public.trc_danfo_races r
      where r.room_id = trc_danfo_race_participants.room_id
        and r.host_player_id = (select auth.uid())
    )
  )
  with check (
    (not is_simulated_ai and auth_user_id = (select auth.uid()))
    or exists (
      select 1 from public.trc_danfo_races r
      where r.room_id = trc_danfo_race_participants.room_id
        and r.host_player_id = (select auth.uid())
    )
  );

drop policy if exists trc_danfo_race_participants_delete on public.trc_danfo_race_participants;
create policy trc_danfo_race_participants_delete on public.trc_danfo_race_participants
  for delete to authenticated
  using (
    auth_user_id = (select auth.uid())
    or exists (
      select 1 from public.trc_danfo_races r
      where r.room_id = trc_danfo_race_participants.room_id
        and r.host_player_id = (select auth.uid())
    )
  );
