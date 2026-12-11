-- Durable Arena matchmaking tickets and ad-signal audit.
-- Queue writes and ad signals are service-role only. Members may read or delete their own ticket.
-- trc_arena_claim_queue_group deletes a ready group only when every enqueued_at still matches.

create table if not exists public.trc_arena_queue_tickets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('duel_1v1', 'three_player')),
  collection_id text not null default 'global',
  rating integer not null default 1000 check (rating >= 0),
  enqueued_at timestamptz not null default now()
);

create index if not exists idx_trc_arena_queue_mode
  on public.trc_arena_queue_tickets (mode, collection_id, enqueued_at);

create table if not exists public.trc_arena_queue_assignments (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  match_id uuid not null,
  assigned_at timestamptz not null default now()
);

create table if not exists public.trc_arena_ad_signals (
  interaction_id text primary key,
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  kind text not null check (kind in ('impression', 'click')),
  surface text not null,
  actor_fingerprint text not null,
  classification text not null check (classification in ('valid', 'flagged_ivt', 'rejected_policy')),
  reason text,
  occurred_at timestamptz not null default now()
);

create index if not exists idx_trc_arena_ad_signals_actor
  on public.trc_arena_ad_signals (campaign_id, actor_fingerprint, kind, occurred_at desc);

alter table public.trc_arena_queue_tickets enable row level security;
alter table public.trc_arena_queue_assignments enable row level security;
alter table public.trc_arena_ad_signals enable row level security;

revoke all on public.trc_arena_queue_tickets, public.trc_arena_queue_assignments, public.trc_arena_ad_signals
  from public, anon, authenticated;

grant select, delete on public.trc_arena_queue_tickets to authenticated;

drop policy if exists trc_arena_queue_select_own on public.trc_arena_queue_tickets;
create policy trc_arena_queue_select_own on public.trc_arena_queue_tickets
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists trc_arena_queue_delete_own on public.trc_arena_queue_tickets;
create policy trc_arena_queue_delete_own on public.trc_arena_queue_tickets
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Widen stored IVT reasons to the classifier's existing reasons. Older reasons stay valid.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.trc_ad_invalid_traffic_events'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%rejection_reason%'
  loop
    execute format('alter table public.trc_ad_invalid_traffic_events drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.trc_ad_invalid_traffic_events
  add constraint trc_ad_invalid_traffic_events_rejection_reason_check
  check (rejection_reason in (
    'hidden_tab',
    'duplicate_within_window',
    'rate_burst',
    'duplicate_interaction_id',
    'suspected_bot_ua',
    'missing_actor_fingerprint',
    'rapid_duplicate_impression',
    'subhuman_click_speed',
    'click_flood'
  ));

create or replace function public.trc_arena_claim_queue_group(
  p_members jsonb,
  p_match_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_expected integer;
  v_matched integer := 0;
  v_row record;
begin
  if p_match_id is null
     or jsonb_typeof(p_members) is distinct from 'array'
     or jsonb_array_length(p_members) < 2 then
    return false;
  end if;

  v_expected := jsonb_array_length(p_members);

  -- Lock the matching rows first. FOR UPDATE cannot sit on a count(*) query.
  for v_row in
    select t.user_id
    from public.trc_arena_queue_tickets t
    join jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz)
      on t.user_id = m.user_id
     and t.enqueued_at = m.enqueued_at
    for update of t
  loop
    v_matched := v_matched + 1;
  end loop;

  if v_matched is distinct from v_expected then
    return false;
  end if;

  insert into public.trc_arena_queue_assignments (user_id, match_id)
  select m.user_id, p_match_id
  from jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz);

  delete from public.trc_arena_queue_tickets t
  using jsonb_to_recordset(p_members) as m(user_id uuid, enqueued_at timestamptz)
  where t.user_id = m.user_id
    and t.enqueued_at = m.enqueued_at;

  return true;
end;
$$;

create or replace function public.trc_arena_restore_queue_group(p_members jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if jsonb_typeof(p_members) is distinct from 'array' then
    raise exception 'Invalid queue restore payload' using errcode = '22023';
  end if;

  delete from public.trc_arena_queue_assignments a
  using jsonb_to_recordset(p_members) as m(user_id uuid)
  where a.user_id = m.user_id;

  insert into public.trc_arena_queue_tickets (user_id, mode, collection_id, rating, enqueued_at)
  select m.user_id, m.mode, m.collection_id, m.rating, m.enqueued_at
  from jsonb_to_recordset(p_members) as m(
    user_id uuid,
    mode text,
    collection_id text,
    rating integer,
    enqueued_at timestamptz
  )
  on conflict (user_id) do update
    set mode = excluded.mode,
        collection_id = excluded.collection_id,
        rating = excluded.rating,
        enqueued_at = excluded.enqueued_at;
end;
$$;

revoke all on function public.trc_arena_claim_queue_group(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.trc_arena_restore_queue_group(jsonb) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.trc_arena_queue_tickets, public.trc_arena_queue_assignments, public.trc_arena_ad_signals to service_role;
    grant execute on function public.trc_arena_claim_queue_group(jsonb, uuid) to service_role;
    grant execute on function public.trc_arena_restore_queue_group(jsonb) to service_role;
  end if;
end $$;
