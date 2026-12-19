-- TRC Boxing Championship Ecosystem Expansion:
-- Practice vs Professional isolation, Glicko-2 Boxer Rankings & Anti-Boosting,
-- Social Follows ('boxer'), Likes & Boxer Gift Attribution, Public Fight Requests,
-- Direct Challenges, Matchmaking Queue, Public Fight Rooms & Spectators,
-- Verified Match Replay & Highlights, Member Tournaments & Official Heavyweight Championship.

-- ---------------------------------------------------------------------------
-- 1. Extend Fighters with Isolated Practice vs Pro Records & Glicko-2 Ratings
-- ---------------------------------------------------------------------------

alter table public.trc_bx_fighters
  add column if not exists rating numeric(10, 3) not null default 1500.000,
  add column if not exists rd numeric(10, 3) not null default 350.000,
  add column if not exists volatility numeric(10, 6) not null default 0.060000,
  add column if not exists pro_fights integer not null default 0 check (pro_fights >= 0),
  add column if not exists pro_wins integer not null default 0 check (pro_wins >= 0),
  add column if not exists pro_losses integer not null default 0 check (pro_losses >= 0),
  add column if not exists pro_draws integer not null default 0 check (pro_draws >= 0),
  add column if not exists pro_kos integer not null default 0 check (pro_kos >= 0),
  add column if not exists pro_tkos integer not null default 0 check (pro_tkos >= 0),
  add column if not exists pro_decision_wins integer not null default 0 check (pro_decision_wins >= 0),
  add column if not exists current_win_streak integer not null default 0 check (current_win_streak >= 0),
  add column if not exists best_win_streak integer not null default 0 check (best_win_streak >= 0),
  add column if not exists practice_wins integer not null default 0 check (practice_wins >= 0),
  add column if not exists practice_losses integer not null default 0 check (practice_losses >= 0),
  add column if not exists practice_draws integer not null default 0 check (practice_draws >= 0),
  add column if not exists practice_kos integer not null default 0 check (practice_kos >= 0),
  add column if not exists practice_rounds integer not null default 0 check (practice_rounds >= 0),
  add column if not exists practice_seconds integer not null default 0 check (practice_seconds >= 0),
  add column if not exists likes_count integer not null default 0 check (likes_count >= 0),
  add column if not exists gifts_received_count integer not null default 0 check (gifts_received_count >= 0),
  add column if not exists gifts_received_trc numeric(20, 4) not null default 0 check (gifts_received_trc >= 0),
  add column if not exists championship_defences integer not null default 0 check (championship_defences >= 0),
  add column if not exists in_good_standing boolean not null default true,
  add column if not exists last_pro_match_at timestamptz null;

alter table public.trc_bx_matches
  drop constraint if exists trc_bx_matches_opponent_rating_check;
alter table public.trc_bx_matches
  add constraint trc_bx_matches_opponent_rating_check check (opponent_rating between 40 and 3500);

create index if not exists idx_trc_bx_fighters_pro_rank
on public.trc_bx_fighters (division, rating desc, pro_wins desc)
where is_archived = false;

-- ---------------------------------------------------------------------------
-- 2. Boxer Likes, Follow Target ('boxer'), & Gift Attribution
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_likes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, fighter_id)
);

create index if not exists idx_trc_bx_likes_fighter
on public.trc_bx_likes (fighter_id, created_at desc);

alter table public.trc_bx_likes enable row level security;

drop policy if exists "trc_bx_likes_read_own" on public.trc_bx_likes;
create policy "trc_bx_likes_read_own"
on public.trc_bx_likes
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_likes from public, anon, authenticated;
grant select on public.trc_bx_likes to authenticated;
grant all on public.trc_bx_likes to service_role;

