-- =============================================================================
-- TRC Arena — Penalty Clash (3D shootout product)
--
-- ADDITIVE ONLY. Creates new trc_pc_* objects and touches no existing table, function or policy.
-- Applied to the production project on 2026-12-16 at the owner's explicit instruction (dry-run in a rolled-back
-- transaction first, then applied in one transaction). Prices ship disabled and all fees are 0.
--
-- Money model (no wagering, no promotional/prize/trader funds):
--   * Hosting fees are spent ONLY from the member's ordinary spendable balance (user:<uid>:trc_coin).
--   * The fee amount is read from trc_pc_settings inside the RPC (never from the client); the client
--     sends only the amount it was QUOTED so a price change between quote and confirm is rejected.
--   * Every paid RPC requires an explicit confirm flag and a stable idempotency key. The key is bound to
--     (user, operation, amount, pricing version, canonical request). Same key + same request = replay of
--     the existing resource; same key + different request = error. Debit and resource creation commit
--     or roll back together (single transaction, no client-side rollback).
--   * Fees are revenue on platform:trc_coin:fee, exactly like sticker pack purchases. Entry fees, prize
--     pools and stakes do not exist in this product.
--
-- Rollback (disposable environments only; ledger rows are immutable and are intentionally kept):
--   drop function if exists public.trc_pc_create_room_paid(uuid,text,boolean,numeric,jsonb);
--   drop function if exists public.trc_pc_create_tournament_paid(uuid,text,boolean,numeric,jsonb);
--   drop function if exists public.trc_pc_start_career_paid(uuid,text,boolean,numeric,jsonb);
--   drop function if exists public.trc_pc_finalize_match(jsonb);
--   drop function if exists public.trc_pc_complete_tournament(uuid,uuid,uuid,text);
--   drop function if exists public.trc_pc_settings_audit_fn();
--   drop table if exists public.trc_pc_paid_operations, public.trc_pc_player_stats, public.trc_pc_trophies,
--     public.trc_pc_tournament_fixtures, public.trc_pc_tournament_entries, public.trc_pc_tournaments,
--     public.trc_pc_career_attempts, public.trc_pc_career_sessions, public.trc_pc_career_identities,
--     public.trc_pc_substitutions, public.trc_pc_attempts, public.trc_pc_matches,
--     public.trc_pc_room_invites, public.trc_pc_rooms, public.trc_pc_characters, public.trc_pc_lineups,
--     public.trc_pc_settings_audit, public.trc_pc_settings;
-- =============================================================================

-- 1. Settings + audit -----------------------------------------------------------
create table if not exists public.trc_pc_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  ranked_enabled boolean not null default true,
  -- Fees are DISABLED until an administrator configures and enables them.
  prices_enabled boolean not null default false,
  room_fee_trc numeric(24, 4) not null default 0 check (room_fee_trc >= 0),
  tournament_fee_trc numeric(24, 4) not null default 0 check (tournament_fee_trc >= 0),
  career_fee_trc numeric(24, 4) not null default 0 check (career_fee_trc >= 0),
  career_model text not null default 'session' check (career_model in ('session', 'challenge', 'season_pass')),
  season_pass_days integer not null default 30 check (season_pass_days between 1 and 365),
  career_session_attempts smallint not null default 10 check (career_session_attempts between 3 and 50),
  tournament_sizes integer[] not null default '{4,8}',
  tournament_formats text[] not null default '{single_elimination,round_robin}',
  penalties_per_team_default smallint not null default 5 check (penalties_per_team_default between 1 and 10),
  max_substitutions smallint not null default 10 check (max_substitutions between 0 and 20),
  lock_timeout_seconds integer not null default 45 check (lock_timeout_seconds between 10 and 300),
  room_ttl_minutes integer not null default 120 check (room_ttl_minutes between 10 and 1440),
  rules_version text not null default 'pc-rules-1.0',
  -- Bumped by the audit trigger whenever a price-relevant column changes (binds idempotency keys to pricing).
  pricing_version integer not null default 1,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.trc_pc_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_pc_settings_audit (
  id bigserial primary key,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  before_state jsonb not null,
  after_state jsonb not null
);

create or replace function public.trc_pc_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.prices_enabled, new.room_fee_trc, new.tournament_fee_trc, new.career_fee_trc, new.career_model, new.season_pass_days)
     is distinct from
     (old.prices_enabled, old.room_fee_trc, old.tournament_fee_trc, old.career_fee_trc, old.career_model, old.season_pass_days) then
    new.pricing_version := old.pricing_version + 1;
  else
    new.pricing_version := old.pricing_version;
  end if;
  insert into public.trc_pc_settings_audit (changed_by, before_state, after_state)
  values (new.updated_by, to_jsonb(old), to_jsonb(new));
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trc_pc_settings_audit_trg on public.trc_pc_settings;
create trigger trc_pc_settings_audit_trg
  before update on public.trc_pc_settings
  for each row execute function public.trc_pc_settings_audit_fn();

-- 2. Team setup (versioned lineups) and the "My Shooters" character library -------------
create table if not exists public.trc_pc_lineups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  version integer not null check (version >= 1),
  team_name text not null check (char_length(team_name) between 2 and 24),
  -- Validated and normalised server-side by src/lib/penalty-clash/roster.ts (1-5 shooters + 1 keeper).
  roster jsonb not null,
  environment jsonb not null default '{"timeOfDay":"day","season":"summer"}'::jsonb,
  ball_skin text not null default 'classic_white',
  custom_ball jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, version)
);
create unique index if not exists uq_trc_pc_lineups_active on public.trc_pc_lineups (user_id) where is_active;

create table if not exists public.trc_pc_characters (
  user_id uuid not null references public.profiles(id) on delete cascade,
  character_id text not null check (char_length(character_id) between 1 and 40),
  kind text not null check (kind in ('shooter', 'goalkeeper')),
  appearance jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, character_id)
);

-- 3. Private rooms and invitations ---------------------------------------------------------
create table if not exists public.trc_pc_paid_operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  operation text not null check (operation in ('room', 'tournament', 'career')),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 120),
  request_hash text not null,
  amount numeric(24, 4) not null check (amount >= 0),
  pricing_version integer not null,
  ledger_transaction_id uuid,
  resource_id uuid not null,
  created_at timestamptz not null default now(),
  -- Set once when the fee is returned (e.g. an organiser cancels a tournament that never started).
  refunded_at timestamptz,
  refund_ledger_transaction_id uuid,
  unique (user_id, operation, idempotency_key)
);
create index if not exists idx_trc_pc_paid_ops_user on public.trc_pc_paid_operations (user_id, operation, created_at desc);

create table if not exists public.trc_pc_rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host_user_id uuid not null references public.profiles(id) on delete cascade,
  guest_user_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 2 and 40),
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'active', 'completed', 'cancelled', 'expired')),
  config jsonb not null,
  host_ready boolean not null default false,
  guest_ready boolean not null default false,
  paid_operation_id uuid references public.trc_pc_paid_operations(id) on delete set null,
  arena_match_id uuid,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  check (guest_user_id is null or guest_user_id <> host_user_id)
);
create index if not exists idx_trc_pc_rooms_status on public.trc_pc_rooms (status, expires_at);
create index if not exists idx_trc_pc_rooms_host on public.trc_pc_rooms (host_user_id, created_at desc);
create index if not exists idx_trc_pc_rooms_guest on public.trc_pc_rooms (guest_user_id) where guest_user_id is not null;

