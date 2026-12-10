-- =============================================================================
-- DRAFT ONLY — do not apply until the TRC Supabase project is positively identified
-- and the complete 001 expansion schema has been reviewed/applied in a test branch.
-- Durable Arena transaction + opaque Supabase Realtime Broadcast signal.
-- =============================================================================

-- One transaction writes the authoritative state and all events. The expected sequence
-- is a compare-and-swap guard: concurrent commands cannot overwrite a newer match state.
create or replace function public.trc_arena_commit_match(
  p_match_id uuid,
  p_expected_seq integer,
  p_match jsonb,
  p_events jsonb default '[]'::jsonb,
  p_create boolean default false
)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_current_seq integer;
  v_written integer;
  v_next_seq integer;
begin
  if p_match_id is null
     or p_match is null
     or jsonb_typeof(p_match) <> 'object'
     or jsonb_typeof(coalesce(p_events, '[]'::jsonb)) <> 'array'
     or (p_match->>'id')::uuid is distinct from p_match_id then
    raise exception 'Invalid Arena commit payload' using errcode = '22023';
  end if;

  v_next_seq := coalesce((p_match->>'current_seq')::integer, 0);
  if v_next_seq < 0 then
    raise exception 'Invalid Arena sequence' using errcode = '22023';
  end if;

  if p_create then
    insert into public.trc_arena_matches (
      id, tournament_id, game_type, status, broadcast_delay_ms,
      current_seq, round, winner_user_id, authoritative_state, completed_at
    ) values (
      p_match_id,
      nullif(p_match->>'tournament_id', '')::uuid,
      p_match->>'game_type',
      p_match->>'status',
      least(120000, greatest(0, coalesce((p_match->>'broadcast_delay_ms')::integer, 0))),
      v_next_seq,
      greatest(1, coalesce((p_match->>'round')::integer, 1)),
      nullif(p_match->>'winner_user_id', '')::uuid,
      coalesce(p_match->'authoritative_state', '{}'::jsonb),
      nullif(p_match->>'completed_at', '')::timestamptz
    );
  else
    select current_seq
      into v_current_seq
      from public.trc_arena_matches
      where id = p_match_id
      for update;

    if not found then
      raise exception 'Arena match not found' using errcode = 'P0002';
    end if;

    if p_expected_seq is null or v_current_seq <> p_expected_seq then
      raise exception 'TRC_ARENA_STALE_STATE: expected %, found %', p_expected_seq, v_current_seq
        using errcode = '40001';
    end if;

    if v_next_seq < v_current_seq then
      raise exception 'Arena sequence cannot move backwards' using errcode = '22023';
    end if;

    update public.trc_arena_matches
      set tournament_id = nullif(p_match->>'tournament_id', '')::uuid,
          game_type = p_match->>'game_type',
          status = p_match->>'status',
          broadcast_delay_ms = greatest(0, coalesce((p_match->>'broadcast_delay_ms')::integer, 0)),
          current_seq = v_next_seq,
          round = greatest(1, coalesce((p_match->>'round')::integer, 1)),
          winner_user_id = nullif(p_match->>'winner_user_id', '')::uuid,
          authoritative_state = coalesce(p_match->'authoritative_state', '{}'::jsonb),
          completed_at = nullif(p_match->>'completed_at', '')::timestamptz
      where id = p_match_id;
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as e(seq integer)
    where e.seq is null or e.seq < 1 or (not p_create and e.seq <= p_expected_seq)
  ) then
    raise exception 'Arena event sequence is invalid or stale' using errcode = '22023';
  end if;

  insert into public.trc_arena_events (
    match_id, tournament_id, game_type, event_type, seq, occurred_at,
    visible_at, visibility, idempotency_key, public_payload, visual_hints
  )
  select
    p_match_id,
    nullif(e.tournament_id, '')::uuid,
    e.game_type,
    e.event_type,
    e.seq,
    e.occurred_at,
    e.visible_at,
    e.visibility,
    e.idempotency_key,
    coalesce(e.public_payload, '{}'::jsonb),
    e.visual_hints
  from jsonb_to_recordset(coalesce(p_events, '[]'::jsonb)) as e(
    tournament_id text,
    game_type text,
    event_type text,
    seq integer,
    occurred_at timestamptz,
    visible_at timestamptz,
    visibility text,
    idempotency_key text,
    public_payload jsonb,
    visual_hints jsonb
  )
  on conflict (idempotency_key) do nothing;

  get diagnostics v_written = row_count;

  -- Deliberately broadcast only an opaque invalidation signal. Clients must call the
  -- authenticated snapshot endpoint, which applies spectator/contestant/host projections.
  -- No answers, private choices, event payloads or future bracket data leave this function.
  begin
    perform realtime.send(
      jsonb_build_object('match_id', p_match_id::text),
      'arena_state_changed',
      'arena:' || p_match_id::text || ':public',
      false
    );
  exception when others then
    -- Broadcast is best-effort: a missing daily Realtime partition or transient
    -- Realtime failure must never roll back the durable authoritative match commit.
    null;
  end;

  return v_next_seq;
end;
$$;

revoke all on function public.trc_arena_commit_match(uuid, integer, jsonb, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.trc_arena_commit_match(uuid, integer, jsonb, jsonb, boolean)
  to service_role;

-- Realtime Broadcast does not use the Postgres Changes publication. It uses
-- realtime.send() from the transaction above. Clients receive only the invalidation
-- signal and must refetch the authoritative, role-filtered snapshot.
