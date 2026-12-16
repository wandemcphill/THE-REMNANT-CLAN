-- Penalty Clash follow-up: a shootout lost to the computer (no winning user) must still count as played and lost.
-- Found by the production smoke run. Replaces trc_pc_finalize_match only; the same fix is folded into 20261350 for fresh installs.

create or replace function public.trc_pc_finalize_match(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m jsonb := p_payload->'match';
  v_id uuid := (v_m->>'id')::uuid;
  v_inserted uuid;
  v_mode text := v_m->>'mode';
  v_uid uuid;
  v_seat text;
  v_counted boolean;
  v_won boolean;
  v_taken integer;
  v_goals integer;
  v_suffered integer;
  v_faced integer;
  v_saves integer;
  v_conceded integer;
  v_channel text;
  v_winner uuid := nullif(v_m->>'winner_user_id', '')::uuid;
  v_session uuid := nullif(v_m->>'career_session_id', '')::uuid;
  v_tournament uuid := nullif(v_m->>'tournament_id', '')::uuid;
  v_fixture text := nullif(v_m->>'fixture_key', '');
  v_reason text := v_m->>'completed_reason';
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if v_id is null then
    raise exception 'match.id required';
  end if;

  insert into public.trc_pc_matches (
    id, mode, ranked, rated, rules_version, home_user_id, away_user_id, home_ai, away_ai, home_team, away_team,
    home_score, away_score, winner_user_id, winner_seat, completed_reason, penalties_per_team, sudden_death,
    attempt_count, room_id, tournament_id, fixture_key, career_session_id, environment, ball_skin, created_at, completed_at
  ) values (
    v_id, v_mode, coalesce((v_m->>'ranked')::boolean, false), coalesce((v_m->>'rated')::boolean, false),
    v_m->>'rules_version',
    nullif(v_m->>'home_user_id', '')::uuid, nullif(v_m->>'away_user_id', '')::uuid,
    nullif(v_m->>'home_ai', ''), nullif(v_m->>'away_ai', ''), v_m->>'home_team', v_m->>'away_team',
    (v_m->>'home_score')::smallint, (v_m->>'away_score')::smallint,
    v_winner, nullif(v_m->>'winner_seat', ''), v_reason,
    (v_m->>'penalties_per_team')::smallint, coalesce((v_m->>'sudden_death')::boolean, false),
    (v_m->>'attempt_count')::smallint,
    nullif(v_m->>'room_id', '')::uuid, v_tournament, v_fixture, v_session,
    coalesce(v_m->'environment', '{"timeOfDay":"day","season":"summer"}'::jsonb),
    coalesce(nullif(v_m->>'ball_skin', ''), 'classic_white'),
    coalesce((v_m->>'created_at')::timestamptz, now()), coalesce((v_m->>'completed_at')::timestamptz, now())
  )
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    return jsonb_build_object('finalized', false, 'already', true, 'match_id', v_id);
  end if;

  insert into public.trc_pc_attempts (
    match_id, attempt_no, seat, phase, shooter_user_id, keeper_user_id, shooter_id, keeper_id, shooter_zone,
    keeper_zone, outcome, shot_technique, dominant_foot, run_up_style, auto_selected, score_home, score_away, occurred_at
  )
  select v_id, a.attempt_no, a.seat, a.phase, a.shooter_user_id, a.keeper_user_id, a.shooter_id, a.keeper_id,
         a.shooter_zone, a.keeper_zone, a.outcome, a.shot_technique, a.dominant_foot, a.run_up_style,
         coalesce(a.auto_selected, false), a.score_home, a.score_away, coalesce(a.occurred_at, now())
  from jsonb_to_recordset(coalesce(p_payload->'attempts', '[]'::jsonb)) as a(
    attempt_no smallint, seat text, phase text, shooter_user_id uuid, keeper_user_id uuid, shooter_id text,
    keeper_id text, shooter_zone smallint, keeper_zone smallint, outcome text, shot_technique text,
    dominant_foot text, run_up_style text, auto_selected boolean, score_home smallint, score_away smallint,
    occurred_at timestamptz
  );

  insert into public.trc_pc_substitutions (match_id, attempt_no, seat, previous_shooter_id, new_shooter_id, user_id)
  select v_id, s.attempt_no, s.seat, s.previous_shooter_id, s.new_shooter_id, s.user_id
  from jsonb_to_recordset(coalesce(p_payload->'substitutions', '[]'::jsonb)) as s(
    attempt_no smallint, seat text, previous_shooter_id text, new_shooter_id text, user_id uuid
  )
  on conflict do nothing;

  -- Per-participant statistics. A "counted" shootout has a decided winner; drills only add attempt totals.
  foreach v_seat in array array['home', 'away'] loop
    v_uid := nullif(v_m->>(v_seat || '_user_id'), '')::uuid;
    continue when v_uid is null;
    -- A decided shootout counts even when the computer won (winner_user_id is null for an AI seat).
    v_counted := v_reason in ('decided', 'forfeit');
    v_won := v_winner is not null and v_winner = v_uid;
    select
      count(*) filter (where a.seat = v_seat),
      count(*) filter (where a.seat = v_seat and a.outcome = 'GOAL'),
      count(*) filter (where a.seat = v_seat and a.outcome = 'SAVE'),
      count(*) filter (where a.seat <> v_seat),
      count(*) filter (where a.seat <> v_seat and a.outcome = 'SAVE'),
      count(*) filter (where a.seat <> v_seat and a.outcome = 'GOAL')
    into v_taken, v_goals, v_suffered, v_faced, v_saves, v_conceded
    from public.trc_pc_attempts a
    where a.match_id = v_id;

    foreach v_channel in array (case when v_mode = 'practice' then array['practice'] else array[v_mode, 'overall'] end) loop
      perform public.trc_pc_bump_stats(v_uid, v_channel, v_counted and v_mode <> 'practice', v_won,
        v_taken, v_goals, v_suffered, v_faced, v_saves, v_conceded);
    end loop;
  end loop;

  -- Tournament fixture result (atomic with the match record).
  if v_tournament is not null and v_fixture is not null then
    update public.trc_pc_tournament_fixtures f
       set status = 'completed',
           winner_user_id = v_winner,
           slot1_score = case when f.slot1_user_id = nullif(v_m->>'home_user_id', '')::uuid
                              then (v_m->>'home_score')::smallint else (v_m->>'away_score')::smallint end,
           slot2_score = case when f.slot2_user_id = nullif(v_m->>'away_user_id', '')::uuid
                              then (v_m->>'away_score')::smallint else (v_m->>'home_score')::smallint end,
           arena_match_id = v_id
     where f.tournament_id = v_tournament and f.fixture_key = v_fixture and f.status <> 'completed';
  end if;

  -- Career session progress (only the human's attempts count).
  if v_session is not null then
    insert into public.trc_pc_career_attempts (
      session_id, attempt_no, user_role, shooter_zone, keeper_zone, outcome, shot_technique, dominant_foot,
      run_up_style, score_after
    )
    select v_session, a.attempt_no,
           case when a.shooter_user_id is not null then 'shooter' else 'goalkeeper' end,
           a.shooter_zone, a.keeper_zone, a.outcome, a.shot_technique, a.dominant_foot, a.run_up_style,
           jsonb_build_object('home', a.score_home, 'away', a.score_away)
    from public.trc_pc_attempts a
    where a.match_id = v_id
    on conflict do nothing;

    update public.trc_pc_career_sessions s
       set status = case when v_reason = 'drill_finished' then 'completed' else 'abandoned' end,
           completed_at = now(),
           goals = (select count(*) from public.trc_pc_career_attempts c
                    where c.session_id = v_session and c.user_role = 'shooter' and c.outcome = 'GOAL'),
           saves = (select count(*) from public.trc_pc_career_attempts c
                    where c.session_id = v_session and c.user_role = 'goalkeeper' and c.outcome = 'SAVE')
     where s.id = v_session and s.status = 'active';
  end if;

  return jsonb_build_object('finalized', true, 'already', false, 'match_id', v_id);
end;
$$;
revoke all on function public.trc_pc_finalize_match(jsonb) from public, anon, authenticated;
grant execute on function public.trc_pc_finalize_match(jsonb) to service_role;
