-- Automatic fan-out from the tables that already change competition and raffle state.
-- A communications failure must not roll back the business write.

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
  v_key text;
  v_existing public.trc_comm_messages%rowtype;
  v_pref public.trc_comm_preferences%rowtype;
  v_crm public.member_audience_crm%rowtype;
  v_dest text;
  v_id uuid;
begin
  if pg_trigger_depth() = 0
     and (select auth.role()) is distinct from 'service_role'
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
  where user_id = p_recipient and category = p_category and channel = p_channel and opted_in = true;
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
    v_dest := case when v_crm.phone_verified_at is null then null else v_crm.phone_e164 end;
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

create or replace function public.trc_comm_fanout(
  p_event_type text,
  p_context_id uuid,
  p_title text,
  p_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_template text;
  v_count integer := 0;
  rec record;
  v_host uuid;
begin
  if pg_trigger_depth() = 0
     and (select auth.role()) is distinct from 'service_role'
     and not coalesce((select private.is_staff()), false)
     and not coalesce((select private.is_admin()), false) then
    raise exception 'not authorised';
  end if;

  v_category := case
    when p_event_type in ('host_live', 'affiliate_live', 'session_reminder') then 'live_alerts'
    when p_event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_marketing'
    else 'competition_raffle'
  end;
  v_template := case p_event_type
    when 'voting_open' then 'trc_voting_open'
    when 'voting_closing' then 'trc_voting_closing'
    when 'results_published' then 'trc_round_results'
    when 'raffle_personal' then 'trc_raffle_result'
    when 'raffle_open' then 'trc_voting_open'
    when 'raffle_closing' then 'trc_voting_closing'
    when 'host_live' then 'trc_host_live'
    when 'affiliate_live' then 'trc_affiliate_live'
    when 'session_reminder' then 'trc_session_reminder'
    when 'sponsor_campaign_active' then 'trc_sponsor_offer'
    else 'trc_voting_open'
  end;

  if p_event_type = 'competition_published' then
    select host_page_id into v_host from public.box_events where id = p_context_id;
  end if;

  for rec in
    select distinct pref.user_id, pref.channel
    from public.trc_comm_preferences pref
    where pref.category = v_category
      and pref.opted_in = true
      and (
        (p_event_type = 'competition_published' and v_host is not null and exists (
          select 1 from public.trc_page_follows f
          where f.follower_user_id = pref.user_id and f.target_id = v_host
        ))
        or (p_event_type in ('host_live', 'affiliate_live', 'session_reminder') and exists (
          select 1 from public.trc_page_follows f
          where f.follower_user_id = pref.user_id and f.target_id = p_context_id
        ))
        or (p_event_type in ('voting_open', 'voting_closing', 'voting_closed', 'results_published') and exists (
          select 1 from public.box_applications a
          where a.user_id = pref.user_id and a.event_id = p_context_id
        ))
        or (p_event_type in ('raffle_open', 'raffle_closing', 'raffle_personal') and exists (
          select 1 from public.trc_raffle_tickets t
          where t.user_id = pref.user_id and t.draw_id = p_context_id
        ))
        or (p_event_type in ('sponsor_campaign_active', 'sponsor_offer'))
      )
  loop
    perform public.trc_comm_enqueue(
      rec.user_id, p_event_type, v_category, rec.channel, v_template,
      jsonb_build_object('title', p_title, 'url', p_url),
      p_url,
      p_event_type || ':' || p_context_id::text || ':' || rec.channel || ':' || rec.user_id::text
    );
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'considered', v_count, 'event_type', p_event_type);
end;
$$;

create or replace function private.trc_comm_fanout_from_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'box_events' and tg_op = 'INSERT' then
    perform public.trc_comm_fanout('competition_published', new.id, coalesce(new.title, 'New competition'), '/battles');
  elsif tg_table_name = 'box_events' and tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'voting' then
      perform public.trc_comm_fanout('voting_open', new.id, coalesce(new.title, 'Voting is open'), '/battles');
    elsif new.status = 'completed' then
      perform public.trc_comm_fanout('results_published', new.id, coalesce(new.title, 'Results are published'), '/battles');
    end if;
  elsif tg_table_name = 'trc_raffle_draws' and tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'open' then
      perform public.trc_comm_fanout('raffle_open', new.id, 'Raffle is open', '/raffle');
    elsif new.status = 'closed' then
      perform public.trc_comm_fanout('raffle_closing', new.id, 'Raffle is closed', '/raffle');
    elsif new.status = 'settled' then
      perform public.trc_comm_fanout('raffle_personal', new.id, 'Your raffle result is ready', '/raffle');
    end if;
  end if;
  return new;
exception when others then
  raise warning 'trc communications fanout skipped: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists trc_comm_box_events_fanout on public.box_events;
create trigger trc_comm_box_events_fanout
  after insert or update of status on public.box_events
  for each row
  execute function private.trc_comm_fanout_from_row();

drop trigger if exists trc_comm_raffle_draws_fanout on public.trc_raffle_draws;
create trigger trc_comm_raffle_draws_fanout
  after update of status on public.trc_raffle_draws
  for each row
  execute function private.trc_comm_fanout_from_row();
