alter table public.password_reset_requests
  add column if not exists expires_at timestamptz;

-- Existing approved codes get the same short validity window. Old codes
-- whose approval is more than 15 minutes old become unusable immediately.
update public.password_reset_requests
set expires_at = approved_at + interval '15 minutes'
where status = 'approved'
  and approved_at is not null
  and expires_at is null;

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
    return;
  end if;

  if not exists (
    select 1 from public.profiles p where lower(p.username) = v_name
  ) then
    return;
  end if;

  -- Avoid queuing unlimited duplicate requests for one username.
  if exists (
    select 1
    from public.password_reset_requests r
    where r.username = v_name
      and r.status = 'pending'
      and r.created_at > now() - interval '15 minutes'
  ) then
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
  if length(v_name) < 2 then
    raise exception 'Username required';
  end if;
  if not exists (
    select 1 from public.profiles p where lower(p.username) = v_name
  ) then
    raise exception 'No clan account uses that username';
  end if;

  select p.role::text into v_target_role
  from public.profiles p
  where lower(p.username) = v_name
  limit 1;

  if v_target_role = 'mumcy_imisi'
     and not (select private.is_platform_owner()) then
    raise exception 'Only Mumcy Imisi can approve a password reset for the platform owner account';
  end if;

  if v_target_role in ('chief_moderator', 'moderator')
     and not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or a Chief Moderator can approve a password reset for staff accounts';
  end if;

  -- Invalidate any older unused code before issuing a replacement.
  update public.password_reset_requests
  set status = 'used',
      approval_code = null,
      expires_at = null
  where username = v_name
    and status = 'approved';

  -- Use all six random bytes (48 bits), not an eight-hex-digit prefix.
  v_code := upper(encode(extensions.gen_random_bytes(6), 'hex'));

  select r.id into v_id
  from public.password_reset_requests r
  where r.username = v_name
    and r.status = 'pending'
  order by r.created_at desc
  limit 1
  for update;

  if v_id is null then
    insert into public.password_reset_requests
      (username, status, approval_code, approved_at, expires_at)
    values
      (v_name, 'approved', v_code, now(), now() + interval '15 minutes');
  else
    update public.password_reset_requests
    set status = 'approved',
        approval_code = v_code,
        approved_at = now(),
        expires_at = now() + interval '15 minutes'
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
  if length(v_name) < 2 or p_code is null then
    raise exception 'That reset code is not active. Ask staff to approve a new one.';
  end if;

  select r.id into v_req
  from public.password_reset_requests r
  where r.username = v_name
    and r.status = 'approved'
    and r.approval_code = upper(btrim(p_code))
    and r.expires_at > now()
  order by r.approved_at desc nulls last
  limit 1
  for update;

  if v_req is null then
    raise exception 'That reset code is not active. Ask staff to approve a new one.';
  end if;

  select p.id into v_user
  from public.profiles p
  where lower(p.username) = v_name;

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
  set status = 'used',
      used_at = now(),
      approval_code = null,
      expires_at = null
  where id = v_req;
end;
$$;

-- Staff code generation is never a public action. Only authenticated callers
-- reach the RPC, and the function itself retains staff/role checks.
revoke all on function public.approve_username_reset(text) from public, anon;
grant execute on function public.approve_username_reset(text) to authenticated, service_role;

-- The member request and completion functions remain accessible to anon as
-- this recovery flow must work before the member can sign in.
revoke all on function public.request_username_reset(text) from public;
grant execute on function public.request_username_reset(text) to anon, authenticated, service_role;
revoke all on function public.complete_username_reset(text, text, text) from public;
grant execute on function public.complete_username_reset(text, text, text) to anon, authenticated, service_role;
