-- =============================================================================
-- TRC Interactive Competition, Live Arena, Sponsored Prizes & Bounded AI Schema.
-- This migration is part of the applied migration history. Keep its ledger account-kind
-- allow-list compatible with account kinds created by earlier finance migrations.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ledger Account Extension: Ad/Sponsorship Prize Reserve (zero coin minting)
-- -----------------------------------------------------------------------------
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_coin_accounts'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%account_kind%';

  if v_con is not null then
    execute format('alter table public.trc_coin_accounts drop constraint %I', v_con);
  end if;

  alter table public.trc_coin_accounts
    add constraint trc_coin_accounts_account_kind_chk check (account_kind in (
      'treasury',
      'treasury_reservation',
      'user',
      'user_escrow',
      'user_promotional',
      'user_withdrawable_prize',
      'trader',
      'trader_escrow',
      'p2p_escrow',
      'raffle_pool',
      'prize_payable',
      'platform_fee',
      'promotional_allocation',
      'opening_contra',
      'mint_contra',
      'system',
      'company',
      'ad_prize_reserve',
      'dm_escrow',
      'burned'
    ));
exception when duplicate_object then null;
end $$;

insert into public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
values (
  'platform:trc_coin:ad_prize_reserve',
  null,
  'ad_prize_reserve',
  'trc_coin',
  false,
  jsonb_build_object('role', 'ad_prize_reserve')
)
on conflict (code) do nothing;

insert into public.trc_coin_balance_projections (account_id, balance)
select a.id, 0
from public.trc_coin_accounts a
where a.code = 'platform:trc_coin:ad_prize_reserve'
on conflict (account_id) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Question Library, Naija Quiz Collection Tagging & Family Exposure Tracking
-- -----------------------------------------------------------------------------
create table if not exists public.trc_question_families (
  id uuid primary key default gen_random_uuid(),
  fact_fingerprint text not null unique,
  canonical_fact text not null,
  primary_category text not null,
  subcategory text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_questions (
  id uuid primary key default gen_random_uuid(),
  question_family_id uuid not null references public.trc_question_families(id) on delete restrict,
  prompt text not null,
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) >= 2),
  correct_index smallint not null check (correct_index >= 0),
  explanation text not null,
  category text not null,
  subcategory text not null,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  source text not null,
  provenance text not null,
  review_status text not null default 'draft'
    check (review_status in ('draft', 'in_review', 'approved', 'rejected', 'expired')),
  valid_from timestamptz,
  valid_until timestamptz,
  review_due_at timestamptz,
  language text not null default 'en',
  ai_generated boolean not null default false,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_until is null or valid_from is null or valid_until >= valid_from)
);

create index if not exists idx_trc_questions_family on public.trc_questions (question_family_id);
create index if not exists idx_trc_questions_status_cat on public.trc_questions (review_status, category, difficulty, language);
create index if not exists idx_trc_questions_reviewer on public.trc_questions (reviewed_by) where reviewed_by is not null;

create table if not exists public.trc_question_collections (
  id text primary key,
  title text not null,
  description text not null,
  country_code text,
  language text not null default 'en',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.trc_question_collections (id, title, description, country_code, language)
values (
  'naija_quiz',
  'Naija Quiz',
  'First-class Nigerian culture, history, governance, Nollywood, music, sports, business, languages, science and current affairs collection tagged onto global categories.',
  'NG',
  'en'
)
on conflict (id) do nothing;

create table if not exists public.trc_question_collection_items (
  collection_id text not null references public.trc_question_collections(id) on delete cascade,
  question_id uuid not null references public.trc_questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (collection_id, question_id)
);

create index if not exists idx_trc_qci_question on public.trc_question_collection_items (question_id);

create table if not exists public.trc_user_question_family_exposures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_family_id uuid not null references public.trc_question_families(id) on delete restrict,
  first_question_id uuid references public.trc_questions(id) on delete set null,
  first_match_id uuid,
  exposed_at timestamptz not null default now(),
  unique (user_id, question_family_id)
);

create index if not exists idx_trc_uqfe_family on public.trc_user_question_family_exposures (question_family_id);

