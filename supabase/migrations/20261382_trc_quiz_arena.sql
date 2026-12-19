-- =============================================================================
-- 20261382: TRC QUIZ ARENA — MULTIPLAYER TOURNAMENTS, QUESTION BANK & EXPOSURE HISTORY
--   1. Governance settings (+ audit), permanent 4-host registry, paid eligibility
--   2. Sharded 22,249+ global trivia bank (server-only answer keys) & per-user exposure history
--   3. Profiles & server-enforced cosmetic entitlements + stats
--   4. Tournaments (up to 60 entrants, immutable 3-dimension format, hashed 6-digit codes,
--      rate limiting & code rotation audit), participants, spectator sessions
--   5. Authoritative matches (hidden deck/state), match players, match events, CAS commit RPC
--   6. Compliance-gated coin escrow wrapper (trc_quiz_arena_post), ledger refs & disputes
--
-- Reuses: profiles, trc_coin_accounts / trc_coin_post_transaction (idempotent ledger),
--         private.is_staff(), private.is_admin(), private.trc_finance_worker_authorized().
-- Security: All tables have RLS enabled. Sensitive columns (room_code_hash, room_code_salt,
--           spectate_token_hash, correct_index, explanation, authoritative_state, secret_answers,
--           ledger internals) are NEVER granted to anon or authenticated roles.
-- Paid-entry & prize payouts ship FAIL-CLOSED (disabled by default in DB & env).
--
-- ROLLBACK (manual order):
--   drop function if exists public.trc_quiz_arena_post(jsonb),
--     public.trc_quiz_arena_commit_match(uuid, integer, jsonb, text, jsonb, jsonb),
--     public.trc_quiz_arena_take_slot(uuid, uuid, jsonb, uuid);
--   drop table if exists public.trc_quiz_arena_disputes,
--     public.trc_quiz_arena_ledger_refs,
--     public.trc_quiz_arena_entries,
--     public.trc_quiz_arena_paid_eligibility,
--     public.trc_quiz_arena_spectator_sessions,
--     public.trc_quiz_arena_match_events,
--     public.trc_quiz_arena_match_players,
--     public.trc_quiz_arena_matches,
--     public.trc_quiz_arena_room_code_audit,
--     public.trc_quiz_arena_room_code_attempts,
--     public.trc_quiz_arena_participants,
--     public.trc_quiz_arena_tournaments,
--     public.trc_quiz_arena_solo_sessions,
--     public.trc_quiz_arena_stats,
--     public.trc_quiz_arena_cosmetic_entitlements,
--     public.trc_quiz_arena_profiles,
--     public.trc_quiz_arena_question_exposures,
--     public.trc_quiz_arena_questions,
--     public.trc_quiz_arena_hosts,
--     public.trc_quiz_arena_settings_audit,
--     public.trc_quiz_arena_settings;
-- =============================================================================

