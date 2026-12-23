-- Scheduled, system-only sponsored giveaway draws.

-- PostgreSQL selects at most one winner per minute using database-side cryptographic randomness.
-- This migration is replay-safe and runs after the admin-wallet finance migration.

ALTER TABLE public.trc_sponsored_giveaways
 ADD COLUMN IF NOT EXISTS draw_started_at timestamptz,
 ADD COLUMN IF NOT EXISTS draw_completed_at timestamptz,
 ADD COLUMN IF NOT EXISTS draw_refunded_amount numeric(24,4) NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS draw_result_note text;

CREATE OR REPLACE VIEW public.trc_sponsored_giveaway_public AS
SELECT id,slug,title,description,
 CASE WHEN is_anonymous THEN 'Anonymous Sponsor'::text ELSE sponsor_name END AS sponsor_name,
 CASE WHEN is_anonymous THEN NULL::text ELSE sponsor_image_url END AS sponsor_image_url,
 prize_pool,winner_count,prize_per_winner,status,draw_at,entries_count,created_at,
 sponsor_url,sponsor_message,is_anonymous,follow_required,
 draw_started_at,draw_completed_at,draw_refunded_amount,draw_result_note
FROM public.trc_sponsored_giveaways
WHERE status=ANY(ARRAY['open'::text,'paused'::text,'drawing'::text,'completed'::text]);

CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_draw_next(p_giveaway_id uuid, p_action_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid := auth.uid();
 v_actor uuid;
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_user uuid;
 v_trc_id text;
 v_username text;
 v_display_name text;
 v_rank integer;
 v_existing public.trc_sponsored_giveaway_winners%rowtype;
 v_txn jsonb;
 v_txn_id uuid;
 v_winner_id uuid;
 v_public_sponsor text;
 v_prize_text text;
 v_body text;
begin
 if coalesce(auth.role(), '') <> 'service_role' and session_user not in ('postgres', 'supabase_admin') then raise exception 'System draw worker required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 v_actor := coalesce(v_uid, v_giveaway.created_by);
 if p_action_id is null then raise exception 'Draw action id required'; end if;

 select * into v_existing
 from public.trc_sponsored_giveaway_winners
 where giveaway_id=p_giveaway_id and draw_action_id=p_action_id;
 if found then
   return jsonb_build_object(
     'completed',v_giveaway.status='completed',
     'winner_id',v_existing.id,
     'winner_number',v_existing.winner_number,
     'winner_trc_id',v_existing.winner_trc_id,
     'prize_amount',v_existing.prize_amount,
     'payout_status',v_existing.payout_status,
     'winners_selected',(select count(*)::int from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id),
     'replayed',true
   );
 end if;

 select count(*)::int into v_rank
 from public.trc_sponsored_giveaway_winners
 where giveaway_id=p_giveaway_id;
 if v_giveaway.status='completed' or v_rank >= v_giveaway.winner_count then
   return jsonb_build_object('completed',true,'winners_selected',v_rank,'replayed',true);
 end if;
 if v_giveaway.status not in ('open','drawing') then raise exception 'Giveaway is not ready for winner selection'; end if;
 if v_giveaway.draw_at is not null and now() < v_giveaway.draw_at then
   raise exception 'Winner generation is scheduled for %',v_giveaway.draw_at;
 end if;

 select e.user_id,p.seal_serial_code,p.username,p.display_name
 into v_user,v_trc_id,v_username,v_display_name
 from public.trc_sponsored_giveaway_entries e
 join public.profiles p on p.id=e.user_id
 where e.giveaway_id=p_giveaway_id
   and not exists (
     select 1 from public.trc_sponsored_giveaway_winners w
     where w.giveaway_id=p_giveaway_id and w.user_id=e.user_id
   )
 order by extensions.gen_random_bytes(16)
 limit 1;
 if v_user is null then raise exception 'No eligible non-winning entries remain'; end if;

 v_rank := v_rank + 1;
 insert into public.trc_sponsored_giveaway_winners(
   giveaway_id,user_id,winner_trc_id,winner_username,winner_display_name,
   draw_action_id,winner_number,prize_amount,ledger_transaction_id,selected_by,payout_status
 ) values (
   p_giveaway_id,v_user,v_trc_id,v_username,v_display_name,
   p_action_id,v_rank,v_giveaway.prize_per_winner,null,v_uid,'pending_verification'
 ) returning id into v_winner_id;

 perform public.trc_coin_ensure_member_classifications(v_user);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'idempotency_key','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'reason','sponsored_giveaway_prize',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_actor,
   'counterparty_user_id',v_user,
   'metadata',jsonb_build_object(
     'giveaway_id',p_giveaway_id,
     'winner_id',v_winner_id,
     'winner_number',v_rank,
     'sponsor_name',case when v_giveaway.is_anonymous then 'Anonymous Sponsor' else v_giveaway.sponsor_name end,
     'winner_name',coalesce(v_display_name,v_username)
   ),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_giveaway.prize_per_winner,'reason','sponsored_giveaway_prize_paid'),
     jsonb_build_object('account_code','user:'||v_user::text||':trc_coin:withdrawable_prize','amount',v_giveaway.prize_per_winner,'reason','sponsored_giveaway_withdrawable_prize')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;

 update public.trc_sponsored_giveaway_winners
 set payout_status='paid',ledger_transaction_id=v_txn_id
 where id=v_winner_id;

 update public.trc_sponsored_giveaways
 set status=case when v_rank >= winner_count then 'completed' else 'drawing' end,
     draw_completed_at=case when v_rank >= winner_count then now() else draw_completed_at end,
     draw_result_note=case when v_rank >= winner_count
       then 'All scheduled winners were selected automatically.'
       else draw_result_note end,
     updated_at=now()
 where id=p_giveaway_id;

 v_public_sponsor := case when v_giveaway.is_anonymous then 'Anonymous Sponsor' else v_giveaway.sponsor_name end;
 v_prize_text := trim(to_char(v_giveaway.prize_per_winner,'FM999999999999990'));
 v_body := coalesce(v_display_name,v_username,'A TRC member')||' won '||v_prize_text||
   ' TRC Coin (₦'||v_prize_text||') in the '||v_giveaway.title||' sponsored giveaway. The prize has been credited to the winner’s Withdrawable Prize wallet.';

 perform public.trc_notify(
   v_user,null,'sponsored_giveaway_result','You won — your TRC Coin prize is credited',
   v_prize_text||' TRC Coin (₦'||v_prize_text||') has been credited to your Withdrawable Prize wallet. You can sell it through the P2P marketplace.',
   'sponsored_giveaway',p_giveaway_id,
   jsonb_build_object(
     'url','/marketplace/sell?asset=trc_coin',
     'giveaway_url','/giveaways/'||v_giveaway.slug,
     'winner_number',v_rank,
     'prize_amount',v_giveaway.prize_per_winner,
     'payout_status','paid'
   ),
   'sponsored-giveaway-paid:'||v_winner_id::text
 );

 insert into public.trc_giveaway_gifter_contributions(
   sponsor_name,sponsor_user_id,is_anonymous,prize_type,amount_ngn,trc_coin_equivalent,
   source_giveaway_id,source_winner_id,created_by
 ) values (
   v_public_sponsor,v_giveaway.sponsor_user_id,v_giveaway.is_anonymous,
   'trc_coin',v_giveaway.prize_per_winner,v_giveaway.prize_per_winner,
   p_giveaway_id,v_winner_id,v_actor
 ) on conflict (source_winner_id) do nothing;

 -- Platform-wide public event; the giveaway page adds direct winner/profile links.
 insert into public.broadcasts(
   author_id,title,body,category,action_label,action_url,is_live_ticker
 ) values (
   v_actor,'Sponsored giveaway winner announced',v_body,'giveaway',
   'View giveaway winners','/giveaways/'||v_giveaway.slug,true
 );

 return jsonb_build_object(
   'completed',v_rank >= v_giveaway.winner_count,
   'winner_id',v_winner_id,
   'winner_number',v_rank,
   'winner_user_id',v_user,
   'winner_username',v_username,
   'winner_display_name',v_display_name,
   'winner_trc_id',v_trc_id,
   'prize_amount',v_giveaway.prize_per_winner,
   'payout_status','paid',
   'ledger_transaction_id',v_txn_id,
   'winners_selected',v_rank,
   'replayed',false
 );
end;
$function$;


CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_process_due_draws(p_limit integer DEFAULT 20)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare
 v_limit int := least(greatest(coalesce(p_limit,20),1),100);
 v_run uuid; r record; v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_remaining_entries int; v_winners int; v_paid numeric(24,4); v_remaining numeric(24,4);
 v_destination text; v_actor uuid; v_txn jsonb; v_result jsonb;
 v_ok int:=0; v_fail int:=0; v_last_error text;