create or replace function public.trc_bx_toggle_like(p_user_id uuid, p_fighter_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fighter public.trc_bx_fighters%rowtype;
  v_recent_count integer := 0;
  v_liked boolean := false;
begin
  if p_user_id is null or p_fighter_id is null then
    raise exception 'Invalid like parameters' using errcode = '22023';
  end if;

  select * into v_fighter from public.trc_bx_fighters
  where id = p_fighter_id and is_archived = false
  for update;
  if not found then
    raise exception 'Boxer not found' using errcode = '22023';
  end if;
  if v_fighter.user_id = p_user_id then
    raise exception 'Members cannot like their own boxer' using errcode = 'P0001';
  end if;

  -- Velocity rate limit guard
  select count(*)::integer into v_recent_count
  from public.trc_bx_likes
  where user_id = p_user_id and created_at >= now() - interval '5 minutes';
  if v_recent_count >= 40 then
    raise exception 'Boxer like rate limit exceeded' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.trc_bx_likes where user_id = p_user_id and fighter_id = p_fighter_id) then
    delete from public.trc_bx_likes where user_id = p_user_id and fighter_id = p_fighter_id;
    update public.trc_bx_fighters
    set likes_count = greatest(0, likes_count - 1)
    where id = p_fighter_id;
    v_liked := false;
  else
    insert into public.trc_bx_likes (user_id, fighter_id) values (p_user_id, p_fighter_id);
    update public.trc_bx_fighters
    set likes_count = likes_count + 1
    where id = p_fighter_id;
    v_liked := true;
  end if;

  select likes_count into v_recent_count from public.trc_bx_fighters where id = p_fighter_id;
  return jsonb_build_object('liked', v_liked, 'likes_count', v_recent_count);
end;
$$;

revoke all on function public.trc_bx_toggle_like(uuid, uuid) from public, anon, authenticated;
grant execute on function public.trc_bx_toggle_like(uuid, uuid) to service_role;

-- Extend existing trc_page_follows constraint to allow target_type = 'boxer'
do $$
begin
  if to_regclass('public.trc_page_follows') is not null then
    alter table public.trc_page_follows
      drop constraint if exists trc_page_follows_target_type_check;
    alter table public.trc_page_follows
      add constraint trc_page_follows_target_type_check
      check (target_type = any (array['platform'::text, 'affiliate'::text, 'gifter'::text, 'sponsor'::text, 'member'::text, 'boxer'::text]));
  end if;
end $$;

-- Extend live public.trc_follow_page safely with 'boxer' target resolution
do $$
begin
  if to_regprocedure('public.trc_follow_page(text, uuid)') is not null then
    create or replace function public.trc_follow_page(
      p_target_type text,
      p_target_id uuid
    )
    returns jsonb
    language plpgsql
    security definer
    set search_path = ''
    as $fn$
    declare
      v_uid uuid := (select auth.uid());
      v_follow public.trc_page_follows%rowtype;
      v_ok boolean := false;
      v_recent_10m integer := 0;
    begin
      if v_uid is null then raise exception 'authentication required'; end if;
      if p_target_type is null or p_target_id is null then raise exception 'target required'; end if;

      if p_target_type = 'platform' then
        perform public.trc_ensure_official_platform_follow(v_uid);
        select * into v_follow
        from public.trc_page_follows
        where follower_user_id = v_uid
          and target_type = 'platform'
          and target_id = public.trc_official_platform_profile_id();
        return jsonb_build_object(
          'id', v_follow.id,
          'target_type', v_follow.target_type,
          'target_id', v_follow.target_id,
          'is_mandatory', true,
          'created', false
        );
      end if;

      select count(*)::integer into v_recent_10m
      from public.trc_page_follows
      where follower_user_id = v_uid
        and is_mandatory = false
        and created_at >= now() - interval '10 minutes';

      if v_recent_10m >= 30 then
        insert into public.trc_social_follow_abuse_flags (user_id, flag_reason, event_count, window_minutes)
        values (v_uid, 'follow_burst_velocity', v_recent_10m, 10);
      end if;
      if v_recent_10m >= 60 then
        raise exception 'Follow rate limit reached. Please wait a few minutes.';
      end if;

      if p_target_type = 'affiliate' then
        select exists(select 1 from public.affiliate_communities a where a.id = p_target_id) into v_ok;
      elsif p_target_type = 'gifter' then
        select exists(select 1 from public.profiles p where p.id = p_target_id and p.role = 'gifter') into v_ok;
      elsif p_target_type = 'sponsor' then
        select exists(select 1 from public.profiles p where p.id = p_target_id and p.role = 'partner') into v_ok;
        if to_regclass('public.trc_sponsors') is not null then
          select exists(select 1 from public.trc_sponsors s where s.id = p_target_id and s.is_active) or v_ok into v_ok;
        end if;
      elsif p_target_type = 'member' then
        select exists(
          select 1 from public.profiles p
          where p.id = p_target_id and p.id <> v_uid and p.role is distinct from 'mumcy_imisi'
        ) into v_ok;
      elsif p_target_type = 'boxer' then
        select exists(
          select 1 from public.trc_bx_fighters f
          where f.id = p_target_id and f.is_archived = false and f.user_id <> v_uid
        ) into v_ok;
      else
        raise exception 'unsupported follow target type';
      end if;

      if not coalesce(v_ok, false) then
        raise exception 'follow target not found or not followable';
      end if;

      insert into public.trc_page_follows (follower_user_id, target_type, target_id, is_mandatory)
      values (v_uid, p_target_type, p_target_id, false)
      on conflict (follower_user_id, target_type, target_id) do nothing
      returning * into v_follow;

      if v_follow.id is null then
        select * into v_follow
        from public.trc_page_follows
        where follower_user_id = v_uid and target_type = p_target_type and target_id = p_target_id;
      end if;

      if p_target_type = 'affiliate' then
        insert into public.affiliate_community_members (affiliate_id, user_id, joined_via)
        values (p_target_id, v_uid, 'self_subscribe')
        on conflict (affiliate_id, user_id) do nothing;
      end if;

      return jsonb_build_object(
        'id', v_follow.id,
        'target_type', v_follow.target_type,
        'target_id', v_follow.target_id,
        'is_mandatory', v_follow.is_mandatory,
        'created', true
      );
    end;
    $fn$;
  end if;
