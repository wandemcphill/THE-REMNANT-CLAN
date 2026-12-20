-- Use one per-username transaction lock for both request creation and
-- approval. This closes races that could create duplicate pending rows or
-- leave two approved codes valid when staff approve concurrently.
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

  perform pg_advisory_xact_lock(
    hashtextextended('username-reset:' || v_name, 0)
  );

  if not exists (
    select 1 from public.profiles p where lower(p.username) = v_name
  ) then
    return;
  end if;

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

  select p.role::text into v_target_role
  from public.profiles p
  where lower(p.username) = v_name
  limit 1;

  if v_target_role is null then
    raise exception 'No clan account uses that username';
  end if;

  if v_target_role = 'mumcy_imisi'
     and not (select private.is_platform_owner()) then
    raise exception 'Only Mumcy Imisi can approve a password reset for the platform owner account';
  end if;

  if v_target_role in ('chief_moderator', 'moderator')
     and not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or a Chief Moderator can approve a password reset for staff accounts';
  end if;

  -- Serialise all request/approval changes for this username before invalidating
  -- old codes, so concurrent approvals cannot leave two active codes behind.
  perform pg_advisory_xact_lock(
    hashtextextended('username-reset:' || v_name, 0)
  );

  update public.password_reset_requests
  set status = 'used',
      approval_code = null,
      expires_at = null
  where username = v_name
    and status = 'approved';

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
