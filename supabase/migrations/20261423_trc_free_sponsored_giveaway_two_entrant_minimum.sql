-- Enforce two distinct entrant accounts across free sponsored giveaways.
-- This complements the existing two-person guard on ordinary raffle settlement
-- and the paid platform-raffle draw worker.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  -- Manual/stepwise winner selection must never bypass the two-person floor.
  v_def := pg_get_functiondef('public.trc_sponsored_giveaway_draw_next(uuid,uuid)'::regprocedure);
  if position('v_distinct_entries' in v_def) = 0 then
    v_old := ' v_user uuid;' || chr(10);
    v_new := ' v_user uuid;' || chr(10) || ' v_distinct_entries integer;' || chr(10);
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway draw_next declaration anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);

    v_old := ' select e.user_id,p.seal_serial_code,p.username,p.display_name' || chr(10) ||
             ' into v_user,v_trc_id,v_username,v_display_name';
    v_new := ' select count(distinct user_id)::int into v_distinct_entries' || chr(10) ||
             ' from public.trc_sponsored_giveaway_entries where giveaway_id=p_giveaway_id;' || chr(10) ||
             ' if v_distinct_entries < 2 then' || chr(10) ||
             '   raise exception ''At least two distinct accounts must enter before a sponsored giveaway winner can be selected'';' || chr(10) ||
             ' end if;' || chr(10) ||
             ' select e.user_id,p.seal_serial_code,p.username,p.display_name' || chr(10) ||
             ' into v_user,v_trc_id,v_username,v_display_name';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway winner selection anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);
    execute v_def;
  end if;

  -- The scheduled worker refunds the unspent sponsored prize reserve and
  -- cancels the draw when fewer than two distinct accounts entered.
  v_def := pg_get_functiondef('public.trc_sponsored_giveaway_process_due_draws(integer)'::regprocedure);
  if position('v_distinct_entries' in v_def) = 0 then
    v_old := ' v_remaining_entries int; v_winners int; v_paid numeric(24,4); v_remaining numeric(24,4);';
    v_new := ' v_remaining_entries int; v_distinct_entries int; v_winners int; v_paid numeric(24,4); v_remaining numeric(24,4);';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway worker declaration anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);

    v_old := '   where e.giveaway_id=r.id and not exists (' || chr(10) ||
             '     select 1 from public.trc_sponsored_giveaway_winners w' || chr(10) ||
             '     where w.giveaway_id=r.id and w.user_id=e.user_id' || chr(10) ||
             '   );' || chr(10) ||
             '   if v_remaining_entries>0 and';
    v_new := '   where e.giveaway_id=r.id and not exists (' || chr(10) ||
             '     select 1 from public.trc_sponsored_giveaway_winners w' || chr(10) ||
             '     where w.giveaway_id=r.id and w.user_id=e.user_id' || chr(10) ||
             '   );' || chr(10) ||
             '   select count(distinct user_id)::int into v_distinct_entries' || chr(10) ||
             '   from public.trc_sponsored_giveaway_entries where giveaway_id=r.id;' || chr(10) ||
             '   if v_distinct_entries>=2 and v_remaining_entries>0 and';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway worker entrant-count anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);

    v_old := "     set status='completed',draw_completed_at=now(),draw_refunded_amount=v_remaining," + chr(10) +
             '         draw_result_note=case' + chr(10) +
             "           when v_winners=0 then 'No eligible entries were received by the cutoff. The full prize pool was returned to the funding source.'" + chr(10) +
             "           when v_winners<winner_count then 'All eligible entries were drawn automatically. The unused prize balance was returned to the funding source.'" + chr(10) +
             "           else 'All scheduled winners were selected automatically.'" + chr(10) +
             '         end,';
    v_new := "     set status=case when v_distinct_entries<2 then 'cancelled' else 'completed' end," +
             '         draw_completed_at=now(),draw_refunded_amount=v_remaining,' + chr(10) +
             '         draw_result_note=case' + chr(10) +
             "           when v_distinct_entries<2 then 'Fewer than two distinct accounts entered by the cutoff. The remaining prize pool was returned to the funding source and no further winner was selected.'" + chr(10) +
             "           when v_winners=0 then 'No eligible entries were received by the cutoff. The full prize pool was returned to the funding source.'" + chr(10) +
             "           when v_winners<winner_count then 'All eligible entries were drawn automatically. The unused prize balance was returned to the funding source.'" + chr(10) +
             "           else 'All scheduled winners were selected automatically.'" + chr(10) +
             '         end,';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway completion update anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);

    v_old := "       when v_winners=0 then 'The '||v_giveaway.title||' reached its scheduled cutoff without eligible entries. The full prize pool was returned to its funding source.'" + chr(10) +
             "       when v_winners<winner_count then 'The '||v_giveaway.title||' has drawn all eligible entrants automatically. The unused prize balance was returned to its funding source.'" + chr(10) +
             "       else 'The '||v_giveaway.title||' system draw is complete. All scheduled winners have been announced.'";
    v_new := "       when v_distinct_entries<2 then 'The '||v_giveaway.title||' did not reach the two-account minimum. No further winner was selected and the remaining prize pool was returned to its funding source.'" + chr(10) +
             "       when v_winners=0 then 'The '||v_giveaway.title||' reached its scheduled cutoff without eligible entries. The full prize pool was returned to its funding source.'" + chr(10) +
             "       when v_winners<winner_count then 'The '||v_giveaway.title||' has drawn all eligible entrants automatically. The unused prize balance was returned to its funding source.'" + chr(10) +
             "       else 'The '||v_giveaway.title||' system draw is complete. All scheduled winners have been announced.'";
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate sponsored giveaway broadcast copy anchor';
    end if;
    v_def := replace(v_def, v_old, v_new);
    execute v_def;
  end if;
end
$migration$;