end $$;

-- Extend private.trc_gift_assert_content_attribution so 'boxer' content validates legitimate owner server-side
do $$
begin
  if to_regprocedure('private.trc_gift_assert_content_attribution(text, uuid, uuid)') is not null then
    create or replace function private.trc_gift_assert_content_attribution(
      p_content_type text,
      p_content_id uuid,
      p_beneficiary uuid
    )
    returns void
    language plpgsql
    security definer
    set search_path = ''
    as $gf$
    declare
      v_owner uuid;
    begin
      if p_content_type is null and p_content_id is null then return; end if;
      if p_content_type is null or p_content_id is null then
        raise exception 'content_type and content_id must both be provided';
      end if;
      if p_content_type = 'profile' then
        if p_content_id is distinct from p_beneficiary then raise exception 'profile content_id must equal beneficiary'; end if;
        if not exists (select 1 from public.profiles where id = p_content_id) then raise exception 'profile content not found'; end if;
        return;
      end if;
      if p_content_type = 'post' then
        select author_id into v_owner from public.posts where id = p_content_id;
        if v_owner is null then raise exception 'post content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'post does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'box_application' then
        select coalesce(beneficiary_profile_id, user_id) into v_owner from public.box_applications where id = p_content_id;
        if v_owner is null then raise exception 'box application content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'box application does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'boxer' then
        select user_id into v_owner from public.trc_bx_fighters where id = p_content_id and is_archived = false;
        if v_owner is null then raise exception 'boxer content not found'; end if;
        if v_owner is distinct from p_beneficiary then raise exception 'boxer does not belong to beneficiary'; end if;
        return;
      end if;
      if p_content_type = 'gifter' then
        if p_content_id is distinct from p_beneficiary then raise exception 'gifter content_id must equal beneficiary'; end if;
        if not exists (select 1 from public.profiles where id = p_content_id and role = 'gifter') then raise exception 'gifter profile not found'; end if;
        return;
      end if;
      if p_content_type = 'sponsor' then
        if not exists (select 1 from public.trc_sponsors where id = p_content_id and is_active) then raise exception 'sponsor content not found'; end if;
        if not exists (select 1 from public.trc_sponsor_operators o where o.sponsor_id = p_content_id and o.user_id = p_beneficiary) then
          raise exception 'beneficiary is not an authorised operator of sponsor content';
        end if;
        return;
      end if;
      raise exception 'unsupported gift content_type';
    end;
    $gf$;
  end if;
