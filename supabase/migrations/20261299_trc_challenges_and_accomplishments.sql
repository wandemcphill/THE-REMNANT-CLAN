-- =============================================================================
-- 20261299: Challenge Links, Direct/Open Invitations & Verified Accomplishments
-- =============================================================================

-- 1. Challenge Invitations (Direct & Open URLs preserved across registration/login)
create table if not exists public.trc_challenges (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  creator_user_id uuid not null references public.profiles(id) on delete cascade,
  game_type text not null check (game_type in (
    'chase', 'quiz_arena', 'box_battle', 'penalty_clash', 'dice_race', 'drop_zone', 'roll_and_drop', 'quiz_game_show'
  )),
  mode text not null,
  challenge_type text not null check (challenge_type in ('direct', 'open')),
  target_user_id uuid references public.profiles(id) on delete set null,
  daring_message text not null check (char_length(btrim(daring_message)) between 1 and 220),
  max_players smallint not null default 2 check (max_players between 2 and 4),
  entry_fee_trc numeric(24, 4) not null default 0 check (entry_fee_trc >= 0),
  status text not null default 'open'
    check (status in ('open', 'full', 'started', 'completed', 'cancelled', 'expired')),
  arena_match_id uuid references public.trc_arena_matches(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (challenge_type = 'open' or target_user_id is not null)
);

create index if not exists idx_trc_challenges_creator on public.trc_challenges (creator_user_id, created_at desc);
create index if not exists idx_trc_challenges_open on public.trc_challenges (status, expires_at);

alter table public.trc_challenges enable row level security;
revoke all on public.trc_challenges from public, anon;
grant select on public.trc_challenges to authenticated;
grant all on public.trc_challenges to service_role;

create table if not exists public.trc_challenge_participants (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.trc_challenges(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (challenge_id, user_id)
);

alter table public.trc_challenge_participants enable row level security;
revoke all on public.trc_challenge_participants from public, anon;
grant select on public.trc_challenge_participants to authenticated;
grant all on public.trc_challenge_participants to service_role;

-- Now trc_challenge_participants exists; attach creator/target/participant/staff SELECT policy cleanly
drop policy if exists trc_challenges_select on public.trc_challenges;
create policy trc_challenges_select on public.trc_challenges
  for select to authenticated
  using (
    creator_user_id = (select auth.uid())
    or target_user_id = (select auth.uid())
    or exists (
      select 1 from public.trc_challenge_participants cp
      where cp.challenge_id = trc_challenges.id
        and cp.user_id = (select auth.uid())
    )
    or (select private.is_staff())
  );

drop policy if exists trc_challenge_participants_select on public.trc_challenge_participants;
create policy trc_challenge_participants_select on public.trc_challenge_participants
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.trc_challenges ch
      where ch.id = trc_challenge_participants.challenge_id
        and ch.creator_user_id = (select auth.uid())
    )
    or (select private.is_staff())
  );

create table if not exists public.trc_challenge_reports (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.trc_challenges(id) on delete cascade,
  reporter_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'actioned')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_challenge_reports enable row level security;
revoke all on public.trc_challenge_reports from public, anon;
grant select, insert on public.trc_challenge_reports to authenticated;
grant all on public.trc_challenge_reports to service_role;

drop policy if exists trc_challenge_reports_insert on public.trc_challenge_reports;
create policy trc_challenge_reports_insert on public.trc_challenge_reports
  for insert to authenticated
  with check (reporter_user_id = (select auth.uid()));

drop policy if exists trc_challenge_reports_select on public.trc_challenge_reports;
create policy trc_challenge_reports_select on public.trc_challenge_reports
  for select to authenticated
  using (reporter_user_id = (select auth.uid()) or (select private.is_staff()));

