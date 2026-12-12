-- =============================================================================
-- 20261295: Per-Game Glicko-2 Ratings, Separate Leaderboards,
-- Cross-Game Player Level (0..70) & Gifter Tier Foundation
-- =============================================================================

-- 1. Competitive Seasons (admin-managed)
create table if not exists public.trc_seasons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  is_active boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create unique index if not exists idx_trc_seasons_single_active
  on public.trc_seasons (is_active)
  where is_active = true;

insert into public.trc_seasons (slug, title, starts_at, ends_at, is_active)
values (
  'season-1',
  'Season 1: Genesis Clash',
  date_trunc('month', now()),
  null,
  true
)
on conflict (slug) do nothing;

alter table public.trc_seasons enable row level security;
revoke all on public.trc_seasons from public;
grant select on public.trc_seasons to anon, authenticated;
grant all on public.trc_seasons to service_role;

drop policy if exists trc_seasons_select on public.trc_seasons;
create policy trc_seasons_select on public.trc_seasons
  for select to anon, authenticated
  using (true);

-- 2. Progression & Leaderboard Config
create table if not exists public.trc_progression_config (
  id text primary key default 'default',
  algorithm_version text not null default 'trc_glicko2_v1',
  min_ranked_matches_for_level_1 smallint not null default 3 check (min_ranked_matches_for_level_1 between 1 and 20),
  single_game_level_cap smallint not null default 52 check (single_game_level_cap between 10 and 70),
  min_matches_for_leaderboard smallint not null default 3 check (min_matches_for_leaderboard between 1 and 20),
  repeat_opponent_window_hours smallint not null default 24 check (repeat_opponent_window_hours between 1 and 168),
  repeat_opponent_full_weight_cap smallint not null default 3 check (repeat_opponent_full_weight_cap between 1 and 20),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.trc_progression_config (id)
values ('default')
on conflict (id) do nothing;

alter table public.trc_progression_config enable row level security;
revoke all on public.trc_progression_config from public;
grant select on public.trc_progression_config to anon, authenticated;
grant all on public.trc_progression_config to service_role;

drop policy if exists trc_progression_config_select on public.trc_progression_config;
create policy trc_progression_config_select on public.trc_progression_config
  for select to anon, authenticated
  using (true);

-- 3. Per-Game Player Ratings (strictly isolated per game_type)
create table if not exists public.trc_game_player_ratings (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  rating numeric(10, 3) not null default 1500.000,
  rd numeric(10, 3) not null default 350.000,
  volatility numeric(10, 6) not null default 0.060000,
  matches_completed integer not null default 0 check (matches_completed >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  draws integer not null default 0 check (draws >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  total_performance numeric(14, 2) not null default 0,
  distinct_opponents integer not null default 0 check (distinct_opponents >= 0),
  algorithm_version text not null default 'trc_glicko2_v1',
  last_match_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_type)
);

create index if not exists idx_trc_game_ratings_board
  on public.trc_game_player_ratings (game_type, rating desc, wins desc, matches_completed desc);

alter table public.trc_game_player_ratings enable row level security;
revoke all on public.trc_game_player_ratings from public;
grant select on public.trc_game_player_ratings to anon, authenticated;
grant all on public.trc_game_player_ratings to service_role;

drop policy if exists trc_game_player_ratings_select on public.trc_game_player_ratings;
create policy trc_game_player_ratings_select on public.trc_game_player_ratings
  for select to anon, authenticated
  using (true);

-- 4. Immutable Per-Match Rating Audit History (idempotent per match + user + game)
create table if not exists public.trc_game_rating_history (
  id uuid primary key default gen_random_uuid(),
  match_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  season_id uuid references public.trc_seasons(id) on delete set null,
  rating_before numeric(10, 3) not null,
  rating_after numeric(10, 3) not null,
  rd_before numeric(10, 3) not null,
  rd_after numeric(10, 3) not null,
  placement smallint not null check (placement >= 1),
  performance_score numeric(14, 2) not null default 0,
  weight_applied numeric(6, 4) not null default 1.0,
  algorithm_version text not null default 'trc_glicko2_v1',
  created_at timestamptz not null default now(),
  unique (match_id, user_id, game_type)
);

create index if not exists idx_trc_rating_history_user_game
  on public.trc_game_rating_history (user_id, game_type, created_at desc);

alter table public.trc_game_rating_history enable row level security;
revoke all on public.trc_game_rating_history from public;
grant select on public.trc_game_rating_history to authenticated;
grant all on public.trc_game_rating_history to service_role;

drop policy if exists trc_game_rating_history_select on public.trc_game_rating_history;
create policy trc_game_rating_history_select on public.trc_game_rating_history
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

-- 5. Separate Per-Game Leaderboard Periods (Weekly, Seasonal, All-Time)
create table if not exists public.trc_game_leaderboard_periods (
  game_type text not null,
  period_type text not null check (period_type in ('weekly', 'seasonal', 'all_time')),
  period_key text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating numeric(10, 3) not null default 1500.000,
  season_points numeric(14, 2) not null default 0,
  matches_completed integer not null default 0 check (matches_completed >= 0),
  wins integer not null default 0 check (wins >= 0),
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  total_performance numeric(14, 2) not null default 0,
  updated_at timestamptz not null default now(),
  primary key (game_type, period_type, period_key, user_id)
);

create index if not exists idx_trc_lb_periods_rank
  on public.trc_game_leaderboard_periods (game_type, period_type, period_key, rating desc, season_points desc, wins desc);

alter table public.trc_game_leaderboard_periods enable row level security;
revoke all on public.trc_game_leaderboard_periods from public;
grant select on public.trc_game_leaderboard_periods to anon, authenticated;
grant all on public.trc_game_leaderboard_periods to service_role;

drop policy if exists trc_lb_periods_select on public.trc_game_leaderboard_periods;
create policy trc_lb_periods_select on public.trc_game_leaderboard_periods
  for select to anon, authenticated
  using (true);

-- 6. Pairwise History & Anti-Boosting Anomaly Log
create table if not exists public.trc_rating_pair_history (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles(id) on delete cascade,
  user_b uuid not null references public.profiles(id) on delete cascade,
  game_type text not null,
  match_id text not null,
  played_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b, game_type, match_id)
);

create index if not exists idx_trc_pair_history_recent
  on public.trc_rating_pair_history (user_a, user_b, game_type, played_at desc);

alter table public.trc_rating_pair_history enable row level security;
revoke all on public.trc_rating_pair_history from public, anon, authenticated;
grant all on public.trc_rating_pair_history to service_role;

create table if not exists public.trc_rating_anomalies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  counterparty_user_id uuid references public.profiles(id) on delete set null,
  game_type text,
  match_id text,
  anomaly_type text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'confirmed_abuse')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_rating_anomalies enable row level security;