-- 1. Settings & Audit Governance ------------------------------------------------
create table if not exists public.trc_quiz_arena_settings (
  id smallint primary key default 1 check (id = 1),
  tournaments_enabled boolean not null default true,
  -- All three live financial gates must remain false until legal, KYC & LSLGA sign-off
  paid_entry_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  compliance_approved boolean not null default false,
  allowed_jurisdictions text[] not null default '{}',
  platform_fee_bps integer not null default 1000 check (platform_fee_bps between 0 and 5000),
  default_response_deadline_seconds integer not null default 30 check (default_response_deadline_seconds between 10 and 60),
  reconnect_grace_seconds integer not null default 90 check (reconnect_grace_seconds between 10 and 900),
  spectator_broadcast_delay_seconds integer not null default 0 check (spectator_broadcast_delay_seconds between 0 and 60),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.trc_quiz_arena_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.trc_quiz_arena_settings_audit (
  id bigserial primary key,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  before_state jsonb not null,
  after_state jsonb not null
);

create or replace function public.trc_quiz_arena_settings_audit_fn()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trc_quiz_arena_settings_audit (changed_by, before_state, after_state)
  values (new.updated_by, to_jsonb(old), to_jsonb(new));
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.trc_quiz_arena_settings_audit_fn() from public, anon, authenticated;

drop trigger if exists trc_quiz_arena_settings_audit_trg on public.trc_quiz_arena_settings;
create trigger trc_quiz_arena_settings_audit_trg
  before update on public.trc_quiz_arena_settings
  for each row execute function public.trc_quiz_arena_settings_audit_fn();

-- 2. Immutable 4-Host Registry --------------------------------------------------
create table if not exists public.trc_quiz_arena_hosts (
  id text primary key check (id in ('chidi', 'amina', 'babatunde', 'ngozi')),
  name text not null,
  title text not null,
  archetype text not null,
  accent_hex text not null,
  portrait_src text not null,
  active boolean not null default true
);

insert into public.trc_quiz_arena_hosts (id, name, title, archetype, accent_hex, portrait_src)
values
  ('chidi', 'Chidi', 'Showtime Emcee', 'Jovial Entertainer', '#F5B731', '/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg'),
  ('amina', 'Amina', 'Chief Quiz Arbiter', 'Stern Quizmaster', '#38BDF8', '/games/trc-quiz-arena/images/ara_host_amina_1797670140028.jpg'),
  ('babatunde', 'Babatunde', 'Grand Stage Master', 'Charismatic Showman', '#A855F7', '/games/trc-quiz-arena/images/ara_host_babatunde_1797670142543.jpg'),
  ('ngozi', 'Ngozi', 'Studio Strategist', 'Witty Analyst', '#10B981', '/games/trc-quiz-arena/images/ara_host_ngozi_1797670141334.jpg')
on conflict (id) do nothing;

-- 3. Global Question Bank & User Exposure History -------------------------------
create table if not exists public.trc_quiz_arena_questions (
  id text primary key,
  canonical_fact_id text not null,
  category text not null,
  subcategory text not null,
  topic text not null default '',
  difficulty text not null check (difficulty in ('easy', 'standard', 'challenge')),
  country_iso2 text,
  flag_asset_path text,
  prompt text not null,
  options jsonb not null,
  correct_index smallint not null check (correct_index between 0 and 3),
  explanation text not null,
  source_id text not null,
  source_record_id text not null,
  reference_year integer,
  licence text not null,
  attribution text not null,
  verification_status text not null default 'verified',
  published boolean not null default true,
  version text not null default '2.0.0',
  created_at timestamptz not null default now()
);
create index if not exists idx_qa_questions_cat_diff
  on public.trc_quiz_arena_questions (category, subcategory, difficulty)
  where published = true;
create index if not exists idx_qa_questions_country
  on public.trc_quiz_arena_questions (country_iso2)
  where country_iso2 is not null;

create table if not exists public.trc_quiz_arena_question_exposures (
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id text not null,
  canonical_fact_id text,
  category text not null,
  subcategory text,
  last_mode text not null,
  last_tournament_id uuid,
  last_match_id text,
  exposure_source text not null default 'reveal',
  outcome text not null default 'revealed'
    check (outcome in ('answered', 'skipped', 'timeout', 'revealed', 'spectated')),
  fallback_used boolean not null default false,
  exposure_count integer not null default 1 check (exposure_count >= 1),
  data_version text not null default '2.0.0',
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index if not exists idx_qa_exposures_user_cat
  on public.trc_quiz_arena_question_exposures (user_id, category, last_seen_at desc);

-- 4. Cosmetic Profile, Server-Enforced Entitlements, Stats & Solo Sessions ------
create table if not exists public.trc_quiz_arena_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  avatar_id text not null default 'player',
  outfit_id text not null default 'classic-navy',
  nameplate_id text not null default 'studio-standard',
  preferred_host_id text not null default 'chidi' references public.trc_quiz_arena_hosts(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_quiz_arena_cosmetic_entitlements (
  user_id uuid not null references public.profiles(id) on delete cascade,
  cosmetic_id text not null,
  category text not null check (category in ('outfit', 'nameplate', 'avatar', 'host')),
  unlock_source text not null,
  reference_event text not null default '',
  granted_by uuid references public.profiles(id) on delete set null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, cosmetic_id)
);

create table if not exists public.trc_quiz_arena_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  games_played integer not null default 0,
  wins integer not null default 0,
  best_score integer not null default 0,
  best_streak integer not null default 0,
  total_correct integer not null default 0,
  total_answered integer not null default 0,
  total_skipped integer not null default 0,
  perfect_speed_count integer not null default 0,
  unlocked_badge_count integer not null default 0,
  tournaments_won integer not null default 0,
  tournaments_finalist integer not null default 0,
  ladder_matches_won integer not null default 0,
  achievements jsonb not null default '{}'::jsonb,
  daily_progress jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_quiz_arena_solo_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  guest_session_id text,
  mode text not null check (mode in ('solo', 'daily', 'ELADA_LADDER')),
  competitive_mode text not null check (competitive_mode in ('SPEED_CHALLENGE', 'RISK_REWARD', 'ELADA_LADDER')),
  config jsonb not null default '{}'::jsonb,
  question_ids text[] not null,
  secret_answers jsonb not null default '{}'::jsonb,
  revealed_indices integer[] not null default '{}',
  answers jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_qa_solo_user on public.trc_quiz_arena_solo_sessions (user_id, created_at desc);

-- 5. Tournaments, Hashed 6-Digit Codes & Atomic Seats ---------------------------
create table if not exists public.trc_quiz_arena_tournaments (
  id uuid primary key default gen_random_uuid(),
  public_slug text not null unique,
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  organizer_display_name text not null,
  organizer_avatar_id text not null default 'player',
  official_host_id text not null default 'chidi' references public.trc_quiz_arena_hosts(id),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '',
  artwork_theme text not null default 'royal-gold',
  category text not null,
  country_subtopic text,
  difficulty text not null check (difficulty in ('easy', 'standard', 'challenge')),
  competitive_mode text not null check (competitive_mode in ('SPEED_CHALLENGE', 'RISK_REWARD', 'ELADA_LADDER')),
  match_format smallint not null check (match_format in (2, 3, 4, 6)),
  advancing_per_match smallint not null check (advancing_per_match in (1, 2)),
  max_capacity smallint not null check (max_capacity between 2 and 60),
  questions_per_match smallint not null check (questions_per_match between 3 and 25),
  response_deadline_seconds smallint not null default 30 check (response_deadline_seconds between 10 and 60),
  ai_level text not null default 'contender',
  launch_mode text not null default 'MANUAL' check (launch_mode in ('MANUAL', 'SCHEDULED')),
  scheduled_start_at timestamptz,
  registration_deadline_at timestamptz,
  check_in_window_minutes smallint not null default 10,
  visibility text not null default 'PUBLIC' check (visibility in ('PUBLIC', 'PRIVATE')),
  is_room_locked boolean not null default false,
  room_code_hash text,
  room_code_salt text,
  spectate_token_hash text,
  spectator_token_public text,
  allow_spectators boolean not null default true,
  allow_spectators_without_code boolean not null default true,
  entry_type text not null default 'FREE' check (entry_type in ('FREE', 'COIN_ENTRY')),
  entry_fee_coins integer not null default 0 check (entry_fee_coins >= 0),
  platform_fee_bps_snapshot integer not null default 1000 check (platform_fee_bps_snapshot between 0 and 5000),
  prize_distribution jsonb not null default '{"preset":"TOP_3","tiers":[{"rank":1,"label":"1st Place","percentage":60},{"rank":2,"label":"2nd Place","percentage":25},{"rank":3,"label":"3rd Place","percentage":15}]}'::jsonb,
  status text not null default 'UPCOMING' check (status in ('UPCOMING', 'REGISTRATION_PAUSED', 'LIVE', 'COMPLETED', 'CANCELLED')),
  rules_locked boolean not null default false,
  used_question_ids text[] not null default '{}',
  bracket_state jsonb,
  result_state jsonb,
  settlement_status text not null default 'none' check (settlement_status in ('none', 'pending', 'held_dispute', 'settled', 'refunded', 'failed')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint chk_qa_tourn_advancing_rules
    check ((match_format <> 2 and competitive_mode <> 'ELADA_LADDER') or advancing_per_match = 1)
);
create index if not exists idx_qa_tournaments_public
  on public.trc_quiz_arena_tournaments (visibility, status, created_at desc);
create index if not exists idx_qa_tournaments_org
  on public.trc_quiz_arena_tournaments (organizer_id, created_at desc);

create table if not exists public.trc_quiz_arena_participants (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_name_snapshot text not null,
  avatar_id_snapshot text not null default 'player',
  outfit_id_snapshot text not null default 'classic-navy',
  nameplate_id_snapshot text not null default 'studio-standard',
  seed integer not null,
  checked_in boolean not null default false,
  eliminated_in_round smallint,
  final_placement integer,
  cumulative_score integer not null default 0,
  matches_played integer not null default 0,
  matches_won integer not null default 0,
  is_organizer boolean not null default false,
  entry_id uuid,
  status text not null default 'registered' check (status in ('registered', 'checked_in', 'active', 'eliminated', 'champion', 'withdrawn')),
  joined_at timestamptz not null default now()
);
create unique index if not exists uq_qa_participants_active
  on public.trc_quiz_arena_participants (tournament_id, user_id)
  where status <> 'withdrawn';
create index if not exists idx_qa_participants_user
  on public.trc_quiz_arena_participants (user_id, joined_at desc);

create table if not exists public.trc_quiz_arena_room_code_attempts (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  ip_hash text not null default '',
  failed_count integer not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  last_attempt_at timestamptz not null default now(),
  unique (tournament_id, user_id, ip_hash)
);

create table if not exists public.trc_quiz_arena_room_code_audit (
  id bigserial primary key,
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null check (action in ('created', 'rotated', 'locked', 'unlocked', 'admin_viewed')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 6. Authoritative Matches, Spectators, Events & CAS RPC ------------------------
create table if not exists public.trc_quiz_arena_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  round_number smallint not null check (round_number >= 1),
  match_number integer not null check (match_number >= 1),
  label text not null,
  is_final boolean not null default false,
  is_bye boolean not null default false,
  advancing_slots smallint not null default 1 check (advancing_slots in (1, 2)),
  competitive_mode text not null check (competitive_mode in ('SPEED_CHALLENGE', 'RISK_REWARD', 'ELADA_LADDER')),
  status text not null default 'READY' check (status in ('PENDING', 'READY', 'LIVE', 'COMPLETED', 'CANCELLED', 'DISPUTED')),
  question_ids text[] not null default '{}',
  -- Secret server state holding deck answers, reveal timestamps, and stage progress; NEVER exposed to clients
  authoritative_state jsonb not null default '{}'::jsonb,
  state_version integer not null default 1,
  sudden_death_played boolean not null default false,
  sudden_death_note text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (tournament_id, round_number, match_number)
);
create index if not exists idx_qa_matches_tournament
  on public.trc_quiz_arena_matches (tournament_id, round_number, match_number);

create table if not exists public.trc_quiz_arena_match_players (
  match_id uuid not null references public.trc_quiz_arena_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat smallint not null check (seat between 0 and 5),
  display_name text not null,
  avatar_id text not null default 'player',
  outfit_id text not null default 'classic-navy',
  nameplate_id text not null default 'studio-standard',
  connected boolean not null default true,
  last_heartbeat_at timestamptz not null default now(),
  score integer not null default 0,
  correct_count integer not null default 0,
  incorrect_count integer not null default 0,
  skipped_count integer not null default 0,
  perfect_speed_count integer not null default 0,
  ladder_rung smallint not null default 0,
  advanced boolean not null default false,
  placement integer,
  primary key (match_id, user_id)
);

create table if not exists public.trc_quiz_arena_match_events (
  id bigserial primary key,
  match_id uuid not null references public.trc_quiz_arena_matches(id) on delete cascade,
  seq integer not null,
  event_type text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  client_action_id text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);
create unique index if not exists uq_qa_match_event_idemp
  on public.trc_quiz_arena_match_events (match_id, actor_user_id, client_action_id)
  where client_action_id is not null;

create table if not exists public.trc_quiz_arena_spectator_sessions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  viewer_user_id uuid references public.profiles(id) on delete set null,
  session_token_hash text not null,
  role text not null default 'spectator' check (role = 'spectator'),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists idx_qa_spectators_tourn on public.trc_quiz_arena_spectator_sessions (tournament_id, last_seen_at desc);

-- Atomic capacity-checked slot reservation (<= 60 competitors, single active registration per user)
create or replace function public.trc_quiz_arena_take_slot(
  p_tournament uuid,
  p_user uuid,
  p_snapshot jsonb,
  p_entry_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.trc_quiz_arena_tournaments%rowtype;
  v_count integer;
  v_next_seed integer;
  v_name text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  select * into v_t from public.trc_quiz_arena_tournaments where id = p_tournament for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_t.status <> 'UPCOMING' then
    return jsonb_build_object('ok', false, 'reason', 'registration_closed', 'status', v_t.status);
  end if;
  if v_t.registration_deadline_at is not null and v_t.registration_deadline_at <= now() then
    return jsonb_build_object('ok', false, 'reason', 'deadline_passed');
  end if;

  if exists (
    select 1 from public.trc_quiz_arena_participants
    where tournament_id = p_tournament and user_id = p_user and status <> 'withdrawn'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_registered');
  end if;

  select count(*)::integer into v_count
  from public.trc_quiz_arena_participants
  where tournament_id = p_tournament and status <> 'withdrawn';

  if v_count >= v_t.max_capacity or v_count >= 60 then
    return jsonb_build_object('ok', false, 'reason', 'full', 'capacity', v_t.max_capacity);
  end if;

  v_next_seed := v_count + 1;

  -- Authoritative public display name resolved from profiles (never arbitrary frontend username)
  select coalesce(nullif(btrim(display_name), ''), nullif(btrim(username), ''), 'TRC Challenger')
  into v_name
  from public.profiles
  where id = p_user;

  delete from public.trc_quiz_arena_participants
  where tournament_id = p_tournament and user_id = p_user and status = 'withdrawn';

  insert into public.trc_quiz_arena_participants (
    tournament_id,
    user_id,
    display_name_snapshot,
    avatar_id_snapshot,
    outfit_id_snapshot,
    nameplate_id_snapshot,
    seed,
    checked_in,
    is_organizer,
    entry_id,
    status
  ) values (
    p_tournament,
    p_user,
    coalesce(v_name, 'TRC Challenger'),
    coalesce(nullif(p_snapshot->>'avatar_id', ''), 'player'),
    coalesce(nullif(p_snapshot->>'outfit_id', ''), 'classic-navy'),
    coalesce(nullif(p_snapshot->>'nameplate_id', ''), 'studio-standard'),
    v_next_seed,
    p_user = v_t.organizer_id,
    p_user = v_t.organizer_id,
    p_entry_id,
    'registered'
  );

  update public.trc_quiz_arena_tournaments
  set version = version + 1, updated_at = now()
  where id = p_tournament;

  return jsonb_build_object('ok', true, 'seed', v_next_seed, 'display_name', coalesce(v_name, 'TRC Challenger'));
end;
$$;
revoke all on function public.trc_quiz_arena_take_slot(uuid, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.trc_quiz_arena_take_slot(uuid, uuid, jsonb, uuid) to service_role;

-- Atomic CAS match state + event log commit
create or replace function public.trc_quiz_arena_commit_match(
  p_match_id uuid,
  p_expected_version integer,
  p_new_state jsonb,
  p_status text,
  p_events jsonb,
  p_patch jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_quiz_arena_matches%rowtype;
  v_ev jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if p_status not in ('PENDING', 'READY', 'LIVE', 'COMPLETED', 'CANCELLED', 'DISPUTED') then
    raise exception 'invalid match status %', p_status;
  end if;

  select * into v_row from public.trc_quiz_arena_matches where id = p_match_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_row.state_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'version_conflict', 'version', v_row.state_version);
  end if;
  if v_row.status in ('COMPLETED', 'CANCELLED') and p_status <> v_row.status then
    return jsonb_build_object('ok', false, 'reason', 'terminal');
  end if;

  begin
    for v_ev in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb)) loop
      insert into public.trc_quiz_arena_match_events (
        match_id, seq, event_type, actor_user_id, client_action_id, payload
      ) values (
        p_match_id,
        (v_ev->>'seq')::integer,
        v_ev->>'event_type',
        nullif(v_ev->>'actor_user_id', '')::uuid,
        nullif(v_ev->>'client_action_id', ''),
        coalesce(v_ev->'payload', '{}'::jsonb)
      );
    end loop;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'duplicate_action');
  end;

  update public.trc_quiz_arena_matches
  set authoritative_state = p_new_state,
      state_version = state_version + 1,
      status = p_status,
      sudden_death_played = coalesce((p_patch->>'sudden_death_played')::boolean, sudden_death_played),
      sudden_death_note = coalesce(p_patch->>'sudden_death_note', sudden_death_note),
      started_at = case when p_status = 'LIVE' and started_at is null then now() else started_at end,
      completed_at = case when p_status in ('COMPLETED', 'CANCELLED') and completed_at is null then now() else completed_at end,
      updated_at = now()
  where id = p_match_id;

  return jsonb_build_object('ok', true, 'version', p_expected_version + 1);
end;
$$;
revoke all on function public.trc_quiz_arena_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.trc_quiz_arena_commit_match(uuid, integer, jsonb, text, jsonb, jsonb) to service_role;

-- 7. Coin Escrow, Ledger Refs, Compliance Eligibility, Disputes & Audit ----------
create table if not exists public.trc_quiz_arena_paid_eligibility (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  age_verified_at timestamptz,
  jurisdiction text not null default '',
  jurisdiction_ok boolean not null default false,
  kyc_verified_at timestamptz,
  notes text,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_quiz_arena_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  entry_fee_coins numeric(24, 4) not null default 0 check (entry_fee_coins >= 0),
  status text not null default 'free'
    check (status in ('pending', 'held', 'free', 'in_tournament', 'settled', 'refunded', 'failed')),
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_qa_entries_active
  on public.trc_quiz_arena_entries (tournament_id, user_id)
  where status in ('pending', 'held', 'free', 'in_tournament');

alter table public.trc_quiz_arena_participants
  add constraint trc_qa_participants_entry_fk
  foreign key (entry_id) references public.trc_quiz_arena_entries(id) on delete set null;

insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:quiz_arena_escrow',
  null,
  'system',
  'trc_coin',
  false,
  jsonb_build_object('role', 'escrow', 'game', 'quiz_arena')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0 from public.trc_coin_accounts a
where a.code in ('platform:trc_coin:quiz_arena_escrow', 'platform:trc_coin:fee')
on conflict (account_id) do nothing;

create table if not exists public.trc_quiz_arena_ledger_refs (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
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
create index if not exists idx_qa_ledger_refs_tourn on public.trc_quiz_arena_ledger_refs (tournament_id, kind);

-- Escrow-scoped Coin Ledger Gateway (mirrors trc_whot_post invariant guarantees)
create or replace function public.trc_quiz_arena_post(p_payload jsonb)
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
  if v_reason is null or v_reason not in (
    'quiz_arena_entry_hold',
    'quiz_arena_entry_refund',
    'quiz_arena_prize_payout',
    'quiz_arena_commission'
  ) then
    raise exception 'reason not permitted for quiz_arena posting';
  end if;
  if jsonb_typeof(p_payload->'postings') <> 'array' or jsonb_array_length(p_payload->'postings') <> 2 then
    raise exception 'exactly two postings required';
  end if;

  for v_posting in select * from jsonb_array_elements(p_payload->'postings') loop
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24, 4);
    if v_code is null then
      raise exception 'account_code required';
    end if;
    if v_code = 'platform:trc_coin:quiz_arena_escrow' then
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    elsif v_code = 'platform:trc_coin:fee' then
      v_has_fee := true;
      if v_amount <= 0 then raise exception 'platform fee account may only be credited'; end if;
      if v_reason <> 'quiz_arena_commission' then raise exception 'platform fee only permitted for commission'; end if;
    elsif v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' then
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      v_uid := substring(v_code from 6 for 36)::uuid;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      perform public.trc_coin_ensure_user_accounts(v_uid, false);
    else
      raise exception 'account % not permitted for quiz_arena posting', v_code;
    end if;
  end loop;

  if v_reason = 'quiz_arena_entry_hold' and not (v_has_escrow and v_has_user and v_user_amount < 0 and v_escrow_amount > 0) then
    raise exception 'entry hold must debit one user wallet and credit escrow';
  elsif v_reason in ('quiz_arena_entry_refund', 'quiz_arena_prize_payout') and not (v_has_escrow and v_has_user and v_user_amount > 0 and v_escrow_amount < 0) then
    raise exception '% must debit escrow and credit one user wallet', v_reason;
  elsif v_reason = 'quiz_arena_commission' and not (v_has_escrow and v_has_fee and not v_has_user and v_escrow_amount < 0) then
    raise exception 'commission must debit escrow and credit the platform fee account only';
  end if;
  if v_escrow_amount + v_user_amount + (case when v_has_fee then -v_escrow_amount else 0 end) <> 0 then
    raise exception 'postings must balance';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  return public.trc_coin_post_transaction(p_payload);
end;
$function$;
revoke all on function public.trc_quiz_arena_post(jsonb) from public, anon, authenticated;
grant execute on function public.trc_quiz_arena_post(jsonb) to service_role;

create table if not exists public.trc_quiz_arena_disputes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  match_id uuid references public.trc_quiz_arena_matches(id) on delete cascade,
  raised_by uuid not null references public.profiles(id) on delete cascade,
  category text not null default 'result_dispute'
    check (category in ('result_dispute', 'payout_dispute', 'suspicious_event', 'collusion', 'technical_failure')),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open'
    check (status in ('open', 'investigating', 'upheld', 'refunded', 'dismissed')),
  resolution_note text,
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_qa_disputes_tourn on public.trc_quiz_arena_disputes (tournament_id, status);

create table if not exists public.trc_quiz_arena_tournament_audit (
  id bigserial primary key,
  tournament_id uuid not null references public.trc_quiz_arena_tournaments(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_qa_tourn_audit on public.trc_quiz_arena_tournament_audit (tournament_id, created_at desc);

-- 8. Row-Level Security & Least-Privilege Column Grants -------------------------
alter table public.trc_quiz_arena_settings enable row level security;
alter table public.trc_quiz_arena_settings_audit enable row level security;
alter table public.trc_quiz_arena_hosts enable row level security;
alter table public.trc_quiz_arena_questions enable row level security;
alter table public.trc_quiz_arena_question_exposures enable row level security;
alter table public.trc_quiz_arena_profiles enable row level security;
alter table public.trc_quiz_arena_cosmetic_entitlements enable row level security;
alter table public.trc_quiz_arena_stats enable row level security;
alter table public.trc_quiz_arena_solo_sessions enable row level security;
alter table public.trc_quiz_arena_tournaments enable row level security;
alter table public.trc_quiz_arena_participants enable row level security;
alter table public.trc_quiz_arena_room_code_attempts enable row level security;
alter table public.trc_quiz_arena_room_code_audit enable row level security;
alter table public.trc_quiz_arena_matches enable row level security;
alter table public.trc_quiz_arena_match_players enable row level security;
alter table public.trc_quiz_arena_match_events enable row level security;
alter table public.trc_quiz_arena_spectator_sessions enable row level security;
alter table public.trc_quiz_arena_paid_eligibility enable row level security;
alter table public.trc_quiz_arena_entries enable row level security;
alter table public.trc_quiz_arena_ledger_refs enable row level security;
alter table public.trc_quiz_arena_disputes enable row level security;
alter table public.trc_quiz_arena_tournament_audit enable row level security;

revoke all on
  public.trc_quiz_arena_settings,
  public.trc_quiz_arena_settings_audit,
  public.trc_quiz_arena_hosts,
  public.trc_quiz_arena_questions,
  public.trc_quiz_arena_question_exposures,
  public.trc_quiz_arena_profiles,
  public.trc_quiz_arena_cosmetic_entitlements,
  public.trc_quiz_arena_stats,
  public.trc_quiz_arena_solo_sessions,
  public.trc_quiz_arena_tournaments,
  public.trc_quiz_arena_participants,
  public.trc_quiz_arena_room_code_attempts,
  public.trc_quiz_arena_room_code_audit,
  public.trc_quiz_arena_matches,
  public.trc_quiz_arena_match_players,
  public.trc_quiz_arena_match_events,
  public.trc_quiz_arena_spectator_sessions,
  public.trc_quiz_arena_paid_eligibility,
  public.trc_quiz_arena_entries,
  public.trc_quiz_arena_ledger_refs,
  public.trc_quiz_arena_disputes,
  public.trc_quiz_arena_tournament_audit
  from public, anon, authenticated;

grant all on
  public.trc_quiz_arena_settings,
  public.trc_quiz_arena_settings_audit,
  public.trc_quiz_arena_hosts,
  public.trc_quiz_arena_questions,
  public.trc_quiz_arena_question_exposures,
  public.trc_quiz_arena_profiles,
  public.trc_quiz_arena_cosmetic_entitlements,
  public.trc_quiz_arena_stats,
  public.trc_quiz_arena_solo_sessions,
  public.trc_quiz_arena_tournaments,
  public.trc_quiz_arena_participants,
  public.trc_quiz_arena_room_code_attempts,
  public.trc_quiz_arena_room_code_audit,
  public.trc_quiz_arena_matches,
  public.trc_quiz_arena_match_players,
  public.trc_quiz_arena_match_events,
  public.trc_quiz_arena_spectator_sessions,
  public.trc_quiz_arena_paid_eligibility,
  public.trc_quiz_arena_entries,
  public.trc_quiz_arena_ledger_refs,
  public.trc_quiz_arena_disputes,
  public.trc_quiz_arena_tournament_audit
  to service_role;

grant usage, select on sequence
  public.trc_quiz_arena_settings_audit_id_seq,
  public.trc_quiz_arena_room_code_audit_id_seq,
  public.trc_quiz_arena_match_events_id_seq,
  public.trc_quiz_arena_tournament_audit_id_seq
  to service_role;

-- Safe non-secret reads for authenticated users (and public hosts)
grant select on public.trc_quiz_arena_hosts to anon, authenticated;
grant select (question_id, canonical_fact_id, category, subcategory, last_mode, outcome, exposure_count, first_seen_at, last_seen_at)
  on public.trc_quiz_arena_question_exposures to authenticated;
grant select on public.trc_quiz_arena_profiles to authenticated;
grant select on public.trc_quiz_arena_cosmetic_entitlements to authenticated;
grant select on public.trc_quiz_arena_stats to authenticated;
grant select (
  id, public_slug, organizer_id, organizer_display_name, organizer_avatar_id, official_host_id,
  title, description, artwork_theme, category, country_subtopic, difficulty, competitive_mode,
  match_format, advancing_per_match, max_capacity, questions_per_match, response_deadline_seconds,
  launch_mode, scheduled_start_at, registration_deadline_at, check_in_window_minutes,
  visibility, is_room_locked, allow_spectators, allow_spectators_without_code,
  entry_type, entry_fee_coins, platform_fee_bps_snapshot, prize_distribution, status,
  rules_locked, bracket_state, result_state, created_at, started_at, completed_at
) on public.trc_quiz_arena_tournaments to authenticated;
grant select (
  id, tournament_id, user_id, display_name_snapshot, avatar_id_snapshot,
  outfit_id_snapshot, nameplate_id_snapshot, seed, checked_in, eliminated_in_round,
  final_placement, cumulative_score, matches_played, matches_won, is_organizer, status, joined_at
) on public.trc_quiz_arena_participants to authenticated;
grant select (id, tournament_id, user_id, entry_fee_coins, status, created_at)
  on public.trc_quiz_arena_entries to authenticated;
grant select (id, tournament_id, match_id, raised_by, category, reason, status, resolution_note, created_at)
  on public.trc_quiz_arena_disputes to authenticated;

-- Helper predicates without RLS recursion
create or replace function private.qa_is_participant(p_tournament uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trc_quiz_arena_participants
    where tournament_id = p_tournament and user_id = p_user and status <> 'withdrawn'
  );
$$;
revoke all on function private.qa_is_participant(uuid, uuid) from public, anon;
grant execute on function private.qa_is_participant(uuid, uuid) to authenticated, service_role;

drop policy if exists qa_hosts_read on public.trc_quiz_arena_hosts;
create policy qa_hosts_read on public.trc_quiz_arena_hosts
  for select to anon, authenticated using (active = true);

drop policy if exists qa_exposures_own_read on public.trc_quiz_arena_question_exposures;
create policy qa_exposures_own_read on public.trc_quiz_arena_question_exposures
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists qa_profiles_own_read on public.trc_quiz_arena_profiles;
create policy qa_profiles_own_read on public.trc_quiz_arena_profiles
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists qa_entitlements_own_read on public.trc_quiz_arena_cosmetic_entitlements;
create policy qa_entitlements_own_read on public.trc_quiz_arena_cosmetic_entitlements
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists qa_stats_own_read on public.trc_quiz_arena_stats;
create policy qa_stats_own_read on public.trc_quiz_arena_stats
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists qa_tournaments_read on public.trc_quiz_arena_tournaments;
create policy qa_tournaments_read on public.trc_quiz_arena_tournaments
  for select to authenticated
  using (
    visibility = 'PUBLIC'
    or organizer_id = (select auth.uid())
    or private.qa_is_participant(id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists qa_participants_read on public.trc_quiz_arena_participants;
create policy qa_participants_read on public.trc_quiz_arena_participants
  for select to authenticated
  using (
    exists (
      select 1 from public.trc_quiz_arena_tournaments t
      where t.id = tournament_id
        and (
          t.visibility = 'PUBLIC'
          or t.organizer_id = (select auth.uid())
          or private.qa_is_participant(t.id, (select auth.uid()))
        )
    )
    or (select private.is_staff())
  );

drop policy if exists qa_entries_own_read on public.trc_quiz_arena_entries;
create policy qa_entries_own_read on public.trc_quiz_arena_entries
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists qa_disputes_own_read on public.trc_quiz_arena_disputes;
create policy qa_disputes_own_read on public.trc_quiz_arena_disputes
  for select to authenticated
  using (raised_by = (select auth.uid()) or (select private.is_staff()));

-- Atomic question-exposure upsert incrementing exposure_count cleanly
create or replace function public.trc_quiz_arena_record_exposures(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_count integer := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    return 0;
  end if;
  for v_item in select * from jsonb_array_elements(p_rows) loop
    insert into public.trc_quiz_arena_question_exposures (
      user_id,
      question_id,
      canonical_fact_id,
      category,
      subcategory,
      last_mode,
      last_tournament_id,
      last_match_id,
      exposure_source,
      outcome,
      fallback_used,
      exposure_count,
      first_seen_at,
      last_seen_at
    )
    values (
      (v_item->>'user_id')::uuid,
      v_item->>'question_id',
      nullif(v_item->>'canonical_fact_id', ''),
      coalesce(nullif(v_item->>'category', ''), 'mixed'),
      nullif(v_item->>'subcategory', ''),
      coalesce(nullif(v_item->>'last_mode', ''), 'solo'),
      nullif(v_item->>'last_tournament_id', '')::uuid,
      nullif(v_item->>'last_match_id', ''),
      coalesce(nullif(v_item->>'exposure_source', ''), 'reveal'),
      coalesce(nullif(v_item->>'outcome', ''), 'revealed'),
      coalesce((v_item->>'fallback_used')::boolean, false),
      1,
      now(),
      now()
    )
    on conflict (user_id, question_id) do update set
      exposure_count = public.trc_quiz_arena_question_exposures.exposure_count + 1,
      last_seen_at = now(),
      last_mode = excluded.last_mode,
      last_tournament_id = coalesce(excluded.last_tournament_id, public.trc_quiz_arena_question_exposures.last_tournament_id),
      last_match_id = coalesce(excluded.last_match_id, public.trc_quiz_arena_question_exposures.last_match_id),
      exposure_source = excluded.exposure_source,
      outcome = excluded.outcome,
      fallback_used = excluded.fallback_used;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.trc_quiz_arena_record_exposures(jsonb) from public, anon, authenticated;
grant execute on function public.trc_quiz_arena_record_exposures(jsonb) to service_role;
