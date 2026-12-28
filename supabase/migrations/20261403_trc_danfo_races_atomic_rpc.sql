-- Phase 2 Atomic Server-Authoritative Progress & Ranking RPC for TRC Danfo Races
-- Adds idempotency / monotonic sequence columns and a row-locked transaction function
-- callable EXCLUSIVELY by service_role (never public, anon, or authenticated).
-- Zero changes to trc_coin wallets or career tables.

alter table public.trc_danfo_race_participants
  add column if not exists last_progress_seq bigint not null default 0,
  add column if not exists last_tx_id text;

create or replace function public.trc_danfo_apply_race_progress(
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
  p_tx_id text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_race public.trc_danfo_races%rowtype;
  v_part public.trc_danfo_race_participants%rowtype;
  v_next_dist integer;
  v_now timestamptz := now();
  v_finished_at timestamptz;
  v_all_humans_done boolean;
  v_next_status text;
  v_rank integer;
begin
  -- Row-level lock prevents concurrent finishes from overwriting each other's ranks or status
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

  -- Idempotent replay / already-finished protection (no duplicate finish events!)
  if (p_tx_id is not null and v_part.last_tx_id = p_tx_id)
     or (p_progress_seq > 0 and p_progress_seq <= v_part.last_progress_seq)
     or v_part.finished_at is not null then
    return jsonb_build_object(
      'ok', true,
      'http_status', 200,
      'idempotent_replay', true,
      'room_status', v_race.status,
      'rank', v_part.rank,
      'finished_at', v_part.finished_at
    );
  end if;

  if v_race.status <> 'racing' then
    return jsonb_build_object('ok', false, 'http_status', 409, 'error', 'Cannot submit progress when race is ' || v_race.status);
  end if;

  if not v_part.connected then
    return jsonb_build_object('ok', false, 'http_status', 409, 'error', 'Disconnected participant must reconnect before submitting progress');
  end if;

  v_next_dist := greatest(0, least(v_part.distance_remaining_m, p_distance_remaining_m));
  v_finished_at := case when v_next_dist <= 0 then v_now else null end;

  update public.trc_danfo_race_participants
  set
    distance_remaining_m = v_next_dist,
    eta_minutes = greatest(0, p_eta_minutes),
    speed_kmh = greatest(0, p_speed_kmh),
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
    'finished_at', v_finished_at
  );
end;
$$;

revoke all on function public.trc_danfo_apply_race_progress(
  text, text, integer, integer, double precision, text, double precision, double precision, double precision, double precision, bigint, text
) from public, anon, authenticated;

grant execute on function public.trc_danfo_apply_race_progress(
  text, text, integer, integer, double precision, text, double precision, double precision, double precision, double precision, bigint, text
) to service_role;
