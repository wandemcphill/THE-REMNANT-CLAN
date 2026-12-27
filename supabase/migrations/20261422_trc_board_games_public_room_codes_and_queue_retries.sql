-- Public board-game rooms are genuinely open: they have no code at all.
-- Private rooms retain unique join codes. NULL remains unique-safe in PostgreSQL.
alter table public.trc_board_rooms
  alter column code drop not null;

update public.trc_board_rooms
set code = null
where visibility = 'public';

-- Older public rooms copied their unnecessary access code onto the match row.
-- Remove those historic copies as well; private match codes remain unchanged.
update public.trc_board_matches m
set code = null
from public.trc_board_rooms r
where m.room_id = r.id
  and r.visibility = 'public';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'trc_board_rooms_visibility_code_check'
      and conrelid = 'public.trc_board_rooms'::regclass
  ) then
    alter table public.trc_board_rooms
      add constraint trc_board_rooms_visibility_code_check
      check (
        (visibility = 'public' and code is null)
        or
        (visibility = 'private' and nullif(btrim(code), '') is not null)
      ) not valid;
  end if;
end;
$$;

alter table public.trc_board_rooms
  validate constraint trc_board_rooms_visibility_code_check;

-- Serialize claimers for a matchmaking bucket before selecting candidates.
-- This prevents concurrent SKIP LOCKED scans from each skipping the other's
-- eligible ticket and leaving both players stranded in the queue.
create or replace function public.trc_board_claim_queue(
  p_bucket text,
  p_count integer,
  p_match_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_picked uuid[] := '{}';
  v_ratings integer[] := '{}';
  v_mins integer[] := '{}';
  v_maxs integer[] := '{}';
  v_fits boolean;
  v_idx integer;
  v_rows jsonb;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;

  -- All claim attempts for the same game/ruleset/seat/stake bucket take
  -- this transaction-scoped lock; different buckets can still match in parallel.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_bucket, 0));

  for v_candidate in
    select id, user_id, game, ruleset, player_count, stake, entry_id, rating, rating_min, rating_max, display_name, enqueued_at
    from public.trc_board_queue_tickets
    where status = 'queued'
      and expires_at > now()
      and bucket_key = p_bucket
    order by enqueued_at
    for update skip locked
  loop
    v_fits := true;
    if array_length(v_picked, 1) is not null then
      for v_idx in 1..array_length(v_picked, 1) loop
        if (v_mins[v_idx] is not null and v_candidate.rating < v_mins[v_idx])
           or (v_maxs[v_idx] is not null and v_candidate.rating > v_maxs[v_idx])
           or (v_candidate.rating_min is not null and v_ratings[v_idx] < v_candidate.rating_min)
           or (v_candidate.rating_max is not null and v_ratings[v_idx] > v_candidate.rating_max) then
          v_fits := false;
          exit;
        end if;
      end loop;
    end if;

    if v_fits then
      v_picked := array_append(v_picked, v_candidate.id);
      v_ratings := array_append(v_ratings, v_candidate.rating);
      v_mins := array_append(v_mins, v_candidate.rating_min);
      v_maxs := array_append(v_maxs, v_candidate.rating_max);
      if array_length(v_picked, 1) = p_count then
        exit;
      end if;
    end if;
  end loop;

  if array_length(v_picked, 1) is null or array_length(v_picked, 1) < p_count then
    return '[]'::jsonb;
  end if;

  update public.trc_board_queue_tickets
  set status = 'matched', match_id = p_match_id
  where id = any (v_picked);

  select coalesce(jsonb_agg(to_jsonb(t) order by t.enqueued_at), '[]'::jsonb)
  into v_rows
  from public.trc_board_queue_tickets t
  where t.id = any (v_picked);

  return v_rows;
end;
$$;

revoke all on function public.trc_board_claim_queue(text, integer, uuid) from public, anon, authenticated;
grant execute on function public.trc_board_claim_queue(text, integer, uuid) to service_role;
