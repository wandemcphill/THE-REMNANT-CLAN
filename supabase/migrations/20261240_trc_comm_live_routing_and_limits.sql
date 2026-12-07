-- Platform LIVE uses the official platform follow. OTP reservations are locked.
-- Budget release uses the day the reservation was taken.

alter table public.trc_comm_messages
  add column if not exists reserved_on date;

create or replace function private.trc_comm_release_reservation(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
begin
  select * into v_row from public.trc_comm_messages where id = p_id for update;
  if not found or v_row.is_test or v_row.reserved_on is null then
    return;
  end if;
  update public.trc_comm_user_daily
  set sent_count = greatest(sent_count - 1, 0)
  where user_id = v_row.recipient_user_id
    and spend_day = v_row.reserved_on;
  if v_row.cost_minor is not null and v_row.channel in ('sms', 'whatsapp', 'email') then
    update public.trc_comm_spend_daily
    set spent_minor = greatest(spent_minor - v_row.cost_minor, 0),
        updated_at = now()
    where spend_day = v_row.reserved_on;
  end if;
  update public.trc_comm_messages
  set reserved_on = null
  where id = p_id;
end;
$$;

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
  v_day := v_local::date;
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
      set status = 'suppressed', permanent_failure = true, last_error = 'consent withdrawn',
          failed_at = now(), locked_until = null, locked_by = null
      where id = rec.id;
      continue;
    end if;

    if rec.is_test and not (rec.recipient_user_id = any(coalesce(v_settings.test_allowlist, array[]::uuid[]))) then
      update public.trc_comm_messages
      set status = 'suppressed', permanent_failure = true, last_error = 'test recipient is not allowlisted',
          failed_at = now(), locked_until = null, locked_by = null
      where id = rec.id;
      continue;
    end if;

    v_reclaim := rec.status = 'processing';

    if not rec.is_test and not v_reclaim then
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
        set status = 'suppressed', permanent_failure = true, last_error = 'cost_unknown', failed_at = now()
        where id = rec.id;
        continue;
      end if;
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
      set spent_minor = spent_minor + v_cost, updated_at = now()
      where spend_day = v_day;
      update public.trc_comm_messages set cost_minor = v_cost where id = rec.id;
    end if;

    if not rec.is_test and not v_reclaim then
      update public.trc_comm_user_daily
      set sent_count = sent_count + 1
      where user_id = rec.recipient_user_id and spend_day = v_day;
    end if;

    update public.trc_comm_messages
    set status = 'processing',
        locked_by = left(coalesce(p_worker, 'worker'), 80),
        locked_until = now() + interval '2 minutes',
        reserved_on = case
          when not rec.is_test and not v_reclaim then v_day
          else reserved_on
        end
    where id = rec.id;

    message_id := rec.id;
    return next;
  end loop;
end;
$$;

create or replace function public.trc_comm_purge_otp_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.trc_comm_worker_authorised()
     and (select auth.role()) is distinct from 'service_role' then
    raise exception 'not authorised';
  end if;
  delete from public.trc_comm_phone_otp_requests
  where created_at < now() - interval '24 hours';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.trc_comm_purge_otp_requests() from public, anon, authenticated;
grant execute on function public.trc_comm_purge_otp_requests() to service_role;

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

  perform public.trc_comm_purge_otp_requests();
  perform pg_advisory_xact_lock(hashtextextended('otp-user:' || p_user_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('otp-phone:' || v_phone, 0));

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

create or replace function private.trc_comm_template(p_event_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_event_type
    when 'competition_published' then 'trc_competition_published'
    when 'voting_open' then 'trc_voting_open'
    when 'voting_closing' then 'trc_voting_closing'
    when 'voting_closed' then 'trc_voting_closed'
    when 'results_published' then 'trc_round_results'
    when 'next_round' then 'trc_next_round'
    when 'raffle_open' then 'trc_raffle_open'
    when 'raffle_closing' then 'trc_raffle_closing'
    when 'raffle_closed' then 'trc_raffle_closed'
    when 'raffle_winner' then 'trc_raffle_winner'
    when 'raffle_personal' then 'trc_raffle_result'
    when 'host_live' then 'trc_host_live'
    when 'platform_live' then 'trc_host_live'
    when 'affiliate_live' then 'trc_affiliate_live'
    when 'session_reminder' then 'trc_session_reminder'
    when 'sponsor_campaign_active' then 'trc_sponsor_offer'
    when 'sponsor_offer' then 'trc_sponsor_offer'
    else null
  end;
$$;

create or replace function private.trc_comm_category(p_event_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_event_type in ('host_live', 'platform_live', 'affiliate_live', 'session_reminder') then 'live_alerts'
    when p_event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_marketing'
    else 'competition_raffle'
  end;
$$;

create or replace function private.trc_comm_candidates(p_event_type text, p_context_id uuid)
returns table (user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_host uuid;
  v_host_type text;
  v_follow_type text;
  v_prev uuid;
  v_platform uuid;
begin
  if p_event_type = 'competition_published' then
    select host_page_id, host_page_type into v_host, v_host_type
    from public.box_events where id = p_context_id;
    v_follow_type := case v_host_type
      when 'affiliate' then 'affiliate'
      when 'gifter' then 'gifter'
      when 'sponsor' then 'sponsor'
      else 'member'
    end;
    return query
      select f.follower_user_id
      from public.trc_page_follows f
      where f.target_id = v_host and f.target_type = v_follow_type;
  elsif p_event_type = 'platform_live' then
    v_platform := public.trc_official_platform_profile_id();
    if v_platform is null or p_context_id is distinct from v_platform then
      return;
    end if;
    return query
      select f.follower_user_id
      from public.trc_page_follows f
      where f.target_id = v_platform and f.target_type = 'platform';
  elsif p_event_type = 'affiliate_live' or p_event_type = 'session_reminder' then
    return query
      select f.follower_user_id
      from public.trc_page_follows f
      where f.target_id = p_context_id and f.target_type = 'affiliate';
  elsif p_event_type = 'host_live' then
    return query
      select f.follower_user_id
      from public.trc_page_follows f
      where f.target_id = p_context_id and f.target_type in ('member', 'gifter');
  elsif p_event_type = 'next_round' then
    select previous_event_id into v_prev from public.box_events where id = p_context_id;
    return query
      select a.user_id from public.box_applications a where a.event_id = v_prev;
  elsif p_event_type in ('voting_open', 'voting_closing', 'voting_closed', 'results_published') then
    return query
      select a.user_id from public.box_applications a where a.event_id = p_context_id;
  elsif p_event_type in ('raffle_closing', 'raffle_closed', 'raffle_personal', 'raffle_winner') then
    return query
      select distinct t.user_id from public.trc_raffle_tickets t where t.draw_id = p_context_id;
  elsif p_event_type in ('raffle_open', 'sponsor_campaign_active', 'sponsor_offer') then
    return query select p.id from public.profiles p;
  else
    return;
  end if;
end;
$$;

create or replace function public.trc_comm_enqueue_due_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lead interval;
  v_voting integer := 0;
  v_closed integer := 0;
  v_raffle integer := 0;
  v_session integer := 0;
  rec record;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  perform public.trc_comm_purge_otp_requests();
  select coalesce(reminder_lead, interval '1 hour') into v_lead
  from public.trc_comm_settings where id = 'trc';

  for rec in
    select id, title
    from public.box_events
    where status = 'voting'
      and voting_closes_at is not null
      and voting_closes_at > now()
      and voting_closes_at <= now() + v_lead
      and not exists (
        select 1 from public.trc_comm_messages m
        where m.event_type = 'voting_closing' and m.context_id = box_events.id
      )
  loop
    perform public.trc_comm_fanout('voting_closing', rec.id, coalesce(rec.title, 'Voting closes soon'), '/battles');
    v_voting := v_voting + 1;
  end loop;

  for rec in
    select id, title
    from public.box_events
    where status = 'voting'
      and voting_closes_at is not null
      and voting_closes_at <= now()
      and not exists (
        select 1 from public.trc_comm_messages m
        where m.event_type = 'voting_closed' and m.context_id = box_events.id
      )
  loop
    perform public.trc_comm_fanout('voting_closed', rec.id, coalesce(rec.title, 'Voting is closed'), '/battles');
    v_closed := v_closed + 1;
  end loop;

  for rec in
    select id
    from public.trc_raffle_draws
    where status = 'open'
      and sales_close_at is not null
      and sales_close_at > now()
      and sales_close_at <= now() + v_lead
      and not exists (
        select 1 from public.trc_comm_messages m
        where m.event_type = 'raffle_closing' and m.context_id = trc_raffle_draws.id
      )
  loop
    perform public.trc_comm_fanout('raffle_closing', rec.id, 'Raffle sales close soon', '/raffle');
    v_raffle := v_raffle + 1;
  end loop;

  for rec in
    select id, slug, community_name, next_session_at
    from public.affiliate_communities
    where next_session_at is not null
      and next_session_at > now()
      and next_session_at <= now() + v_lead
      and not exists (
        select 1 from public.trc_comm_messages m
        where m.event_type = 'session_reminder'
          and m.context_id = affiliate_communities.id
          and m.idempotency_key like '%:' || floor(extract(epoch from affiliate_communities.next_session_at))::bigint::text || ':%'
      )
  loop
    perform set_config('trc.comm_key_suffix', floor(extract(epoch from rec.next_session_at))::bigint::text, true);
    perform public.trc_comm_fanout(
      'session_reminder',
      rec.id,
      coalesce(rec.community_name, 'Upcoming session'),
      '/affiliates/' || coalesce(rec.slug, rec.id::text)
    );
    v_session := v_session + 1;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'voting_closing', v_voting,
    'voting_closed', v_closed,
    'raffle_closing', v_raffle,
    'session_reminder', v_session
  );
end;
$$;

create or replace function public.trc_comm_commit_in_app(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.trc_comm_messages%rowtype;
  v_kind text;
  v_context text;
  v_title text;
  v_body text;
  v_note uuid;
begin
  if not private.trc_comm_worker_authorised() then
    raise exception 'not authorised';
  end if;
  select * into v_row from public.trc_comm_messages where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if v_row.channel <> 'in_app' then
    return jsonb_build_object('ok', false, 'reason', 'not_in_app');
  end if;
  if v_row.status = 'sent' then
    return jsonb_build_object('ok', true, 'idempotent', true, 'id', p_id);
  end if;
  if v_row.status <> 'processing' then
    return jsonb_build_object('ok', false, 'reason', 'not_processing');
  end if;

  v_kind := case
    when v_row.event_type in ('host_live', 'platform_live', 'affiliate_live', 'session_reminder') then 'live_alert'
    when v_row.event_type like 'raffle_%' then 'raffle_result'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_message'
    else 'competition_status'
  end;
  v_context := case
    when v_row.event_type = 'platform_live' then 'platform'
    when v_row.event_type in ('affiliate_live', 'session_reminder') then 'affiliate'
    when v_row.event_type = 'host_live' then 'host'
    when v_row.event_type like 'raffle_%' then 'raffle_draw'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'campaign'
    else 'box_event'
  end;
  v_title := coalesce(v_row.template_variables->>'title', v_row.event_type);
  v_body := coalesce(v_row.template_variables->>'body', v_row.template_variables->>'outcome');

  v_note := public.trc_notify(
    v_row.recipient_user_id,
    null,
    v_kind,
    v_title,
    v_body,
    v_context,
    v_row.context_id,
    jsonb_build_object(
      'url', coalesce(v_row.link_url, '/notifications'),
      'event_type', v_row.event_type,
      'template_key', v_row.template_key,
      'outcome', v_row.template_variables->>'outcome',
      'rank', v_row.template_variables->>'rank',
      'payout', v_row.template_variables->>'payout'
    ),
    'comm:' || v_row.id::text
  );

  update public.trc_comm_messages
  set status = 'sent',
      provider_status = 'accepted',
      provider_accepted_at = coalesce(provider_accepted_at, now()),
      sent_at = coalesce(sent_at, now()),
      provider_message_id = v_note::text,
      locked_until = null,
      locked_by = null,
      last_error = null
  where id = p_id;

  return jsonb_build_object('ok', true, 'notification_id', v_note, 'id', p_id);
end;
$$;
