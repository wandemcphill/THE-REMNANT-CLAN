-- Concurrency-safe outbox claiming, quiet hours, budget, frequency, and test isolation.
-- A row is not delivered because it was inserted. The worker must claim it first.

alter table public.trc_comm_settings
  add column if not exists quiet_timezone text not null default 'Africa/Lagos',
  add column if not exists test_allowlist uuid[] not null default '{}',
  add column if not exists worker_url text,
  add column if not exists reminder_lead interval not null default interval '1 hour',
  add column if not exists allowed_link_hosts text[] not null default array['theremnantclan.com', 'www.theremnantclan.com'];

alter table public.trc_comm_messages
  add column if not exists is_test boolean not null default false,
  add column if not exists locked_until timestamptz,
  add column if not exists locked_by text,
  add column if not exists provider_accepted_at timestamptz,
  add column if not exists context_id uuid;

create table if not exists public.trc_comm_spend_daily (
  spend_day date primary key,
  spent_minor integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.trc_comm_user_daily (
  user_id uuid not null references public.profiles(id) on delete cascade,
  spend_day date not null,
  sent_count integer not null default 0,
  primary key (user_id, spend_day)
);

create table if not exists public.trc_comm_rate_card (
  channel text not null,
  category text not null,
  cost_minor integer not null check (cost_minor >= 0),
  primary key (channel, category)
);

alter table public.trc_comm_spend_daily enable row level security;
alter table public.trc_comm_user_daily enable row level security;
alter table public.trc_comm_rate_card enable row level security;
revoke all on public.trc_comm_spend_daily from public, anon, authenticated;
revoke all on public.trc_comm_user_daily from public, anon, authenticated;
revoke all on public.trc_comm_rate_card from public, anon, authenticated;

create or replace function private.trc_comm_worker_authorised()
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_super boolean;
begin
  if (select auth.role()) = 'service_role' then
    return true;
  end if;
  if coalesce((select private.is_staff()), false) or coalesce((select private.is_admin()), false) then
    return true;
  end if;
  if exists (
    select 1 from public.profiles
    where id = (select auth.uid())
      and role in ('mumcy_imisi', 'chief_moderator')
  ) then
    return true;
  end if;
  if (select auth.uid()) is null then
    select rolsuper into v_super from pg_roles where rolname = session_user;
    return coalesce(v_super, false);
  end if;
  return false;
end;
$$;

create or replace function private.trc_comm_local_day()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone coalesce(
    (select quiet_timezone from public.trc_comm_settings where id = 'trc'),
    'Africa/Lagos'
  ))::date;
$$;

create or replace function private.trc_comm_release_reservation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
  v_day date := private.trc_comm_local_day();
begin
  select * into v_row from public.trc_comm_messages where id = p_id;
  if not found or v_row.is_test then
    return;
  end if;
  update public.trc_comm_user_daily
  set sent_count = greatest(sent_count - 1, 0)
  where user_id = v_row.recipient_user_id
    and spend_day = v_day;
  if v_row.cost_minor is not null and v_row.channel in ('sms', 'whatsapp', 'email') then
    update public.trc_comm_spend_daily
    set spent_minor = greatest(spent_minor - v_row.cost_minor, 0),
        updated_at = now()
    where spend_day = v_day;
  end if;
end;
$$;

