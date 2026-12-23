-- Staff-approved password reset for usernames on members.theremnantclan.local.
-- Those addresses cannot receive email. A staff member approves a code.
-- The member then sets a new password with that code.

create table if not exists public.password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'used')),
  approval_code text,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  used_at timestamptz
);

alter table public.password_reset_requests enable row level security;

drop policy if exists password_reset_staff_select on public.password_reset_requests;
create policy password_reset_staff_select
  on public.password_reset_requests
  for select
  to authenticated
  using ((select private.is_staff()));

create or replace function public.request_username_reset(p_username text)
returns void
language plpgsql
security definer
set search_path = public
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
set search_path = public, extensions
as $$
declare
  v_name text := lower(btrim(replace(coalesce(p_username, ''), '@', '')));
  v_code text;
  v_id uuid;
begin
  if not (select private.is_staff()) then
    raise exception 'Staff only';
  end if;
  if not exists (select 1 from public.profiles where lower(username) = v_name) then
    raise exception 'No clan account uses that username';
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
set search_path = public, extensions, auth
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