-- -----------------------------------------------------------------------------
-- 3. Tournaments, Stages, Fixtures, Universal Matches, Events & Spectators
-- -----------------------------------------------------------------------------
create table if not exists public.trc_tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  game_type text not null check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop', 'penalty_clash', 'box_battle'
  )),
  format text not null check (format in (
    'single_elimination', 'double_elimination', 'round_robin', 'swiss', 'hybrid_heats'
  )),
  status text not null default 'draft' check (status in (
    'draft', 'registration', 'live', 'completed', 'cancelled'
  )),
  principal_sponsor_id uuid references public.trc_sponsors(id) on delete set null,
  broadcast_delay_ms integer not null default 0 check (broadcast_delay_ms >= 0 and broadcast_delay_ms <= 120000),
  low_data_supported boolean not null default true,
  starts_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_tournaments_status on public.trc_tournaments (status, starts_at);
create index if not exists idx_trc_tournaments_sponsor on public.trc_tournaments (principal_sponsor_id) where principal_sponsor_id is not null;

create table if not exists public.trc_tournament_stages (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_tournaments(id) on delete cascade,
  stage_order smallint not null check (stage_order >= 1),
  title text not null,
  format text not null check (format in (
    'heats', 'single_elimination', 'double_elimination', 'round_robin', 'swiss', 'final'
  )),
  heat_size smallint check (heat_size is null or heat_size >= 2),
  advancing_per_heat smallint check (advancing_per_heat is null or advancing_per_heat >= 1),
  status text not null default 'pending' check (status in ('pending', 'live', 'completed')),
  created_at timestamptz not null default now(),
  unique (tournament_id, stage_order)
);

create table if not exists public.trc_tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seed integer,
  status text not null default 'registered' check (status in (
    'registered', 'checked_in', 'active', 'eliminated', 'winner', 'withdrawn'
  )),
  created_at timestamptz not null default now(),
  unique (tournament_id, user_id)
);

create index if not exists idx_trc_tourn_entries_user on public.trc_tournament_entries (user_id);

create table if not exists public.trc_arena_matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid references public.trc_tournaments(id) on delete set null,
  stage_id uuid references public.trc_tournament_stages(id) on delete set null,
  game_type text not null check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop', 'penalty_clash', 'box_battle'
  )),
  mode text not null default 'standard',
  status text not null default 'scheduled' check (status in ('scheduled', 'live', 'completed', 'cancelled')),
  broadcast_delay_ms integer not null default 0 check (broadcast_delay_ms >= 0 and broadcast_delay_ms <= 120000),
  low_data_supported boolean not null default true,
  current_seq integer not null default 0,
  round integer not null default 1,
  winner_user_id uuid references public.profiles(id) on delete set null,
  sponsor_id uuid references public.trc_sponsors(id) on delete set null,
  authoritative_state jsonb not null default '{}'::jsonb,
  public_projection jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_arena_matches_live on public.trc_arena_matches (status, game_type, created_at desc);
create index if not exists idx_trc_arena_matches_tourn on public.trc_arena_matches (tournament_id) where tournament_id is not null;

create table if not exists public.trc_tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_tournaments(id) on delete cascade,
  stage_id uuid not null references public.trc_tournament_stages(id) on delete cascade,
  match_key text not null,
  round_number smallint not null,
  slot_a_user_id uuid references public.profiles(id) on delete set null,
  slot_b_user_id uuid references public.profiles(id) on delete set null,
  arena_match_id uuid references public.trc_arena_matches(id) on delete set null,
  winner_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'ready', 'live', 'completed', 'bye')),
  winner_next_key text,
  loser_next_key text,
  unique (stage_id, match_key)
);

create index if not exists idx_trc_tourn_fixtures_tourn on public.trc_tournament_fixtures (tournament_id, round_number);

create table if not exists public.trc_arena_participants (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_arena_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seat_order smallint not null check (seat_order >= 0),
  score numeric(14, 2) not null default 0,
  eliminated boolean not null default false,
  eliminated_round integer,
  joined_at timestamptz not null default now(),
  unique (match_id, user_id)
);

create index if not exists idx_trc_arena_participants_user on public.trc_arena_participants (user_id);

create table if not exists public.trc_arena_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_arena_matches(id) on delete cascade,
  tournament_id uuid references public.trc_tournaments(id) on delete set null,
  game_type text not null,
  event_type text not null,
  seq integer not null check (seq >= 1),
  occurred_at timestamptz not null default now(),
  visible_at timestamptz not null default now(),
  visibility text not null default 'public' check (visibility in ('public', 'player_only', 'host_only')),
  idempotency_key text not null unique,
  public_payload jsonb not null default '{}'::jsonb,
  visual_hints jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, seq)
);

