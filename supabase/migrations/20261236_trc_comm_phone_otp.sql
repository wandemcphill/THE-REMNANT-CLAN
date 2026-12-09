-- Phone verification challenges are server-side only.
-- The code is generated in the application with a CSPRNG. This database stores
-- an HMAC and never returns it. Ordinary roles cannot read the table.

alter table public.trc_comm_phone_challenges
  add column if not exists attempt_count integer not null default 0,
  add column if not exists invalidated_at timestamptz;

create table if not exists public.trc_comm_phone_otp_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  phone_e164 text not null,
  created_at timestamptz not null default now()
);

create index if not exists trc_comm_phone_otp_requests_user_idx
  on public.trc_comm_phone_otp_requests (user_id, created_at desc);
create index if not exists trc_comm_phone_otp_requests_phone_idx
  on public.trc_comm_phone_otp_requests (phone_e164, created_at desc);

alter table public.trc_comm_phone_otp_requests enable row level security;
revoke all on public.trc_comm_phone_otp_requests from public, anon, authenticated;
revoke select, insert, update, delete on public.trc_comm_phone_challenges from public, anon, authenticated;

drop policy if exists trc_comm_phone_challenges_select_own on public.trc_comm_phone_challenges;

create or replace function public.trc_comm_request_phone_otp(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'phone verification is issued by the server';
end;
$$;

create or replace function public.trc_comm_confirm_phone_otp(p_phone text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'phone verification is confirmed by the server';
end;
$$;

revoke all on function public.trc_comm_request_phone_otp(text) from public, anon, authenticated;
revoke all on function public.trc_comm_confirm_phone_otp(text, text) from public, anon, authenticated;

create or replace function public.trc_comm_phone_otp_reserve(p_user_id uuid, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_user_count integer;
  v_phone_count integer;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'not authorised';
  end if;
  if p_user_id is null then
    raise exception 'user required';
  end if;
  v_phone := public.trc_comm_normalize_phone(p_phone);
  if v_phone is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_phone');
  end if;

  select count(*) into v_user_count
  from public.trc_comm_phone_otp_requests
  where user_id = p_user_id
    and created_at > now() - interval '15 minutes';
  if v_user_count >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'user_rate_limit', 'phone_e164', v_phone);
  end if;

  select count(*) into v_phone_count
  from public.trc_comm_phone_otp_requests
  where phone_e164 = v_phone
    and created_at > now() - interval '15 minutes';
  if v_phone_count >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'phone_rate_limit', 'phone_e164', v_phone);
  end if;

  insert into public.trc_comm_phone_otp_requests (user_id, phone_e164)
  values (p_user_id, v_phone);

  return jsonb_build_object('ok', true, 'phone_e164', v_phone, 'verified', false);
end;
$$;

create or replace function public.trc_comm_phone_otp_store(
  p_user_id uuid,
  p_phone text,
  p_code_hmac text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'not authorised';
  end if;
  v_phone := public.trc_comm_normalize_phone(p_phone);
  if v_phone is null or coalesce(p_code_hmac, '') = '' then
    return jsonb_build_object('stored', false, 'reason', 'invalid_phone');
  end if;

  update public.trc_comm_phone_challenges
  set invalidated_at = now()
  where user_id = p_user_id
    and consumed_at is null
    and invalidated_at is null;

  insert into public.trc_comm_phone_challenges (user_id, phone_e164, code_hash, expires_at)
  values (p_user_id, v_phone, p_code_hmac, now() + interval '10 minutes');

  insert into public.member_audience_crm (user_id, whatsapp_phone, phone_e164, phone_verified_at, updated_at)
  values (p_user_id, v_phone, v_phone, null, now())
  on conflict (user_id) do update
    set whatsapp_phone = excluded.whatsapp_phone,
        phone_e164 = excluded.phone_e164,
        phone_verified_at = case
          when public.member_audience_crm.phone_e164 is distinct from excluded.phone_e164 then null
          else public.member_audience_crm.phone_verified_at
        end,
        updated_at = now();

  return jsonb_build_object('stored', true, 'phone_e164', v_phone, 'verified', false);
end;
$$;

create or replace function public.trc_comm_phone_otp_confirm(
  p_user_id uuid,
  p_phone text,
  p_code_hmac text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_row public.trc_comm_phone_challenges%rowtype;
begin
  if (select auth.role()) is distinct from 'service_role' then
    raise exception 'not authorised';
  end if;
  v_phone := public.trc_comm_normalize_phone(p_phone);
  if v_phone is null or coalesce(p_code_hmac, '') = '' then
    return jsonb_build_object('verified', false, 'reason', 'invalid_phone');
  end if;

  select * into v_row
  from public.trc_comm_phone_challenges
  where user_id = p_user_id
    and phone_e164 = v_phone
    and consumed_at is null
    and invalidated_at is null
  order by created_at desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object('verified', false, 'reason', 'expired_or_missing');
  end if;
  if v_row.expires_at <= now() then
    update public.trc_comm_phone_challenges set invalidated_at = now() where id = v_row.id;
    return jsonb_build_object('verified', false, 'reason', 'expired');
  end if;
  if v_row.attempt_count >= 5 then
    update public.trc_comm_phone_challenges set invalidated_at = now() where id = v_row.id;
    return jsonb_build_object('verified', false, 'reason', 'attempt_limit');
  end if;
  if v_row.code_hash is distinct from p_code_hmac then
    update public.trc_comm_phone_challenges
    set attempt_count = attempt_count + 1,
        invalidated_at = case when attempt_count + 1 >= 5 then now() else invalidated_at end
    where id = v_row.id;
    return jsonb_build_object('verified', false, 'reason', 'mismatch');
  end if;

  update public.trc_comm_phone_challenges
  set consumed_at = now()
  where id = v_row.id;

  insert into public.member_audience_crm (user_id, whatsapp_phone, phone_e164, phone_verified_at, updated_at)
  values (p_user_id, v_phone, v_phone, now(), now())
  on conflict (user_id) do update
    set whatsapp_phone = excluded.whatsapp_phone,
        phone_e164 = excluded.phone_e164,
        phone_verified_at = now(),
        updated_at = now();

  return jsonb_build_object('verified', true, 'phone_e164', v_phone);
end;
$$;

revoke all on function public.trc_comm_phone_otp_reserve(uuid, text) from public, anon, authenticated;
revoke all on function public.trc_comm_phone_otp_store(uuid, text, text) from public, anon, authenticated;
revoke all on function public.trc_comm_phone_otp_confirm(uuid, text, text) from public, anon, authenticated;
grant execute on function public.trc_comm_phone_otp_reserve(uuid, text) to service_role;
grant execute on function public.trc_comm_phone_otp_store(uuid, text, text) to service_role;
grant execute on function public.trc_comm_phone_otp_confirm(uuid, text, text) to service_role;
