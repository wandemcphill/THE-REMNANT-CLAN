-- Additive communications preferences. Does not rewrite historical CRM rows.
-- Legacy opt_in_* values are not proof of consent. Sends require trc_comm_preferences.

alter table public.member_audience_crm
  alter column opt_in_email set default false,
  alter column opt_in_whatsapp set default false;

alter table public.member_audience_crm
  add column if not exists phone_e164 text,
  add column if not exists phone_verified_at timestamptz,
  add column if not exists email_verified_at timestamptz;

create table if not exists public.trc_comm_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('competition_raffle', 'live_alerts', 'sponsor_marketing')),
  channel text not null check (channel in ('in_app', 'push', 'whatsapp', 'sms', 'email')),
  opted_in boolean not null default false,
  consent_version text,
  consent_text text,
  source text,
  opted_in_at timestamptz,
  opted_out_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, category, channel)
);

create table if not exists public.trc_comm_consent_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null,
  channel text not null,
  opted_in boolean not null,
  consent_version text,
  source text,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_comm_phone_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  phone_e164 text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.trc_comm_preferences enable row level security;
alter table public.trc_comm_consent_events enable row level security;
alter table public.trc_comm_phone_challenges enable row level security;

grant select, insert, update on public.trc_comm_preferences to authenticated;
grant select on public.trc_comm_consent_events to authenticated;
grant select on public.trc_comm_phone_challenges to authenticated;

drop policy if exists trc_comm_preferences_own on public.trc_comm_preferences;
create policy trc_comm_preferences_own
  on public.trc_comm_preferences
  for all
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()))
  with check ((select auth.uid()) = user_id or (select private.is_admin()));

drop policy if exists trc_comm_consent_events_select_own on public.trc_comm_consent_events;
create policy trc_comm_consent_events_select_own
  on public.trc_comm_consent_events
  for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

drop policy if exists trc_comm_phone_challenges_select_own on public.trc_comm_phone_challenges;
create policy trc_comm_phone_challenges_select_own
  on public.trc_comm_phone_challenges
  for select
  to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

