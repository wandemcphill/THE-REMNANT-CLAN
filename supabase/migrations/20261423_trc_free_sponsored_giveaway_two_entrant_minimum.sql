-- Enforce two distinct entrant accounts across free sponsored giveaways.
-- This complements the existing two-person guard on ordinary and paid raffles.
do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.trc_sponsored_giveaway_draw_next(uuid,uuid)'::regprocedure);
  if position('v_distinct_entries' in v_def) = 0 then
    v_old := $old$ v_user uuid;
$old$;
    v_new := $new$ v_user uuid;
 v_distinct_entries integer;
$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway draw_next declaration anchor'; end if;
    v_def := replace(v_def,v_old,v_new);

    v_old := $old$ select e.user_id,p.seal_serial_code,p.username,p.display_name
 into v_user,v_trc_id,v_username,v_display_name$old$;
    v_new := $new$ select count(distinct user_id)::int into v_distinct_entries
 from public.trc_sponsored_giveaway_entries where giveaway_id=p_giveaway_id;
 if v_distinct_entries < 2 then
   raise exception 'At least two distinct accounts must enter before a sponsored giveaway winner can be selected';
 end if;
 select e.user_id,p.seal_serial_code,p.username,p.display_name
 into v_user,v_trc_id,v_username,v_display_name$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway winner selection anchor'; end if;
    v_def := replace(v_def,v_old,v_new);
    execute v_def;
  end if;

  v_def := pg_get_functiondef('public.trc_sponsored_giveaway_process_due_draws(integer)'::regprocedure);
  if position('v_distinct_entries' in v_def) = 0 then
    v_old := $old$ v_remaining_entries int; v_winners int; v_paid numeric(24,4); v_remaining numeric(24,4);$old$;
    v_new := $new$ v_remaining_entries int; v_distinct_entries int; v_winners int; v_paid numeric(24,4); v_remaining numeric(24,4);$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway worker declaration anchor'; end if;
    v_def := replace(v_def,v_old,v_new);

    v_old := $old$   where e.giveaway_id=r.id and not exists (
     select 1 from public.trc_sponsored_giveaway_winners w
     where w.giveaway_id=r.id and w.user_id=e.user_id
   );
   if v_remaining_entries>0 and$old$;
    v_new := $new$   where e.giveaway_id=r.id and not exists (
     select 1 from public.trc_sponsored_giveaway_winners w
     where w.giveaway_id=r.id and w.user_id=e.user_id
   );
   select count(distinct user_id)::int into v_distinct_entries
   from public.trc_sponsored_giveaway_entries where giveaway_id=r.id;
   if v_distinct_entries>=2 and v_remaining_entries>0 and$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway worker entrant-count anchor'; end if;
    v_def := replace(v_def,v_old,v_new);

    v_old := $old$     set status='completed',draw_completed_at=now(),draw_refunded_amount=v_remaining,
         draw_result_note=case
           when v_winners=0 then 'No eligible entries were received by the cutoff. The full prize pool was returned to the funding source.'
           when v_winners<winner_count then 'All eligible entries were drawn automatically. The unused prize balance was returned to the funding source.'
           else 'All scheduled winners were selected automatically.'
         end,$old$;
    v_new := $new$     set status=case when v_distinct_entries<2 then 'cancelled' else 'completed' end,
         draw_completed_at=now(),draw_refunded_amount=v_remaining,
         draw_result_note=case
           when v_distinct_entries<2 then 'Fewer than two distinct accounts entered by the cutoff. The remaining prize pool was returned to the funding source and no further winner was selected.'
           when v_winners=0 then 'No eligible entries were received by the cutoff. The full prize pool was returned to the funding source.'
           when v_winners<winner_count then 'All eligible entries were drawn automatically. The unused prize balance was returned to the funding source.'
           else 'All scheduled winners were selected automatically.'
         end,$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway completion update anchor'; end if;
    v_def := replace(v_def,v_old,v_new);

    v_old := $old$         when v_winners=0 then 'The '||v_giveaway.title||' reached its scheduled cutoff without eligible entries. The full prize pool was returned to its funding source.'
       when v_winners<v_giveaway.winner_count then 'The '||v_giveaway.title||' has drawn all eligible entrants automatically. The unused prize balance was returned to its funding source.'
       else 'The '||v_giveaway.title||' system draw is complete. All scheduled winners have been announced.'$old$;
    v_new := $new$         when v_distinct_entries<2 then 'The '||v_giveaway.title||' did not reach the two-account minimum. No further winner was selected and the remaining prize pool was returned to its funding source.'
       when v_winners=0 then 'The '||v_giveaway.title||' reached its scheduled cutoff without eligible entries. The full prize pool was returned to its funding source.'
       when v_winners<v_giveaway.winner_count then 'The '||v_giveaway.title||' has drawn all eligible entrants automatically. The unused prize balance was returned to its funding source.'
       else 'The '||v_giveaway.title||' system draw is complete. All scheduled winners have been announced.'$new$;
    if position(v_old in v_def) = 0 then raise exception 'Could not locate sponsored giveaway broadcast copy anchor'; end if;
    v_def := replace(v_def,v_old,v_new);
    execute v_def;
  end if;
end
$migration$;
