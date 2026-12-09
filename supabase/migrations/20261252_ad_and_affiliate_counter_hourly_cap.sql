-- Cap ad and affiliate click counters per hour, the same rule as trailer engagement (F2, migration 20261250).
--
-- Owner decision (2026-12-09): anonymous counting stays. Each campaign may record at most 1000 impression
-- events and 1000 click events per hour. Each affiliate community may record at most 1000 click events per
-- hour. Events beyond the cap are accepted without error but do not change the counters.
--
-- Caveat: a campaign or affiliate with more than 1000 real events in an hour will be undercounted for
-- that hour. This is accepted as the owner's rule.
--
-- Hourly counts live in private.counter_hourly_hits. RLS is enabled with no policies and no grants to
-- anon or authenticated. Buckets older than two days are removed on each call.

create table if not exists private.counter_hourly_hits (
  kind text not null check (kind in ('ad_campaign', 'affiliate')),
  target_id uuid not null,
  event text not null check (event in ('impression', 'click')),
  bucket timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  primary key (kind, target_id, event, bucket)
);

create index if not exists counter_hourly_hits_bucket_idx
  on private.counter_hourly_hits (bucket);

alter table private.counter_hourly_hits enable row level security;

revoke all on table private.counter_hourly_hits from public, anon, authenticated;

-- Returns true if the caller may count one more event for this target in the current UTC hour.
create or replace function private.take_hourly_counter_hit(
  p_kind text,
  p_target_id uuid,
  p_event text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_hourly_cap constant integer := 1000;
  v_bucket timestamptz := date_trunc('hour', now(), 'UTC');
  v_hits integer;
begin
  insert into private.counter_hourly_hits as h (kind, target_id, event, bucket, hits)
  values (p_kind, p_target_id, p_event, v_bucket, 1)
  on conflict (kind, target_id, event, bucket)
    do update set hits = h.hits + 1
    where h.hits < c_hourly_cap
  returning h.hits into v_hits;

  if v_hits is null then
    return false;
  end if;

  delete from private.counter_hourly_hits
  where bucket < v_bucket - interval '2 days';

  return true;
end;
$$;

revoke all on function private.take_hourly_counter_hit(text, uuid, text) from public, anon, authenticated;

create or replace function public.track_ad_interaction(p_campaign_id uuid, p_event_type text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Unknown or NULL events, and unknown campaigns, do nothing.
  if p_event_type is null or p_event_type not in ('click', 'impression') then
    return;
  end if;

  if not exists (select 1 from public.ad_campaigns c where c.id = p_campaign_id) then
    return;
  end if;

  if not private.take_hourly_counter_hit('ad_campaign', p_campaign_id, p_event_type) then
    return;
  end if;

  if p_event_type = 'click' then
    update public.ad_campaigns set clicks_count = clicks_count + 1 where id = p_campaign_id;
  else
    update public.ad_campaigns set impressions_count = impressions_count + 1 where id = p_campaign_id;
  end if;
end;
$function$;

create or replace function public.track_affiliate_click(p_affiliate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not exists (select 1 from public.affiliate_communities a where a.id = p_affiliate_id) then
    return;
  end if;

  if not private.take_hourly_counter_hit('affiliate', p_affiliate_id, 'click') then
    return;
  end if;

  update public.affiliate_communities set tiktok_clicks = tiktok_clicks + 1 where id = p_affiliate_id;
end;
$function$;

revoke all on function public.track_ad_interaction(uuid, text) from public;
grant execute on function public.track_ad_interaction(uuid, text) to anon, authenticated;

revoke all on function public.track_affiliate_click(uuid) from public;
grant execute on function public.track_affiliate_click(uuid) to anon, authenticated;