create index if not exists idx_trc_arena_events_replay on public.trc_arena_events (match_id, seq);
create index if not exists idx_trc_arena_events_visible on public.trc_arena_events (match_id, visible_at) where visibility = 'public';

create table if not exists public.trc_arena_commentators (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_arena_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (match_id, user_id)
);

create table if not exists public.trc_arena_chat_messages (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_arena_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  is_commentary boolean not null default false,
  is_deleted boolean not null default false,
  deleted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_arena_chat_match on public.trc_arena_chat_messages (match_id, created_at desc);

create table if not exists public.trc_arena_chat_bans (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.trc_arena_matches(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  banned_by uuid references public.profiles(id) on delete set null,
  reason text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (match_id, user_id)
);

create table if not exists public.trc_arena_follows (
  id uuid primary key default gen_random_uuid(),
  follower_user_id uuid not null references public.profiles(id) on delete cascade,
  subject_user_id uuid not null references public.profiles(id) on delete cascade,
  notify_match_start boolean not null default true,
  notify_results boolean not null default true,
  created_at timestamptz not null default now(),
  check (follower_user_id <> subject_user_id),
  unique (follower_user_id, subject_user_id)
);

create index if not exists idx_trc_arena_follows_subject on public.trc_arena_follows (subject_user_id);

-- -----------------------------------------------------------------------------
-- 4. Advertising Entitlements, Reconciled Prize Reserves & Invalid Traffic
-- -----------------------------------------------------------------------------
create table if not exists public.trc_sponsorship_entitlements (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.trc_sponsors(id) on delete restrict,
  ad_campaign_id uuid references public.ad_campaigns(id) on delete set null,
  tournament_id uuid references public.trc_tournaments(id) on delete set null,
  tier text not null check (tier in ('principal', 'supporting')),
  category_key text not null,
  exclusive_category boolean not null default false,
  allowed_surfaces jsonb not null default '["dashboard","competition_page","registration","waiting_room","round_break","results","podium","leaderboard"]'::jsonb,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create index if not exists idx_trc_spon_ent_sponsor on public.trc_sponsorship_entitlements (sponsor_id, starts_at, ends_at);

create table if not exists public.trc_ad_revenue_settlements (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid references public.trc_sponsors(id) on delete set null,
  ad_campaign_id uuid references public.ad_campaigns(id) on delete set null,
  external_reference text not null unique,
  currency text not null default 'NGN',
  projected_ngn numeric(18, 2) not null default 0 check (projected_ngn >= 0),
  earned_ngn numeric(18, 2) not null default 0 check (earned_ngn >= 0),
  received_ngn numeric(18, 2) not null default 0 check (received_ngn >= 0),
  reconciled_ngn numeric(18, 2) not null default 0 check (reconciled_ngn >= 0),
  status text not null default 'projected' check (status in (
    'projected', 'invoiced', 'received', 'reconciled', 'void'
  )),
  reconciled_by uuid references public.profiles(id) on delete set null,
  reconciled_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  check (status <> 'reconciled' or (reconciled_ngn > 0 and reconciled_at is not null))
);

create index if not exists idx_trc_ad_rev_status on public.trc_ad_revenue_settlements (status, created_at desc);

create table if not exists public.trc_prize_funding_reserves (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid references public.trc_tournaments(id) on delete restrict,
  arena_match_id uuid references public.trc_arena_matches(id) on delete restrict,
  settlement_id uuid references public.trc_ad_revenue_settlements(id) on delete restrict,
  sponsor_id uuid references public.trc_sponsors(id) on delete set null,
  required_prize_trc numeric(24, 4) not null check (required_prize_trc > 0),
  reserved_trc numeric(24, 4) not null default 0 check (reserved_trc >= 0),
  funding_status text not null default 'projected' check (funding_status in (
    'projected',
    'earned_unreconciled',
    'reconciled',
    'reserved',
    'prize_funded',
    'winners_verified',
    'payout_posted',
    'cancelled_refunded'
  )),
  reserve_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  payout_ledger_txn_id uuid references public.trc_coin_transactions(id) on delete restrict,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  check (tournament_id is not null or arena_match_id is not null),
  -- Strictly block advertising or marking an event prize_funded without reconciled backing!
  check (
    funding_status not in ('reserved', 'prize_funded', 'winners_verified', 'payout_posted')
    or (settlement_id is not null and reserved_trc >= required_prize_trc)
  )
);

create index if not exists idx_trc_prize_reserves_tourn on public.trc_prize_funding_reserves (tournament_id) where tournament_id is not null;

create table if not exists public.trc_ad_invalid_traffic_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid references public.ad_campaigns(id) on delete cascade,
  viewer_key text not null,
  event_type text not null check (event_type in ('impression', 'click')),
  rejection_reason text not null check (rejection_reason in ('hidden_tab', 'duplicate_within_window', 'rate_burst')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_ivt_campaign_time on public.trc_ad_invalid_traffic_events (campaign_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Bounded AI Budgets, Usage Ledger & Response Cache (Server-Only Access)
-- -----------------------------------------------------------------------------
create table if not exists public.trc_ai_daily_budgets (
  usage_day date primary key default (timezone('Africa/Lagos', now()))::date,
  request_count integer not null default 0 check (request_count >= 0),
  token_count integer not null default 0 check (token_count >= 0),
  max_requests integer not null default 2000 check (max_requests >= 0),
  max_tokens integer not null default 1000000 check (max_tokens >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_ai_usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  task text not null,
  provider text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  cached boolean not null default false,
  policy_decision text not null,
  cache_key text,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_ai_usage_user_day on public.trc_ai_usage_ledger (user_id, created_at desc);

create table if not exists public.trc_ai_cache (
  cache_key text primary key,
  task text not null,
  response_json jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_ai_cache_expires on public.trc_ai_cache (expires_at);

-- -----------------------------------------------------------------------------
-- 6. Safe Public Read RPC (Exposes Only Sanitized public_projection)
-- -----------------------------------------------------------------------------
create or replace function public.trc_get_arena_match_public_summary(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', m.id,
    'tournament_id', m.tournament_id,
    'game_type', m.game_type,
    'mode', m.mode,
    'status', m.status,
    'broadcast_delay_ms', m.broadcast_delay_ms,
    'low_data_supported', m.low_data_supported,
    'current_seq', m.current_seq,
    'round', m.round,
    'winner_user_id', m.winner_user_id,
    'sponsor_id', m.sponsor_id,
    'public_projection', m.public_projection,
    'started_at', m.started_at,
    'completed_at', m.completed_at
  )
  from public.trc_arena_matches m
  where m.id = p_match_id;
$$;

revoke all on function public.trc_get_arena_match_public_summary(uuid) from public;
grant execute on function public.trc_get_arena_match_public_summary(uuid) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. Mandatory Row Level Security & Least-Privilege Grants Across ALL Draft Tables
-- -----------------------------------------------------------------------------
alter table public.trc_question_families enable row level security;
alter table public.trc_questions enable row level security;
alter table public.trc_question_collections enable row level security;
alter table public.trc_question_collection_items enable row level security;
alter table public.trc_user_question_family_exposures enable row level security;
alter table public.trc_tournaments enable row level security;
alter table public.trc_tournament_stages enable row level security;
alter table public.trc_tournament_entries enable row level security;
alter table public.trc_arena_matches enable row level security;
alter table public.trc_tournament_fixtures enable row level security;
alter table public.trc_arena_participants enable row level security;
alter table public.trc_arena_events enable row level security;
alter table public.trc_arena_commentators enable row level security;
alter table public.trc_arena_chat_messages enable row level security;
alter table public.trc_arena_chat_bans enable row level security;
alter table public.trc_arena_follows enable row level security;
alter table public.trc_sponsorship_entitlements enable row level security;
alter table public.trc_ad_revenue_settlements enable row level security;
alter table public.trc_prize_funding_reserves enable row level security;
alter table public.trc_ad_invalid_traffic_events enable row level security;
alter table public.trc_ai_daily_budgets enable row level security;
alter table public.trc_ai_usage_ledger enable row level security;
alter table public.trc_ai_cache enable row level security;

revoke all on
  public.trc_question_families,
  public.trc_questions,
  public.trc_question_collection_items,
  public.trc_user_question_family_exposures,
  public.trc_tournaments,
  public.trc_tournament_stages,
  public.trc_tournament_entries,
  public.trc_arena_matches,
  public.trc_tournament_fixtures,
  public.trc_arena_participants,
  public.trc_arena_events,
  public.trc_arena_commentators,
  public.trc_arena_chat_bans,
  public.trc_sponsorship_entitlements,
  public.trc_ad_revenue_settlements,
  public.trc_prize_funding_reserves,
  public.trc_ad_invalid_traffic_events,
  public.trc_ai_daily_budgets,
  public.trc_ai_usage_ledger,
  public.trc_ai_cache
from anon, authenticated;

grant select on
  public.trc_question_collections,
  public.trc_tournaments,
  public.trc_tournament_stages,
  public.trc_tournament_entries,
  public.trc_tournament_fixtures,
  public.trc_arena_participants,
  public.trc_arena_commentators,
  public.trc_arena_chat_messages,
  public.trc_arena_events,
  public.trc_sponsorship_entitlements,
  public.trc_prize_funding_reserves
to anon, authenticated;

grant select on
  public.trc_question_families,
  public.trc_questions,
  public.trc_question_collection_items,
  public.trc_user_question_family_exposures,
  public.trc_arena_matches,
  public.trc_ad_revenue_settlements,
  public.trc_ad_invalid_traffic_events,
  public.trc_ai_usage_ledger,
  public.trc_arena_chat_bans
to authenticated;

grant select, insert, delete on public.trc_arena_follows to authenticated;
grant insert on public.trc_arena_chat_messages to authenticated;

create policy trc_qf_staff on public.trc_question_families
  for select to authenticated using ((select private.is_staff()));
create policy trc_q_staff on public.trc_questions
  for select to authenticated using ((select private.is_staff()));
create policy trc_qc_read on public.trc_question_collections
  for select to anon, authenticated using (is_active = true or (select private.is_staff()));
create policy trc_qci_staff on public.trc_question_collection_items
  for select to authenticated using ((select private.is_staff()));
create policy trc_uqfe_own on public.trc_user_question_family_exposures
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy trc_tourn_read on public.trc_tournaments
  for select to anon, authenticated using (status <> 'draft' or (select private.is_staff()));
create policy trc_tourn_stages_read on public.trc_tournament_stages
  for select to anon, authenticated using (true);
create policy trc_tourn_entries_read on public.trc_tournament_entries
  for select to anon, authenticated using (true);
create policy trc_tourn_fixtures_read on public.trc_tournament_fixtures
  for select to anon, authenticated using (true);
create policy trc_arena_participants_read on public.trc_arena_participants
  for select to anon, authenticated using (true);
create policy trc_arena_commentators_read on public.trc_arena_commentators
  for select to anon, authenticated using (true);

create policy trc_arena_matches_staff on public.trc_arena_matches
  for select to authenticated using ((select private.is_staff()));

create policy trc_arena_events_public on public.trc_arena_events
  for select to anon, authenticated
  using (visibility = 'public' and visible_at <= now());

create policy trc_arena_chat_read on public.trc_arena_chat_messages
  for select to anon, authenticated using (is_deleted = false or (select private.is_staff()));
create policy trc_arena_chat_insert on public.trc_arena_chat_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and not exists (
      select 1 from public.trc_arena_chat_bans b
      where b.match_id = trc_arena_chat_messages.match_id
        and b.user_id = (select auth.uid())
        and (b.expires_at is null or b.expires_at > now())
    )
  );
create policy trc_arena_chat_bans_read on public.trc_arena_chat_bans
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));

create policy trc_arena_follows_read on public.trc_arena_follows
  for select to authenticated using (follower_user_id = (select auth.uid()) or (select private.is_staff()));
create policy trc_arena_follows_write on public.trc_arena_follows
  for insert to authenticated with check (follower_user_id = (select auth.uid()));
create policy trc_arena_follows_delete on public.trc_arena_follows
  for delete to authenticated using (follower_user_id = (select auth.uid()));

create policy trc_spon_ent_read on public.trc_sponsorship_entitlements
  for select to anon, authenticated using (approved_at is not null or (select private.is_staff()));
create policy trc_ad_rev_owner on public.trc_ad_revenue_settlements
  for select to authenticated using ((select private.is_platform_owner()) or (select private.is_staff()));
create policy trc_prize_reserves_read on public.trc_prize_funding_reserves
  for select to anon, authenticated
  using (funding_status in ('prize_funded', 'winners_verified', 'payout_posted') or (select private.is_staff()));
create policy trc_ivt_staff on public.trc_ad_invalid_traffic_events
  for select to authenticated using ((select private.is_staff()));

create policy trc_ai_budgets_staff on public.trc_ai_daily_budgets
  for select to authenticated using ((select private.is_staff()));
create policy trc_ai_usage_own on public.trc_ai_usage_ledger
  for select to authenticated using (user_id = (select auth.uid()) or (select private.is_staff()));
create policy trc_ai_cache_staff on public.trc_ai_cache
  for select to authenticated using ((select private.is_staff()));