create or replace function public.trc_comm_enqueue(
  p_recipient uuid,
  p_event_type text,
  p_category text,
  p_channel text,
  p_template_key text,
  p_variables jsonb default '{}'::jsonb,
  p_link_url text default null,
  p_idempotency_key text default null,
  p_context_id uuid default null,
  p_scheduled_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_existing public.trc_comm_messages%rowtype;
  v_pref public.trc_comm_preferences%rowtype;
  v_crm public.member_audience_crm%rowtype;
  v_dest text;
  v_id uuid;
  v_url text;
  v_host text;
  v_settings public.trc_comm_settings%rowtype;
  v_is_test boolean := coalesce(current_setting('trc.comm_is_test', true), '') = '1';
  v_when timestamptz := coalesce(
    p_scheduled_at,
    nullif(current_setting('trc.comm_scheduled_at', true), '')::timestamptz,
    now()
  );
begin
  if pg_trigger_depth() = 0 and not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'partner'
  ) then
    raise exception 'sponsors cannot create broadcasts';
  end if;

  select * into v_settings from public.trc_comm_settings where id = 'trc';
  v_url := nullif(trim(coalesce(p_link_url, '')), '');
  if v_url is not null then
    if v_url ~* '^(javascript|data|vbscript):' or v_url ~ '^//' or v_url ~* '^https?://.+\s' then
      raise exception 'unsafe link';
    end if;
    if left(v_url, 1) = '/' then
      if v_url ~ '^//|\\|%' then
        raise exception 'unsafe link';
      end if;
    else
      if v_url !~* '^https://' then
        raise exception 'unsafe link';
      end if;
      v_host := lower(split_part(split_part(substring(v_url from '^https://([^/]+)'), ':', 1), ':', 1));
      if v_host is null or not (v_host = any(coalesce(v_settings.allowed_link_hosts, array[]::text[]))) then
        raise exception 'unsafe link';
      end if;
    end if;
  end if;

  v_key := coalesce(
    nullif(p_idempotency_key, ''),
    p_event_type || ':' || coalesce(p_context_id::text, '') || ':' || p_channel || ':' || p_recipient::text
  );
  select * into v_existing from public.trc_comm_messages where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'idempotent', true, 'id', v_existing.id, 'status', v_existing.status);
  end if;

  if coalesce(v_settings.test_mode, true) and not v_is_test then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, last_error, permanent_failure, failed_at, is_test, context_id
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      v_url, 'suppressed', v_key, 'test mode blocked real delivery', true, now(), false, p_context_id
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed', 'blocked', true);
  end if;

  if v_is_test and not (p_recipient = any(coalesce(v_settings.test_allowlist, array[]::uuid[]))) then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, last_error, permanent_failure, failed_at, is_test, context_id
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      v_url, 'suppressed', v_key, 'test recipient is not allowlisted', true, now(), true, p_context_id
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed');
  end if;

  select * into v_pref
  from public.trc_comm_preferences
  where user_id = p_recipient and category = p_category and channel = p_channel and opted_in = true;
  if not found then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, last_error, permanent_failure, failed_at, is_test, context_id
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      v_url, 'suppressed', v_key, 'no consent for this category and channel', true, now(), v_is_test, p_context_id
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed');
  end if;

  select * into v_crm from public.member_audience_crm where user_id = p_recipient;
  if p_channel = 'email' then
    v_dest := nullif(v_crm.email, '');
  elsif p_channel in ('whatsapp', 'sms') then
    v_dest := case when v_crm.phone_verified_at is null then null else v_crm.phone_e164 end;
  else
    v_dest := p_recipient::text;
  end if;

  if p_channel in ('email', 'whatsapp', 'sms') and v_dest is null then
    insert into public.trc_comm_messages (
      recipient_user_id, event_type, category, channel, template_key, template_variables,
      link_url, status, idempotency_key, consent_version, last_error, permanent_failure, failed_at, is_test, context_id
    ) values (
      p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
      v_url, 'suppressed', v_key, v_pref.consent_version, 'missing or unverified contact', true, now(), v_is_test, p_context_id
    ) returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'status', 'suppressed');
  end if;

  insert into public.trc_comm_messages (
    recipient_user_id, event_type, category, channel, template_key, template_variables,
    destination, link_url, status, idempotency_key, consent_version, queued_at, is_test, context_id, scheduled_at
  ) values (
    p_recipient, p_event_type, p_category, p_channel, p_template_key, coalesce(p_variables, '{}'::jsonb),
    v_dest, v_url, 'pending', v_key, v_pref.consent_version, now(), v_is_test, p_context_id, v_when
  ) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'status', 'pending', 'idempotent', false);
end;
$$;

