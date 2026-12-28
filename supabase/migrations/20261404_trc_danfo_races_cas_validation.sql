-- Phase 4 Race Consistency Hardening: Atomic Compare-and-Set & Row-Locked Validation
-- Moves speed, monotonic distance, world-teleport, and route-consistency checks INSIDE
-- the FOR UPDATE row-locked transaction so concurrent requests evaluated against stale
-- snapshots can NEVER exceed speed/distance limits or overwrite each other.
--
-- Security:
--   - SECURITY INVOKER with empty search_path (`set search_path = ''`)
--   - Executable EXCLUSIVELY by service_role (never public, anon, or authenticated)
--   - Zero changes to trc_coin wallets or career tables.

create or replace function public.trc_danfo_apply_race_progress_cas(
  p_room_id text,
  p_player_id text,
  p_distance_remaining_m integer,
  p_eta_minutes integer,
  p_speed_kmh double precision,
  p_route_label text default null,
  p_pos_x double precision default null,
  p_pos_y double precision default null,
  p_pos_z double precision default null,
  p_heading double precision default null,
  p_progress_seq bigint default 0,
  p_tx_id text default null,
  p_expected_progress_seq bigint default null,
  p_top_speed_kmh double precision default 90.0,
  p_speed_multiplier double precision default 3.6,
  p_jitter_margin_m double precision default 25.0
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_race public.trc_danfo_races%rowtype;
  v_part public.trc_danfo_race_participants%rowtype;
  v_now timestamptz := now();
  v_starts_at timestamptz;
  v_ref_at timestamptz;
  v_elapsed_sec double precision;
  v_requested_dist integer;
  v_next_dist integer;
  v_delta_dist double precision;
  v_max_allowed_mps double precision;
  v_max_allowed_delta double precision;
  v_world_step double precision;
  v_max_world_step double precision;
  v_finished_at timestamptz;
  v_all_humans_done boolean;
  v_next_status text;
  v_rank integer;
begin
  -- Row-level lock serializes ALL concurrent submissions for this room
  select * into v_race
  from public.trc_danfo_races
  where room_id = p_room_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'http_status', 404, 'error', 'Race room not found');
  end if;

  select * into v_part
  from public.trc_danfo_race_participants
  where room_id = p_room_id and player_id = p_player_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'http_status', 403, 'error', 'Not a participant in this race');
  end if;

  if v_part.is_simulated_ai then
    return jsonb_build_object('ok', false, 'http_status', 403, 'error', 'Simulated AI entry cannot accept human progress');
  end if;

  -- Idempotent replay / already-finished protection (never emits duplicate finish!)
  if (p_tx_id is not null and v_part.last_tx_id = p_tx_id)
     or (p_progress_seq > 0 and p_progress_seq <= v_part.last_progress_seq)
     or v_part.finished_at is not null then
    return jsonb_build_object(
      'ok', true,
      'http_status', 200,
      'idempotent_replay', true,
      'room_status', v_race.status,
      'rank', v_part.rank,
      'last_progress_seq', v_part.last_progress_seq,
      'finished_at', v_part.finished_at
    );
  end if;

  -- Compare-and-set check prevents stale concurrent writers from stacking progress
  if p_expected_progress_seq is not null and v_part.last_progress_seq <> p_expected_progress_seq then
    return jsonb_build_object(
      'ok', false,
      'http_status', 409,
      'error', 'Stale progress sequence conflict: expected ' || p_expected_progress_seq || ', server has ' || v_part.last_progress_seq,
      'last_progress_seq', v_part.last_progress_seq,
      'distance_remaining_m', v_part.distance_remaining_m
    );
  end if;

  if v_race.status <> 'racing' then
    return jsonb_build_object('ok', false, 'http_status', 409, 'error', 'Cannot submit progress when race is ' || v_race.status);
  end if;

  if not v_part.connected then
    return jsonb_build_object('ok', false, 'http_status', 409, 'error', 'Disconnected participant must reconnect before submitting progress');
  end if;

  v_starts_at := coalesce(v_race.starts_at, v_race.created_at);
  if v_now < v_starts_at - interval '500 milliseconds' then
    return jsonb_build_object('ok', false, 'http_status', 409, 'error', 'Race countdown has not finished yet');
  end if;

  -- Authoritative monotonic distance & elapsed-time speed ceiling checked against FRESH locked row
  v_requested_dist := greatest(0, least(v_race.total_distance_m, p_distance_remaining_m));
  v_next_dist := greatest(0, least(v_part.distance_remaining_m, v_requested_dist));
  v_delta_dist := v_part.distance_remaining_m - v_next_dist;

  v_ref_at := greatest(v_starts_at, v_part.last_sync_at);
  v_elapsed_sec := greatest(0.5, extract(epoch from (v_now - v_ref_at)));
  v_max_allowed_mps := (greatest(10.0, p_top_speed_kmh) / 3.6) * greatest(1.0, p_speed_multiplier);
  v_max_allowed_delta := v_max_allowed_mps * v_elapsed_sec + greatest(0.0, p_jitter_margin_m);

  if v_delta_dist > v_max_allowed_delta then
    return jsonb_build_object(
      'ok', false,
      'http_status', 422,
      'error', 'Atomic validation rejected speed ceiling: moved ' || round(v_delta_dist)::text || 'm in ' || to_char(v_elapsed_sec, 'FM999990.0') || 's (max ' || round(v_max_allowed_delta)::text || 'm)'
    );
  end if;

  -- Authoritative world displacement & route consistency validation under row lock
  if p_pos_x is not null and p_pos_z is not null and v_part.pos_x is not null and v_part.pos_z is not null then
    v_world_step := sqrt(power(p_pos_x - v_part.pos_x, 2) + power(p_pos_z - v_part.pos_z, 2));
    v_max_world_step := (greatest(10.0, p_top_speed_kmh) / 3.6) * 1.45 * v_elapsed_sec + 18.0;
    if v_world_step > v_max_world_step then
      return jsonb_build_object(
        'ok', false,
        'http_status', 422,
        'error', 'Atomic world teleport rejected: moved ' || round(v_world_step)::text || 'm in ' || to_char(v_elapsed_sec, 'FM999990.0') || 's'
      );
    end if;
    if v_delta_dist > 30.0 and v_delta_dist > v_world_step * greatest(1.0, p_speed_multiplier) + 28.0 then
      return jsonb_build_object(
        'ok', false,
        'http_status', 422,
        'error', 'Atomic consistency rejected: claimed ' || round(v_delta_dist)::text || 'm route gain with only ' || round(v_world_step)::text || 'm world movement'
      );
    end if;
  end if;

  v_finished_at := case when v_next_dist <= 0 then v_now else null end;

  update public.trc_danfo_race_participants
  set
    distance_remaining_m = v_next_dist,
    eta_minutes = greatest(0, p_eta_minutes),
    speed_kmh = greatest(0, least(p_top_speed_kmh * 1.15, p_speed_kmh)),
    route_label = coalesce(p_route_label, route_label),
    pos_x = coalesce(p_pos_x, pos_x),
    pos_y = coalesce(p_pos_y, pos_y),
    pos_z = coalesce(p_pos_z, pos_z),
    heading = coalesce(p_heading, heading),
    last_sync_at = v_now,
    finished_at = coalesce(finished_at, v_finished_at),
    last_progress_seq = greatest(last_progress_seq, coalesce(p_progress_seq, 0)),
    last_tx_id = coalesce(p_tx_id, last_tx_id)
  where room_id = p_room_id and player_id = p_player_id;

  -- Atomically recompute authoritative rankings under the room row lock
  with ranked as (
    select
      player_id,
      row_number() over (
        order by
          (finished_at is null) asc,
          finished_at asc nulls last,
          distance_remaining_m asc,
          joined_at asc
      ) as new_rank
    from public.trc_danfo_race_participants
    where room_id = p_room_id
  )
  update public.trc_danfo_race_participants p
  set rank = r.new_rank
  from ranked r
  where p.room_id = p_room_id and p.player_id = r.player_id;

  select rank into v_rank
  from public.trc_danfo_race_participants
  where room_id = p_room_id and player_id = p_player_id;

  select not exists (
    select 1
    from public.trc_danfo_race_participants
    where room_id = p_room_id
      and not is_simulated_ai
      and finished_at is null
  ) into v_all_humans_done;

  v_next_status := case when v_all_humans_done then 'completed' else v_race.status end;

  update public.trc_danfo_races
  set status = v_next_status, updated_at = v_now
  where room_id = p_room_id;

  return jsonb_build_object(
    'ok', true,
    'http_status', 200,
    'idempotent_replay', false,
    'room_status', v_next_status,
    'rank', v_rank,
    'last_progress_seq', greatest(v_part.last_progress_seq, coalesce(p_progress_seq, 0)),
    'finished_at', v_finished_at
  );
end;
$$;

revoke all on function public.trc_danfo_apply_race_progress_cas(
  text, text, integer, integer, double precision, text, double precision, double precision, double precision, double precision, bigint, text, bigint, double precision, double precision, double precision
) from public, anon, authenticated;

grant execute on function public.trc_danfo_apply_race_progress_cas(
  text, text, integer, integer, double precision, text, double precision, double precision, double precision, double precision, bigint, text, bigint, double precision, double precision, double precision
) to service_role;
