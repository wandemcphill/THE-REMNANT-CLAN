-- Sponsor and other authorised hosts can finish a Box Game they were allowed to create.
-- Direct table updates stay limited to staff and affiliate staff.

create or replace function private.trc_box_host_can_manage(p_event_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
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

  if private.is_staff() then
    return true;
  end if;

  if v_event.host_page_type = 'affiliate' then
    return private.is_affiliate_staff(coalesce(v_event.host_page_id, v_event.affiliate_id));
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

  if v_event.host_page_type is null and v_event.affiliate_id is not null then
    return private.is_affiliate_staff(v_event.affiliate_id);
  end if;

  return false;
end;
$$;

revoke all on function private.trc_box_host_can_manage(uuid) from public, anon, authenticated;

create or replace function public.trc_box_update_event_presentation(
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.box_events%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'box event not found'; end if;
  if not private.trc_box_host_can_manage(p_event_id) then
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

create or replace function public.trc_box_set_entry_status(
  p_application_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app public.box_applications%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if p_status not in ('approved', 'finalist', 'winner', 'rejected') then
    raise exception 'invalid entry status';
  end if;

  select * into v_app from public.box_applications where id = p_application_id;
  if not found then raise exception 'contestant entry not found'; end if;
  if not private.trc_box_host_can_manage(v_app.event_id) then
    raise exception 'not authorised to review this entry';
  end if;

  update public.box_applications
  set
    status = p_status,
    is_published = p_status in ('approved', 'finalist', 'winner'),
    published_at = case
      when p_status in ('approved', 'finalist', 'winner') then now()
      else published_at
    end
  where id = p_application_id
  returning * into v_app;

  return jsonb_build_object('application_id', v_app.id, 'status', v_app.status);
end;
$$;

revoke all on function public.trc_box_set_entry_status(uuid, text) from public, anon;
grant execute on function public.trc_box_set_entry_status(uuid, text)
  to authenticated, service_role;

create or replace function public.trc_box_publish_event_entries(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not exists (select 1 from public.box_events where id = p_event_id) then
    raise exception 'box event not found';
  end if;
  if not private.trc_box_host_can_manage(p_event_id) then
    raise exception 'not authorised to publish entries for this Box Game';
  end if;

  update public.box_applications
  set is_published = true, published_at = now()
  where event_id = p_event_id
    and status in ('approved', 'finalist', 'winner');
  get diagnostics v_count = row_count;

  return jsonb_build_object('event_id', p_event_id, 'published', v_count);
end;
$$;

revoke all on function public.trc_box_publish_event_entries(uuid) from public, anon;
grant execute on function public.trc_box_publish_event_entries(uuid)
  to authenticated, service_role;

create or replace function public.trc_box_open_voting(
  p_event_id uuid,
  p_voting_closes_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.box_events%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'box event not found'; end if;
  if not private.trc_box_host_can_manage(p_event_id) then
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
set search_path = public
as $$
declare
  v_app public.box_applications%rowtype;
  v_name text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  select * into v_app from public.box_applications where id = p_application_id;
  if not found then raise exception 'contestant entry not found'; end if;
  if not private.trc_box_host_can_manage(v_app.event_id) then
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
