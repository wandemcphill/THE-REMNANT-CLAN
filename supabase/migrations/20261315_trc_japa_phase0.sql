-- JAPA Phase 0: player ↔ TRC account mapping and character save/load.
-- Does not touch TRC Coin wallets, raffle, or Danfo tables.

create table if not exists public.japa_players (
  id uuid primary key default gen_random_uuid(),
  trc_user_id uuid not null unique references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.japa_characters (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.japa_players(id) on delete cascade,
  display_name text not null default 'Traveller',
  city_id text not null default 'lagos',
  character_asset_id text,
  appearance jsonb not null default '{}'::jsonb,
  position jsonb not null default '{"x":0,"y":0,"z":0,"yaw":0}'::jsonb,
  save_blob jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists japa_characters_one_per_player
  on public.japa_characters (player_id);

create index if not exists japa_characters_city_id_idx
  on public.japa_characters (city_id);

alter table public.japa_players enable row level security;
alter table public.japa_characters enable row level security;

revoke all on public.japa_players from public;
revoke all on public.japa_characters from public;

grant select, insert, update on public.japa_players to authenticated;
grant select, insert, update on public.japa_characters to authenticated;
grant all on public.japa_players to service_role;
grant all on public.japa_characters to service_role;

drop policy if exists japa_players_own on public.japa_players;
create policy japa_players_own on public.japa_players
  for all to authenticated
  using (trc_user_id = auth.uid())
  with check (trc_user_id = auth.uid());

drop policy if exists japa_characters_own on public.japa_characters;
create policy japa_characters_own on public.japa_characters
  for all to authenticated
  using (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
    )
  );
