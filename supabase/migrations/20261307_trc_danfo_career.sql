-- Additive TRC Danfo career and season tables.
-- In-game naira stays here. This migration does not touch trc_coin wallets.

create table if not exists public.trc_danfo_careers (
  player_id uuid primary key references public.profiles(id) on delete cascade,
  save jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_danfo_season_results (
  player_id uuid not null references public.profiles(id) on delete cascade,
  season_number integer not null check (season_number > 0),
  display_name text not null,
  net_profit_naira numeric(14, 2) not null default 0,
  gross_revenue_naira numeric(14, 2) not null default 0,
  operating_expenses_naira numeric(14, 2) not null default 0,
  completed_trips integer not null default 0 check (completed_trips >= 0),
  primary_vehicle text not null,
  updated_at timestamptz not null default now(),
  primary key (player_id, season_number)
);

alter table public.trc_danfo_careers enable row level security;
alter table public.trc_danfo_season_results enable row level security;

revoke all on public.trc_danfo_careers from public;
revoke all on public.trc_danfo_season_results from public;
grant select, insert, update on public.trc_danfo_careers to authenticated;
grant select, insert, update on public.trc_danfo_season_results to authenticated;
grant all on public.trc_danfo_careers to service_role;
grant all on public.trc_danfo_season_results to service_role;

drop policy if exists trc_danfo_careers_own on public.trc_danfo_careers;
create policy trc_danfo_careers_own on public.trc_danfo_careers
  for all to authenticated
  using (player_id = auth.uid())
  with check (player_id = auth.uid());

drop policy if exists trc_danfo_season_select on public.trc_danfo_season_results;
create policy trc_danfo_season_select on public.trc_danfo_season_results
  for select to authenticated
  using (true);

drop policy if exists trc_danfo_season_own_write on public.trc_danfo_season_results;
create policy trc_danfo_season_own_write on public.trc_danfo_season_results
  for insert to authenticated
  with check (player_id = auth.uid());

drop policy if exists trc_danfo_season_own_update on public.trc_danfo_season_results;
create policy trc_danfo_season_own_update on public.trc_danfo_season_results
  for update to authenticated
  using (player_id = auth.uid())
  with check (player_id = auth.uid());
