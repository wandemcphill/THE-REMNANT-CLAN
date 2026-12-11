-- =============================================================================
-- 20261294: Social Graph Counts, Private Favourites, Follower Milestones,
-- Activity Feed, Follow-Abuse Guard & Notification Kinds
-- Reuses canonical trc_page_follows and trc_notifications.
-- =============================================================================

-- 1. Follower Milestones (admin-configurable thresholds)
create table if not exists public.trc_follower_milestones (
  code text primary key,
  title text not null,
  description text not null,
  min_followers integer not null check (min_followers > 0),
  badge_icon text not null default 'star',
  sort_order smallint not null default 1,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.trc_follower_milestones (code, title, description, min_followers, badge_icon, sort_order)
values
  ('rising_star', 'Rising Star', 'Reached 25 clan followers.', 25, 'sparkles', 1),
  ('known_player', 'Known Player', 'Reached 100 clan followers.', 100, 'users', 2),
  ('community_favourite', 'Community Favourite', 'Reached 500 clan followers.', 500, 'heart', 3),
  ('recognised_champion', 'Recognised Champion', 'Reached 2,000 clan followers.', 2000, 'crown', 4)
on conflict (code) do nothing;

alter table public.trc_follower_milestones enable row level security;
revoke all on public.trc_follower_milestones from public;
grant select on public.trc_follower_milestones to anon, authenticated;
grant all on public.trc_follower_milestones to service_role;

drop policy if exists trc_follower_milestones_select on public.trc_follower_milestones;
create policy trc_follower_milestones_select on public.trc_follower_milestones
  for select to anon, authenticated
  using (is_active = true or (select private.is_admin()));

create table if not exists public.trc_user_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  milestone_code text not null references public.trc_follower_milestones(code) on delete cascade,
  achieved_at timestamptz not null default now(),
  unique (user_id, milestone_code)
);

create index if not exists idx_trc_user_milestones_user
  on public.trc_user_milestones (user_id, achieved_at desc);

alter table public.trc_user_milestones enable row level security;
revoke all on public.trc_user_milestones from public;
grant select on public.trc_user_milestones to anon, authenticated;
grant all on public.trc_user_milestones to service_role;

drop policy if exists trc_user_milestones_select on public.trc_user_milestones;
create policy trc_user_milestones_select on public.trc_user_milestones
  for select to anon, authenticated
  using (true);

-- 2. Private Favourites (distinct from public follows)
create table if not exists public.trc_member_favourites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  favourite_user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, favourite_user_id),
  check (user_id <> favourite_user_id)
);

create index if not exists idx_trc_member_favourites_fav
  on public.trc_member_favourites (favourite_user_id);

alter table public.trc_member_favourites enable row level security;
revoke all on public.trc_member_favourites from public, anon;
grant select, insert, delete on public.trc_member_favourites to authenticated;
grant all on public.trc_member_favourites to service_role;

drop policy if exists trc_member_favourites_own on public.trc_member_favourites;
create policy trc_member_favourites_own on public.trc_member_favourites
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and user_id <> favourite_user_id);

-- 3. Social Follow Abuse Flags + Rate-limit Event Log
create table if not exists public.trc_social_follow_abuse_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  flag_reason text not null,
  event_count integer not null default 1,
  window_minutes integer not null default 60,
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_social_follow_abuse_flags enable row level security;
revoke all on public.trc_social_follow_abuse_flags from public, anon;
grant select on public.trc_social_follow_abuse_flags to authenticated;
grant all on public.trc_social_follow_abuse_flags to service_role;

drop policy if exists trc_follow_abuse_staff on public.trc_social_follow_abuse_flags;
create policy trc_follow_abuse_staff on public.trc_social_follow_abuse_flags
  for select to authenticated
  using ((select private.is_staff()));

-- 4. Public Activity Events (respecting member privacy settings)
create table if not exists public.trc_public_activity_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles(id) on delete cascade,
  activity_type text not null check (activity_type in (
    'chase_match',
    'quiz_result',
    'box_game',
    'competition_result',
    'milestone',
    'achievement',
    'leaderboard_milestone',
    'gifter_tier_upgrade',
    'public_gift',
    'level_up'
  )),
  game_type text,
  visibility text not null default 'public' check (visibility in ('public', 'followers', 'private')),
  title text not null check (char_length(btrim(title)) between 1 and 180),
  summary text,
  payload jsonb not null default '{}'::jsonb,
  reference_id text,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_trc_public_activity_dedup
  on public.trc_public_activity_events (actor_user_id, activity_type, reference_id)
  where reference_id is not null;

create index if not exists idx_trc_public_activity_actor_time
  on public.trc_public_activity_events (actor_user_id, created_at desc);