revoke all on public.trc_rating_anomalies from public, anon;
grant select on public.trc_rating_anomalies to authenticated;
grant all on public.trc_rating_anomalies to service_role;

drop policy if exists trc_rating_anomalies_staff on public.trc_rating_anomalies;
create policy trc_rating_anomalies_staff on public.trc_rating_anomalies
  for select to authenticated
  using ((select private.is_staff()));

-- 7. Gifter Tier Configuration & Verified Gift Spend Events (separate from privileged ClanRole 'gifter')
create table if not exists public.trc_gifter_tier_config (
  tier smallint primary key check (tier between 0 and 6),
  badge_name text not null,
  min_spend_trc numeric(24, 4) not null check (min_spend_trc >= 0),
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

insert into public.trc_gifter_tier_config (tier, badge_name, min_spend_trc, description)
values
  (0, 'No badge yet', 0, 'Complete verified gifts or gift sticker packs for other members to unlock Supporter.'),
  (1, 'Supporter', 250, 'Gifted 250+ TRC in verified appreciation gifts or gifted sticker packs.'),
  (2, 'Generous Heart', 1000, 'Gifted 1,000+ TRC to community members.'),
  (3, 'Big Gifter', 3000, 'Gifted 3,000+ TRC to community members.'),
  (4, 'VIP Supporter', 10000, 'Gifted 10,000+ TRC to community members.'),
  (5, 'Elite Gifter', 30000, 'Gifted 30,000+ TRC to community members.'),
  (6, 'Legend Gifter', 100000, 'Gifted 100,000+ TRC to community members.')
on conflict (tier) do nothing;

alter table public.trc_gifter_tier_config enable row level security;
revoke all on public.trc_gifter_tier_config from public;
grant select on public.trc_gifter_tier_config to anon, authenticated;
grant all on public.trc_gifter_tier_config to service_role;

drop policy if exists trc_gifter_tier_config_select on public.trc_gifter_tier_config;
create policy trc_gifter_tier_config_select on public.trc_gifter_tier_config
  for select to anon, authenticated
  using (true);

create table if not exists public.trc_gifter_spend_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  gift_id uuid not null references public.trc_gifts(id) on delete cascade,
  event_kind text not null check (event_kind in ('gift_completed', 'gift_reversed')),
  amount_trc numeric(24, 4) not null,
  created_at timestamptz not null default now(),
  unique (gift_id, event_kind)
);

create index if not exists idx_trc_gifter_spend_user
  on public.trc_gifter_spend_events (user_id, created_at desc);

