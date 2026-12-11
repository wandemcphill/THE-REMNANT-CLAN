-- Release Arena queue assignments when the match is finished.
-- trc_arena_queue_assignments.user_id is the primary key, so a row left behind
-- after completed, cancelled, or a crashed match create blocks the next queue.
-- A scheduled or live match, and a claim whose match row is still being written,
-- keeps the assignment. The in-flight window is 30 seconds.

create index if not exists idx_trc_arena_queue_assignments_match
  on public.trc_arena_queue_assignments (match_id);

create or replace function public.trc_arena_release_queue_assignments_for_match()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('completed', 'cancelled') then
    delete from public.trc_arena_queue_assignments
    where match_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trc_arena_matches_release_queue on public.trc_arena_matches;
create trigger trc_arena_matches_release_queue
  after insert or update of status on public.trc_arena_matches
  for each row
  execute function public.trc_arena_release_queue_assignments_for_match();

create or replace function public.trc_arena_active_queue_match(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match uuid;
  v_assigned timestamptz;
  v_status text;
begin
  if p_user_id is null then
    return null;
  end if;

  select a.match_id, a.assigned_at
    into v_match, v_assigned
  from public.trc_arena_queue_assignments a
  where a.user_id = p_user_id
  for update;

  if not found then
    return null;
  end if;

  select m.status
    into v_status
  from public.trc_arena_matches m
  where m.id = v_match;

  if v_status in ('scheduled', 'live') then
    return v_match;
  end if;

  -- Finished match, or a claim whose match row never landed.
  if v_status in ('completed', 'cancelled')
     or (v_status is null and v_assigned <= now() - interval '30 seconds') then
    delete from public.trc_arena_queue_assignments
    where user_id = p_user_id
      and match_id = v_match;
    return null;
  end if;

  return v_match;
end;
$$;

-- Replace the claim so a finished assignment cannot block the next group,
-- while a live match or a fresh in-flight claim still refuses a second claim.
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

  if exists (
    select 1
    from public.trc_arena_queue_assignments a
    join jsonb_to_recordset(p_members) as m(user_id uuid)
      on a.user_id = m.user_id
    where exists (
      select 1
      from public.trc_arena_matches match
      where match.id = a.match_id
        and match.status in ('scheduled', 'live')
    )
    or (
      not exists (
        select 1 from public.trc_arena_matches match where match.id = a.match_id
      )
      and a.assigned_at > now() - interval '30 seconds'
    )
  ) then
    return false;
  end if;

  delete from public.trc_arena_queue_assignments a
  using jsonb_to_recordset(p_members) as m(user_id uuid)
  where a.user_id = m.user_id
    and not exists (
      select 1
      from public.trc_arena_matches match
      where match.id = a.match_id
        and match.status in ('scheduled', 'live')
    )
    and (
      exists (
        select 1
        from public.trc_arena_matches match
        where match.id = a.match_id
          and match.status in ('completed', 'cancelled')
      )
      or a.assigned_at <= now() - interval '30 seconds'
    );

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

revoke all on function public.trc_arena_release_queue_assignments_for_match() from public, anon, authenticated;
revoke all on function public.trc_arena_active_queue_match(uuid) from public, anon, authenticated;
revoke all on function public.trc_arena_claim_queue_group(jsonb, uuid) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.trc_arena_release_queue_assignments_for_match() to service_role;
    grant execute on function public.trc_arena_active_queue_match(uuid) to service_role;
    grant execute on function public.trc_arena_claim_queue_group(jsonb, uuid) to service_role;
  end if;
end $$;

-- Clear assignments that already point at a finished match, and claims that
-- never received a match row. Leave scheduled, live, and fresh in-flight rows.
delete from public.trc_arena_queue_assignments a
where not exists (
  select 1
  from public.trc_arena_matches m
  where m.id = a.match_id
    and m.status in ('scheduled', 'live')
)
and (
  exists (
    select 1
    from public.trc_arena_matches m
    where m.id = a.match_id
      and m.status in ('completed', 'cancelled')
  )
  or a.assigned_at <= now() - interval '30 seconds'
);