end $$;

create table if not exists public.trc_bx_fighter_gifts (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  sender_user_id uuid not null references auth.users(id) on delete cascade,
  gift_id uuid null,
  room_id uuid null,
  gross_amount numeric(20, 4) not null check (gross_amount > 0),
  beneficiary_amount numeric(20, 4) not null check (beneficiary_amount >= 0),
  public_anonymous boolean not null default false,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_bx_fighter_gifts_fighter
on public.trc_bx_fighter_gifts (fighter_id, created_at desc);

alter table public.trc_bx_fighter_gifts enable row level security;

drop policy if exists "trc_bx_fighter_gifts_read_public" on public.trc_bx_fighter_gifts;
create policy "trc_bx_fighter_gifts_read_public"
on public.trc_bx_fighter_gifts
for select
to anon, authenticated
using (true);

revoke all on public.trc_bx_fighter_gifts from public, anon, authenticated;
grant select on public.trc_bx_fighter_gifts to anon, authenticated;
grant all on public.trc_bx_fighter_gifts to service_role;

-- ---------------------------------------------------------------------------
-- 3. Public Ranked Fight Requests Board, Direct Challenges & Matchmaking
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_fight_requests (
  id uuid primary key default gen_random_uuid(),
  request_kind text not null check (request_kind in ('ranked_professional', 'tournament_entry')),
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  division text not null,
  min_rating integer not null check (min_rating between 100 and 3500),
  max_rating integer not null check (max_rating between 100 and 3500 and max_rating >= min_rating),
  min_rank integer null check (min_rank is null or min_rank >= 1),
  max_rank integer null check (max_rank is null or (max_rank >= 1 and (min_rank is null or max_rank >= min_rank))),
  preferred_rounds integer not null default 3 check (preferred_rounds between 3 and 12),
  preferred_schedule text not null default 'Flexible' check (char_length(preferred_schedule) <= 64),
  description text not null default '' check (char_length(description) <= 240),
  tournament_id uuid null references public.trc_bx_tournaments(id) on delete set null,
  requester_rating_snapshot numeric(10, 3) not null,
  requester_rank_snapshot integer null,
  is_public boolean not null default true,
  status text not null default 'open' check (status in ('open', 'accepted', 'withdrawn', 'expired')),
  accepted_by_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  accepted_by_user_id uuid null references auth.users(id) on delete set null,
  accepted_room_id uuid null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_trc_bx_fight_requests_open
on public.trc_bx_fight_requests (status, division, request_kind, created_at desc);

alter table public.trc_bx_fight_requests enable row level security;

drop policy if exists "trc_bx_fight_requests_read_public" on public.trc_bx_fight_requests;
create policy "trc_bx_fight_requests_read_public"
on public.trc_bx_fight_requests
for select
to anon, authenticated
using (is_public = true or (select auth.uid()) = user_id or (select auth.uid()) = accepted_by_user_id);

revoke all on public.trc_bx_fight_requests from public, anon, authenticated;
grant select on public.trc_bx_fight_requests to anon, authenticated;
grant all on public.trc_bx_fight_requests to service_role;

create table if not exists public.trc_bx_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  challenger_user_id uuid not null references auth.users(id) on delete cascade,
  target_fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  target_user_id uuid not null references auth.users(id) on delete cascade,
  division text not null,
  rounds_scheduled integer not null default 3 check (rounds_scheduled between 3 and 12),
  is_ranked boolean not null default true,
  message text not null default '' check (char_length(message) <= 200),
  room_id uuid null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'expired', 'completed')),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_trc_bx_challenges_active_pair
on public.trc_bx_challenges (challenger_fighter_id, target_fighter_id)
where status in ('pending', 'accepted');

create index if not exists idx_trc_bx_challenges_users
on public.trc_bx_challenges (target_user_id, challenger_user_id, status);

alter table public.trc_bx_challenges enable row level security;