create table if not exists public.trc_pc_room_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.trc_pc_rooms(id) on delete cascade,
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (room_id, to_user_id),
  check (from_user_id <> to_user_id)
);
create index if not exists idx_trc_pc_invites_to on public.trc_pc_room_invites (to_user_id, status);

-- 4. Matches, attempts, substitutions (logical link to trc_arena_matches via the same uuid) ----
create table if not exists public.trc_pc_matches (
  id uuid primary key,
  mode text not null check (mode in ('quick_friendly', 'computer', 'friend_room', 'career', 'tournament', 'practice')),
  ranked boolean not null default false,
  rated boolean not null default false,
  rules_version text not null,
  home_user_id uuid references public.profiles(id) on delete set null,
  away_user_id uuid references public.profiles(id) on delete set null,
  home_ai text,
  away_ai text,
  home_team text not null,
  away_team text not null,
  home_score smallint not null default 0,
  away_score smallint not null default 0,
  winner_user_id uuid references public.profiles(id) on delete set null,
  winner_seat text check (winner_seat in ('home', 'away')),
  completed_reason text not null check (completed_reason in ('decided', 'forfeit', 'drill_finished')),
  penalties_per_team smallint not null,
  sudden_death boolean not null default false,
  attempt_count smallint not null default 0,
  room_id uuid,
  tournament_id uuid,
  fixture_key text,
  career_session_id uuid,
  environment jsonb not null,
  ball_skin text not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz not null default now()
);
create index if not exists idx_trc_pc_matches_home on public.trc_pc_matches (home_user_id, completed_at desc);
create index if not exists idx_trc_pc_matches_away on public.trc_pc_matches (away_user_id, completed_at desc);
create index if not exists idx_trc_pc_matches_tournament on public.trc_pc_matches (tournament_id) where tournament_id is not null;

create table if not exists public.trc_pc_attempts (
  match_id uuid not null references public.trc_pc_matches(id) on delete cascade,
  attempt_no smallint not null check (attempt_no >= 1),
  seat text not null check (seat in ('home', 'away')),
  phase text not null check (phase in ('regulation', 'sudden_death')),
  shooter_user_id uuid references public.profiles(id) on delete set null,
  keeper_user_id uuid references public.profiles(id) on delete set null,
  shooter_id text not null,
  keeper_id text not null,
  shooter_zone smallint not null check (shooter_zone between 0 and 8),
  keeper_zone smallint not null check (keeper_zone between 0 and 8),
  outcome text not null check (outcome in ('GOAL', 'SAVE')),
  shot_technique text not null,
  dominant_foot text not null check (dominant_foot in ('left', 'right')),
  run_up_style text not null,
  auto_selected boolean not null default false,
  score_home smallint not null,
  score_away smallint not null,
  occurred_at timestamptz not null,
  primary key (match_id, attempt_no),
  -- Official rule: the shot is saved exactly when both nine-zone picks are equal.
  check ((outcome = 'SAVE') = (shooter_zone = keeper_zone))
);

create table if not exists public.trc_pc_substitutions (
  id bigserial primary key,
  match_id uuid not null references public.trc_pc_matches(id) on delete cascade,
  attempt_no smallint not null,
  seat text not null check (seat in ('home', 'away')),
  previous_shooter_id text not null,
  new_shooter_id text not null,
  user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (match_id, attempt_no, seat, new_shooter_id)
);

-- 5. Career mode -----------------------------------------------------------------------
create table if not exists public.trc_pc_career_identities (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  shooter jsonb not null,
  goalkeeper jsonb not null,
  environment jsonb not null default '{"timeOfDay":"day","season":"summer"}'::jsonb,
  ball_skin text not null default 'classic_white',
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_pc_career_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  format text not null check (format in ('shooter', 'goalkeeper', 'complete')),
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  config jsonb not null,
  target_attempts smallint not null check (target_attempts between 3 and 50),
  goals smallint not null default 0,
  saves smallint not null default 0,
  paid_operation_id uuid references public.trc_pc_paid_operations(id) on delete set null,
  arena_match_id uuid not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists idx_trc_pc_career_user on public.trc_pc_career_sessions (user_id, started_at desc);

create table if not exists public.trc_pc_career_attempts (
  session_id uuid not null references public.trc_pc_career_sessions(id) on delete cascade,
  attempt_no smallint not null,
  user_role text not null check (user_role in ('shooter', 'goalkeeper')),
  shooter_zone smallint not null check (shooter_zone between 0 and 8),
  keeper_zone smallint not null check (keeper_zone between 0 and 8),
  outcome text not null check (outcome in ('GOAL', 'SAVE')),
  shot_technique text not null,
  dominant_foot text not null,
  run_up_style text not null,
  score_after jsonb not null,
  created_at timestamptz not null default now(),
  primary key (session_id, attempt_no)
);

-- 6. Tournaments, fixtures and the trophy cabinet -------------------------------------------
create table if not exists public.trc_pc_tournaments (
  id uuid primary key default gen_random_uuid(),
  organiser_user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(name) between 3 and 48),
  description text not null default '',
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  join_code text unique check (join_code ~ '^[A-Z0-9]{6}$'),
  format text not null check (format in ('single_elimination', 'round_robin')),
  max_entries smallint not null check (max_entries between 2 and 32),
  penalties_per_team smallint not null check (penalties_per_team between 1 and 10),
  environment jsonb not null,
  ball_skin text not null,
  status text not null default 'registration' check (status in ('registration', 'in_progress', 'completed', 'cancelled')),
  edition text not null,
  champion_user_id uuid references public.profiles(id) on delete set null,
  runner_up_user_id uuid references public.profiles(id) on delete set null,
  final_score text,
  paid_operation_id uuid references public.trc_pc_paid_operations(id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create index if not exists idx_trc_pc_tournaments_status on public.trc_pc_tournaments (status, created_at desc);

create table if not exists public.trc_pc_tournament_entries (
  tournament_id uuid not null references public.trc_pc_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seed smallint,
  team_name text not null,
  joined_at timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

create table if not exists public.trc_pc_tournament_fixtures (
  tournament_id uuid not null references public.trc_pc_tournaments(id) on delete cascade,
  fixture_key text not null,
  round_number smallint not null,
  position smallint not null,
  label text,
  slot1_user_id uuid references public.profiles(id) on delete set null,
  slot2_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'ready', 'live', 'completed', 'bye')),
  winner_user_id uuid references public.profiles(id) on delete set null,
  slot1_score smallint,
  slot2_score smallint,
  arena_match_id uuid,
  winner_next_key text,
  winner_next_slot smallint check (winner_next_slot in (1, 2)),
  -- Both players must check in before the match starts so an absent opponent cannot be timed out while offline.
  checkins uuid[] not null default '{}',
  primary key (tournament_id, fixture_key)
);

create table if not exists public.trc_pc_trophies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  tournament_id uuid not null references public.trc_pc_tournaments(id) on delete cascade,
  tournament_name text not null,
  edition text not null,
  participants_count smallint not null,
  runner_up_name text not null,
  final_score text not null,
  style_variant text not null check (style_variant in ('gold_chalice', 'obsidian_crown', 'emerald_shield')),
  won_at timestamptz not null default now(),
  -- One champion trophy per tournament, ever: the idempotency guarantee for ceremony/trophy writes.
  unique (tournament_id)
);
create index if not exists idx_trc_pc_trophies_user on public.trc_pc_trophies (user_id, won_at desc);

