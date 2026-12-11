-- Auth / RLS hardening: close two privilege-escalation paths that were fixable
-- without production credentials.
--
-- H1 (Critical): private.guard_profile_privileged_fields() treated every
-- private.is_admin() caller (mumcy_imisi OR chief_moderator) as fully trusted.
-- A chief moderator could PostgREST-update profiles.role to mumcy_imisi (the
-- Admin Command UI even offered that option), unlocking platform-owner RPCs
-- and treasury paths. Role changes are now owner-or-trusted-RPC only.
--
-- H2 (High): approve_username_reset() allowed any private.is_staff() caller
-- (including ordinary moderators) to mint a password-reset code for any
-- username, including mumcy_imisi. Staff resets are now scoped:
--   * mumcy_imisi          → platform owner only
--   * chief_moderator/mod  → is_admin() only
--   * other roles          → any staff
-- Also pins SECURITY DEFINER search_path to '' on the three reset RPCs.

-- ---------------------------------------------------------------------------
-- 1. Profile privileged-field guard: owner-only ClanRole mutations
-- ---------------------------------------------------------------------------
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

  -- Platform owner retains full privileged-field authority (role appointments,
  -- seals, loyalty, etc.). Trusted RPCs above cover service-side writers.
  if (select private.is_platform_owner()) then
    new.updated_at := now();
    return new;
  end if;

  -- Chief moderators remain is_admin() for operational desks (cashout, LIVE
  -- settings, subscriber badges, manual gifter boosts) but cannot change
  -- ClanRole or username. Silent revert matches the existing guard style.
  if (select private.is_admin()) then
    new.role := old.role;
    new.username := old.username;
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
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.guard_profile_privileged_fields() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Username password-reset RPCs: scoped approval + pinned search_path
-- ---------------------------------------------------------------------------
create or replace function public.request_username_reset(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
begin
  if length(v_name) < 2 then
    raise exception 'Enter your username';
  end if;
  if not exists (select 1 from public.profiles where lower(username) = v_name) then
    return;
  end if;
  insert into public.password_reset_requests (username, status)
  values (v_name, 'pending');
end;
$$;

create or replace function public.approve_username_reset(p_username text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
  v_target_role text;
  v_code text;
  v_id uuid;
begin
  if not (select private.is_staff()) then
    raise exception 'Staff only';
  end if;
  if not exists (select 1 from public.profiles where lower(username) = v_name) then
    raise exception 'No clan account uses that username';
  end if;

  select p.role::text into v_target_role
  from public.profiles p
  where lower(p.username) = v_name
  limit 1;

  if v_target_role = 'mumcy_imisi' and not (select private.is_platform_owner()) then
    raise exception 'Only Mumcy Imisi can approve a password reset for the platform owner account';
  end if;

  if v_target_role in ('chief_moderator', 'moderator')
     and not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or a Chief Moderator can approve a password reset for staff accounts';
  end if;

  v_code := upper(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
  select id into v_id
  from public.password_reset_requests
  where username = v_name and status = 'pending'
  order by created_at desc
  limit 1;
  if v_id is null then
    insert into public.password_reset_requests (username, status, approval_code, approved_at)
    values (v_name, 'approved', v_code, now());
  else
    update public.password_reset_requests
    set status = 'approved', approval_code = v_code, approved_at = now()
    where id = v_id;
  end if;
  return v_code;
end;
$$;

create or replace function public.complete_username_reset(
  p_username text,
  p_code text,
  p_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
  v_user uuid;
  v_req uuid;
begin
  if p_password is null or length(p_password) < 8 then
    raise exception 'Use at least 8 characters';
  end if;
  select id into v_req
  from public.password_reset_requests
  where username = v_name
    and status = 'approved'
    and approval_code = upper(btrim(coalesce(p_code, '')))
  order by approved_at desc nulls last
  limit 1;
  if v_req is null then
    raise exception 'That reset code is not active. Ask staff to approve a new one.';
  end if;
  select id into v_user from public.profiles where lower(username) = v_name;
  if v_user is null then
    raise exception 'No clan account uses that username';
  end if;
  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = v_user;
  if not found then
    raise exception 'The sign-in record for that username is missing';
  end if;
  update public.password_reset_requests
  set status = 'used', used_at = now(), approval_code = null
  where id = v_req;
end;
$$;

revoke all on function public.request_username_reset(text) from public;
revoke all on function public.approve_username_reset(text) from public;
revoke all on function public.complete_username_reset(text, text, text) from public;
grant execute on function public.request_username_reset(text) to anon, authenticated;
grant execute on function public.approve_username_reset(text) to authenticated;
grant execute on function public.complete_username_reset(text, text, text) to anon, authenticated;
