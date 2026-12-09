-- F2: cap trailer engagement counters per hour.
--
-- record_trailer_engagement stays callable by anon and authenticated, because trailers are shown on
-- public pages (home spotlight and /trailers) and logged-out views are counted. Before this migration
-- nothing limited how far a single caller could inflate views_count or youtube_clicks_count.
--
-- Rule (owner decision, 2026-12-09): each trailer may record at most 1000 view events and 1000
-- youtube_click events per clock hour. Further events in that hour are accepted without error but do
-- not change the counters. This bounds inflation per trailer per hour; it does not stop a determined
-- actor who spreads traffic across many trailers.
--
-- Counts per (trailer, event, hour) live in private.trailer_engagement_hourly. The table has RLS
-- enabled with no policies and no grants to anon or authenticated, so only the security definer
-- function can touch it. Buckets older than two days are removed on each call.

create table if not exists private.trailer_engagement_hourly (
  trailer_id uuid not null references public.movie_trailers (id) on delete cascade,
  event text not null check (event in ('view', 'youtube_click')),
  bucket timestamptz not null,
  hits integer not null default 0 check (hits >= 0),
  primary key (trailer_id, event, bucket)
);

create index if not exists trailer_engagement_hourly_bucket_idx
  on private.trailer_engagement_hourly (bucket);

alter table private.trailer_engagement_hourly enable row level security;

revoke all on table private.trailer_engagement_hourly from public, anon, authenticated;

create or replace function public.record_trailer_engagement(
  p_trailer_id uuid,
  p_event text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_hourly_cap constant integer := 1000;
  v_bucket timestamptz := date_trunc('hour', now(), 'UTC');
  v_hits integer;
begin
  -- Unknown and NULL events, and unknown trailers, do nothing, as before.
  if p_event is null or p_event not in ('view', 'youtube_click') then
    return;
  end if;

  if not exists (select 1 from public.movie_trailers t where t.id = p_trailer_id) then
    return;
  end if;

  insert into private.trailer_engagement_hourly as h (trailer_id, event, bucket, hits)
  values (p_trailer_id, p_event, v_bucket, 1)
  on conflict (trailer_id, event, bucket)
    do update set hits = h.hits + 1
    where h.hits < c_hourly_cap
  returning h.hits into v_hits;

  -- No row returned means the hourly cap was already reached; leave the counters unchanged.
  if v_hits is null then
    return;
  end if;

  if p_event = 'view' then
    update public.movie_trailers
    set views_count = views_count + 1
    where id = p_trailer_id;
  else
    update public.movie_trailers
    set youtube_clicks_count = youtube_clicks_count + 1
    where id = p_trailer_id;
  end if;

  delete from private.trailer_engagement_hourly
  where bucket < v_bucket - interval '2 days';
end;
$$;

revoke all on function public.record_trailer_engagement(uuid, text) from public;
grant execute on function public.record_trailer_engagement(uuid, text) to anon, authenticated;