drop function if exists public.trc_comm_enqueue(uuid, text, text, text, text, jsonb, text, text);
revoke all on function public.trc_comm_enqueue(uuid, text, text, text, text, jsonb, text, text, uuid, timestamptz) from public, anon;
grant execute on function public.trc_comm_enqueue(uuid, text, text, text, text, jsonb, text, text, uuid, timestamptz) to service_role;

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
  v_row public.trc_comm_messages%rowtype;
  v_day date := private.trc_comm_local_day();
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  if p_status not in ('sent', 'delivered', 'read', 'failed', 'suppressed', 'pending') then
    raise exception 'invalid status';
  end if;

  select * into v_row from public.trc_comm_messages where id = p_id for update;
  if not found then
    raise exception 'message not found';
  end if;
  if v_row.status in ('delivered', 'read') and p_status = 'sent' then
    return jsonb_build_object('ok', true, 'id', p_id, 'ignored', true);
  end if;
  if p_status in ('delivered', 'read') and v_row.status not in ('sent', 'delivered', 'read') then
    return jsonb_build_object('ok', false, 'reason', 'not_accepted');
  end if;

  if p_status = 'failed' and not p_permanent and v_row.attempt_count < 4 and not v_row.permanent_failure then
    if v_row.status = 'processing' then
      perform private.trc_comm_release_reservation(p_id);
    end if;
    update public.trc_comm_messages
    set status = 'pending',
        attempt_count = attempt_count + 1,
        last_error = left(coalesce(p_error, ''), 500),
        next_attempt_at = now() + (interval '1 minute' * power(2, attempt_count)),
        failed_at = now(),
        permanent_failure = false,
        provider_status = 'failed',
        locked_until = null,
        locked_by = null,
        cost_minor = null
    where id = p_id;
  elsif p_status in ('failed', 'suppressed') then
    if v_row.status = 'processing' then
      perform private.trc_comm_release_reservation(p_id);
    end if;
    update public.trc_comm_messages
    set status = p_status,
        last_error = left(coalesce(p_error, last_error), 500),
        permanent_failure = true,
        provider_status = p_status,
        attempt_count = case when p_status = 'failed' then attempt_count + 1 else attempt_count end,
        failed_at = now(),
        locked_until = null,
        locked_by = null,
        cost_minor = null
    where id = p_id;
  elsif p_status = 'sent' then
    if p_cost_minor is not null and p_cost_minor is distinct from v_row.cost_minor and not v_row.is_test then
      update public.trc_comm_spend_daily
      set spent_minor = greatest(spent_minor + (p_cost_minor - coalesce(v_row.cost_minor, 0)), 0),
          updated_at = now()
      where spend_day = v_day;
    end if;
    update public.trc_comm_messages
    set status = 'sent',
        provider_status = 'accepted',
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        provider_accepted_at = coalesce(provider_accepted_at, now()),
        sent_at = coalesce(sent_at, now()),
        cost_minor = coalesce(p_cost_minor, cost_minor),
        last_error = null,
        locked_until = null,
        locked_by = null
    where id = p_id;
  elsif p_status = 'delivered' then
    update public.trc_comm_messages
    set status = 'delivered',
        provider_status = 'delivered',
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        delivered_at = coalesce(delivered_at, now()),
        locked_until = null,
        locked_by = null
    where id = p_id;
  elsif p_status = 'read' then
    update public.trc_comm_messages
    set status = 'read',
        provider_status = 'read',
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        read_at = coalesce(read_at, now()),
        locked_until = null,
        locked_by = null
    where id = p_id;
  end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status);
end;
$$;