create index if not exists idx_trc_public_activity_feed_time
  on public.trc_public_activity_events (created_at desc);

alter table public.trc_public_activity_events enable row level security;
revoke all on public.trc_public_activity_events from public;
grant select on public.trc_public_activity_events to anon, authenticated;
grant all on public.trc_public_activity_events to service_role;

drop policy if exists trc_public_activity_select on public.trc_public_activity_events;
create policy trc_public_activity_select on public.trc_public_activity_events
  for select to anon, authenticated
  using (
    actor_user_id = (select auth.uid())
    or (
      visibility <> 'private'
      and exists (
        select 1 from public.profiles p
        where p.id = trc_public_activity_events.actor_user_id
          and coalesce((p.privacy_settings->>'show_activity')::boolean, true) = true
          and (
            trc_public_activity_events.activity_type <> 'public_gift'
            or coalesce((p.privacy_settings->>'show_gifts')::boolean, true) = true
          )
      )
      and (
        visibility = 'public'
        or (
          (select auth.uid()) is not null
          and visibility = 'followers'
          and exists (
            select 1 from public.trc_page_follows f
            where f.follower_user_id = (select auth.uid())
              and f.target_id = trc_public_activity_events.actor_user_id
              and f.target_type in ('member', 'gifter', 'sponsor', 'platform')
          )
        )
      )
    )
  );

-- 5. Widen trc_notifications.kind CHECK constraint to cover social, challenge & DM events
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_notifications'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%kind%';

  if v_con is not null then
    execute format('alter table public.trc_notifications drop constraint %I', v_con);
  end if;

  alter table public.trc_notifications
    add constraint trc_notifications_kind_chk check (kind in (
      'gift_received',
      'comment',
      'like',
      'vote',
      'follow',
      'entry_featured',
      'campaign_reward',
      'competition_status',
      'live_alert',
      'raffle_result',
      'arena_result',
      'sponsor_message',
      'communication',
      'milestone',
      'dm_request',
      'dm_accepted',
      'sticker_pack_gift',
      'challenge_invite',
      'level_up',
      'gifter_tier_up'
    ));
end $$;

