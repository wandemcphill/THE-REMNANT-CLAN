-- Event asks live on the existing request (same eligibility, response, and chat-on-accept).
-- event_when is null for every request that is not an event.
alter table public.connections_requests
  add column if not exists event_place text not null default '',
  add column if not exists event_when text,
  add column if not exists event_at timestamptz;

alter table public.connections_requests drop constraint if exists connections_requests_event_place_len;
alter table public.connections_requests
  add constraint connections_requests_event_place_len check (char_length(event_place) <= 120);

alter table public.connections_requests drop constraint if exists connections_requests_event_chk;
alter table public.connections_requests
  add constraint connections_requests_event_chk check (
    (event_when is null and event_at is null)
    or (event_when in ('weekend', 'month') and event_at is null and char_length(btrim(event_place)) between 2 and 120)
    or (event_when = 'date' and event_at is not null and char_length(btrim(event_place)) between 2 and 120)
  );