drop policy if exists "trc_bx_challenges_read_participants" on public.trc_bx_challenges;
create policy "trc_bx_challenges_read_participants"
on public.trc_bx_challenges
for select
to authenticated
using ((select auth.uid()) = challenger_user_id or (select auth.uid()) = target_user_id);

revoke all on public.trc_bx_challenges from public, anon, authenticated;
grant select on public.trc_bx_challenges to authenticated;
grant all on public.trc_bx_challenges to service_role;

create table if not exists public.trc_bx_matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  division text not null,
  rating_snapshot numeric(10, 3) not null,
  min_rating integer not null default 100,
  max_rating integer not null default 3500,
  min_rank integer null,
  max_rank integer null,
  status text not null default 'searching' check (status in ('searching', 'matched', 'cancelled')),
  matched_room_id uuid null,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_trc_bx_queue_active_fighter
on public.trc_bx_matchmaking_queue (fighter_id)
where status = 'searching';

alter table public.trc_bx_matchmaking_queue enable row level security;

drop policy if exists "trc_bx_queue_read_own" on public.trc_bx_matchmaking_queue;
create policy "trc_bx_queue_read_own"
on public.trc_bx_matchmaking_queue
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.trc_bx_matchmaking_queue from public, anon, authenticated;
grant select on public.trc_bx_matchmaking_queue to authenticated;
grant all on public.trc_bx_matchmaking_queue to service_role;

-- ---------------------------------------------------------------------------
-- 4. Discoverable Fight Rooms, Spectators, Continuous Match State & Highlights
-- ---------------------------------------------------------------------------

create table if not exists public.trc_bx_championships (
  id uuid primary key default gen_random_uuid(),
  season_name text not null,
  division text not null default 'Heavyweight' check (division = 'Heavyweight'),
  status text not null default 'qualification_announced' check (
    status in (
      'qualification_announced',
      'registration_open',
      'qualifying',
      'finalists_confirmed',
      'in_progress',
      'completed'
    )
  ),
  min_pro_wins integer not null default 3 check (min_pro_wins >= 0),
  min_rating integer not null default 1500 check (min_rating >= 100),
  champion_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  scheduled_at timestamptz null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.trc_bx_championships enable row level security;
drop policy if exists "trc_bx_championships_read_all" on public.trc_bx_championships;
create policy "trc_bx_championships_read_all" on public.trc_bx_championships for select to anon, authenticated using (true);
revoke all on public.trc_bx_championships from public, anon, authenticated;
grant select on public.trc_bx_championships to anon, authenticated;
grant all on public.trc_bx_championships to service_role;

insert into public.trc_bx_championships (id, season_name, division, status, min_pro_wins, min_rating)
values (
  '11111111-1111-4111-8111-111111110001',
  'TRC Heavyweight Championship — Season I',
  'Heavyweight',
  'registration_open',
  3,
  1500
)
on conflict (id) do nothing;

create table if not exists public.trc_bx_qualifications (
  id uuid primary key default gen_random_uuid(),
  championship_id uuid not null references public.trc_bx_championships(id) on delete cascade,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  seed integer null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'finalist', 'eliminated')),
  approved_by uuid null references auth.users(id),
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (championship_id, fighter_id)
);

alter table public.trc_bx_qualifications enable row level security;
drop policy if exists "trc_bx_qualifications_read_all" on public.trc_bx_qualifications;
create policy "trc_bx_qualifications_read_all" on public.trc_bx_qualifications for select to anon, authenticated using (true);
revoke all on public.trc_bx_qualifications from public, anon, authenticated;
grant select on public.trc_bx_qualifications to anon, authenticated;
grant all on public.trc_bx_qualifications to service_role;

create table if not exists public.trc_bx_title_history (
  id uuid primary key default gen_random_uuid(),
  championship_id uuid not null references public.trc_bx_championships(id) on delete cascade,
  champion_fighter_id uuid not null references public.trc_bx_fighters(id),
  champion_name_snapshot text not null,
  defeated_fighter_id uuid null references public.trc_bx_fighters(id),
  defeated_name_snapshot text null,
  is_title_defence boolean not null default false,
  method text not null,
  ended_round integer not null,
  awarded_by_admin uuid not null references auth.users(id),
  awarded_at timestamptz not null default now()
);

