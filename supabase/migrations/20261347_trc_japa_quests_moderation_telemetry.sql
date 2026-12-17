-- JAPA: server-held quest claims, feedback inbox, member suspension, consented telemetry.
-- Soft ledgers only. Does not touch TRC Coin, wallets, raffle or Danfo tables.

-- 1. Quest claims are server state too: protect the key and let the CAS function write it.
create or replace function public.japa_characters_protect_authoritative_keys()
returns trigger
language plpgsql
as $$
declare
  protected_keys constant text[] := array[
    'phase2Vitals', 'schemaPhase2',
    'phase3Identity', 'schemaPhase3',
    'phase4Relationships', 'schemaPhase4',
    'phase5Social', 'schemaPhase5',
    'phase6Shared', 'schemaPhase6',
    'phase7Ventures', 'schemaPhase7',
    'phase8Consequences', 'schemaPhase8',
    'phase9Production', 'schemaPhase9',
    'questClaims', 'schemaQuestClaims'
  ];
  k text;
  next_blob jsonb;
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' then
    return new;
  end if;

  next_blob := coalesce(new.save_blob, '{}'::jsonb);
  foreach k in array protected_keys loop
    next_blob := next_blob - k;
    if tg_op = 'UPDATE' and old.save_blob ? k then
      next_blob := jsonb_set(next_blob, array[k], old.save_blob -> k);
    end if;
  end loop;
  new.save_blob := next_blob;
  return new;
end;
$$;

create or replace function public.japa_cas_phase_state(
  p_character_id uuid,
  p_key text,
  p_prev_revision integer,
  p_next jsonb
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_blob jsonb;
  current_revision integer;
  schema_key text;
begin
  if p_key not in (
    'phase2Vitals', 'phase3Identity', 'phase4Relationships', 'phase5Social', 'phase6Shared',
    'phase7Ventures', 'phase8Consequences', 'phase9Production', 'questClaims'
  ) then
    raise exception 'Unsupported JAPA phase key %', p_key using errcode = '22023';
  end if;

  schema_key := case
    when p_key = 'questClaims' then 'schemaQuestClaims'
    else 'schemaPhase' || substring(p_key from '^phase([0-9])')
  end;

  select save_blob into current_blob
    from public.japa_characters
    where id = p_character_id
    for update;

  if not found then
    return false;
  end if;

  current_revision := nullif(current_blob -> p_key ->> 'revision', '')::integer;
  if current_revision is distinct from p_prev_revision then
    return false;
  end if;

  update public.japa_characters
    set save_blob = jsonb_set(
          jsonb_set(coalesce(save_blob, '{}'::jsonb), array[p_key], p_next, true),
          array[schema_key],
          coalesce(p_next -> 'schema', 'null'::jsonb),
          true
        ),
        updated_at = now()
    where id = p_character_id;

  return true;
end;
$$;

revoke all on function public.japa_cas_phase_state(uuid, text, integer, jsonb) from public;
revoke all on function public.japa_cas_phase_state(uuid, text, integer, jsonb) from anon, authenticated;
grant execute on function public.japa_cas_phase_state(uuid, text, integer, jsonb) to service_role;

-- 2. Suspension: staff can suspend a member from JAPA. Members cannot touch these columns.
alter table public.japa_players
  add column if not exists suspended_until timestamptz,
  add column if not exists suspension_reason text,
  add column if not exists suspended_by uuid references public.profiles(id) on delete set null;

create or replace function public.japa_players_sanction_guard()
returns trigger
language plpgsql
as $$
begin
  if coalesce(auth.role(), 'service_role') = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.suspended_until := null;
    new.suspension_reason := null;
    new.suspended_by := null;
  else
    new.suspended_until := old.suspended_until;
    new.suspension_reason := old.suspension_reason;
    new.suspended_by := old.suspended_by;
  end if;
  return new;
end;
$$;

drop trigger if exists japa_players_sanction_guard on public.japa_players;
create trigger japa_players_sanction_guard
  before insert or update on public.japa_players
  for each row execute function public.japa_players_sanction_guard();

-- Suspended members lose access to their character rows as well as the routes.
drop policy if exists japa_characters_own on public.japa_characters;
create policy japa_characters_own on public.japa_characters
  for all to authenticated
  using (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
        and p.date_of_birth is not null
        and p.date_of_birth <= (current_date - interval '18 years')::date
        and (p.suspended_until is null or p.suspended_until <= now())
    )
  )
  with check (
    exists (
      select 1 from public.japa_players p
      where p.id = japa_characters.player_id
        and p.trc_user_id = auth.uid()
        and p.date_of_birth is not null
        and p.date_of_birth <= (current_date - interval '18 years')::date
        and (p.suspended_until is null or p.suspended_until <= now())
    )
  );

-- 3. Feedback inbox for staff. Written by the server when a member submits feedback in the game.
create table if not exists public.japa_feedback_reports (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.japa_players(id) on delete cascade,
  character_id uuid references public.japa_characters(id) on delete set null,
  idempotency_key text not null,
  category text not null check (category in ('bug', 'world_feel', 'accessibility', 'city_suggestion')),
  summary text not null check (char_length(summary) between 1 and 600),
  city_id text,
  status text not null default 'new' check (status in ('new', 'triaged', 'resolved', 'dismissed')),
  staff_note text check (staff_note is null or char_length(staff_note) <= 1000),
  handled_by uuid references public.profiles(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (player_id, idempotency_key)
);

create index if not exists japa_feedback_reports_status_created_idx
  on public.japa_feedback_reports (status, created_at desc);

alter table public.japa_feedback_reports enable row level security;
revoke all on public.japa_feedback_reports from public, anon, authenticated;
grant all on public.japa_feedback_reports to service_role;

-- 4. Telemetry: only stored for members who opted in. Host-shell events only, no gameplay content.
create table if not exists public.japa_telemetry_events (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.japa_players(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 8 and 64),
  event_name text not null check (char_length(event_name) between 1 and 64),
  props jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists japa_telemetry_events_name_time_idx
  on public.japa_telemetry_events (event_name, occurred_at desc);
create index if not exists japa_telemetry_events_player_idx
  on public.japa_telemetry_events (player_id);

alter table public.japa_telemetry_events enable row level security;
revoke all on public.japa_telemetry_events from public, anon, authenticated;
grant all on public.japa_telemetry_events to service_role;

create or replace function public.japa_telemetry_summary(p_days integer default 7)
returns table (event_name text, events bigint, players bigint)
language sql
security definer
set search_path = public
as $$
  select e.event_name, count(*)::bigint, count(distinct e.player_id)::bigint
  from public.japa_telemetry_events e
  where e.occurred_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 90)))
  group by e.event_name
  order by count(*) desc;
$$;

create or replace function public.japa_purge_telemetry(p_older_than_days integer default 90)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  removed bigint;
begin
  delete from public.japa_telemetry_events
    where occurred_at < now() - make_interval(days => greatest(1, coalesce(p_older_than_days, 90)));
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.japa_telemetry_summary(integer) from public, anon, authenticated;
revoke all on function public.japa_purge_telemetry(integer) from public, anon, authenticated;
grant execute on function public.japa_telemetry_summary(integer) to service_role;
grant execute on function public.japa_purge_telemetry(integer) to service_role;
