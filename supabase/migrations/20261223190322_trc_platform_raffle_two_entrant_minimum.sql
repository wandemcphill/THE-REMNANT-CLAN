-- Restore the required two-distinct-entrant minimum for paid platform raffles.
-- When fewer than two members enter, refund each entry fee and return the full
-- platform-funded prize reserve to treasury. No winner is selected.

create or replace function public.trc_platform_sponsored_raffle_process_due_draws(p_limit integer default 20)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_limit int:=least(greatest(coalesce(p_limit,20),1),100);
 r record;
 v_raffle public.trc_platform_sponsored_raffles%rowtype;
 v_seed text;
 v_count int;
 v_rank int;
 v_uid uuid;
 v_txn jsonb;
 v_refund numeric(24,4);
 v_fee_total numeric(24,4);
 v_hash text;
 v_processed int:=0;
 v_failed int:=0;
 v_error text;
 v_run uuid;
begin
 if coalesce(auth.role(),'')<>'service_role' and session_user not in ('postgres','supabase_admin') then
  raise exception 'System draw worker required';
 end if;

 v_run:=private.trc_finance_job_run_begin('trc-platform-sponsored-raffle-auto-draw');

 for r in
  select id
  from public.trc_platform_sponsored_raffles
  where status='open' and draw_at<=now()
  order by draw_at,id
  limit v_limit
  for update skip locked
 loop
  begin
   select * into v_raffle
   from public.trc_platform_sponsored_raffles
   where id=r.id
   for update;

   select count(*)::int,coalesce(sum(entry_fee),0)
   into v_count,v_fee_total
   from public.trc_platform_sponsored_raffle_entries
   where raffle_id=r.id;

   select seed_hex into v_seed
   from private.trc_platform_sponsored_raffle_secrets
   where raffle_id=r.id;

   if v_seed is null
      or encode(extensions.digest(convert_to(v_seed,'UTF8'),'sha256'),'hex')<>v_raffle.seed_commit then
    raise exception 'Raffle seed commitment verification failed';
   end if;

   select encode(
     extensions.digest(
       convert_to(coalesce(string_agg(user_id::text,',' order by user_id::text),''),'UTF8'),
       'sha256'
     ),
     'hex'
   )
   into v_hash
   from public.trc_platform_sponsored_raffle_entries
   where raffle_id=r.id;

   perform set_config('trc.finance_rpc','1',true);
   v_rank:=0;

   if v_count<2 then
    -- Fewer than two distinct entrants: refund every collected entry fee first.
    for v_uid in
     select user_id
     from public.trc_platform_sponsored_raffle_entries
     where raffle_id=r.id
     order by user_id
    loop
     perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-entry-refund:'||r.id::text||':'||v_uid::text,
      'reference','PLATFORM-RAFFLE-ENTRY-REFUND-'||substr(md5(r.id::text||':'||v_uid::text),1,20),
      'reason','platform_sponsored_raffle_entry_refund',
      'source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'counterparty_user_id',v_uid,
      'metadata',jsonb_build_object('raffle_id',r.id,'reason','minimum_two_participants_not_met'),
      'postings',jsonb_build_array(
       jsonb_build_object(
        'account_code','platform:trc_coin:platform_sponsored_raffle_entry_fees',
        'amount',-(select entry_fee from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id and user_id=v_uid),
        'reason','entry_fee_refund'
       ),
       jsonb_build_object(
        'account_code','user:'||v_uid::text||':trc_coin',
        'amount',(select entry_fee from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id and user_id=v_uid),
        'reason','entry_fee_refund'
       )
      )
     ));
    end loop;

    -- Return the full reserved prize pool to treasury; no winner is selected.
    perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-prize-refund:'||r.id::text,
      'reference','PLATFORM-RAFFLE-PRIZE-REFUND-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_prize_refund',
      'source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'metadata',jsonb_build_object('raffle_id',r.id,'reason','no_entries_received'),
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_raffle.prize_pool,'reason','unused_prize_reserve_return'),
       jsonb_build_object('account_code','platform:trc_coin:treasury','amount',v_raffle.prize_pool,'reason','unused_prize_reserve_return')
      )
    ));

    update public.trc_platform_sponsored_raffles
    set status='cancelled',
        seed_reveal=v_seed,
        snapshot_hash=v_hash,
        draw_completed_at=now(),
        draw_result_note='Fewer than two distinct entrants joined by the draw cutoff. All entry fees were refunded and the full reserved prize pool was returned to treasury.',
        updated_at=now()
    where id=r.id;
   else
    -- Select up to the configured number of distinct entrants. A single entrant
    -- is a valid draw and may win; no account can occupy more than one slot.
    for v_uid in
     select e.user_id
     from public.trc_platform_sponsored_raffle_entries e
     where e.raffle_id=r.id
     order by
       extensions.digest(convert_to(v_seed||':'||r.id::text||':'||e.user_id::text,'UTF8'),'sha256'),
       e.user_id
     limit least(v_raffle.winner_count,v_count)
    loop
     v_rank:=v_rank+1;
     perform public.trc_coin_ensure_member_classifications(v_uid);

     v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-prize:'||r.id::text||':'||v_rank::text,
      'reference','PLATFORM-RAFFLE-WIN-'||substr(md5(r.id::text),1,16)||'-'||v_rank::text,
      'reason','platform_sponsored_raffle_prize',
      'source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'counterparty_user_id',v_uid,
      'metadata',jsonb_build_object('raffle_id',r.id,'winner_number',v_rank,'seed_commit',v_raffle.seed_commit),
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_raffle.prize_per_winner,'reason','platform_raffle_prize_payout'),
       jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin:withdrawable_prize','amount',v_raffle.prize_per_winner,'reason','platform_raffle_prize_payout')
      )
     ));

     insert into public.trc_platform_sponsored_raffle_winners(
       raffle_id,user_id,winner_number,prize_amount,ledger_transaction_id
     )
     values(
       r.id,v_uid,v_rank,v_raffle.prize_per_winner,(v_txn->>'transaction_id')::uuid
     );
    end loop;

    -- If fewer members entered than winner slots, unused shares return to treasury.
    v_refund:=v_raffle.prize_pool-(v_rank*v_raffle.prize_per_winner);
    if v_refund>0 then
     perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-unused-prize:'||r.id::text,
      'reference','PLATFORM-RAFFLE-UNUSED-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_unused_prize_return',
      'source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_refund,'reason','unused_prize_return'),
       jsonb_build_object('account_code','platform:trc_coin:treasury','amount',v_refund,'reason','unused_prize_return')
      )
     ));
    end if;

    -- Entry fees are released separately after a qualifying draw; they never
    -- pass through the prize-reserve account.
    if v_fee_total>0 then
     perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-fees-release:'||r.id::text,
      'reference','PLATFORM-RAFFLE-FEES-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_entry_fees_release',
      'source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_entry_fees','amount',-v_fee_total,'reason','entry_fees_release'),
       jsonb_build_object('account_code','platform:trc_coin:fee','amount',v_fee_total,'reason','entry_fees_release')
      )
     ));
    end if;

    update public.trc_platform_sponsored_raffles
    set status='completed',
        seed_reveal=v_seed,
        snapshot_hash=v_hash,
        draw_completed_at=now(),
        draw_result_note='Winners were selected using the committed seed. Each entrant could win only once. Entry fees were accounted separately from the prize pool.',
        updated_at=now()
    where id=r.id;
   end if;

   v_processed:=v_processed+1;
  exception when others then
   v_failed:=v_failed+1;
   v_error:=sqlerrm;
  end;
 end loop;

 perform private.trc_finance_job_run_finish(
   v_run,
   v_failed=0,
   jsonb_build_object('processed',v_processed,'failed',v_failed),
   v_error
 );
 return jsonb_build_object('processed',v_processed,'failed',v_failed,'last_error',v_error);
end;
$$;

revoke all on function public.trc_platform_sponsored_raffle_process_due_draws(integer) from public,anon,authenticated;
grant execute on function public.trc_platform_sponsored_raffle_process_due_draws(integer) to service_role;

