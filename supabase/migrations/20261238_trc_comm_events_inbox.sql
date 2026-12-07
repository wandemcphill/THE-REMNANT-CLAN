revoke all on table public.trc_comm_preferences from authenticated, anon, public;
grant select on table public.trc_comm_preferences to authenticated;

-- Event coverage, follower-scoped LIVE alerts, personalised raffle results,
-- in-app inbox commits, and admin operations that do not return contact details.

alter table public.box_events
  add column if not exists voting_closes_at timestamptz,
  add column if not exists previous_event_id uuid;

alter table public.affiliate_communities
  add column if not exists next_session_at timestamptz,
  add column if not exists live_generation bigint not null default 0;

do $$
declare
  v_name text;
begin
  for v_name in
    select con.conname
    from pg_constraint con
    where con.conrelid = 'public.trc_notifications'::regclass
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%competition_status%'
  loop
    execute format('alter table public.trc_notifications drop constraint %I', v_name);
  end loop;
end $$;

alter table public.trc_notifications
  drop constraint if exists trc_notifications_kind_check;

alter table public.trc_notifications
  add constraint trc_notifications_kind_check check (kind in (
    'gift_received',
    'comment',
    'like',
    'vote',
    'follow',
    'entry_featured',
    'campaign_reward',
    'competition_status',
    'live_alert',
    'raffle_result',
    'sponsor_message',
    'communication'
  ));

drop policy if exists trc_comm_messages_select on public.trc_comm_messages;
create policy trc_comm_messages_select
  on public.trc_comm_messages
  for select
  to authenticated
  using ((select auth.uid()) = recipient_user_id);

drop policy if exists trc_push_subscriptions_own on public.trc_push_subscriptions;
drop policy if exists trc_push_subscriptions_select_own on public.trc_push_subscriptions;
drop policy if exists trc_push_subscriptions_insert_own on public.trc_push_subscriptions;
drop policy if exists trc_push_subscriptions_update_own on public.trc_push_subscriptions;
create policy trc_push_subscriptions_select_own
  on public.trc_push_subscriptions
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy trc_push_subscriptions_insert_own
  on public.trc_push_subscriptions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy trc_push_subscriptions_update_own
  on public.trc_push_subscriptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function private.trc_comm_authorised()
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.trc_comm_worker_authorised();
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
    when p_event_type in ('host_live', 'affiliate_live', 'session_reminder') then 'live_alerts'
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

create or replace function public.trc_comm_fanout(
  p_event_type text,
  p_context_id uuid,
  p_title text,
  p_url text,
  p_scheduled_at timestamptz default null,
  p_channels text[] default null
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
  v_pending integer := 0;
  rec record;
  v_suffix text := nullif(current_setting('trc.comm_key_suffix', true), '');
  v_key text;
  v_vars jsonb;
  v_result jsonb;
  v_settings public.trc_comm_settings%rowtype;
begin
  if pg_trigger_depth() = 0 and exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'partner'
  ) then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  if pg_trigger_depth() = 0 and not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;

  v_template := private.trc_comm_template(p_event_type);
  v_category := private.trc_comm_category(p_event_type);
  if v_template is null or v_category is null then
    raise exception 'unknown event type';
  end if;
  if p_event_type in ('raffle_personal', 'raffle_winner') then
    raise exception 'raffle results are generated from settlement records';
  end if;

  select * into v_settings from public.trc_comm_settings where id = 'trc';
  if coalesce(v_settings.test_mode, true) and current_setting('trc.comm_is_test', true) is distinct from '1' then
    return jsonb_build_object('ok', false, 'blocked', true, 'reason', 'test_mode', 'considered', 0, 'pending', 0);
  end if;

  v_vars := jsonb_build_object('title', coalesce(nullif(p_title, ''), p_event_type), 'url', coalesce(p_url, '/notifications'));
  if p_scheduled_at is not null then
    perform set_config('trc.comm_scheduled_at', p_scheduled_at::text, true);
  end if;

  for rec in
    select distinct c.user_id, pref.channel
    from private.trc_comm_candidates(p_event_type, p_context_id) c
    join public.trc_comm_preferences pref
      on pref.user_id = c.user_id
     and pref.category = v_category
     and pref.opted_in = true
    where p_channels is null or pref.channel = any(p_channels)
  loop
    v_key := p_event_type || ':' || p_context_id::text
      || case when v_suffix is null then '' else ':' || v_suffix end
      || ':' || rec.channel || ':' || rec.user_id::text;
    v_result := public.trc_comm_enqueue(
      rec.user_id, p_event_type, v_category, rec.channel, v_template,
      v_vars, p_url, v_key, p_context_id, p_scheduled_at
    );
    v_count := v_count + 1;
    if v_result->>'status' = 'pending' then
      v_pending := v_pending + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'blocked', false,
    'considered', v_count,
    'pending', v_pending,
    'event_type', p_event_type,
    'template_key', v_template
  );