-- 7. Statistics (per channel; practice never feeds 'overall') -----------------------------
create table if not exists public.trc_pc_player_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('overall', 'quick_friendly', 'computer', 'friend_room', 'career', 'tournament', 'practice')),
  shootouts_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  penalties_taken integer not null default 0,
  goals_scored integer not null default 0,
  saves_suffered integer not null default 0,
  penalties_faced integer not null default 0,
  saves_made integer not null default 0,
  goals_conceded integer not null default 0,
  current_win_streak integer not null default 0,
  best_win_streak integer not null default 0,
  tournament_appearances integer not null default 0,
  tournament_wins integer not null default 0,
  runner_up_finishes integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, channel)
);

-- 8. Stats helper ------------------------------------------------------------------------
create or replace function public.trc_pc_bump_stats(
  p_user uuid,
  p_channel text,
  p_counted boolean,
  p_won boolean,
  p_taken integer,
  p_goals integer,
  p_suffered integer,
  p_faced integer,
  p_saves integer,
  p_conceded integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_pc_player_stats as s (
    user_id, channel, shootouts_played, wins, losses, penalties_taken, goals_scored, saves_suffered,
    penalties_faced, saves_made, goals_conceded, current_win_streak, best_win_streak
  ) values (
    p_user, p_channel,
    case when p_counted then 1 else 0 end,
    case when p_counted and p_won then 1 else 0 end,
    case when p_counted and not p_won then 1 else 0 end,
    p_taken, p_goals, p_suffered, p_faced, p_saves, p_conceded,
    case when p_counted and p_won then 1 else 0 end,
    case when p_counted and p_won then 1 else 0 end
  )
  on conflict (user_id, channel) do update set
    shootouts_played = s.shootouts_played + case when p_counted then 1 else 0 end,
    wins = s.wins + case when p_counted and p_won then 1 else 0 end,
    losses = s.losses + case when p_counted and not p_won then 1 else 0 end,
    penalties_taken = s.penalties_taken + p_taken,
    goals_scored = s.goals_scored + p_goals,
    saves_suffered = s.saves_suffered + p_suffered,
    penalties_faced = s.penalties_faced + p_faced,
    saves_made = s.saves_made + p_saves,
    goals_conceded = s.goals_conceded + p_conceded,
    current_win_streak = case
      when not p_counted then s.current_win_streak
      when p_won then s.current_win_streak + 1
      else 0 end,
    best_win_streak = greatest(
      s.best_win_streak,
      case when p_counted and p_won then s.current_win_streak + 1 else 0 end
    ),
    updated_at = now();
end;
$$;
revoke all on function public.trc_pc_bump_stats(uuid, text, boolean, boolean, integer, integer, integer, integer, integer, integer)
  from public, anon, authenticated;

-- 9. Idempotent match finalisation (match + attempts + subs + stats + fixture + career, atomic) ---
create or replace function public.trc_pc_finalize_match(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m jsonb := p_payload->'match';
  v_id uuid := (v_m->>'id')::uuid;
  v_inserted uuid;
  v_mode text := v_m->>'mode';
  v_uid uuid;
  v_seat text;
  v_counted boolean;
  v_won boolean;
  v_taken integer;
  v_goals integer;
  v_suffered integer;
  v_faced integer;
  v_saves integer;
  v_conceded integer;
  v_channel text;
  v_winner uuid := nullif(v_m->>'winner_user_id', '')::uuid;
  v_session uuid := nullif(v_m->>'career_session_id', '')::uuid;
  v_tournament uuid := nullif(v_m->>'tournament_id', '')::uuid;
  v_fixture text := nullif(v_m->>'fixture_key', '');
  v_reason text := v_m->>'completed_reason';
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if v_id is null then
    raise exception 'match.id required';
  end if;

  insert into public.trc_pc_matches (
    id, mode, ranked, rated, rules_version, home_user_id, away_user_id, home_ai, away_ai, home_team, away_team,
    home_score, away_score, winner_user_id, winner_seat, completed_reason, penalties_per_team, sudden_death,
    attempt_count, room_id, tournament_id, fixture_key, career_session_id, environment, ball_skin, created_at, completed_at
  ) values (
    v_id, v_mode, coalesce((v_m->>'ranked')::boolean, false), coalesce((v_m->>'rated')::boolean, false),
    v_m->>'rules_version',
    nullif(v_m->>'home_user_id', '')::uuid, nullif(v_m->>'away_user_id', '')::uuid,
    nullif(v_m->>'home_ai', ''), nullif(v_m->>'away_ai', ''), v_m->>'home_team', v_m->>'away_team',
    (v_m->>'home_score')::smallint, (v_m->>'away_score')::smallint,
    v_winner, nullif(v_m->>'winner_seat', ''), v_reason,
    (v_m->>'penalties_per_team')::smallint, coalesce((v_m->>'sudden_death')::boolean, false),
    (v_m->>'attempt_count')::smallint,
    nullif(v_m->>'room_id', '')::uuid, v_tournament, v_fixture, v_session,
    coalesce(v_m->'environment', '{"timeOfDay":"day","season":"summer"}'::jsonb),
    coalesce(nullif(v_m->>'ball_skin', ''), 'classic_white'),
    coalesce((v_m->>'created_at')::timestamptz, now()), coalesce((v_m->>'completed_at')::timestamptz, now())
  )
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('finalized', false, 'already', true, 'match_id', v_id);
  end if;

  insert into public.trc_pc_attempts (
    match_id, attempt_no, seat, phase, shooter_user_id, keeper_user_id, shooter_id, keeper_id, shooter_zone,
    keeper_zone, outcome, shot_technique, dominant_foot, run_up_style, auto_selected, score_home, score_away, occurred_at
  )
  select v_id, a.attempt_no, a.seat, a.phase, a.shooter_user_id, a.keeper_user_id, a.shooter_id, a.keeper_id,
         a.shooter_zone, a.keeper_zone, a.outcome, a.shot_technique, a.dominant_foot, a.run_up_style,
         coalesce(a.auto_selected, false), a.score_home, a.score_away, coalesce(a.occurred_at, now())
  from jsonb_to_recordset(coalesce(p_payload->'attempts', '[]'::jsonb)) as a(
    attempt_no smallint, seat text, phase text, shooter_user_id uuid, keeper_user_id uuid, shooter_id text,
    keeper_id text, shooter_zone smallint, keeper_zone smallint, outcome text, shot_technique text,
    dominant_foot text, run_up_style text, auto_selected boolean, score_home smallint, score_away smallint,
    occurred_at timestamptz
  );

  insert into public.trc_pc_substitutions (match_id, attempt_no, seat, previous_shooter_id, new_shooter_id, user_id)
  select v_id, s.attempt_no, s.seat, s.previous_shooter_id, s.new_shooter_id, s.user_id
  from jsonb_to_recordset(coalesce(p_payload->'substitutions', '[]'::jsonb)) as s(
    attempt_no smallint, seat text, previous_shooter_id text, new_shooter_id text, user_id uuid
  )
  on conflict do nothing;

  -- Per-participant statistics. A "counted" shootout has a decided winner; drills only add attempt totals.
  foreach v_seat in array array['home', 'away'] loop
    v_uid := nullif(v_m->>(v_seat || '_user_id'), '')::uuid;
    continue when v_uid is null;
    -- A decided shootout counts even when the computer won (winner_user_id is null for an AI seat).
    v_counted := v_reason in ('decided', 'forfeit');
    v_won := v_winner is not null and v_winner = v_uid;
    select
      count(*) filter (where a.seat = v_seat),
      count(*) filter (where a.seat = v_seat and a.outcome = 'GOAL'),
      count(*) filter (where a.seat = v_seat and a.outcome = 'SAVE'),
      count(*) filter (where a.seat <> v_seat),
      count(*) filter (where a.seat <> v_seat and a.outcome = 'SAVE'),
      count(*) filter (where a.seat <> v_seat and a.outcome = 'GOAL')
    into v_taken, v_goals, v_suffered, v_faced, v_saves, v_conceded
    from public.trc_pc_attempts a
    where a.match_id = v_id;

    foreach v_channel in array (case when v_mode = 'practice' then array['practice'] else array[v_mode, 'overall'] end) loop
      perform public.trc_pc_bump_stats(v_uid, v_channel, v_counted and v_mode <> 'practice', v_won,
        v_taken, v_goals, v_suffered, v_faced, v_saves, v_conceded);
    end loop;
  end loop;

  -- Tournament fixture result (atomic with the match record).
  if v_tournament is not null and v_fixture is not null then
    update public.trc_pc_tournament_fixtures f
       set status = 'completed',
           winner_user_id = v_winner,
           slot1_score = case when f.slot1_user_id = nullif(v_m->>'home_user_id', '')::uuid
                              then (v_m->>'home_score')::smallint else (v_m->>'away_score')::smallint end,
           slot2_score = case when f.slot2_user_id = nullif(v_m->>'away_user_id', '')::uuid
                              then (v_m->>'away_score')::smallint else (v_m->>'home_score')::smallint end,
           arena_match_id = v_id
     where f.tournament_id = v_tournament and f.fixture_key = v_fixture and f.status <> 'completed';
  end if;

  -- Career session progress (only the human's attempts count).
  if v_session is not null then
    insert into public.trc_pc_career_attempts (
      session_id, attempt_no, user_role, shooter_zone, keeper_zone, outcome, shot_technique, dominant_foot,
      run_up_style, score_after
    )
    select v_session, a.attempt_no,
           case when a.shooter_user_id is not null then 'shooter' else 'goalkeeper' end,
           a.shooter_zone, a.keeper_zone, a.outcome, a.shot_technique, a.dominant_foot, a.run_up_style,
           jsonb_build_object('home', a.score_home, 'away', a.score_away)
    from public.trc_pc_attempts a
    where a.match_id = v_id
    on conflict do nothing;

    update public.trc_pc_career_sessions s
       set status = case when v_reason = 'drill_finished' then 'completed' else 'abandoned' end,
           completed_at = now(),
           goals = (select count(*) from public.trc_pc_career_attempts c
                    where c.session_id = v_session and c.user_role = 'shooter' and c.outcome = 'GOAL'),
           saves = (select count(*) from public.trc_pc_career_attempts c
                    where c.session_id = v_session and c.user_role = 'goalkeeper' and c.outcome = 'SAVE')
     where s.id = v_session and s.status = 'active';
  end if;

  return jsonb_build_object('finalized', true, 'already', false, 'match_id', v_id);
end;
$$;
revoke all on function public.trc_pc_finalize_match(jsonb) from public, anon, authenticated;
grant execute on function public.trc_pc_finalize_match(jsonb) to service_role;

-- 10. Idempotent tournament completion + trophy ----------------------------------------------
create or replace function public.trc_pc_complete_tournament(
  p_tournament_id uuid,
  p_champion uuid,
  p_runner_up uuid,
  p_final_score text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.trc_pc_tournaments%rowtype;
  v_inserted uuid;
  v_entries integer;
  v_runner_name text;
  v_variant text;
  v_count integer;
  v_user uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_t from public.trc_pc_tournaments where id = p_tournament_id for update;
  if not found then raise exception 'tournament not found'; end if;
  if v_t.status = 'completed' then
    return jsonb_build_object('completed', false, 'already', true);
  end if;
  if v_t.status <> 'in_progress' then raise exception 'tournament is not in progress'; end if;
  if not exists (select 1 from public.trc_pc_tournament_entries e where e.tournament_id = p_tournament_id and e.user_id = p_champion) then
    raise exception 'champion is not an entrant';
  end if;

  update public.trc_pc_tournaments
     set status = 'completed', champion_user_id = p_champion, runner_up_user_id = p_runner_up,
         final_score = p_final_score, completed_at = now()
   where id = p_tournament_id;

  select count(*) into v_entries from public.trc_pc_tournament_entries where tournament_id = p_tournament_id;
  select coalesce(e.team_name, 'Finalist') into v_runner_name
    from public.trc_pc_tournament_entries e where e.tournament_id = p_tournament_id and e.user_id = p_runner_up;
  select count(*) into v_count from public.trc_pc_trophies where user_id = p_champion;
  v_variant := (array['gold_chalice', 'obsidian_crown', 'emerald_shield'])[(v_count % 3) + 1];

  insert into public.trc_pc_trophies (
    user_id, tournament_id, tournament_name, edition, participants_count, runner_up_name, final_score, style_variant
  ) values (
    p_champion, p_tournament_id, v_t.name, v_t.edition, v_entries, coalesce(v_runner_name, 'Finalist'),
    coalesce(p_final_score, ''), v_variant
  )
  on conflict (tournament_id) do nothing
  returning id into v_inserted;

  if v_inserted is not null then
    for v_user in select e.user_id from public.trc_pc_tournament_entries e where e.tournament_id = p_tournament_id loop
      insert into public.trc_pc_player_stats (user_id, channel, tournament_appearances)
      values (v_user, 'tournament', 1)
      on conflict (user_id, channel) do update
        set tournament_appearances = public.trc_pc_player_stats.tournament_appearances + 1, updated_at = now();
    end loop;
    insert into public.trc_pc_player_stats (user_id, channel, tournament_wins)
    values (p_champion, 'tournament', 1)
    on conflict (user_id, channel) do update
      set tournament_wins = public.trc_pc_player_stats.tournament_wins + 1, updated_at = now();
    if p_runner_up is not null then
      insert into public.trc_pc_player_stats (user_id, channel, runner_up_finishes)
      values (p_runner_up, 'tournament', 1)
      on conflict (user_id, channel) do update
        set runner_up_finishes = public.trc_pc_player_stats.runner_up_finishes + 1, updated_at = now();
    end if;
  end if;

  return jsonb_build_object('completed', true, 'already', false, 'trophy_id', v_inserted);
end;
$$;
revoke all on function public.trc_pc_complete_tournament(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.trc_pc_complete_tournament(uuid, uuid, uuid, text) to service_role;

-- 11. Paid operations ---------------------------------------------------------------------
-- Shared spend helper. Debits ONLY the ordinary spendable wallet and credits platform fee revenue.
create or replace function public.trc_pc_spend(
  p_user uuid,
  p_operation text,
  p_key text,
  p_amount numeric,
  p_reason text,
  p_metadata jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bal numeric(24, 4);
  v_txn jsonb;
  v_ref text := 'pc_' || p_operation || ':' || p_user::text || ':' || p_key;
begin
  if p_amount <= 0 then return null; end if;
  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(p_user);
  perform public.trc_coin_ensure_user_accounts(p_user, false);

  select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
   where a.code = 'user:' || p_user::text || ':trc_coin'
     for update of a;

  if coalesce(v_bal, 0) < p_amount then
    raise exception 'Insufficient Ordinary TRC Coin for this Penalty Clash fee' using errcode = 'P0001';
  end if;

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', p_user,
    'reason', p_reason,
    'metadata', p_metadata,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || p_user::text || ':trc_coin', 'amount', -p_amount, 'reason', p_reason),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', p_amount, 'reason', p_reason || '_revenue')
    )
  ));
  return (v_txn->>'transaction_id')::uuid;
end;
$$;
revoke all on function public.trc_pc_spend(uuid, text, text, numeric, text, jsonb) from public, anon, authenticated;

-- Common guard: replay / mismatch detection. Returns the existing operation row when this is a replay.
create or replace function public.trc_pc_check_replay(
  p_user uuid,
  p_operation text,
  p_key text,
  p_hash text
)
returns public.trc_pc_paid_operations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op public.trc_pc_paid_operations%rowtype;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_operation || ':' || p_key, 0));
  select * into v_op from public.trc_pc_paid_operations
   where user_id = p_user and operation = p_operation and idempotency_key = p_key;
  if found then
    if v_op.request_hash <> p_hash then
      raise exception 'Idempotency key was already used with a different request' using errcode = '22023';
    end if;
    return v_op;
  end if;
  return null;