alter table public.trc_bx_title_history enable row level security;
drop policy if exists "trc_bx_title_history_read_all" on public.trc_bx_title_history;
create policy "trc_bx_title_history_read_all" on public.trc_bx_title_history for select to anon, authenticated using (true);
revoke all on public.trc_bx_title_history from public, anon, authenticated;
grant select on public.trc_bx_title_history to anon, authenticated;
grant all on public.trc_bx_title_history to service_role;

create table if not exists public.trc_bx_rooms (
  id uuid primary key default gen_random_uuid(),
  room_mode text not null check (room_mode in ('practice', 'professional', 'tournament', 'heavyweight_championship')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  status text not null default 'waiting' check (status in ('waiting', 'scheduled', 'live', 'completed', 'cancelled')),
  division text not null default 'Welterweight',
  rounds_scheduled integer not null default 3 check (rounds_scheduled between 3 and 12),
  red_fighter_id uuid not null references public.trc_bx_fighters(id),
  red_user_id uuid not null references auth.users(id),
  red_snapshot jsonb not null,
  blue_fighter_id uuid null references public.trc_bx_fighters(id),
  blue_user_id uuid null references auth.users(id),
  blue_snapshot jsonb null,
  source_request_id uuid null,
  source_challenge_id uuid null,
  tournament_id uuid null references public.trc_bx_tournaments(id) on delete set null,
  championship_id uuid null references public.trc_bx_championships(id) on delete set null,
  winner_fighter_id uuid null references public.trc_bx_fighters(id),
  result_summary jsonb null,
  combat_state jsonb not null default '{}'::jsonb,
  spectators_count integer not null default 0 check (spectators_count >= 0),
  scheduled_at timestamptz null,
  started_at timestamptz null,
  completed_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_bx_rooms_discovery
on public.trc_bx_rooms (visibility, status, room_mode, created_at desc);

alter table public.trc_bx_rooms enable row level security;
drop policy if exists "trc_bx_rooms_read_allowed" on public.trc_bx_rooms;
create policy "trc_bx_rooms_read_allowed"
on public.trc_bx_rooms
for select
to anon, authenticated
using (visibility = 'public' or (select auth.uid()) = red_user_id or (select auth.uid()) = blue_user_id);

revoke all on public.trc_bx_rooms from public, anon, authenticated;
grant select on public.trc_bx_rooms to anon, authenticated;
grant all on public.trc_bx_rooms to service_role;

create table if not exists public.trc_bx_match_events (
  id bigint generated always as identity primary key,
  room_id uuid null references public.trc_bx_rooms(id) on delete cascade,
  match_id uuid null references public.trc_bx_matches(id) on delete cascade,
  round_number integer not null,
  timestamp_sec integer not null,
  event_type text not null check (
    event_type in ('knockdown', 'knockout', 'combo_exchange', 'body_rip', 'clean_slip', 'round_end', 'championship_win')
  ),
  actor_fighter_id uuid null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.trc_bx_match_events enable row level security;
drop policy if exists "trc_bx_match_events_read_all" on public.trc_bx_match_events;
create policy "trc_bx_match_events_read_all" on public.trc_bx_match_events for select to anon, authenticated using (true);
revoke all on public.trc_bx_match_events from public, anon, authenticated;
grant select on public.trc_bx_match_events to anon, authenticated;
grant all on public.trc_bx_match_events to service_role;

create table if not exists public.trc_bx_highlights (
  id uuid primary key default gen_random_uuid(),
  match_id uuid null references public.trc_bx_matches(id) on delete cascade,
  room_id uuid null references public.trc_bx_rooms(id) on delete cascade,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  created_by_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  aspect_ratio text not null check (aspect_ratio in ('9:16', '16:9')),
  duration_sec integer not null check (duration_sec between 3 and 60),
  events_included jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  share_count integer not null default 0 check (share_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.trc_bx_highlights enable row level security;
drop policy if exists "trc_bx_highlights_read_public" on public.trc_bx_highlights;
create policy "trc_bx_highlights_read_public"
on public.trc_bx_highlights
for select
to anon, authenticated
using (is_public = true or (select auth.uid()) = created_by_user_id);

revoke all on public.trc_bx_highlights from public, anon, authenticated;
grant select on public.trc_bx_highlights to anon, authenticated;
grant all on public.trc_bx_highlights to service_role;

-- ---------------------------------------------------------------------------
-- 5. Member Tournament Rules, Brackets & Admin Audit Trail
-- ---------------------------------------------------------------------------

alter table public.trc_bx_tournaments
  add column if not exists host_type text not null default 'member' check (host_type in ('member', 'platform')),
  add column if not exists is_public boolean not null default true,
  add column if not exists bracket_type text not null default 'single_elimination' check (bracket_type in ('single_elimination', 'round_robin')),
  add column if not exists min_rating integer not null default 100,
  add column if not exists counts_for_pro_ranking boolean not null default false,
  add column if not exists winner_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  add column if not exists runner_up_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null;

-- Prevent ordinary member-hosted tournaments from masquerading as the Official TRC Heavyweight Championship
alter table public.trc_bx_tournaments
  drop constraint if exists chk_trc_bx_no_fake_official_title;
alter table public.trc_bx_tournaments
  add constraint chk_trc_bx_no_fake_official_title check (
    host_type = 'platform' or lower(title) not like '%official%heavyweight%championship%'
  );

create table if not exists public.trc_bx_tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.trc_bx_tournaments(id) on delete cascade,
  round_number integer not null check (round_number >= 1),
  match_index integer not null check (match_index >= 1),
  red_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  blue_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  red_checked_in boolean not null default false,
  blue_checked_in boolean not null default false,
  room_id uuid null references public.trc_bx_rooms(id) on delete set null,
  winner_fighter_id uuid null references public.trc_bx_fighters(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'ready', 'live', 'completed')),
  unique (tournament_id, round_number, match_index)
);

alter table public.trc_bx_tournament_fixtures enable row level security;
drop policy if exists "trc_bx_fixtures_read_all" on public.trc_bx_tournament_fixtures;
create policy "trc_bx_fixtures_read_all" on public.trc_bx_tournament_fixtures for select to anon, authenticated using (true);
revoke all on public.trc_bx_tournament_fixtures from public, anon, authenticated;
grant select on public.trc_bx_tournament_fixtures to anon, authenticated;
grant all on public.trc_bx_tournament_fixtures to service_role;

create table if not exists public.trc_bx_rating_history (
  id bigint generated always as identity primary key,
  fighter_id uuid not null references public.trc_bx_fighters(id) on delete cascade,
  room_id uuid null references public.trc_bx_rooms(id) on delete set null,
  opponent_fighter_id uuid null,
  rating_before numeric(10, 3) not null,
  rating_after numeric(10, 3) not null,
  rd_before numeric(10, 3) not null,
  rd_after numeric(10, 3) not null,
  anti_boost_weight numeric(6, 4) not null default 1.0,
  reason text not null default 'verified_pro_bout',
  created_at timestamptz not null default now()
);

alter table public.trc_bx_rating_history enable row level security;
drop policy if exists "trc_bx_rating_history_read_all" on public.trc_bx_rating_history;
create policy "trc_bx_rating_history_read_all" on public.trc_bx_rating_history for select to anon, authenticated using (true);
revoke all on public.trc_bx_rating_history from public, anon, authenticated;
grant select on public.trc_bx_rating_history to anon, authenticated;
grant all on public.trc_bx_rating_history to service_role;

create table if not exists public.trc_bx_admin_actions (
  id bigint generated always as identity primary key,
  admin_user_id uuid not null references auth.users(id),
  action_type text not null,
  target_type text not null,
  target_id text not null,
  reason text not null check (char_length(btrim(reason)) >= 5),
  before_state jsonb null,
  after_state jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.trc_bx_admin_actions enable row level security;
revoke all on public.trc_bx_admin_actions from public, anon, authenticated;
grant all on public.trc_bx_admin_actions to service_role;