revoke all on function public.trc_comm_mark_result(uuid, text, text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.trc_comm_mark_result(uuid, text, text, text, boolean, integer) to service_role;

create or replace function public.trc_comm_claim_due(
  p_limit integer default 25,
  p_worker text default 'worker'
)
returns table (message_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_settings public.trc_comm_settings%rowtype;
  v_tz text;
  v_local timestamp;
  v_minutes integer;
  v_start integer;
  v_end integer;
  v_quiet boolean := false;
  v_next timestamptz;
  rec public.trc_comm_messages%rowtype;
  v_pref boolean;
  v_cost integer;
  v_day date;
  v_spent integer;
  v_count integer;
  v_reclaim boolean;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;

  select * into v_settings from public.trc_comm_settings where id = 'trc';
  v_tz := coalesce(nullif(v_settings.quiet_timezone, ''), 'Africa/Lagos');
  v_local := now() at time zone v_tz;
  v_minutes := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  v_start := extract(hour from v_settings.quiet_start)::int * 60 + extract(minute from v_settings.quiet_start)::int;
  v_end := extract(hour from v_settings.quiet_end)::int * 60 + extract(minute from v_settings.quiet_end)::int;
  if v_start <> v_end then
    if v_start < v_end then
      v_quiet := v_minutes >= v_start and v_minutes < v_end;
    else
      v_quiet := v_minutes >= v_start or v_minutes < v_end;
    end if;
  end if;
  if v_quiet then
    v_next := (date_trunc('day', v_local) + v_settings.quiet_end) at time zone v_tz;
    if v_next <= now() then
      v_next := ((date_trunc('day', v_local) + interval '1 day') + v_settings.quiet_end) at time zone v_tz;
    end if;
  end if;

  for rec in
    select m.*
    from public.trc_comm_messages m
    where m.permanent_failure = false
      and (
        (
          m.status = 'pending'
          and m.scheduled_at <= now()
          and (m.next_attempt_at is null or m.next_attempt_at <= now())
        )
        or (m.status = 'processing' and m.locked_until is not null and m.locked_until <= now())
      )
    order by m.scheduled_at, m.created_at
    limit v_limit
    for update skip locked
  loop
    if v_quiet then
      update public.trc_comm_messages
      set next_attempt_at = v_next,
          scheduled_at = greatest(scheduled_at, v_next),
          last_error = 'deferred for quiet hours'
      where id = rec.id;
      continue;
    end if;

    if coalesce(v_settings.test_mode, true) and not rec.is_test then
      update public.trc_comm_messages
      set next_attempt_at = now() + interval '5 minutes',
          last_error = 'test mode blocked real delivery'
      where id = rec.id;
      continue;
    end if;

    select exists (
      select 1 from public.trc_comm_preferences p
      where p.user_id = rec.recipient_user_id
        and p.category = rec.category
        and p.channel = rec.channel
        and p.opted_in = true
    ) into v_pref;
    if not v_pref then
      update public.trc_comm_messages
      set status = 'suppressed',
          permanent_failure = true,
          last_error = 'consent withdrawn',
          failed_at = now(),
          locked_until = null,
          locked_by = null
      where id = rec.id;
      continue;
    end if;

    if rec.is_test and not (rec.recipient_user_id = any(coalesce(v_settings.test_allowlist, array[]::uuid[]))) then
      update public.trc_comm_messages
      set status = 'suppressed',
          permanent_failure = true,
          last_error = 'test recipient is not allowlisted',
          failed_at = now(),
          locked_until = null,
          locked_by = null
      where id = rec.id;
      continue;
    end if;

    v_reclaim := rec.status = 'processing';

    if not rec.is_test and not v_reclaim then
      v_day := (now() at time zone v_tz)::date;
      insert into public.trc_comm_user_daily (user_id, spend_day, sent_count)
      values (rec.recipient_user_id, v_day, 0)
      on conflict (user_id, spend_day) do nothing;
      select sent_count into v_count
      from public.trc_comm_user_daily
      where user_id = rec.recipient_user_id and spend_day = v_day
      for update;
      if v_count >= v_settings.max_per_user_per_day then
        update public.trc_comm_messages
        set next_attempt_at = ((v_day + 1)::timestamp at time zone v_tz),
            last_error = 'frequency limit'
        where id = rec.id;
        continue;
      end if;
    end if;

    if rec.channel in ('sms', 'whatsapp', 'email') and not rec.is_test and not v_reclaim then
      select cost_minor into v_cost
      from public.trc_comm_rate_card
      where channel = rec.channel and category = rec.category;
      if v_cost is null then
        update public.trc_comm_messages
        set status = 'suppressed',
            permanent_failure = true,
            last_error = 'cost_unknown',
            failed_at = now()
        where id = rec.id;
        continue;
      end if;
      v_day := (now() at time zone v_tz)::date;
      insert into public.trc_comm_spend_daily (spend_day, spent_minor)
      values (v_day, 0)
      on conflict (spend_day) do nothing;
      select spent_minor into v_spent
      from public.trc_comm_spend_daily
      where spend_day = v_day
      for update;
      if coalesce(v_settings.daily_budget_minor, 0) < v_spent + v_cost then
        update public.trc_comm_messages
        set next_attempt_at = ((v_day + 1)::timestamp at time zone v_tz),
            last_error = 'daily budget exhausted'
        where id = rec.id;
        continue;
      end if;
      update public.trc_comm_spend_daily
      set spent_minor = spent_minor + v_cost,
          updated_at = now()
      where spend_day = v_day;
      update public.trc_comm_messages set cost_minor = v_cost where id = rec.id;
    end if;

    if not rec.is_test and not v_reclaim then
      update public.trc_comm_user_daily
      set sent_count = sent_count + 1
      where user_id = rec.recipient_user_id
        and spend_day = (now() at time zone v_tz)::date;
    end if;

    update public.trc_comm_messages
    set status = 'processing',
        locked_by = left(coalesce(p_worker, 'worker'), 80),
        locked_until = now() + interval '2 minutes'
    where id = rec.id;

    message_id := rec.id;
    return next;
  end loop;
end;
$$;

revoke all on function public.trc_comm_claim_due(integer, text) from public, anon, authenticated;
grant execute on function public.trc_comm_claim_due(integer, text) to service_role;

create or replace function public.trc_comm_preflight(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
  v_settings public.trc_comm_settings%rowtype;
  v_pref boolean;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  select * into v_row from public.trc_comm_messages where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if v_row.status <> 'processing' then
    return jsonb_build_object('ok', false, 'reason', 'not_processing');
  end if;
  select * into v_settings from public.trc_comm_settings where id = 'trc';
  select exists (
    select 1 from public.trc_comm_preferences p
    where p.user_id = v_row.recipient_user_id
      and p.category = v_row.category
      and p.channel = v_row.channel
      and p.opted_in = true
  ) into v_pref;
  if not v_pref then
    perform private.trc_comm_release_reservation(p_id);
    update public.trc_comm_messages
    set status = 'suppressed', permanent_failure = true, last_error = 'consent withdrawn',
        failed_at = now(), locked_until = null, locked_by = null, cost_minor = null
    where id = p_id;
    return jsonb_build_object('ok', false, 'reason', 'consent withdrawn');
  end if;
  if v_row.channel in ('email', 'sms', 'whatsapp') and coalesce(v_row.destination, '') = '' then
    perform private.trc_comm_release_reservation(p_id);
    update public.trc_comm_messages
    set status = 'suppressed', permanent_failure = true, last_error = 'missing or unverified contact',
        failed_at = now(), locked_until = null, locked_by = null, cost_minor = null
    where id = p_id;
    return jsonb_build_object('ok', false, 'reason', 'missing or unverified contact');
  end if;
  if v_row.is_test and not (v_row.recipient_user_id = any(coalesce(v_settings.test_allowlist, array[]::uuid[]))) then
    perform private.trc_comm_release_reservation(p_id);
    update public.trc_comm_messages
    set status = 'suppressed', permanent_failure = true, last_error = 'test recipient is not allowlisted',
        failed_at = now(), locked_until = null, locked_by = null
    where id = p_id;
    return jsonb_build_object('ok', false, 'reason', 'test recipient is not allowlisted');
  end if;
  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'channel', v_row.channel,
    'category', v_row.category,
    'template_key', v_row.template_key,
    'template_variables', v_row.template_variables,
    'destination', v_row.destination,
    'link_url', v_row.link_url,
    'event_type', v_row.event_type,
    'recipient_user_id', v_row.recipient_user_id,
    'is_test', v_row.is_test,
    'context_id', v_row.context_id
  );
end;
$$;

revoke all on function public.trc_comm_preflight(uuid) from public, anon, authenticated;
grant execute on function public.trc_comm_preflight(uuid) to service_role;

create or replace function public.trc_comm_apply_channel_opt_out(
  p_user_id uuid,
  p_channel text,
  p_source text default 'provider_stop'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_version text := 'trc-comm-2026-12-07';
  v_text text;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'unknown_recipient');
  end if;
  if p_channel not in ('in_app', 'push', 'whatsapp', 'sms', 'email') then
    raise exception 'invalid channel';
  end if;

  foreach v_category in array array['competition_raffle', 'live_alerts', 'sponsor_marketing']
  loop
    v_text := case v_category
      when 'competition_raffle' then 'Competition and raffle updates'
      when 'live_alerts' then 'Followed hosts and affiliate LIVE alerts'
      else 'Sponsor offers and advertisements'
    end;
    insert into public.trc_comm_preferences (
      user_id, category, channel, opted_in, consent_version, consent_text, source,
      opted_out_at, updated_at
    ) values (
      p_user_id, v_category, p_channel, false, v_version, v_text, coalesce(p_source, 'provider_stop'),
      now(), now()
    )
    on conflict (user_id, category, channel) do update
      set opted_in = false,
          consent_version = excluded.consent_version,
          consent_text = excluded.consent_text,
          source = excluded.source,
          opted_out_at = now(),
          updated_at = now();
    insert into public.trc_comm_consent_events (
      user_id, category, channel, opted_in, consent_version, consent_text, source
    ) values (
      p_user_id, v_category, p_channel, false, v_version, v_text, coalesce(p_source, 'provider_stop')
    );
  end loop;

  update public.trc_comm_messages
  set status = 'suppressed',
      permanent_failure = true,
      last_error = 'opted out of this channel',
      failed_at = now(),
      provider_status = 'suppressed',
      locked_until = null,
      locked_by = null
  where recipient_user_id = p_user_id
    and channel = p_channel
    and status in ('pending', 'processing')
    and is_test = false;

  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'channel', p_channel);
end;
$$;

revoke all on function public.trc_comm_apply_channel_opt_out(uuid, text, text) from public, anon, authenticated;
grant execute on function public.trc_comm_apply_channel_opt_out(uuid, text, text) to service_role;

create or replace function public.trc_comm_disable_push(p_endpoint text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  update public.trc_push_subscriptions
  set disabled_at = now()
  where endpoint = p_endpoint
    and disabled_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.trc_comm_disable_push(text) from public, anon, authenticated;
grant execute on function public.trc_comm_disable_push(text) to service_role;