-- Safe token-only Challenge Preview RPC (zero open listing or direct-target leak to crawlers)
create or replace function public.trc_get_challenge_preview(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewer uuid := (select auth.uid());
  v_clean text := nullif(btrim(coalesce(p_token, '')), '');
  v_c public.trc_challenges%rowtype;
  v_creator public.profiles%rowtype;
  v_effective_status text;
  v_joined_count integer := 0;
  v_viewer_joined boolean := false;
  v_viewer_blocked boolean := false;
  v_target_match boolean := true;
  v_participants jsonb := '[]'::jsonb;
begin
  if v_clean is null then
    return null;
  end if;

  select * into v_c
  from public.trc_challenges
  where token = v_clean;

  if not found then
    return null;
  end if;

  select * into v_creator
  from public.profiles
  where id = v_c.creator_user_id;

  if not found then
    return jsonb_build_object(
      'found', true,
      'status', 'deleted_challenger',
      'token', v_c.token
    );
  end if;

  select count(*)::integer into v_joined_count
  from public.trc_challenge_participants
  where challenge_id = v_c.id;

  if v_viewer is not null then
    v_viewer_joined := exists (
      select 1 from public.trc_challenge_participants
      where challenge_id = v_c.id and user_id = v_viewer
    );
    v_viewer_blocked := exists (
      select 1 from public.trc_dm_blocks b
      where (b.blocker_user_id = v_c.creator_user_id and b.blocked_user_id = v_viewer)
         or (b.blocker_user_id = v_viewer and b.blocked_user_id = v_c.creator_user_id)
    );
    if v_c.challenge_type = 'direct' and v_c.target_user_id is not null then
      v_target_match := (v_viewer = v_c.creator_user_id or v_viewer = v_c.target_user_id);
    end if;
  end if;

  v_effective_status := case
    when v_c.status = 'open' and v_c.expires_at < now() then 'expired'
    else v_c.status
  end;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'username', p.username,
        'display_name', p.display_name,
        'avatar_url', case when p.profile_photo_flagged then null else p.avatar_url end,
        'player_level', p.player_level
      )
      order by cp.joined_at asc
    ),
    '[]'::jsonb
  )
  into v_participants
  from public.trc_challenge_participants cp
  join public.profiles p on p.id = cp.user_id
  where cp.challenge_id = v_c.id;

  return jsonb_build_object(
    'found', true,
    'id', v_c.id,
    'token', v_c.token,
    'game_type', v_c.game_type,
    'mode', v_c.mode,
    'challenge_type', v_c.challenge_type,
    'daring_message', v_c.daring_message,
    'max_players', v_c.max_players,
    'joined_count', v_joined_count,
    'entry_fee_trc', v_c.entry_fee_trc,
    'status', v_effective_status,
    'arena_match_id', v_c.arena_match_id,
    'expires_at', v_c.expires_at,
    'created_at', v_c.created_at,
    'challenger', jsonb_build_object(
      'username', v_creator.username,
      'display_name', v_creator.display_name,
      'avatar_url', case when v_creator.profile_photo_flagged then null else v_creator.avatar_url end,
      'player_level', v_creator.player_level,
      'gifter_tier', v_creator.gifter_tier,
      'is_verified', v_creator.is_verified
    ),
    'participants', v_participants,
    'viewer_joined', v_viewer_joined,
    'viewer_blocked', v_viewer_blocked,
    'is_target_eligible', v_target_match
  );
end;
$$;

revoke all on function public.trc_get_challenge_preview(text) from public;
grant execute on function public.trc_get_challenge_preview(text) to anon, authenticated, service_role;

-- 2. Verified Accomplishments & Shareable Public Result Cards
create table if not exists public.trc_accomplishments (
  id uuid primary key default gen_random_uuid(),
  share_slug text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_type text,
  accomplishment_type text not null check (accomplishment_type in (
    'match_win',
    'tournament_win',
    'personal_best',
    'leaderboard_milestone',
    'streak',
    'achievement',
    'level_up',
    'gifter_tier_up'
  )),
  title text not null,
  subtitle text,
  stats_snapshot jsonb not null default '{}'::jsonb,
  verified_source_type text,
  verified_source_id text,
  is_public boolean not null default true,
  share_clicks integer not null default 0 check (share_clicks >= 0),
  achieved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, verified_source_type, verified_source_id, accomplishment_type)
);

create index if not exists idx_trc_accomplishments_user on public.trc_accomplishments (user_id, achieved_at desc);

alter table public.trc_accomplishments enable row level security;
revoke all on public.trc_accomplishments from public;
grant select on public.trc_accomplishments to anon, authenticated;
grant update (is_public) on public.trc_accomplishments to authenticated;
grant all on public.trc_accomplishments to service_role;

drop policy if exists trc_accomplishments_select on public.trc_accomplishments;
create policy trc_accomplishments_select on public.trc_accomplishments
  for select to anon, authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_staff())
    or (
      is_public = true
      and exists (
        select 1 from public.profiles p
        where p.id = trc_accomplishments.user_id
          and coalesce((p.privacy_settings->>'show_activity')::boolean, true) = true
      )
    )
  );

drop policy if exists trc_accomplishments_update_own_visibility on public.trc_accomplishments;
create policy trc_accomplishments_update_own_visibility on public.trc_accomplishments
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