-- 6. Server-side helper to record privacy-aware public activity
create or replace function public.trc_record_public_activity(
  p_actor_user_id uuid,
  p_activity_type text,
  p_title text,
  p_summary text default null,
  p_game_type text default null,
  p_payload jsonb default '{}'::jsonb,
  p_reference_id text default null,
  p_visibility text default 'public'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_privacy jsonb;
  v_effective_vis text := coalesce(p_visibility, 'public');
  v_id uuid;
begin
  if p_actor_user_id is null or p_title is null or btrim(p_title) = '' then
    return null;
  end if;

  select privacy_settings into v_privacy
  from public.profiles
  where id = p_actor_user_id;

  if coalesce((v_privacy->>'show_activity')::boolean, true) = false then
    v_effective_vis := 'private';
  elsif p_activity_type = 'public_gift'
    and coalesce((v_privacy->>'show_gifts')::boolean, true) = false then
    v_effective_vis := 'private';
  end if;

  insert into public.trc_public_activity_events (
    actor_user_id, activity_type, game_type, visibility, title, summary, payload, reference_id
  ) values (
    p_actor_user_id, p_activity_type, p_game_type, v_effective_vis,
    left(btrim(p_title), 180), nullif(left(btrim(coalesce(p_summary, '')), 400), ''),
    coalesce(p_payload, '{}'::jsonb), p_reference_id
  )
  on conflict (actor_user_id, activity_type, reference_id)
    where reference_id is not null
  do nothing
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.trc_record_public_activity(uuid, text, text, text, text, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.trc_record_public_activity(uuid, text, text, text, text, jsonb, text, text)
  to service_role;

-- 7. Sync follower/following counts & award follower milestones atomically on trc_page_follows
create or replace function private.sync_profile_follow_counts_and_milestones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_page_follows%rowtype;
  v_target_is_profile boolean;
  v_new_count integer;
  v_m record;
begin
  if tg_op = 'INSERT' then
    v_row := new;
  else
    v_row := old;
  end if;

  if v_row.target_type not in ('platform', 'gifter', 'sponsor', 'member') then
    return coalesce(new, old);
  end if;

  select exists(select 1 from public.profiles p where p.id = v_row.target_id)
    into v_target_is_profile;

  if not v_target_is_profile then
    return coalesce(new, old);
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  if tg_op = 'INSERT' then
    update public.profiles
      set following_count = following_count + 1
      where id = v_row.follower_user_id;

    update public.profiles
      set follower_count = follower_count + 1
      where id = v_row.target_id
      returning follower_count into v_new_count;

    -- Award any newly reached follower milestones
    for v_m in
      select m.code, m.title
      from public.trc_follower_milestones m
      where m.is_active = true
        and m.min_followers <= coalesce(v_new_count, 0)
        and not exists (
          select 1 from public.trc_user_milestones um
          where um.user_id = v_row.target_id and um.milestone_code = m.code
        )
    loop
      insert into public.trc_user_milestones (user_id, milestone_code)
      values (v_row.target_id, v_m.code)
      on conflict (user_id, milestone_code) do nothing;

      perform public.trc_notify(
        v_row.target_id,
        v_row.follower_user_id,
        'milestone',
        'Follower Milestone: ' || v_m.title,
        'You reached ' || coalesce(v_new_count, 0)::text || ' followers on TRC.',
        'trc_follower_milestones',
        v_row.target_id,
        jsonb_build_object('milestone_code', v_m.code, 'follower_count', v_new_count),
        'milestone:' || v_row.target_id::text || ':' || v_m.code
      );

      perform public.trc_record_public_activity(
        v_row.target_id,
        'milestone',
        'Unlocked Follower Milestone: ' || v_m.title,
        'Reached ' || coalesce(v_new_count, 0)::text || ' clan followers.',
        null,
        jsonb_build_object('milestone_code', v_m.code),
        'milestone:' || v_m.code,
        'public'
      );
    end loop;
  else
    update public.profiles
      set following_count = greatest(0, following_count - 1)
      where id = v_row.follower_user_id;

    update public.profiles
      set follower_count = greatest(0, follower_count - 1)
      where id = v_row.target_id;
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function private.sync_profile_follow_counts_and_milestones() from public, anon, authenticated;

-- Backfill accurate counts from canonical trc_page_follows before attaching trigger
do $$
begin
  perform set_config('trc.trusted_rpc', '1', true);

  update public.profiles p
  set
    follower_count = coalesce((
      select count(*)::integer
      from public.trc_page_follows f
      where f.target_id = p.id
        and f.target_type in ('platform', 'gifter', 'sponsor', 'member')
    ), 0),
    following_count = coalesce((
      select count(*)::integer
      from public.trc_page_follows f
      join public.profiles tp on tp.id = f.target_id
      where f.follower_user_id = p.id
        and f.target_type in ('platform', 'gifter', 'sponsor', 'member')
    ), 0);
end $$;

drop trigger if exists trg_sync_profile_follow_counts on public.trc_page_follows;
create trigger trg_sync_profile_follow_counts
  after insert or delete on public.trc_page_follows
  for each row
  execute function private.sync_profile_follow_counts_and_milestones();

-- 8. Harden trc_follow_page with follow-velocity abuse protection
create or replace function public.trc_follow_page(
  p_target_type text,
  p_target_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_follow public.trc_page_follows%rowtype;
  v_ok boolean := false;
  v_recent_10m integer := 0;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_target_type is null or p_target_id is null then
    raise exception 'target required';
  end if;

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

  -- Velocity guard against automated follow spam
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
    select exists(
      select 1 from public.affiliate_communities a where a.id = p_target_id
    ) into v_ok;
  elsif p_target_type = 'gifter' then
    select exists(
      select 1 from public.profiles p
      where p.id = p_target_id and p.role = 'gifter'
    ) into v_ok;
  elsif p_target_type = 'sponsor' then
    select exists(
      select 1 from public.profiles p
      where p.id = p_target_id and p.role = 'partner'
    ) into v_ok;
    if to_regclass('public.trc_sponsors') is not null then
      select exists(
        select 1 from public.trc_sponsors s where s.id = p_target_id and s.is_active
      ) or v_ok into v_ok;
    end if;
  elsif p_target_type = 'member' then
    select exists(
      select 1 from public.profiles p
      where p.id = p_target_id
        and p.id <> v_uid
        and p.role is distinct from 'mumcy_imisi'
    ) into v_ok;
  else
    raise exception 'unsupported follow target type';
  end if;

  if not coalesce(v_ok, false) then
    raise exception 'follow target not found or not followable';
  end if;

  insert into public.trc_page_follows (
    follower_user_id, target_type, target_id, is_mandatory
  )
  values (v_uid, p_target_type, p_target_id, false)
  on conflict (follower_user_id, target_type, target_id) do nothing
  returning * into v_follow;

  if v_follow.id is null then
    select * into v_follow
    from public.trc_page_follows
    where follower_user_id = v_uid
      and target_type = p_target_type
      and target_id = p_target_id;
  end if;

  if p_target_type = 'affiliate' then
    insert into public.affiliate_community_members (
      affiliate_id, user_id, joined_via
    )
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
$$;