end;
$$;
revoke all on function public.trc_pc_check_replay(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.trc_pc_random_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6);
$$;

create or replace function public.trc_pc_create_room_paid(
  p_user_id uuid,
  p_idempotency_key text,
  p_confirm boolean,
  p_expected_amount numeric,
  p_room jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.trc_pc_settings%rowtype;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_fee numeric(24, 4);
  v_hash text;
  v_op public.trc_pc_paid_operations%rowtype;
  v_existing public.trc_pc_paid_operations%rowtype;
  v_room_id uuid := gen_random_uuid();
  v_code text;
  v_txn uuid;
  v_tries integer := 0;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  if p_user_id is null or v_key is null or length(v_key) < 8 then
    raise exception 'user, and an idempotency key of at least 8 characters, are required' using errcode = '22023';
  end if;
  if coalesce(p_confirm, false) is not true then
    raise exception 'Explicit confirmation is required before any TRC Coin is spent' using errcode = '22023';
  end if;
  select * into v_s from public.trc_pc_settings where id = 1;
  if not v_s.enabled then raise exception 'Penalty Clash is disabled' using errcode = '55000'; end if;
  v_fee := case when v_s.prices_enabled then v_s.room_fee_trc else 0 end;
  if p_expected_amount is distinct from v_fee then
    raise exception 'Price changed (quoted %, current %). Review the new price and confirm again.', p_expected_amount, v_fee
      using errcode = '40001';
  end if;

  v_hash := md5(jsonb_build_object('op', 'room', 'u', p_user_id, 'amount', v_fee, 'pv', v_s.pricing_version, 'room', p_room)::text);
  v_existing := public.trc_pc_check_replay(p_user_id, 'room', v_key, v_hash);
  if v_existing.id is not null then
    return jsonb_build_object('replayed', true, 'resource_id', v_existing.resource_id, 'amount', v_existing.amount,
      'operation_id', v_existing.id, 'ledger_transaction_id', v_existing.ledger_transaction_id);
  end if;

  v_txn := public.trc_pc_spend(p_user_id, 'room', v_key, v_fee, 'penalty_clash_room_fee',
    jsonb_build_object('resource_id', v_room_id, 'pricing_version', v_s.pricing_version));

  loop
    v_code := public.trc_pc_random_code();
    exit when not exists (select 1 from public.trc_pc_rooms where code = v_code);
    v_tries := v_tries + 1;
    if v_tries > 20 then raise exception 'could not allocate a room code'; end if;
  end loop;

  insert into public.trc_pc_paid_operations (user_id, operation, idempotency_key, request_hash, amount, pricing_version,
    ledger_transaction_id, resource_id)
  values (p_user_id, 'room', v_key, v_hash, v_fee, v_s.pricing_version, v_txn, v_room_id)
  returning * into v_op;

  insert into public.trc_pc_rooms (id, code, host_user_id, name, config, paid_operation_id, expires_at)
  values (v_room_id, v_code, p_user_id, p_room->>'name', p_room->'config', v_op.id,
          now() + make_interval(mins => v_s.room_ttl_minutes));

  return jsonb_build_object('replayed', false, 'resource_id', v_room_id, 'code', v_code, 'amount', v_fee,
    'operation_id', v_op.id, 'ledger_transaction_id', v_txn);
end;
$$;
revoke all on function public.trc_pc_create_room_paid(uuid, text, boolean, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.trc_pc_create_room_paid(uuid, text, boolean, numeric, jsonb) to service_role;

create or replace function public.trc_pc_create_tournament_paid(
  p_user_id uuid,
  p_idempotency_key text,
  p_confirm boolean,
  p_expected_amount numeric,
  p_tournament jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.trc_pc_settings%rowtype;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_fee numeric(24, 4);
  v_hash text;
  v_op public.trc_pc_paid_operations%rowtype;
  v_existing public.trc_pc_paid_operations%rowtype;
  v_id uuid := gen_random_uuid();
  v_txn uuid;
  v_code text;
  v_tries integer := 0;
  v_size integer := (p_tournament->>'max_entries')::integer;
  v_format text := p_tournament->>'format';
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  if p_user_id is null or v_key is null or length(v_key) < 8 then
    raise exception 'user, and an idempotency key of at least 8 characters, are required' using errcode = '22023';
  end if;
  if coalesce(p_confirm, false) is not true then
    raise exception 'Explicit confirmation is required before any TRC Coin is spent' using errcode = '22023';
  end if;
  select * into v_s from public.trc_pc_settings where id = 1;
  if not v_s.enabled then raise exception 'Penalty Clash is disabled' using errcode = '55000'; end if;
  if not (v_size = any (v_s.tournament_sizes)) then
    raise exception 'Tournament size % is not allowed', v_size using errcode = '22023';
  end if;
  if not (v_format = any (v_s.tournament_formats)) then
    raise exception 'Tournament format % is not allowed', v_format using errcode = '22023';
  end if;
  v_fee := case when v_s.prices_enabled then v_s.tournament_fee_trc else 0 end;
  if p_expected_amount is distinct from v_fee then
    raise exception 'Price changed (quoted %, current %). Review the new price and confirm again.', p_expected_amount, v_fee
      using errcode = '40001';
  end if;

  v_hash := md5(jsonb_build_object('op', 'tournament', 'u', p_user_id, 'amount', v_fee, 'pv', v_s.pricing_version, 't', p_tournament)::text);
  v_existing := public.trc_pc_check_replay(p_user_id, 'tournament', v_key, v_hash);
  if v_existing.id is not null then
    return jsonb_build_object('replayed', true, 'resource_id', v_existing.resource_id, 'amount', v_existing.amount,
      'operation_id', v_existing.id, 'ledger_transaction_id', v_existing.ledger_transaction_id);
  end if;

  v_txn := public.trc_pc_spend(p_user_id, 'tournament', v_key, v_fee, 'penalty_clash_tournament_fee',
    jsonb_build_object('resource_id', v_id, 'pricing_version', v_s.pricing_version));

  insert into public.trc_pc_paid_operations (user_id, operation, idempotency_key, request_hash, amount, pricing_version,
    ledger_transaction_id, resource_id)
  values (p_user_id, 'tournament', v_key, v_hash, v_fee, v_s.pricing_version, v_txn, v_id)
  returning * into v_op;

  loop
    v_code := public.trc_pc_random_code();
    exit when not exists (select 1 from public.trc_pc_tournaments where join_code = v_code);
    v_tries := v_tries + 1;
    if v_tries > 20 then raise exception 'could not allocate a join code'; end if;
  end loop;

  insert into public.trc_pc_tournaments (
    id, organiser_user_id, name, description, visibility, join_code, format, max_entries, penalties_per_team,
    environment, ball_skin, edition, paid_operation_id
  ) values (
    v_id, p_user_id, p_tournament->>'name', coalesce(p_tournament->>'description', ''),
    coalesce(p_tournament->>'visibility', 'public'), v_code, v_format, v_size,
    (p_tournament->>'penalties_per_team')::smallint, p_tournament->'environment', p_tournament->>'ball_skin',
    p_tournament->>'edition', v_op.id
  );

  -- The organiser is registered as an entrant so they can play in their own cup.
  if coalesce((p_tournament->>'organiser_plays')::boolean, true) then
    insert into public.trc_pc_tournament_entries (tournament_id, user_id, team_name)
    values (v_id, p_user_id, coalesce(p_tournament->>'organiser_team_name', 'Organiser XI'));
  end if;

  return jsonb_build_object('replayed', false, 'resource_id', v_id, 'code', v_code, 'amount', v_fee,
    'operation_id', v_op.id, 'ledger_transaction_id', v_txn);
end;
$$;
revoke all on function public.trc_pc_create_tournament_paid(uuid, text, boolean, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.trc_pc_create_tournament_paid(uuid, text, boolean, numeric, jsonb) to service_role;

create or replace function public.trc_pc_start_career_paid(
  p_user_id uuid,
  p_idempotency_key text,
  p_confirm boolean,
  p_expected_amount numeric,
  p_career jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.trc_pc_settings%rowtype;
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_fee numeric(24, 4);
  v_hash text;
  v_op public.trc_pc_paid_operations%rowtype;
  v_existing public.trc_pc_paid_operations%rowtype;
  v_id uuid := gen_random_uuid();
  v_txn uuid;
  v_pass boolean := false;
  v_match uuid := (p_career->>'match_id')::uuid;
begin
  if v_match is null then raise exception 'career.match_id required' using errcode = '22023'; end if;
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  if p_user_id is null or v_key is null or length(v_key) < 8 then
    raise exception 'user, and an idempotency key of at least 8 characters, are required' using errcode = '22023';
  end if;
  if coalesce(p_confirm, false) is not true then
    raise exception 'Explicit confirmation is required before any TRC Coin is spent' using errcode = '22023';
  end if;
  select * into v_s from public.trc_pc_settings where id = 1;
  if not v_s.enabled then raise exception 'Penalty Clash is disabled' using errcode = '55000'; end if;

  v_fee := case when v_s.prices_enabled then v_s.career_fee_trc else 0 end;
  -- Season pass: one paid purchase unlocks unlimited sessions for season_pass_days.
  if v_s.career_model = 'season_pass' and v_fee > 0 then
    select exists (
      select 1 from public.trc_pc_paid_operations o
       where o.user_id = p_user_id and o.operation = 'career' and o.amount > 0
         and o.created_at > now() - make_interval(days => v_s.season_pass_days)
    ) into v_pass;
  end if;
  if p_expected_amount is distinct from (case when v_pass then 0 else v_fee end) then
    raise exception 'Price changed (quoted %, current %). Review the new price and confirm again.',
      p_expected_amount, (case when v_pass then 0 else v_fee end) using errcode = '40001';
  end if;
  if v_pass then v_fee := 0; end if;

  v_hash := md5(jsonb_build_object('op', 'career', 'u', p_user_id, 'amount', v_fee, 'pv', v_s.pricing_version, 'c', p_career - 'match_id')::text);
  v_existing := public.trc_pc_check_replay(p_user_id, 'career', v_key, v_hash);
  if v_existing.id is not null then
    return jsonb_build_object('replayed', true, 'resource_id', v_existing.resource_id, 'amount', v_existing.amount,
      'operation_id', v_existing.id, 'ledger_transaction_id', v_existing.ledger_transaction_id);
  end if;

  v_txn := public.trc_pc_spend(p_user_id, 'career', v_key, v_fee, 'penalty_clash_career_fee',
    jsonb_build_object('resource_id', v_id, 'pricing_version', v_s.pricing_version, 'model', v_s.career_model));

  insert into public.trc_pc_paid_operations (user_id, operation, idempotency_key, request_hash, amount, pricing_version,
    ledger_transaction_id, resource_id)
  values (p_user_id, 'career', v_key, v_hash, v_fee, v_s.pricing_version, v_txn, v_id)
  returning * into v_op;

  insert into public.trc_pc_career_sessions (id, user_id, format, config, target_attempts, paid_operation_id, arena_match_id)
  values (v_id, p_user_id, p_career->>'format', p_career->'config', (p_career->>'target_attempts')::smallint, v_op.id, v_match);

  return jsonb_build_object('replayed', false, 'resource_id', v_id, 'amount', v_fee, 'operation_id', v_op.id,
    'ledger_transaction_id', v_txn, 'season_pass', v_pass);
end;
$$;
revoke all on function public.trc_pc_start_career_paid(uuid, text, boolean, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.trc_pc_start_career_paid(uuid, text, boolean, numeric, jsonb) to service_role;

-- Atomic fixture check-in: the match is only created once BOTH players have checked in.
create or replace function public.trc_pc_fixture_checkin(p_tournament uuid, p_key text, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f public.trc_pc_tournament_fixtures%rowtype;
  v_match uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  select * into v_f from public.trc_pc_tournament_fixtures
   where tournament_id = p_tournament and fixture_key = p_key for update;
  if not found then raise exception 'fixture not found' using errcode = 'P0002'; end if;
  if p_user is distinct from v_f.slot1_user_id and p_user is distinct from v_f.slot2_user_id then
    raise exception 'not a participant of this fixture' using errcode = '42501';
  end if;
  if v_f.status = 'live' then
    return jsonb_build_object('status', 'live', 'launch', false, 'arena_match_id', v_f.arena_match_id,
      'checkins', to_jsonb(v_f.checkins));
  end if;
  if v_f.status <> 'ready' then
    raise exception 'fixture is not ready (status %)', v_f.status using errcode = '55000';
  end if;
  if not (p_user = any (v_f.checkins)) then
    v_f.checkins := array_append(v_f.checkins, p_user);
  end if;
  if v_f.slot1_user_id = any (v_f.checkins) and v_f.slot2_user_id = any (v_f.checkins) then
    v_match := gen_random_uuid();
    update public.trc_pc_tournament_fixtures
       set checkins = v_f.checkins, status = 'live', arena_match_id = v_match
     where tournament_id = p_tournament and fixture_key = p_key;
    return jsonb_build_object('status', 'live', 'launch', true, 'arena_match_id', v_match,
      'checkins', to_jsonb(v_f.checkins));
  end if;
  update public.trc_pc_tournament_fixtures set checkins = v_f.checkins
   where tournament_id = p_tournament and fixture_key = p_key;
  return jsonb_build_object('status', 'ready', 'launch', false, 'arena_match_id', null, 'checkins', to_jsonb(v_f.checkins));
end;
$$;
revoke all on function public.trc_pc_fixture_checkin(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.trc_pc_fixture_checkin(uuid, text, uuid) to service_role;
-- 11b. Tournament cancellation with an atomic, idempotent fee refund -------------------------------
create or replace function public.trc_pc_cancel_tournament(p_tournament uuid, p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.trc_pc_tournaments%rowtype;
  v_op public.trc_pc_paid_operations%rowtype;
  v_ref text := 'pc_tournament_refund:' || p_tournament::text;
  v_txn jsonb;
  v_refunded boolean := false;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  select * into v_t from public.trc_pc_tournaments where id = p_tournament for update;
  if not found then raise exception 'tournament not found' using errcode = 'P0002'; end if;
  if v_t.organiser_user_id is distinct from p_user then
    raise exception 'only the organiser can cancel' using errcode = '42501';
  end if;
  if v_t.paid_operation_id is not null then
    select * into v_op from public.trc_pc_paid_operations where id = v_t.paid_operation_id for update;
  end if;
  if v_t.status = 'cancelled' then
    return jsonb_build_object('cancelled', true, 'already', true,
      'refunded', v_op.refunded_at is not null, 'amount', coalesce(v_op.amount, 0));
  end if;
  if v_t.status <> 'registration' then
    raise exception 'only tournaments still in registration can be cancelled' using errcode = '55000';
  end if;

  update public.trc_pc_tournaments set status = 'cancelled' where id = p_tournament;

  if v_op.id is not null and v_op.amount > 0 and v_op.refunded_at is null then
    perform set_config('trc.finance_rpc', '1', true);
    perform public.trc_coin_ensure_member_classifications(p_user);
    perform public.trc_coin_ensure_user_accounts(p_user, false);
    v_txn := public.trc_coin_post_transaction(jsonb_build_object(
      'reference', v_ref,
      'idempotency_key', v_ref,
      'actor_user_id', p_user,
      'reason', 'penalty_clash_tournament_refund',
      'metadata', jsonb_build_object('tournament_id', p_tournament, 'paid_operation_id', v_op.id),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', -v_op.amount, 'reason', 'penalty_clash_tournament_refund_revenue_reversal'),
        jsonb_build_object('account_code', 'user:' || p_user::text || ':trc_coin', 'amount', v_op.amount, 'reason', 'penalty_clash_tournament_refund')
      )
    ));
    update public.trc_pc_paid_operations
       set refunded_at = now(), refund_ledger_transaction_id = (v_txn->>'transaction_id')::uuid
     where id = v_op.id;
    v_refunded := true;
  end if;
  return jsonb_build_object('cancelled', true, 'already', false, 'refunded', v_refunded, 'amount', coalesce(v_op.amount, 0));
end;
$$;
revoke all on function public.trc_pc_cancel_tournament(uuid, uuid) from public, anon, authenticated;
grant execute on function public.trc_pc_cancel_tournament(uuid, uuid) to service_role;

-- 11c. Quick-match queue (free, human versus human) --------------------------------------------------
-- A waiting member holds a ticket. The member who completes a pair claims the oldest compatible ticket atomically
-- and the waiting member receives a one-shot assignment. Blocked pairs (either direction) never match.
create table if not exists public.trc_pc_queue_tickets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  enqueued_at timestamptz not null default now()
);
create index if not exists idx_trc_pc_queue_tickets_age on public.trc_pc_queue_tickets (enqueued_at);

create table if not exists public.trc_pc_queue_assignments (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  match_id uuid not null,
  home_user_id uuid not null,
  away_user_id uuid not null,
  assigned_at timestamptz not null default now()
);

create or replace function public.trc_pc_queue_join(p_user uuid, p_max_age_seconds integer default 600)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opp uuid;
  v_match uuid;
  v_home uuid;
  v_away uuid;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  -- One short critical section keeps pairing deterministic; queue volume is small.
  perform pg_advisory_xact_lock(hashtextextended('trc_pc_queue', 0));
  delete from public.trc_pc_queue_tickets where enqueued_at < now() - make_interval(secs => greatest(30, p_max_age_seconds));
  delete from public.trc_pc_queue_assignments where assigned_at < now() - interval '10 minutes';
  delete from public.trc_pc_queue_assignments where user_id = p_user;

  if exists (select 1 from public.trc_pc_queue_tickets where user_id = p_user) then
    return jsonb_build_object('status', 'waiting');
  end if;

  select t.user_id into v_opp
    from public.trc_pc_queue_tickets t
   where t.user_id <> p_user
     and not exists (
       select 1 from public.trc_dm_blocks b
        where (b.blocker_user_id = p_user and b.blocked_user_id = t.user_id)
           or (b.blocker_user_id = t.user_id and b.blocked_user_id = p_user))
   order by t.enqueued_at
   limit 1
   for update of t skip locked;

  if v_opp is null then
    insert into public.trc_pc_queue_tickets (user_id) values (p_user);
    return jsonb_build_object('status', 'waiting');
  end if;

  delete from public.trc_pc_queue_tickets where user_id = v_opp;
  v_match := gen_random_uuid();
  -- The waiting member (older ticket) takes the home seat and kicks first.
  v_home := v_opp;
  v_away := p_user;
  insert into public.trc_pc_queue_assignments (user_id, match_id, home_user_id, away_user_id)
  values (v_opp, v_match, v_home, v_away)
  on conflict (user_id) do update
    set match_id = excluded.match_id, home_user_id = excluded.home_user_id,
        away_user_id = excluded.away_user_id, assigned_at = now();
  return jsonb_build_object('status', 'matched', 'match_id', v_match, 'home_user_id', v_home, 'away_user_id', v_away);
end;
$$;
revoke all on function public.trc_pc_queue_join(uuid, integer) from public, anon, authenticated;
grant execute on function public.trc_pc_queue_join(uuid, integer) to service_role;

-- Polling: returns waiting / matched (one-shot, consumes the assignment) / idle.
create or replace function public.trc_pc_queue_status(p_user uuid, p_max_age_seconds integer default 600)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.trc_pc_queue_assignments%rowtype;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('trc_pc_queue', 0));
  delete from public.trc_pc_queue_assignments where user_id = p_user returning * into v_a;
  if found then
    return jsonb_build_object('status', 'matched', 'match_id', v_a.match_id,
      'home_user_id', v_a.home_user_id, 'away_user_id', v_a.away_user_id);
  end if;
  delete from public.trc_pc_queue_tickets
   where user_id = p_user and enqueued_at < now() - make_interval(secs => greatest(30, p_max_age_seconds));
  if exists (select 1 from public.trc_pc_queue_tickets where user_id = p_user) then
    return jsonb_build_object('status', 'waiting');
  end if;
  return jsonb_build_object('status', 'idle');
end;
$$;
revoke all on function public.trc_pc_queue_status(uuid, integer) from public, anon, authenticated;
grant execute on function public.trc_pc_queue_status(uuid, integer) to service_role;

create or replace function public.trc_pc_queue_leave(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  perform pg_advisory_xact_lock(hashtextextended('trc_pc_queue', 0));
  delete from public.trc_pc_queue_tickets where user_id = p_user;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;
revoke all on function public.trc_pc_queue_leave(uuid) from public, anon, authenticated;
grant execute on function public.trc_pc_queue_leave(uuid) to service_role;

-- 12. Row-level security --------------------------------------------------------------------
-- Every table is RLS-protected and closed to anon/authenticated by default. The Next.js server uses the
-- service role for all writes and reads; member-facing SELECT grants below are a defence-in-depth subset.
alter table public.trc_pc_settings enable row level security;
alter table public.trc_pc_settings_audit enable row level security;
alter table public.trc_pc_lineups enable row level security;
alter table public.trc_pc_characters enable row level security;
alter table public.trc_pc_paid_operations enable row level security;
alter table public.trc_pc_rooms enable row level security;
alter table public.trc_pc_room_invites enable row level security;
alter table public.trc_pc_matches enable row level security;
alter table public.trc_pc_attempts enable row level security;
alter table public.trc_pc_substitutions enable row level security;
alter table public.trc_pc_career_identities enable row level security;
alter table public.trc_pc_career_sessions enable row level security;
alter table public.trc_pc_career_attempts enable row level security;
alter table public.trc_pc_tournaments enable row level security;
alter table public.trc_pc_tournament_entries enable row level security;
alter table public.trc_pc_tournament_fixtures enable row level security;
alter table public.trc_pc_trophies enable row level security;
alter table public.trc_pc_player_stats enable row level security;
alter table public.trc_pc_queue_tickets enable row level security;
alter table public.trc_pc_queue_assignments enable row level security;

revoke all on
  public.trc_pc_settings, public.trc_pc_settings_audit, public.trc_pc_lineups, public.trc_pc_characters,
  public.trc_pc_paid_operations, public.trc_pc_rooms, public.trc_pc_room_invites, public.trc_pc_matches,
  public.trc_pc_attempts, public.trc_pc_substitutions, public.trc_pc_career_identities,
  public.trc_pc_career_sessions, public.trc_pc_career_attempts, public.trc_pc_tournaments,
  public.trc_pc_tournament_entries, public.trc_pc_tournament_fixtures, public.trc_pc_trophies,
  public.trc_pc_player_stats, public.trc_pc_queue_tickets, public.trc_pc_queue_assignments
from anon, authenticated;
revoke all on sequence public.trc_pc_settings_audit_id_seq, public.trc_pc_substitutions_id_seq from anon, authenticated;

grant all on
  public.trc_pc_settings, public.trc_pc_settings_audit, public.trc_pc_lineups, public.trc_pc_characters,
  public.trc_pc_paid_operations, public.trc_pc_rooms, public.trc_pc_room_invites, public.trc_pc_matches,
  public.trc_pc_attempts, public.trc_pc_substitutions, public.trc_pc_career_identities,
  public.trc_pc_career_sessions, public.trc_pc_career_attempts, public.trc_pc_tournaments,
  public.trc_pc_tournament_entries, public.trc_pc_tournament_fixtures, public.trc_pc_trophies,
  public.trc_pc_player_stats, public.trc_pc_queue_tickets, public.trc_pc_queue_assignments
to service_role;
grant usage, select on sequence public.trc_pc_settings_audit_id_seq, public.trc_pc_substitutions_id_seq to service_role;

-- Public/leaderboard-safe reads (no hidden state exists in these tables: they hold revealed history only).
grant select on public.trc_pc_trophies, public.trc_pc_tournaments, public.trc_pc_tournament_entries,
  public.trc_pc_tournament_fixtures, public.trc_pc_player_stats to authenticated;
create policy trc_pc_trophies_read on public.trc_pc_trophies for select to authenticated using (true);
create policy trc_pc_tournaments_read on public.trc_pc_tournaments for select to authenticated
  using (visibility = 'public' or organiser_user_id = (select auth.uid())
         or exists (select 1 from public.trc_pc_tournament_entries e
                     where e.tournament_id = trc_pc_tournaments.id and e.user_id = (select auth.uid())));
create policy trc_pc_tournament_entries_read on public.trc_pc_tournament_entries for select to authenticated
  using (exists (select 1 from public.trc_pc_tournaments t
                  where t.id = trc_pc_tournament_entries.tournament_id and
                        (t.visibility = 'public' or t.organiser_user_id = (select auth.uid()) or
                         trc_pc_tournament_entries.user_id = (select auth.uid()))));
create policy trc_pc_tournament_fixtures_read on public.trc_pc_tournament_fixtures for select to authenticated
  using (exists (select 1 from public.trc_pc_tournaments t
                  where t.id = trc_pc_tournament_fixtures.tournament_id and t.visibility = 'public'));
create policy trc_pc_player_stats_read on public.trc_pc_player_stats for select to authenticated using (true);

-- Members may read only their OWN private rows.
grant select on public.trc_pc_lineups, public.trc_pc_characters, public.trc_pc_career_identities,
  public.trc_pc_career_sessions, public.trc_pc_career_attempts to authenticated;
create policy trc_pc_lineups_own on public.trc_pc_lineups for select to authenticated using (user_id = (select auth.uid()));
create policy trc_pc_characters_own on public.trc_pc_characters for select to authenticated using (user_id = (select auth.uid()));
create policy trc_pc_career_identities_own on public.trc_pc_career_identities for select to authenticated
  using (user_id = (select auth.uid()));
create policy trc_pc_career_sessions_own on public.trc_pc_career_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy trc_pc_career_attempts_own on public.trc_pc_career_attempts for select to authenticated
  using (exists (select 1 from public.trc_pc_career_sessions s
                  where s.id = trc_pc_career_attempts.session_id and s.user_id = (select auth.uid())));

-- Rooms/invites: visible to the people in them. Match history is served by the API (participants only).
grant select on public.trc_pc_rooms, public.trc_pc_room_invites, public.trc_pc_matches,
  public.trc_pc_attempts to authenticated;
create policy trc_pc_rooms_participants on public.trc_pc_rooms for select to authenticated
  using (host_user_id = (select auth.uid()) or guest_user_id = (select auth.uid())
         or exists (select 1 from public.trc_pc_room_invites i
                     where i.room_id = trc_pc_rooms.id and i.to_user_id = (select auth.uid())));
create policy trc_pc_invites_parties on public.trc_pc_room_invites for select to authenticated
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));
create policy trc_pc_matches_participants on public.trc_pc_matches for select to authenticated
  using (home_user_id = (select auth.uid()) or away_user_id = (select auth.uid()));
create policy trc_pc_attempts_participants on public.trc_pc_attempts for select to authenticated
  using (exists (select 1 from public.trc_pc_matches m
                  where m.id = trc_pc_attempts.match_id and
                        (m.home_user_id = (select auth.uid()) or m.away_user_id = (select auth.uid()))));
-- trc_pc_settings, settings audit, paid operations and substitutions have NO member policy: service role only.

-- 13. Internal helpers are not client-callable --------------------------------------------------------
revoke all on function public.trc_pc_random_code() from public, anon, authenticated;
revoke all on function public.trc_pc_settings_audit_fn() from public, anon, authenticated;