alter table public.trc_gifter_spend_events enable row level security;
revoke all on public.trc_gifter_spend_events from public, anon;
grant select on public.trc_gifter_spend_events to authenticated;
grant all on public.trc_gifter_spend_events to service_role;

drop policy if exists trc_gifter_spend_own on public.trc_gifter_spend_events;
create policy trc_gifter_spend_own on public.trc_gifter_spend_events
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

-- 8. Authoritative Gifter Tier & Player Level Update RPCs
create or replace function public.trc_recompute_gifter_tier(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total numeric(24, 4);
  v_old_tier smallint;
  v_new_tier smallint;
  v_badge text;
begin
  if p_user_id is null then
    raise exception 'User ID required' using errcode = '22023';
  end if;

  select gifter_tier into v_old_tier
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  select greatest(0, coalesce(sum(
    case
      when event_kind = 'gift_completed' then amount_trc
      when event_kind = 'gift_reversed' then -amount_trc
      else 0
    end
  ), 0))
  into v_total
  from public.trc_gifter_spend_events
  where user_id = p_user_id;

  select tier, badge_name
  into v_new_tier, v_badge
  from public.trc_gifter_tier_config
  where min_spend_trc <= v_total
  order by tier desc
  limit 1;

  v_new_tier := coalesce(v_new_tier, 0);
  v_badge := coalesce(v_badge, 'No badge yet');

  perform set_config('trc.trusted_rpc', '1', true);
  update public.profiles
    set gifter_eligible_spend_trc = v_total,
        gifter_tier = v_new_tier
    where id = p_user_id;

  if v_new_tier > coalesce(v_old_tier, 0) then
    perform public.trc_notify(
      p_user_id,
      null,
      'gifter_tier_up',
      'Gifter Tier Upgrade: ' || v_badge,
      'Your verified gifting unlocked Tier ' || v_new_tier::text || ' (' || v_badge || ').',
      'trc_gifter_tier_config',
      p_user_id,
      jsonb_build_object('tier', v_new_tier, 'badge_name', v_badge),
      'gifter_tier:' || p_user_id::text || ':t' || v_new_tier::text
    );

    perform public.trc_record_public_activity(
      p_user_id,
      'gifter_tier_upgrade',
      'Reached Gifter Tier ' || v_new_tier::text || ': ' || v_badge,
      'Earned through verified gifts sent to community members.',
      null,
      jsonb_build_object('tier', v_new_tier, 'badge_name', v_badge),
      'gifter_tier:t' || v_new_tier::text,
      'public'
    );
  end if;

  return jsonb_build_object(
    'user_id', p_user_id,
    'eligible_spend_trc', v_total,
    'gifter_tier', v_new_tier,
    'badge_name', v_badge
  );
end;
$$;

revoke all on function public.trc_recompute_gifter_tier(uuid) from public, anon, authenticated;
grant execute on function public.trc_recompute_gifter_tier(uuid) to service_role;

create or replace function public.trc_set_verified_player_level(
  p_user_id uuid,
  p_level smallint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_level smallint;
  v_safe_level smallint := least(70, greatest(0, coalesce(p_level, 0)));
begin
  if p_user_id is null then
    raise exception 'User ID required' using errcode = '22023';
  end if;

  select player_level into v_old_level
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;

  perform set_config('trc.trusted_rpc', '1', true);
  update public.profiles
    set player_level = v_safe_level
    where id = p_user_id;

  if v_safe_level > coalesce(v_old_level, 0) and v_safe_level >= 1 then
    perform public.trc_notify(
      p_user_id,
      null,
      'level_up',
      'TRC Player Level ' || v_safe_level::text,
      'Your verified competitive results raised your TRC Player Level to ' || v_safe_level::text || '.',
      'profiles',
      p_user_id,
      jsonb_build_object('player_level', v_safe_level, 'previous_level', v_old_level),
      'player_level:' || p_user_id::text || ':l' || v_safe_level::text
    );

    if v_safe_level = 1 or v_safe_level % 5 = 0 or v_safe_level >= 50 then
      perform public.trc_record_public_activity(
        p_user_id,
        'level_up',
        'Reached TRC Player Level ' || v_safe_level::text,
        'Earned strictly from verified competitive play across TRC games.',
        null,
        jsonb_build_object('player_level', v_safe_level),
        'player_level:l' || v_safe_level::text,
        'public'
      );
    end if;
  end if;

  return jsonb_build_object('user_id', p_user_id, 'player_level', v_safe_level);
end;
$$;

revoke all on function public.trc_set_verified_player_level(uuid, smallint) from public, anon, authenticated;
grant execute on function public.trc_set_verified_player_level(uuid, smallint) to service_role;