create or replace function public.trc_comm_normalize_phone(p_raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(coalesce(p_raw, ''), '[^0-9+]', '', 'g');
begin
  if d = '' then
    return null;
  end if;
  if d ~ '^\+234[0-9]{10}$' then
    return d;
  end if;
  if d ~ '^234[0-9]{10}$' then
    return '+' || d;
  end if;
  if d ~ '^0[0-9]{10}$' then
    return '+234' || substr(d, 2);
  end if;
  if d ~ '^\+[1-9][0-9]{7,14}$' then
    return d;
  end if;
  return null;
end;
$$;

revoke all on function public.trc_comm_normalize_phone(text) from public, anon;
grant execute on function public.trc_comm_normalize_phone(text) to authenticated, service_role;

create or replace function public.save_audience_preferences(
  p_gender text default null,
  p_age_range text default null,
  p_email text default null,
  p_whatsapp_phone text default null,
  p_opt_in_email boolean default false,
  p_opt_in_whatsapp boolean default false,
  p_dismissed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_already_rewarded boolean := false;
  v_grant_bonus boolean := false;
  v_phone text;
  v_existing_email boolean;
  v_existing_whatsapp boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select reward_claimed, opt_in_email, opt_in_whatsapp
    into v_already_rewarded, v_existing_email, v_existing_whatsapp
  from public.member_audience_crm
  where user_id = v_uid;

  v_phone := public.trc_comm_normalize_phone(p_whatsapp_phone);

  if not coalesce(v_already_rewarded, false)
     and (coalesce(p_email, '') <> '' or v_phone is not null)
     and coalesce(p_age_range, '') <> '' then
    v_grant_bonus := true;
  end if;

  insert into public.member_audience_crm (
    user_id, gender, age_range, email, whatsapp_phone, phone_e164,
    opt_in_email, opt_in_whatsapp, reward_claimed, dismissed_prompt, updated_at
  )
  values (
    v_uid,
    case when p_gender in ('male', 'female', 'prefer_not_to_say') then p_gender else null end,
    case when p_age_range in ('18-24', '25-34', '35-44', '45-54', '55+') then p_age_range else null end,
    nullif(trim(coalesce(p_email, '')), ''),
    nullif(trim(coalesce(p_whatsapp_phone, '')), ''),
    v_phone,
    coalesce(p_opt_in_email, false),
    coalesce(p_opt_in_whatsapp, false),
    coalesce(v_already_rewarded, false) or v_grant_bonus,
    coalesce(p_dismissed, false),
    now()
  )
  on conflict (user_id) do update
    set gender = coalesce(excluded.gender, public.member_audience_crm.gender),
        age_range = coalesce(excluded.age_range, public.member_audience_crm.age_range),
        email = coalesce(excluded.email, public.member_audience_crm.email),
        whatsapp_phone = coalesce(excluded.whatsapp_phone, public.member_audience_crm.whatsapp_phone),
        phone_e164 = coalesce(excluded.phone_e164, public.member_audience_crm.phone_e164),
        phone_verified_at = case
          when excluded.phone_e164 is distinct from public.member_audience_crm.phone_e164 then null
          else public.member_audience_crm.phone_verified_at
        end,
        opt_in_email = case
          when p_opt_in_email is null then public.member_audience_crm.opt_in_email
          else excluded.opt_in_email
        end,
        opt_in_whatsapp = case
          when p_opt_in_whatsapp is null then public.member_audience_crm.opt_in_whatsapp
          else excluded.opt_in_whatsapp
        end,
        reward_claimed = public.member_audience_crm.reward_claimed or v_grant_bonus,
        dismissed_prompt = excluded.dismissed_prompt,
        updated_at = now();

  if v_grant_bonus then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 50,
        raffle_tickets = raffle_tickets + 1
    where id = v_uid;
  end if;

  return jsonb_build_object('saved', true, 'bonus_awarded', v_grant_bonus, 'phone_e164', v_phone);
end;
$$;

revoke all on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) from public, anon;
grant execute on function public.save_audience_preferences(text, text, text, text, boolean, boolean, boolean) to authenticated;

create or replace function public.trc_comm_set_preference(
  p_category text,
  p_channel text,
  p_opted_in boolean,
  p_source text default 'in_app'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_version text := 'trc-comm-2026-12-07';
  v_text text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_category not in ('competition_raffle', 'live_alerts', 'sponsor_marketing') then
    raise exception 'invalid category';
  end if;
  if p_channel not in ('in_app', 'push', 'whatsapp', 'sms', 'email') then
    raise exception 'invalid channel';
  end if;

  v_text := case p_category
    when 'competition_raffle' then 'Competition and raffle updates'
    when 'live_alerts' then 'Followed hosts and affiliate LIVE alerts'
    else 'Sponsor offers and advertisements'
  end;

  insert into public.trc_comm_preferences (
    user_id, category, channel, opted_in, consent_version, consent_text, source,
    opted_in_at, opted_out_at, updated_at
  ) values (
    v_uid, p_category, p_channel, p_opted_in, v_version, v_text, coalesce(p_source, 'in_app'),
    case when p_opted_in then now() else null end,
    case when p_opted_in then null else now() end,
    now()
  )
  on conflict (user_id, category, channel) do update
    set opted_in = excluded.opted_in,
        consent_version = excluded.consent_version,
        consent_text = excluded.consent_text,
        source = excluded.source,
        opted_in_at = case when excluded.opted_in then now() else public.trc_comm_preferences.opted_in_at end,
        opted_out_at = case when excluded.opted_in then null else now() end,
        updated_at = now();

  insert into public.trc_comm_consent_events (user_id, category, channel, opted_in, consent_version, source)
  values (v_uid, p_category, p_channel, p_opted_in, v_version, coalesce(p_source, 'in_app'));

  return jsonb_build_object('saved', true, 'category', p_category, 'channel', p_channel, 'opted_in', p_opted_in);
end;
$$;

revoke all on function public.trc_comm_set_preference(text, text, boolean, text) from public, anon;
grant execute on function public.trc_comm_set_preference(text, text, boolean, text) to authenticated;

create or replace function public.trc_comm_request_phone_otp(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text;
  v_code text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  v_phone := public.trc_comm_normalize_phone(p_phone);
  if v_phone is null then
    raise exception 'invalid phone number';
  end if;
  v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  insert into public.trc_comm_phone_challenges (user_id, phone_e164, code_hash, expires_at)
  values (
    v_uid,
    v_phone,
    encode(extensions.digest(v_code, 'sha256'), 'hex'),
    now() + interval '10 minutes'
  );
  update public.member_audience_crm
  set whatsapp_phone = v_phone,
      phone_e164 = v_phone,
      phone_verified_at = null,
      updated_at = now()
  where user_id = v_uid;
  return jsonb_build_object(
    'stored', true,
    'phone_e164', v_phone,
    'delivery', 'not_configured',
    'verified', false
  );
end;
$$;

revoke all on function public.trc_comm_request_phone_otp(text) from public, anon;
grant execute on function public.trc_comm_request_phone_otp(text) to authenticated;

create or replace function public.trc_comm_confirm_phone_otp(p_phone text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text;
  v_hash text;
  v_row public.trc_comm_phone_challenges%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  v_phone := public.trc_comm_normalize_phone(p_phone);
  if v_phone is null or p_code is null or length(trim(p_code)) <> 6 then
    raise exception 'invalid phone verification';
  end if;
  v_hash := encode(extensions.digest(trim(p_code), 'sha256'), 'hex');
  select * into v_row
  from public.trc_comm_phone_challenges
  where user_id = v_uid
    and phone_e164 = v_phone
    and consumed_at is null
    and expires_at > now()
    and code_hash = v_hash
  order by created_at desc
  limit 1;
  if not found then
    raise exception 'invalid or expired code';
  end if;
  update public.trc_comm_phone_challenges set consumed_at = now() where id = v_row.id;
  update public.member_audience_crm
  set phone_e164 = v_phone,
      phone_verified_at = now(),
      updated_at = now()
  where user_id = v_uid;
  return jsonb_build_object('verified', true, 'phone_e164', v_phone);
end;
$$;

revoke all on function public.trc_comm_confirm_phone_otp(text, text) from public, anon;
grant execute on function public.trc_comm_confirm_phone_otp(text, text) to authenticated;
