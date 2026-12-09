-- PRD section 5: moderators run Box Game rosters only. Changing a Box Game's presentation,
-- opening voting, crowning a winner, and direct table updates are reserved for Mumcy Imisi and
-- Chief Moderators on clan-hosted events. Affiliate, gifter and sponsor hosts keep their own
-- operators. Roster actions (set entry status, publish entries, feature entry) keep their
-- existing gate, so moderators can still run the roster.

-- Management gate: no moderator shortcut. Clan admins, or the host's own operators.
create or replace function private.trc_box_event_manager_can_manage(p_event_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_event public.box_events%rowtype;
begin
  if auth.uid() is null then
    return false;
  end if;

  select * into v_event from public.box_events where id = p_event_id;
  if not found then
    return false;
  end if;

  if private.is_admin() then
    return true;
  end if;

  if v_event.host_page_type = 'affiliate' then
    return private.is_affiliate_staff(coalesce(v_event.host_page_id, v_event.affiliate_id));
  end if;

  if v_event.host_page_type is null and v_event.affiliate_id is not null then
    return private.is_affiliate_staff(v_event.affiliate_id);
  end if;

  if v_event.host_page_type = 'gifter' then
    return exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and p.id = v_event.host_page_id
        and p.role = 'gifter'
    );
  end if;

  if v_event.host_page_type = 'sponsor' then
    return private.is_sponsor_operator(v_event.host_page_id)
      or exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.id = v_event.host_page_id
          and p.role = 'partner'
      );
  end if;

  return false;
end;
$$;

revoke all on function private.trc_box_event_manager_can_manage(uuid) from public, anon, authenticated;

create or replace function public.trc_box_update_event_presentation(
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.box_events%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'box event not found'; end if;
  if not private.trc_box_event_manager_can_manage(p_event_id) then
    raise exception 'not authorised to update this Box Game';
  end if;

  update public.box_events
  set
    banner_url = case
      when p_payload ? 'banner_url' then nullif(p_payload->>'banner_url', '')
      else banner_url
    end,
    prize_pool = case
      when p_payload ? 'prize_pool' then nullif(p_payload->>'prize_pool', '')
      else prize_pool
    end,
    sponsor_name = case
      when affiliate_id is not null then null
      when p_payload ? 'sponsor_name' then nullif(p_payload->>'sponsor_name', '')
      else sponsor_name
    end
  where id = p_event_id
  returning * into v_event;

  return jsonb_build_object('event_id', v_event.id, 'status', v_event.status);
end;
$$;

revoke all on function public.trc_box_update_event_presentation(uuid, jsonb) from public, anon;
grant execute on function public.trc_box_update_event_presentation(uuid, jsonb)
  to authenticated, service_role;

create or replace function public.trc_box_open_voting(
  p_event_id uuid,
  p_voting_closes_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.box_events%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'box event not found'; end if;
  if not private.trc_box_event_manager_can_manage(p_event_id) then
    raise exception 'not authorised to open voting for this Box Game';
  end if;
  if v_event.status = 'completed' then
    raise exception 'completed Box Game cannot reopen voting';
  end if;

  update public.box_events
  set
    status = 'voting',
    voting_closes_at = coalesce(p_voting_closes_at, voting_closes_at)
  where id = p_event_id
  returning * into v_event;

  return jsonb_build_object(
    'event_id', v_event.id,
    'status', v_event.status,
    'voting_closes_at', v_event.voting_closes_at
  );
end;
$$;

revoke all on function public.trc_box_open_voting(uuid, timestamptz) from public, anon;
grant execute on function public.trc_box_open_voting(uuid, timestamptz)
  to authenticated, service_role;

create or replace function public.trc_box_crown_winner(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.box_applications%rowtype;
  v_name text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_app from public.box_applications where id = p_application_id;
  if not found then raise exception 'contestant entry not found'; end if;
  if not private.trc_box_event_manager_can_manage(v_app.event_id) then
    raise exception 'not authorised to crown a winner for this Box Game';
  end if;

  v_name := case
    when nullif(trim(v_app.representing_group), '') is not null
      then v_app.tiktok_handle || ' (' || v_app.representing_group || ')'
    else v_app.tiktok_handle
  end;

  update public.box_applications
  set status = 'winner', is_published = true, published_at = now()
  where id = p_application_id;

  update public.box_events
  set status = 'completed', winner_name = v_name, winner_tiktok = v_app.tiktok_handle
  where id = v_app.event_id;

  return jsonb_build_object(
    'application_id', v_app.id,
    'event_id', v_app.event_id,
    'winner_name', v_name
  );
end;
$$;

revoke all on function public.trc_box_crown_winner(uuid) from public, anon;
grant execute on function public.trc_box_crown_winner(uuid)
  to authenticated, service_role;

-- Direct table updates: clan-hosted events are admin-only; affiliate events stay with affiliate staff.
drop policy if exists box_events_update_staff on public.box_events;
create policy box_events_update_staff
on public.box_events
for update
to authenticated
using (
  (affiliate_id is null and (select private.is_admin()))
  or (
    affiliate_id is not null
    and host_page_type = 'affiliate'
    and host_page_id = box_events.affiliate_id
    and (select private.is_affiliate_staff(box_events.affiliate_id))
  )
)
with check (
  (affiliate_id is null and (select private.is_admin()))
  or (
    affiliate_id is not null
    and host_page_type = 'affiliate'
    and host_page_id = box_events.affiliate_id
    and (select private.is_affiliate_staff(box_events.affiliate_id))
  )
);
