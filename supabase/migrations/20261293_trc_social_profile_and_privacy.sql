-- =============================================================================
-- 20261293: Shared Player Identity, Profile Privacy & Photo Moderation
-- Extends canonical public.profiles without creating a second profile system.
-- =============================================================================

-- 1. Extend public.profiles with social, privacy, and server-guarded progression fields
alter table public.profiles
  add column if not exists age_display text,
  add column if not exists education_level text,
  add column if not exists profession text,
  add column if not exists interests text[] not null default '{}',
  add column if not exists privacy_settings jsonb not null default jsonb_build_object(
    'show_age', false,
    'show_education', true,
    'show_profession', true,
    'show_activity', true,
    'show_gifts', true,
    'discoverable', true,
    'allow_dm_requests', true,
    'mute_reactions', false
  ),
  add column if not exists player_level smallint not null default 0,
  add column if not exists gifter_tier smallint not null default 0,
  add column if not exists gifter_eligible_spend_trc numeric(24, 4) not null default 0,
  add column if not exists follower_count integer not null default 0,
  add column if not exists following_count integer not null default 0,
  add column if not exists profile_photo_flagged boolean not null default false;

do $$
begin
  alter table public.profiles
    add constraint profiles_age_display_len_chk
    check (age_display is null or char_length(btrim(age_display)) between 1 and 16);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_education_level_len_chk
    check (education_level is null or char_length(btrim(education_level)) <= 80);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_profession_len_chk
    check (profession is null or char_length(btrim(profession)) <= 80);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_interests_count_chk
    check (coalesce(array_length(interests, 1), 0) <= 12);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_privacy_settings_obj_chk
    check (jsonb_typeof(privacy_settings) = 'object');
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_player_level_range_chk
    check (player_level between 0 and 70);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_gifter_tier_range_chk
    check (gifter_tier between 0 and 6);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_gifter_eligible_spend_nonneg_chk
    check (gifter_eligible_spend_trc >= 0);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_follower_count_nonneg_chk
    check (follower_count >= 0);
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.profiles
    add constraint profiles_following_count_nonneg_chk
    check (following_count >= 0);
exception when duplicate_object then null;
end $$;

-- 2. Harden guard_profile_privileged_fields() so members/admins cannot self-edit progression or counts
create or replace function private.guard_profile_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('trc.trusted_rpc', true), '') = '1' then
    new.updated_at := now();
    return new;
  end if;

  if (select private.is_platform_owner()) then
    new.updated_at := now();
    return new;
  end if;

  -- Chief moderators retain ops badge flags and profile_photo_flagged moderation,
  -- but cannot mutate role, username, competitive Player Level, Gifter Tier, or follower counts.
  if (select private.is_admin()) then
    new.role := old.role;
    new.username := old.username;
    new.player_level := old.player_level;
    new.gifter_tier := old.gifter_tier;
    new.gifter_eligible_spend_trc := old.gifter_eligible_spend_trc;
    new.follower_count := old.follower_count;
    new.following_count := old.following_count;
    new.updated_at := now();
    return new;
  end if;

  new.username := old.username;
  new.role := old.role;
  new.is_subscriber := old.is_subscriber;
  new.is_verified := old.is_verified;
  new.loyalty_points := old.loyalty_points;
  new.raffle_tickets := old.raffle_tickets;
  new.daily_streak := old.daily_streak;
  new.last_checkin_date := old.last_checkin_date;
  new.top_gifter_rank := old.top_gifter_rank;
  new.gifter_coins_manual := old.gifter_coins_manual;
  new.gifter_level := old.gifter_level;
  new.seal_serial_code := old.seal_serial_code;
  new.badges := old.badges;
  new.referred_by := old.referred_by;
  new.referrals_count := old.referrals_count;
  new.tiktok_followers := old.tiktok_followers;
  new.tiktok_likes := old.tiktok_likes;
  new.tiktok_following := old.tiktok_following;
  new.tiktok_synced_at := old.tiktok_synced_at;
  new.is_destiny_helper := old.is_destiny_helper;
  new.destiny_helper_coins := old.destiny_helper_coins;
  new.destiny_helper_blessings_count := old.destiny_helper_blessings_count;
  new.player_level := old.player_level;
  new.gifter_tier := old.gifter_tier;
  new.gifter_eligible_spend_trc := old.gifter_eligible_spend_trc;
  new.follower_count := old.follower_count;
  new.following_count := old.following_count;
  new.profile_photo_flagged := old.profile_photo_flagged;
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.guard_profile_privileged_fields() from public, anon, authenticated;

-- 3. Grant anon SELECT on strictly safe new public columns only
-- (age_display, gifter_eligible_spend_trc, and profile_photo_flagged remain hidden from anon table reads)
grant select (
  education_level,
  profession,
  interests,
  privacy_settings,
  player_level,
  gifter_tier,
  follower_count,
  following_count
) on table public.profiles to anon;

-- 4. Profile photo moderation reports table + RLS
create table if not exists public.trc_profile_photo_reports (
  id uuid primary key default gen_random_uuid(),
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  reporter_user_id uuid not null references public.profiles(id) on delete cascade,
  avatar_url text,
  reason text not null check (char_length(btrim(reason)) between 3 and 400),
  status text not null default 'open' check (status in ('open', 'dismissed', 'removed')),
  resolution_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check (reported_user_id <> reporter_user_id)
);

create index if not exists idx_trc_photo_reports_status
  on public.trc_profile_photo_reports (status, created_at desc);