end;
$$;

drop function if exists public.trc_comm_fanout(text, uuid, text, text);
revoke all on function public.trc_comm_fanout(text, uuid, text, text, timestamptz, text[]) from public, anon;
grant execute on function public.trc_comm_fanout(text, uuid, text, text, timestamptz, text[]) to authenticated, service_role;

create or replace function public.trc_comm_dry_run(
  p_event_type text,
  p_context_id uuid,
  p_title text,
  p_url text,
  p_channels text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_template text;
  v_eligible integer := 0;
  v_channels jsonb := '{}'::jsonb;
  v_suppressed jsonb := '{}'::jsonb;
  v_cost integer := 0;
  v_cost_known boolean := true;
  rec record;
  v_reason text;
  v_rate integer;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  v_template := private.trc_comm_template(p_event_type);
  v_category := private.trc_comm_category(p_event_type);
  if v_template is null then
    raise exception 'unknown event type';
  end if;

  for rec in
    select distinct c.user_id, ch.channel,
      pref.opted_in,
      crm.email,
      crm.phone_e164,
      crm.phone_verified_at
    from private.trc_comm_candidates(p_event_type, p_context_id) c
    cross join (
      select unnest(array['in_app', 'push', 'whatsapp', 'sms', 'email']) as channel
    ) ch
    left join public.trc_comm_preferences pref
      on pref.user_id = c.user_id and pref.category = v_category and pref.channel = ch.channel
    left join public.member_audience_crm crm on crm.user_id = c.user_id
    where p_channels is null or ch.channel = any(p_channels)
  loop
    if not coalesce(rec.opted_in, false) then
      v_reason := 'no_consent';
    elsif rec.channel = 'email' and coalesce(rec.email, '') = '' then
      v_reason := 'missing_contact';
    elsif rec.channel in ('sms', 'whatsapp') and (rec.phone_verified_at is null or coalesce(rec.phone_e164, '') = '') then
      v_reason := 'unverified_phone';
    else
      v_reason := null;
    end if;

    if v_reason is null then
      v_eligible := v_eligible + 1;
      v_channels := jsonb_set(
        v_channels,
        array[rec.channel],
        to_jsonb(coalesce((v_channels->>rec.channel)::int, 0) + 1)
      );
      if rec.channel in ('sms', 'whatsapp', 'email') then
        select cost_minor into v_rate
        from public.trc_comm_rate_card
        where channel = rec.channel and category = v_category;
        if v_rate is null then
          v_cost_known := false;
        else
          v_cost := v_cost + v_rate;
        end if;
      end if;
    else
      v_suppressed := jsonb_set(
        v_suppressed,
        array[v_reason],
        to_jsonb(coalesce((v_suppressed->>v_reason)::int, 0) + 1)
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'inserted', false,
    'event_type', p_event_type,
    'template_key', v_template,
    'eligible', v_eligible,
    'channels', v_channels,
    'suppressed', v_suppressed,
    'estimated_cost_minor', case when v_cost_known then v_cost else null end
  );
end;
$$;

revoke all on function public.trc_comm_dry_run(text, uuid, text, text, text[]) from public, anon;
grant execute on function public.trc_comm_dry_run(text, uuid, text, text, text[]) to authenticated, service_role;

create or replace function public.trc_comm_test_deliver(
  p_event_type text,
  p_context_id uuid,
  p_title text,
  p_url text,
  p_channels text[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_comm_settings%rowtype;
  v_template text;
  v_category text;
  v_user uuid;
  v_channel text;
  v_count integer := 0;
  v_key text;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  v_template := private.trc_comm_template(p_event_type);
  v_category := private.trc_comm_category(p_event_type);
  if v_template is null or p_event_type in ('raffle_personal', 'raffle_winner') then
    raise exception 'unknown event type';
  end if;
  select * into v_settings from public.trc_comm_settings where id = 'trc';
  if coalesce(array_length(v_settings.test_allowlist, 1), 0) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'allowlist_empty', 'considered', 0, 'pending', 0);
  end if;

  perform set_config('trc.comm_is_test', '1', true);
  foreach v_user in array v_settings.test_allowlist
  loop
    for v_channel in
      select pref.channel
      from public.trc_comm_preferences pref
      where pref.user_id = v_user
        and pref.category = v_category
        and pref.opted_in = true
        and (p_channels is null or pref.channel = any(p_channels))
    loop
      v_key := 'test:' || p_event_type || ':' || coalesce(p_context_id::text, 'none') || ':' || v_channel || ':' || v_user::text;
      perform public.trc_comm_enqueue(
        v_user, p_event_type, v_category, v_channel, v_template,
        jsonb_build_object('title', coalesce(nullif(p_title, ''), p_event_type), 'url', coalesce(p_url, '/notifications')),
        p_url, v_key, p_context_id, null
      );
      v_count := v_count + 1;
    end loop;
  end loop;

  return jsonb_build_object('ok', true, 'test', true, 'considered', v_count, 'template_key', v_template);
end;
$$;

revoke all on function public.trc_comm_test_deliver(text, uuid, text, text, text[]) from public, anon;
grant execute on function public.trc_comm_test_deliver(text, uuid, text, text, text[]) to authenticated, service_role;

create or replace function private.trc_comm_enqueue_raffle_results(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec record;
  v_win public.trc_raffle_results%rowtype;
  v_template text;
  v_event text;
  v_vars jsonb;
  v_url text;
  v_key text;
  v_channel text;
begin
  for rec in
    select distinct t.user_id
    from public.trc_raffle_tickets t
    where t.draw_id = p_draw_id
  loop
    select * into v_win
    from public.trc_raffle_results r
    where r.draw_id = p_draw_id and r.winner_user_id = rec.user_id;
    if found then
      v_event := 'raffle_winner';
      v_template := 'trc_raffle_winner';
      v_url := '/wallet';
      v_vars := jsonb_build_object(
        'title', 'Raffle result',
        'rank', v_win.rank::text,
        'payout', v_win.payout_amount::text,
        'outcome', 'You won',
        'url', v_url,
        'body', 'Your prize is in your withdrawable balance.'
      );
    else
      v_event := 'raffle_personal';
      v_template := 'trc_raffle_result';
      v_url := '/raffle';
      v_vars := jsonb_build_object(
        'title', 'Raffle result',
        'outcome', 'You were not selected',
        'url', v_url,
        'body', 'Your ticket was not selected in this draw.'
      );
    end if;

    for v_channel in
      select pref.channel
      from public.trc_comm_preferences pref
      where pref.user_id = rec.user_id
        and pref.category = 'competition_raffle'
        and pref.opted_in = true
    loop
      v_key := v_event || ':' || p_draw_id::text || ':' || v_channel || ':' || rec.user_id::text;
      perform public.trc_comm_enqueue(
        rec.user_id, v_event, 'competition_raffle', v_channel, v_template,
        v_vars, v_url, v_key, p_draw_id, null
      );
    end loop;
  end loop;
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
    if new.previous_event_id is not null then
      perform public.trc_comm_fanout('next_round', new.id, coalesce(new.title, 'Next round'), '/battles');
    end if;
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
      perform public.trc_comm_fanout('raffle_closed', new.id, 'Raffle sales are closed', '/raffle');
    elsif new.status = 'settled' then
      perform private.trc_comm_enqueue_raffle_results(new.id);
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

create or replace function private.trc_comm_affiliate_live()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
begin
  if tg_op = 'UPDATE' and new.is_live_now is true and old.is_live_now is distinct from true then
    new.live_generation := coalesce(old.live_generation, 0) + 1;
    v_url := '/affiliates/' || coalesce(new.slug, new.id::text);
    begin
      perform set_config('trc.comm_key_suffix', new.live_generation::text, true);
      perform public.trc_comm_fanout(
        'affiliate_live',
        new.id,
        coalesce(nullif(new.live_title, ''), 'LIVE'),
        v_url
      );
    exception when others then
      raise warning 'trc affiliate live fanout skipped: %', sqlerrm;
    end;
  elsif tg_op = 'UPDATE' and old.is_live_now is true and new.is_live_now is distinct from true then
    update public.trc_comm_messages
    set status = 'suppressed',
        permanent_failure = true,
        last_error = 'affiliate went offline',
        failed_at = now(),
        provider_status = 'suppressed',
        locked_until = null,
        locked_by = null
    where event_type = 'affiliate_live'
      and context_id = old.id
      and status in ('pending', 'processing')
      and idempotency_key like 'affiliate_live:' || old.id::text || ':' || coalesce(old.live_generation, 0)::text || ':%';
  end if;
  return new;
exception when others then
  raise warning 'trc affiliate live transition skipped: %', sqlerrm;
  return new;
end;
$$;

drop trigger if exists trc_comm_affiliate_live on public.affiliate_communities;
create trigger trc_comm_affiliate_live
  before update of is_live_now on public.affiliate_communities
  for each row
  execute function private.trc_comm_affiliate_live();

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

revoke all on function public.trc_comm_enqueue_due_reminders() from public, anon, authenticated;
grant execute on function public.trc_comm_enqueue_due_reminders() to service_role;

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
    when v_row.event_type in ('host_live', 'affiliate_live', 'session_reminder') then 'live_alert'
    when v_row.event_type like 'raffle_%' then 'raffle_result'
    when v_row.event_type in ('sponsor_campaign_active', 'sponsor_offer') then 'sponsor_message'
    else 'competition_status'
  end;
  v_context := case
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

revoke all on function public.trc_comm_commit_in_app(uuid) from public, anon, authenticated;
grant execute on function public.trc_comm_commit_in_app(uuid) to service_role;

create or replace function public.trc_comm_admin_overview(
  p_channel text default null,
  p_event_type text default null,
  p_context_id uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.trc_comm_settings%rowtype;
  v_counts jsonb;
  v_spent integer;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  select * into v_settings from public.trc_comm_settings where id = 'trc';
  select coalesce(jsonb_object_agg(status, total), '{}'::jsonb) into v_counts
  from (
    select status, count(*)::int as total
    from public.trc_comm_messages
    where (p_channel is null or channel = p_channel)
      and (p_event_type is null or event_type = p_event_type)
      and (p_context_id is null or context_id = p_context_id)
      and (p_from is null or created_at >= p_from)
      and (p_to is null or created_at < p_to)
    group by status
  ) s;
  select spent_minor into v_spent
  from public.trc_comm_spend_daily
  where spend_day = private.trc_comm_local_day();

  return jsonb_build_object(
    'counts', coalesce(v_counts, '{}'::jsonb),
    'test_mode', v_settings.test_mode,
    'daily_budget_minor', v_settings.daily_budget_minor,
    'spent_today_minor', coalesce(v_spent, 0),
    'max_per_user_per_day', v_settings.max_per_user_per_day,
    'quiet_start', v_settings.quiet_start,
    'quiet_end', v_settings.quiet_end,
    'quiet_timezone', v_settings.quiet_timezone,
    'allowlist_count', coalesce(array_length(v_settings.test_allowlist, 1), 0),
    'campaign_delivery', (
      select count(*)::int from public.trc_comm_messages
      where is_test = false and status in ('sent', 'delivered', 'read')
        and (p_event_type is null or event_type = p_event_type)
        and (p_context_id is null or context_id = p_context_id)
    )
  );
end;
$$;

revoke all on function public.trc_comm_admin_overview(text, text, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.trc_comm_admin_overview(text, text, uuid, timestamptz, timestamptz) to authenticated, service_role;

create or replace function public.trc_comm_cancel_pending(p_event_type text, p_context_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  update public.trc_comm_messages
  set status = 'suppressed',
      permanent_failure = true,
      last_error = 'cancelled by administrator',
      failed_at = now(),
      provider_status = 'suppressed',
      locked_until = null,
      locked_by = null
  where status = 'pending'
    and (p_event_type is null or event_type = p_event_type)
    and (p_context_id is null or context_id = p_context_id);
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', true, 'cancelled', v_count);
end;
$$;

revoke all on function public.trc_comm_cancel_pending(text, uuid) from public, anon;
grant execute on function public.trc_comm_cancel_pending(text, uuid) to authenticated, service_role;

create or replace function public.trc_comm_retry_transient(p_event_type text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  update public.trc_comm_messages
  set next_attempt_at = now(),
      scheduled_at = least(scheduled_at, now())
  where status = 'pending'
    and permanent_failure = false
    and next_attempt_at is not null
    and next_attempt_at > now()
    and last_error is distinct from 'deferred for quiet hours'
    and (p_event_type is null or event_type = p_event_type);
  get diagnostics v_count = row_count;
  return jsonb_build_object('ok', true, 'requeued', v_count);
end;
$$;

revoke all on function public.trc_comm_retry_transient(text) from public, anon;
grant execute on function public.trc_comm_retry_transient(text) to authenticated, service_role;

create or replace function public.trc_comm_update_settings(p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.trc_comm_authorised() then
    raise exception 'not authorised';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'partner') then
    raise exception 'sponsors cannot create broadcasts';
  end if;
  update public.trc_comm_settings
  set test_mode = coalesce((p_patch->>'test_mode')::boolean, test_mode),
      daily_budget_minor = coalesce((p_patch->>'daily_budget_minor')::integer, daily_budget_minor),
      max_per_user_per_day = coalesce((p_patch->>'max_per_user_per_day')::integer, max_per_user_per_day),
      quiet_start = coalesce((p_patch->>'quiet_start')::time, quiet_start),
      quiet_end = coalesce((p_patch->>'quiet_end')::time, quiet_end),
      quiet_timezone = coalesce(nullif(p_patch->>'quiet_timezone', ''), quiet_timezone),
      test_allowlist = case
        when p_patch ? 'test_allowlist' then (
          select coalesce(array_agg(value::uuid), array[]::uuid[])
          from jsonb_array_elements_text(p_patch->'test_allowlist')
        )
        else test_allowlist
      end,
      worker_url = case when p_patch ? 'worker_url' then nullif(p_patch->>'worker_url', '') else worker_url end
  where id = 'trc';
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.trc_comm_update_settings(jsonb) from public, anon;
grant execute on function public.trc_comm_update_settings(jsonb) to authenticated, service_role;

create or replace function public.trc_box_create_hosted_event(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_host_type text := coalesce(nullif(p_payload->>'host_page_type', ''), 'main');
  v_host_id uuid := nullif(p_payload->>'host_page_id', '')::uuid;
  v_category uuid := (p_payload->>'category_id')::uuid;
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_affiliate uuid := nullif(p_payload->>'affiliate_id', '')::uuid;
  v_allowed boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_title = '' or v_category is null then
    raise exception 'title and category_id required';
  end if;
  if v_host_type not in ('main', 'affiliate', 'gifter', 'sponsor') then
    raise exception 'invalid host_page_type';
  end if;

  if v_host_type = 'main' then
    v_allowed := private.is_staff();
    v_host_id := coalesce(v_host_id, v_uid);
  elsif v_host_type = 'affiliate' then
    v_host_id := coalesce(v_host_id, v_affiliate);
    if v_host_id is null then raise exception 'affiliate host_page_id required'; end if;
    v_allowed := private.is_affiliate_staff(v_host_id) or private.is_staff();
    v_affiliate := v_host_id;
  elsif v_host_type = 'gifter' then
    v_host_id := coalesce(v_host_id, v_uid);
    v_allowed := private.is_staff() or exists (
      select 1 from public.profiles p where p.id = v_uid and p.id = v_host_id and p.role = 'gifter'
    );
  elsif v_host_type = 'sponsor' then
    if v_host_id is null then raise exception 'sponsor host_page_id required'; end if;
    v_allowed := private.is_staff()
      or private.is_sponsor_operator(v_host_id)
      or exists (
        select 1 from public.profiles p
        where p.id = v_uid and p.id = v_host_id and p.role = 'partner'
      );
  end if;

  if not coalesce(v_allowed, false) then
    raise exception 'not authorised to create Box Game for this host';
  end if;

  insert into public.box_events (
    title, category_id, status, created_by, affiliate_id,
    host_page_type, host_page_id,
    support_target_coins, winner_rule,
    description, starts_at, max_contestants,
    previous_event_id, voting_closes_at
  ) values (
    v_title,
    v_category,
    coalesce(nullif(p_payload->>'status', ''), 'open'),
    v_uid,
    v_affiliate,
    v_host_type,
    v_host_id,
    nullif(p_payload->>'support_target_coins', '')::numeric,
    coalesce(nullif(p_payload->>'winner_rule', ''), 'votes'),
    coalesce(nullif(p_payload->>'description', ''), v_title),
    coalesce(nullif(p_payload->>'starts_at', '')::timestamptz, now()),
    coalesce(nullif(p_payload->>'max_contestants', '')::int, 20),
    nullif(p_payload->>'previous_event_id', '')::uuid,
    nullif(p_payload->>'voting_closes_at', '')::timestamptz
  )
  returning id into v_id;

  return jsonb_build_object(
    'event_id', v_id,
    'host_page_type', v_host_type,
    'host_page_id', v_host_id
  );
end;
$$;

create or replace function public.trc_box_cast_vote(
  p_event_id uuid,
  p_application_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.box_events%rowtype;
  v_app public.box_applications%rowtype;
  v_vote_id uuid;
  v_existing uuid;
begin
  if v_uid is null then
    raise exception 'authentication required';
  end if;

  select * into v_event from public.box_events where id = p_event_id for update;
  if not found then
    raise exception 'event not found';
  end if;

  if v_event.status not in ('open', 'live', 'voting') then
    raise exception 'voting is closed for this event';
  end if;
  if v_event.voting_closes_at is not null and now() >= v_event.voting_closes_at then
    raise exception 'voting is closed for this event';
  end if;

  select * into v_app
  from public.box_applications
  where id = p_application_id and event_id = p_event_id
  for update;
  if not found then
    raise exception 'contestant entry not found';
  end if;

  if v_app.status not in ('approved', 'finalist', 'winner') then
    raise exception 'contestant is not eligible for votes';
  end if;

  select id into v_existing
  from public.box_votes
  where event_id = p_event_id and voter_id = v_uid;

  if v_existing is not null then
    if exists (
      select 1 from public.box_votes
      where id = v_existing and application_id = p_application_id
    ) then
      return jsonb_build_object(
        'vote_id', v_existing,
        'event_id', p_event_id,
        'application_id', p_application_id,
        'idempotent', true
      );
    end if;
    raise exception 'already voted in this Box Game';
  end if;

  insert into public.box_votes (event_id, application_id, voter_id)
  values (p_event_id, p_application_id, v_uid)
  returning id into v_vote_id;

  update public.box_applications
  set votes_count = coalesce(votes_count, 0) + 1
  where id = p_application_id;

  return jsonb_build_object(
    'vote_id', v_vote_id,
    'event_id', p_event_id,
    'application_id', p_application_id,
    'idempotent', false
  );
exception
  when unique_violation then
    raise exception 'already voted in this Box Game';
end;
$$;