begin
 if coalesce(auth.role(),'') <> 'service_role' and session_user not in ('postgres','supabase_admin') then
   raise exception 'System draw worker required';
 end if;
 v_run := private.trc_finance_job_run_begin('trc-sponsored-giveaway-auto-draw');
 for r in
   select id from public.trc_sponsored_giveaways
   where status in ('open','drawing') and draw_at is not null and draw_at <= now()
   order by draw_at asc,id asc limit v_limit for update skip locked
 loop
  begin
   select * into v_giveaway from public.trc_sponsored_giveaways where id=r.id for update;
   v_actor := coalesce(auth.uid(),v_giveaway.created_by);
   select count(*)::int into v_remaining_entries
   from public.trc_sponsored_giveaway_entries e
   where e.giveaway_id=r.id and not exists (
     select 1 from public.trc_sponsored_giveaway_winners w
     where w.giveaway_id=r.id and w.user_id=e.user_id
   );
   if v_remaining_entries>0 and
      (select count(*) from public.trc_sponsored_giveaway_winners where giveaway_id=r.id)<v_giveaway.winner_count then
     if v_giveaway.status='open' then
       update public.trc_sponsored_giveaways set status='drawing',draw_started_at=now(),updated_at=now() where id=r.id;
     end if;
     -- One system-selected winner per minute lets members watch each result arrive.
     v_result := public.trc_sponsored_giveaway_draw_next(r.id,gen_random_uuid());
     v_ok:=v_ok+1;
   else
     select count(*)::int,coalesce(sum(prize_amount),0)
       into v_winners,v_paid
     from public.trc_sponsored_giveaway_winners where giveaway_id=r.id;
     v_remaining:=greatest(v_giveaway.prize_pool-v_paid,0);
     if v_remaining>0 then
       v_destination:=case when v_giveaway.funding_source='member_wallet'
         then 'user:'||v_giveaway.sponsor_user_id::text||':trc_coin'
         else 'platform:trc_coin:treasury' end;
       perform set_config('trc.finance_rpc','1',true);
       v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
         'reference','community-giveaway-auto-refund:'||r.id::text,
         'idempotency_key','community-giveaway-auto-refund:'||r.id::text,
         'reason','sponsored_giveaway_auto_refund',
         'source_tag','community_sponsored_giveaway',
         'actor_user_id',v_actor,
         'counterparty_user_id',v_giveaway.sponsor_user_id,
         'metadata',jsonb_build_object('giveaway_id',r.id,
           'reason',case when v_winners=0 then 'no_eligible_entries' else 'all_eligible_entries_drawn' end,
           'winners_paid',v_winners),
         'postings',jsonb_build_array(
           jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_remaining,'reason','sponsored_giveaway_unused_pool_return'),
           jsonb_build_object('account_code',v_destination,'amount',v_remaining,'reason','sponsored_giveaway_unused_pool_refund')
         )
       ));
     end if;
     update public.trc_sponsored_giveaways
     set status='completed',draw_completed_at=now(),draw_refunded_amount=v_remaining,
         draw_result_note=case
           when v_winners=0 then 'No eligible entries were received by the cutoff. The full prize pool was returned to the funding source.'
           when v_winners<winner_count then 'All eligible entries were drawn automatically. The unused prize balance was returned to the funding source.'
           else 'All scheduled winners were selected automatically.'
         end,
         updated_at=now()
     where id=r.id;
     insert into public.broadcasts(author_id,title,body,category,action_label,action_url,is_live_ticker)
     values(v_actor,'Sponsored giveaway draw completed',
       case
         when v_winners=0 then 'The '||v_giveaway.title||' reached its scheduled cutoff without eligible entries. The full prize pool was returned to its funding source.'
         when v_winners<v_giveaway.winner_count then 'The '||v_giveaway.title||' has drawn all eligible entrants automatically. The unused prize balance was returned to its funding source.'
         else 'The '||v_giveaway.title||' system draw is complete. All scheduled winners have been announced.'
       end,
       'giveaway','View giveaway results','/giveaways/'||v_giveaway.slug,true);
     v_ok:=v_ok+1;
     v_result:=jsonb_build_object('giveaway_id',r.id,'completed',true,'winners_paid',v_winners,'refunded_amount',v_remaining);
   end if;
  exception when others then
   v_fail:=v_fail+1; v_last_error:=SQLERRM;
  end;
 end loop;
 v_result:=jsonb_build_object('processed',v_ok,'failed',v_fail,'last_error',v_last_error);
 perform private.trc_finance_job_run_finish(v_run,v_fail=0,v_result,v_last_error);
 return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_enter(p_giveaway_id uuid, p_follow_acknowledged boolean DEFAULT false, p_action_handle text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid := auth.uid();
 v_status text;
 v_draw_at timestamptz;
 v_entry_id uuid;
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 select status, draw_at into v_status, v_draw_at
 from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
 if v_draw_at is not null and now() >= v_draw_at then raise exception 'Entries are closed; the automatic system draw is starting'; end if;
 if not exists (
   select 1 from public.trc_account_age_attestations a
   where a.user_id=v_uid and a.status in ('attested','staff_resolved')
     and a.date_of_birth <= (current_date - interval '18 years')::date
 ) then raise exception 'You must have a valid 18+ age declaration on your TRC account to enter'; end if;
 insert into public.trc_sponsored_giveaway_entries(
   giveaway_id,user_id,sponsor_follow_acknowledged,sponsor_action_handle
 ) values (p_giveaway_id,v_uid,false,null)
 on conflict (giveaway_id,user_id) do nothing returning id into v_entry_id;
 if v_entry_id is null then return jsonb_build_object('entered',true,'already_entered',true); end if;
 update public.trc_sponsored_giveaways
 set entries_count=entries_count+1,updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('entered',true,'already_entered',false,'follow_required',false);
end;
$function$;


CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_set_draw_at(p_giveaway_id uuid, p_draw_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid();
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if p_draw_at is not null and p_draw_at < now() then raise exception 'Draw time must be in the future'; end if;
 update public.trc_sponsored_giveaways set draw_at=p_draw_at,updated_at=now()
 where id=p_giveaway_id and status='open';
 if not found then raise exception 'Giveaway is not open for scheduling'; end if;
 return jsonb_build_object('giveaway_id',p_giveaway_id,'draw_at',p_draw_at);
end;
$function$;


CREATE OR REPLACE FUNCTION public.trc_sponsored_giveaway_admin_cancel(p_giveaway_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_uid uuid := auth.uid();
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_winners integer;
 v_paid numeric(24,4);
 v_remaining numeric(24,4);
 v_destination text;
 v_txn jsonb;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if nullif(trim(p_reason),'') is null then raise exception 'Cancellation reason required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found or v_giveaway.status not in ('open','paused') then raise exception 'Giveaway cannot be cancelled once the system draw has started'; end if;
 if v_giveaway.draw_at is not null and now() >= v_giveaway.draw_at then raise exception 'Giveaway cannot be cancelled after the scheduled draw cutoff'; end if;
 select count(*)::int,coalesce(sum(prize_amount),0) into v_winners,v_paid
 from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id;
 v_remaining := greatest(v_giveaway.prize_pool-v_paid,0);
 if v_remaining>0 then
   v_destination := case when v_giveaway.funding_source='member_wallet'
     then 'user:'||v_giveaway.sponsor_user_id::text||':trc_coin'
     else 'platform:trc_coin:treasury' end;
   perform set_config('trc.finance_rpc','1',true);
   v_txn := public.trc_coin_post_transaction(jsonb_build_object(
     'reference','community-giveaway-cancel-refund:'||p_giveaway_id::text,
     'idempotency_key','community-giveaway-cancel-refund:'||p_giveaway_id::text,
     'reason','sponsored_giveaway_cancel_refund',
     'source_tag','community_sponsored_giveaway',
     'actor_user_id',v_uid,
     'counterparty_user_id',v_giveaway.sponsor_user_id,
     'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'reason',trim(p_reason),'winners_already_paid',v_winners),
     'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_remaining,'reason','cancelled_giveaway_reserve_return'),
       jsonb_build_object('account_code',v_destination,'amount',v_remaining,'reason','cancelled_giveaway_refund')
     )
   ));
 end if;
 update public.trc_sponsored_giveaways set status='cancelled',updated_at=now() where id=p_giveaway_id;
 return jsonb_build_object('giveaway_id',p_giveaway_id,'status','cancelled','winners_paid',v_winners,'refunded_amount',v_remaining);
end;
$function$;

REVOKE ALL ON FUNCTION public.trc_sponsored_giveaway_draw_next(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trc_sponsored_giveaway_draw_next(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.trc_sponsored_giveaway_process_due_draws(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trc_sponsored_giveaway_process_due_draws(integer) TO service_role;

DO $schedule$
DECLARE v_job_id bigint;
BEGIN
 SELECT jobid INTO v_job_id FROM cron.job WHERE jobname='trc-sponsored-giveaway-auto-draw';
 IF v_job_id IS NOT NULL THEN PERFORM cron.unschedule(v_job_id); END IF;
 PERFORM cron.schedule('trc-sponsored-giveaway-auto-draw','* * * * *',
   'select public.trc_sponsored_giveaway_process_due_draws(20);');
END;
$schedule$;
