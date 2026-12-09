-- Central outbound queue. A row is not a sent message until status is sent or later.

create table if not exists public.trc_comm_settings (
  id text primary key default 'trc',
  quiet_start time not null default '22:00',
  quiet_end time not null default '07:00',
  daily_budget_minor integer not null default 0,
  max_per_user_per_day integer not null default 3,
  test_mode boolean not null default true
);

insert into public.trc_comm_settings (id) values ('trc') on conflict (id) do nothing;

create table if not exists public.trc_comm_messages (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  category text not null,
  channel text not null,
  template_key text not null,
  template_variables jsonb not null default '{}'::jsonb,
  destination text,
  link_url text,
  scheduled_at timestamptz not null default now(),
  status text not null default 'pending' check (
    status in ('pending', 'processing', 'sent', 'delivered', 'read', 'failed', 'suppressed')
  ),
  idempotency_key text not null unique,
  consent_version text,
  provider_message_id text,
  provider_status text,
  attempt_count integer not null default 0,
  last_error text,
  cost_minor integer,
  permanent_failure boolean not null default false,
  next_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  queued_at timestamptz,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz
);

create index if not exists trc_comm_messages_status_idx
  on public.trc_comm_messages (status, next_attempt_at, scheduled_at);

alter table public.trc_comm_messages enable row level security;
alter table public.trc_comm_settings enable row level security;

grant select on public.trc_comm_messages to authenticated;
grant select on public.trc_comm_settings to authenticated;

drop policy if exists trc_comm_messages_select on public.trc_comm_messages;
create policy trc_comm_messages_select
  on public.trc_comm_messages
  for select
  to authenticated
  using ((select auth.uid()) = recipient_user_id or (select private.is_admin()));

drop policy if exists trc_comm_settings_admin on public.trc_comm_settings;
create policy trc_comm_settings_admin
  on public.trc_comm_settings
  for select
  to authenticated
  using ((select private.is_admin()));

create or replace function public.trc_comm_enqueue(
  p_recipient uuid,
  p_event_type text,
  p_category text,
  p_channel text,
  p_template_key text,
  p_variables jsonb default '{}'::jsonb,
  p_link_url text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text;
  v_existing public.trc_comm_messages%rowtype;
  v_pref public.trc_comm_preferences%rowtype;
  v_crm public.member_audience_crm%rowtype;
  v_dest text;
  v_id uuid;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not coalesce((select private.is_staff()), false)
     and not coalesce((select private.is_admin()), false) then
    raise exception 'not authorised';
  end if;

  v_key := coalesce(nullif(p_idempotency_key, ''), p_event_type || ':' || p_channel || ':' || p_recipient::text);
  select * into v_existing from public.trc_comm_messages where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'idempotent', true, 'id', v_existing.id, 'status', v_existing.status);
  end if;

  select * into v_pref
  from public.trc_comm_preferences
  where user_id = p_recipient
    and category = p_category
    and channel = p_channel
    and opted_in = true;

  if not found then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, last_error, permanent_failure, failed_at
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      p_link_url, 'suppressed', v_key, 'no consent for this category and channel', true, now()
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed');
  end if;

  select * into v_crm from public.member_audience_crm where user_id = p_recipient;
  if p_channel = 'email' then
    v_dest := nullif(v_crm.email, '');
  elsif p_channel in ('whatsapp', 'sms') then
    if v_crm.phone_verified_at is null then
      v_dest := null;
    else
      v_dest := v_crm.phone_e164;
    end if;
  else
    v_dest := p_recipient::text;
  end if;

  if p_channel in ('email', 'whatsapp', 'sms') and v_dest is null then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, consent_version, last_error, permanent_failure, failed_at
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      p_link_url, 'suppressed', v_key, v_pref.consent_version, 'missing or unverified contact', true, now()
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed');
  end if;

  insert into public.trc_comm_messages (
    recipient_user_id, event_type, category, channel, template_key, template_variables,
    destination, link_url, status, idempotency_key, consent_version, queued_at
  ) values (
    p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
    v_dest, p_link_url, 'pending', v_key, v_pref.consent_version, now()
  ) returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'pending', 'idempotent', false);
end;
$$;

revoke all on function public.trc_comm_enqueue(uuid, text, text, text, text, jsonb, text, text) from public, anon;
grant execute on function public.trc_comm_enqueue(uuid, text, text, text, text, jsonb, text, text) to authenticated, service_role;

create or replace function public.trc_comm_mark_result(
  p_id uuid,
  p_status text,
  p_provider_message_id text default null,
  p_error text default null,
  p_permanent boolean default false,
  p_cost_minor integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next timestamptz;
  v_attempts integer;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not coalesce((select private.is_staff()), false)
     and not coalesce((select private.is_admin()), false) then
    raise exception 'not authorised';
  end if;
  if p_status not in ('sent', 'delivered', 'read', 'failed', 'suppressed', 'pending') then
    raise exception 'invalid status';
  end if;

  select attempt_count into v_attempts from public.trc_comm_messages where id = p_id;
  if p_status = 'failed' and not p_permanent and coalesce(v_attempts, 0) < 4 then
    v_next := now() + (interval '1 minute' * power(2, coalesce(v_attempts, 0)));
    update public.trc_comm_messages
    set status = 'pending',
        attempt_count = attempt_count + 1,
        last_error = left(coalesce(p_error, ''), 500),
        next_attempt_at = v_next,
        failed_at = now(),
        permanent_failure = false
    where id = p_id;
  else
    update public.trc_comm_messages
    set status = case when p_status = 'failed' and not p_permanent and coalesce(v_attempts, 0) >= 4 then 'failed' else p_status end,
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        last_error = left(coalesce(p_error, last_error), 500),
        permanent_failure = p_permanent or (p_status = 'failed' and coalesce(v_attempts, 0) >= 4),
        cost_minor = coalesce(p_cost_minor, cost_minor),
        attempt_count = case when p_status = 'failed' then attempt_count + 1 else attempt_count end,
        sent_at = case when p_status = 'sent' then now() else sent_at end,
        delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
        read_at = case when p_status = 'read' then now() else read_at end,
        failed_at = case when p_status in ('failed', 'suppressed') then now() else failed_at end
    where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'id', p_id);
end;
$$;

revoke all on function public.trc_comm_mark_result(uuid, text, text, text, boolean, integer) from public, anon;
grant execute on function public.trc_comm_mark_result(uuid, text, text, text, boolean, integer) to authenticated, service_role;