create index if not exists idx_trc_photo_reports_reported
  on public.trc_profile_photo_reports (reported_user_id, created_at desc);

alter table public.trc_profile_photo_reports enable row level security;

revoke all on public.trc_profile_photo_reports from public, anon;
grant select, insert on public.trc_profile_photo_reports to authenticated;
grant all on public.trc_profile_photo_reports to service_role;

drop policy if exists trc_photo_reports_select on public.trc_profile_photo_reports;
create policy trc_photo_reports_select on public.trc_profile_photo_reports
  for select to authenticated
  using (
    reporter_user_id = (select auth.uid())
    or (select private.is_staff())
  );

drop policy if exists trc_photo_reports_insert on public.trc_profile_photo_reports;
create policy trc_photo_reports_insert on public.trc_profile_photo_reports
  for insert to authenticated
  with check (
    reporter_user_id = (select auth.uid())
    and reporter_user_id <> reported_user_id
  );

-- 5. Privacy-respecting player profile card projection RPC
create or replace function public.trc_get_player_profile_card(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_viewer uuid := auth.uid();
  v_prof public.profiles%rowtype;
  v_privacy jsonb;
  v_is_self boolean;
  v_show_age boolean;
  v_show_edu boolean;
  v_show_prof boolean;
  v_show_act boolean;
  v_show_gifts boolean;
  v_allow_dm boolean;
begin
  if p_user_id is null then
    return null;
  end if;

  select * into v_prof
  from public.profiles
  where id = p_user_id;

  if not found then
    return null;
  end if;

  v_privacy := coalesce(v_prof.privacy_settings, '{}'::jsonb);
  v_is_self := (v_viewer is not null and v_viewer = v_prof.id);
  v_show_age := v_is_self or (v_viewer is not null and coalesce((v_privacy->>'show_age')::boolean, false));
  v_show_edu := v_is_self or coalesce((v_privacy->>'show_education')::boolean, true);
  v_show_prof := v_is_self or coalesce((v_privacy->>'show_profession')::boolean, true);
  v_show_act := v_is_self or coalesce((v_privacy->>'show_activity')::boolean, true);
  v_show_gifts := v_is_self or coalesce((v_privacy->>'show_gifts')::boolean, true);
  v_allow_dm := coalesce((v_privacy->>'allow_dm_requests')::boolean, true);

  return jsonb_build_object(
    'id', v_prof.id,
    'username', v_prof.username,
    'display_name', v_prof.display_name,
    'avatar_url', case when v_prof.profile_photo_flagged then null else v_prof.avatar_url end,
    'role', v_prof.role,
    'is_verified', v_prof.is_verified,
    'is_subscriber', v_prof.is_subscriber,
    'bio', v_prof.bio,
    'city', v_prof.city,
    'country', v_prof.country,
    'tiktok_handle', v_prof.tiktok_handle,
    'age_display', case when v_show_age then v_prof.age_display else null end,
    'education_level', case when v_show_edu then v_prof.education_level else null end,
    'profession', case when v_show_prof then v_prof.profession else null end,
    'interests', to_jsonb(coalesce(v_prof.interests, '{}'::text[])),
    'player_level', v_prof.player_level,
    'gifter_tier', v_prof.gifter_tier,
    'follower_count', v_prof.follower_count,
    'following_count', v_prof.following_count,
    'badges', v_prof.badges,
    'show_activity', v_show_act,
    'show_gifts', v_show_gifts,
    'allow_dm_requests', v_allow_dm,
    'discoverable', coalesce((v_privacy->>'discoverable')::boolean, true),
    'created_at', v_prof.created_at
  );
end;
$$;

revoke all on function public.trc_get_player_profile_card(uuid) from public;
grant execute on function public.trc_get_player_profile_card(uuid) to anon, authenticated, service_role;

-- 6. Staff photo report moderation RPC (audited and guarded)
create or replace function public.trc_moderate_profile_photo_report(
  p_report_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_report public.trc_profile_photo_reports%rowtype;
begin
  if v_actor is null or not (select private.is_staff()) then
    raise exception 'Staff privilege required to moderate profile photos' using errcode = '42501';
  end if;

  if p_decision not in ('dismiss', 'remove') then
    raise exception 'Decision must be dismiss or remove' using errcode = '22023';
  end if;

  select * into v_report
  from public.trc_profile_photo_reports
  where id = p_report_id
  for update;

  if not found then
    raise exception 'Photo report not found' using errcode = 'P0002';
  end if;

  if v_report.status <> 'open' then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', v_report.status);
  end if;

  if p_decision = 'remove' then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
      set avatar_url = null,
          profile_photo_flagged = true
      where id = v_report.reported_user_id;

    update public.trc_profile_photo_reports
      set status = 'removed',
          resolution_note = nullif(btrim(coalesce(p_note, '')), ''),
          reviewed_by = v_actor,
          reviewed_at = now()
      where id = p_report_id;
  else
    update public.trc_profile_photo_reports
      set status = 'dismissed',
          resolution_note = nullif(btrim(coalesce(p_note, '')), ''),
          reviewed_by = v_actor,
          reviewed_at = now()
      where id = p_report_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', case when p_decision = 'remove' then 'removed' else 'dismissed' end
  );
end;
$$;

revoke all on function public.trc_moderate_profile_photo_report(uuid, text, text) from public, anon;
grant execute on function public.trc_moderate_profile_photo_report(uuid, text, text) to authenticated, service_role;
