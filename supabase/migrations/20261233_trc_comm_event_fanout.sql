-- Fan out a real platform event to people who already opted into that category.
-- Does not broadcast a host LIVE event to members who do not follow that host.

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
begin
  if (select auth.role()) is distinct from 'service_role'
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
    when 'host_live' then 'trc_host_live'
    when 'affiliate_live' then 'trc_affiliate_live'
    when 'session_reminder' then 'trc_session_reminder'
    when 'sponsor_campaign_active' then 'trc_sponsor_offer'
    else 'trc_voting_open'
  end;

  for rec in
    select distinct pref.user_id, pref.channel
    from public.trc_comm_preferences pref
    where pref.category = v_category
      and pref.opted_in = true
      and (
        (p_event_type in ('host_live', 'affiliate_live', 'session_reminder')
          and exists (
            select 1 from public.trc_page_follows f
            where f.follower_user_id = pref.user_id
              and f.target_id = p_context_id
          ))
        or (p_event_type in ('competition_published', 'voting_open', 'voting_closing', 'voting_closed', 'results_published')
          and exists (
            select 1 from public.box_applications a
            where a.user_id = pref.user_id
              and a.event_id = p_context_id
          ))
        or (p_event_type in ('raffle_open', 'raffle_closing', 'raffle_personal')
          and exists (
            select 1 from public.trc_raffle_tickets t
            where t.user_id = pref.user_id
              and t.draw_id = p_context_id
          ))
        or (p_event_type in ('sponsor_campaign_active', 'sponsor_offer'))
      )
  loop
    perform public.trc_comm_enqueue(
      rec.user_id,
      p_event_type,
      v_category,
      rec.channel,
      v_template,
      jsonb_build_object('title', p_title, 'url', p_url),
      p_url,
      p_event_type || ':' || p_context_id::text || ':' || rec.channel || ':' || rec.user_id::text
    );
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'considered', v_count, 'event_type', p_event_type);
end;
$$;

revoke all on function public.trc_comm_fanout(text, uuid, text, text) from public, anon;
grant execute on function public.trc_comm_fanout(text, uuid, text, text) to authenticated, service_role;
