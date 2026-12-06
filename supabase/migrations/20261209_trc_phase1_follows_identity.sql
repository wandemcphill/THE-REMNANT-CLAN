-- ============================================================================
-- TRC Phase 1: Official MUMCY IMISI identity + free page follows/subscriptions
-- Additive only. No Athlete roles. No paid social subscription tier.
-- ============================================================================

-- 1. Official platform display name enforcement
create or replace function private.guard_official_platform_identity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'mumcy_imisi' then
    new.display_name := 'MUMCY IMISI';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_official_platform_identity on public.profiles;
create trigger trg_guard_official_platform_identity
  before insert or update of role, display_name
  on public.profiles
  for each row
  execute function private.guard_official_platform_identity();

-- Align existing founder row(s)
do $$
begin
  perform set_config('trc.trusted_rpc', '1', true);
  update public.profiles
  set display_name = 'MUMCY IMISI'
  where role = 'mumcy_imisi'
    and display_name is distinct from 'MUMCY IMISI';
end $$;

-- 2. Unified free page-follow graph
create table if not exists public.trc_page_follows (
  id uuid primary key default gen_random_uuid(),
  follower_user_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (
    target_type in ('platform', 'affiliate', 'gifter', 'sponsor', 'member')
  ),
  target_id uuid not null,
  is_mandatory boolean not null default false,
  created_at timestamptz not null default now(),
  unique (follower_user_id, target_type, target_id)
);

create index if not exists idx_trc_page_follows_target
  on public.trc_page_follows (target_type, target_id);

create index if not exists idx_trc_page_follows_follower
  on public.trc_page_follows (follower_user_id);

comment on table public.trc_page_follows is
  'Free follow/subscribe relationships. Platform follows are mandatory and immutable for ordinary members.';

-- Helper: resolve official platform profile id
create or replace function public.trc_official_platform_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.profiles
  where role = 'mumcy_imisi'
  order by created_at asc nulls last, id asc
  limit 1;
$$;

revoke all on function public.trc_official_platform_profile_id() from public, anon;
grant execute on function public.trc_official_platform_profile_id() to authenticated, service_role;

-- Ensure mandatory platform follow for a user
create or replace function public.trc_ensure_official_platform_follow(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_platform uuid;
  v_follow_id uuid;
begin
  if p_user_id is null then
    raise exception 'user required';
  end if;

  v_platform := public.trc_official_platform_profile_id();
  if v_platform is null then
    raise exception 'official platform identity (MUMCY IMISI) is not configured';
  end if;

  -- Do not create a self-follow for the platform account itself
  if p_user_id = v_platform then
    return null;
  end if;

  insert into public.trc_page_follows (
    follower_user_id, target_type, target_id, is_mandatory
  )
  values (p_user_id, 'platform', v_platform, true)
  on conflict (follower_user_id, target_type, target_id)
  do update set is_mandatory = true
  returning id into v_follow_id;

  return v_follow_id;
end;
$$;

revoke all on function public.trc_ensure_official_platform_follow(uuid) from public, anon;
grant execute on function public.trc_ensure_official_platform_follow(uuid) to authenticated, service_role;

-- Auto-follow on new profile
create or replace function private.trg_profiles_ensure_platform_follow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.trc_ensure_official_platform_follow(new.id);
  return new;
end;
$$;

drop trigger if exists trg_profiles_ensure_platform_follow on public.profiles;
create trigger trg_profiles_ensure_platform_follow
  after insert on public.profiles
  for each row
  execute function private.trg_profiles_ensure_platform_follow();

-- Backfill existing members
do $$
declare
  r record;
begin
  for r in
    select id from public.profiles where role is distinct from 'mumcy_imisi'
  loop
    perform public.trc_ensure_official_platform_follow(r.id);
  end loop;
end $$;

-- Immutable mandatory platform follows
create or replace function private.guard_trc_page_follows()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_mandatory or old.target_type = 'platform' then
      raise exception 'official platform subscription cannot be removed';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.is_mandatory or old.target_type = 'platform' then
      if new.follower_user_id is distinct from old.follower_user_id
         or new.target_type is distinct from old.target_type
         or new.target_id is distinct from old.target_id
         or new.is_mandatory is distinct from true then
        raise exception 'official platform subscription cannot be altered';
      end if;
    end if;
    if new.target_type = 'platform' then
      new.is_mandatory := true;
    end if;
    return new;
  end if;

  -- INSERT
  if new.target_type = 'platform' then
    new.is_mandatory := true;
    if new.target_id is distinct from public.trc_official_platform_profile_id() then
      raise exception 'platform follows must target the official MUMCY IMISI identity';
    end if;
  end if;

  if new.is_mandatory and new.target_type is distinct from 'platform' then
    raise exception 'only platform follows may be mandatory';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_trc_page_follows on public.trc_page_follows;
create trigger trg_guard_trc_page_follows
  before insert or update or delete on public.trc_page_follows
  for each row
  execute function private.guard_trc_page_follows();

-- 3. Follow / unfollow RPCs (authoritative; prevent impersonation)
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
    -- Prefer company sponsor entity when present (Phase 6 table)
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

  -- Keep affiliate community membership aligned when following an affiliate page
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

create or replace function public.trc_unfollow_page(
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
  v_deleted int := 0;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;
  if p_target_type = 'platform' then
    raise exception 'official platform subscription cannot be removed';
  end if;

  delete from public.trc_page_follows
  where follower_user_id = v_uid
    and target_type = p_target_type
    and target_id = p_target_id
    and is_mandatory = false;

  get diagnostics v_deleted = row_count;

  if p_target_type = 'affiliate' then
    delete from public.affiliate_community_members
    where affiliate_id = p_target_id
      and user_id = v_uid;
  end if;

  return jsonb_build_object(
    'removed', v_deleted > 0,
    'target_type', p_target_type,
    'target_id', p_target_id
  );
end;
$$;

revoke all on function public.trc_follow_page(text, uuid) from public, anon;
revoke all on function public.trc_unfollow_page(text, uuid) from public, anon;
grant execute on function public.trc_follow_page(text, uuid) to authenticated;
grant execute on function public.trc_unfollow_page(text, uuid) to authenticated;

create or replace function public.trc_page_follower_count(
  p_target_type text,
  p_target_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::bigint
  from public.trc_page_follows
  where target_type = p_target_type
    and target_id = p_target_id;
$$;

revoke all on function public.trc_page_follower_count(text, uuid) from public;
grant execute on function public.trc_page_follower_count(text, uuid) to authenticated, anon, service_role;

-- 4. RLS
alter table public.trc_page_follows enable row level security;

drop policy if exists trc_page_follows_select on public.trc_page_follows;
create policy trc_page_follows_select on public.trc_page_follows
  for select to authenticated, anon
  using (true);

-- No direct INSERT/UPDATE/DELETE for authenticated — use RPCs only
drop policy if exists trc_page_follows_no_direct_write on public.trc_page_follows;
-- Explicit deny by omitting write policies for authenticated

grant select on public.trc_page_follows to authenticated, anon;
grant all on public.trc_page_follows to service_role;
