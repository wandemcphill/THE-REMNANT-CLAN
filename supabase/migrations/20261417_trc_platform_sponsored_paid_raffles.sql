-- Platform-sponsored, paid-entry raffles.
-- Entry fees are held separately from prize funding and never increase the prize pool.
create table if not exists public.trc_platform_sponsored_raffles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  prize_pool numeric(24,4) not null check (prize_pool > 0),
  winner_count integer not null check (winner_count between 1 and 100),
  prize_per_winner numeric(24,4) not null check (prize_per_winner > 0),
  entry_fee numeric(24,4) not null check (entry_fee > 0),
  status text not null default 'draft' check (status in ('draft','open','drawing','completed','cancelled')),
  draw_at timestamptz not null,
  entries_count integer not null default 0 check (entries_count >= 0),
  seed_commit text not null,
  seed_reveal text,
  snapshot_hash text,
  funding_transaction_id uuid not null references public.trc_coin_transactions(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  draw_completed_at timestamptz,
  draw_result_note text,
  constraint trc_platform_raffle_prize_split check (round(prize_per_winner * winner_count,4)=prize_pool)
);

create table if not exists public.trc_platform_sponsored_raffle_entries (
  id uuid primary key default gen_random_uuid(),
  raffle_id uuid not null references public.trc_platform_sponsored_raffles(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  entry_fee numeric(24,4) not null check (entry_fee > 0),
  ledger_transaction_id uuid not null references public.trc_coin_transactions(id),
  entered_at timestamptz not null default now(),
  unique (raffle_id,user_id)
);

create table if not exists public.trc_platform_sponsored_raffle_winners (
  id uuid primary key default gen_random_uuid(),
  raffle_id uuid not null references public.trc_platform_sponsored_raffles(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  winner_number integer not null check (winner_number > 0),
  prize_amount numeric(24,4) not null check (prize_amount > 0),
  ledger_transaction_id uuid not null references public.trc_coin_transactions(id),
  selected_at timestamptz not null default now(),
  unique (raffle_id,user_id),
  unique (raffle_id,winner_number)
);

create table if not exists private.trc_platform_sponsored_raffle_secrets (
  raffle_id uuid primary key references public.trc_platform_sponsored_raffles(id) on delete cascade,
  seed_hex text not null,
  created_at timestamptz not null default now()
);
revoke all on private.trc_platform_sponsored_raffle_secrets from public, anon, authenticated;

insert into public.trc_coin_accounts(code,account_kind,allow_negative,metadata)
values
 ('platform:trc_coin:platform_sponsored_raffle_prizes','prize_payable',false,'{"purpose":"reserved platform-sponsored raffle prize funding"}'::jsonb),
 ('platform:trc_coin:platform_sponsored_raffle_entry_fees','clearing',false,'{"purpose":"temporary escrow for paid raffle entry fees; never part of prize pool"}'::jsonb)
on conflict (code) do nothing;

alter table public.trc_platform_sponsored_raffles enable row level security;
alter table public.trc_platform_sponsored_raffle_entries enable row level security;
alter table public.trc_platform_sponsored_raffle_winners enable row level security;

drop policy if exists platform_sponsored_raffles_public_read on public.trc_platform_sponsored_raffles;
create policy platform_sponsored_raffles_public_read on public.trc_platform_sponsored_raffles
 for select to anon,authenticated using (status in ('open','drawing','completed') or (select private.is_admin()));
drop policy if exists platform_sponsored_raffle_entries_own_read on public.trc_platform_sponsored_raffle_entries;
create policy platform_sponsored_raffle_entries_own_read on public.trc_platform_sponsored_raffle_entries
 for select to authenticated using (user_id=(select auth.uid()) or (select private.is_admin()));
drop policy if exists platform_sponsored_raffle_winners_admin_read on public.trc_platform_sponsored_raffle_winners;
create policy platform_sponsored_raffle_winners_admin_read on public.trc_platform_sponsored_raffle_winners
 for select to authenticated using ((select private.is_admin()) or user_id=(select auth.uid()));

revoke all on public.trc_platform_sponsored_raffles,public.trc_platform_sponsored_raffle_entries,public.trc_platform_sponsored_raffle_winners from anon,authenticated;
grant select on public.trc_platform_sponsored_raffles to anon,authenticated;
grant select on public.trc_platform_sponsored_raffle_entries,public.trc_platform_sponsored_raffle_winners to authenticated;

create or replace function public.trc_platform_sponsored_raffle_create(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_uid uuid := auth.uid();
 v_title text := nullif(trim(p_payload->>'title'),'');
 v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_payload->>'slug'),''),gen_random_uuid()::text),'[^a-z0-9-]+','-','g'));
 v_desc text := coalesce(nullif(trim(p_payload->>'description'),''),'');
 v_prize numeric(24,4) := round((p_payload->>'prize_pool')::numeric,4);
 v_winners int := (p_payload->>'winner_count')::int;
 v_fee numeric(24,4) := round((p_payload->>'entry_fee')::numeric,4);
 v_draw timestamptz := (p_payload->>'draw_at')::timestamptz;
 v_each numeric(24,4);
 v_seed text := encode(extensions.gen_random_bytes(32),'hex');
 v_commit text;
 v_balance numeric(24,4);
 v_txn jsonb;
 v_id uuid;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if v_title is null or length(v_title)>120 then raise exception 'Title is required (maximum 120 characters)'; end if;
 if v_prize is null or v_prize<=0 or v_prize<>trunc(v_prize) then raise exception 'Prize pool must be a positive whole TRC amount'; end if;
 if v_winners is null or v_winners<1 or v_winners>100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_prize*10000,v_winners)<>0 then raise exception 'Prize pool must divide evenly across winners'; end if;
 if v_fee is null or v_fee<=0 or v_fee<>trunc(v_fee) then raise exception 'Entry requirement must be a positive whole TRC amount'; end if;
 if v_draw is null or v_draw<=now() then raise exception 'Draw date and time must be in the future'; end if;
 v_each:=v_prize/v_winners;
 v_commit:=encode(extensions.digest(convert_to(v_seed,'UTF8'),'sha256'),'hex');

 select coalesce(bp.balance,0) into v_balance
 from public.trc_coin_accounts a left join public.trc_coin_balance_projections bp on bp.account_id=a.id
 where a.code='platform:trc_coin:treasury' for update of a;
 if coalesce(v_balance,0)<v_prize then raise exception 'Insufficient platform treasury balance to fund this prize pool'; end if;

 perform set_config('trc.finance_rpc','1',true);
 v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
  'idempotency_key','platform-sponsored-raffle-fund:'||v_slug,
  'reference','PLATFORM-RAFFLE-FUND-'||substr(md5(v_slug),1,20),
  'reason','platform_sponsored_raffle_prize_funding',
  'source_tag','platform_sponsored_raffle',
  'actor_user_id',v_uid,
  'metadata',jsonb_build_object('slug',v_slug,'prize_pool',v_prize,'winner_count',v_winners),
  'postings',jsonb_build_array(
   jsonb_build_object('account_code','platform:trc_coin:treasury','amount',-v_prize,'reason','platform_raffle_prize_reserve'),
   jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',v_prize,'reason','platform_raffle_prize_reserve')
  )
 ));
 insert into public.trc_platform_sponsored_raffles(slug,title,description,prize_pool,winner_count,prize_per_winner,entry_fee,status,draw_at,seed_commit,funding_transaction_id,created_by)
 values(v_slug,v_title,v_desc,v_prize,v_winners,v_each,v_fee,'open',v_draw,v_commit,(v_txn->>'transaction_id')::uuid,v_uid)
 returning id into v_id;
 insert into private.trc_platform_sponsored_raffle_secrets(raffle_id,seed_hex) values(v_id,v_seed);
 return jsonb_build_object('raffle_id',v_id,'slug',v_slug,'prize_pool',v_prize,'winner_count',v_winners,'prize_per_winner',v_each,'entry_fee',v_fee,'draw_at',v_draw,'status','open','seed_commit',v_commit);
end;
$$;
revoke all on function public.trc_platform_sponsored_raffle_create(jsonb) from public,anon;
grant execute on function public.trc_platform_sponsored_raffle_create(jsonb) to authenticated;

create or replace function public.trc_platform_sponsored_raffle_enter(p_raffle_id uuid)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 v_uid uuid := auth.uid();
 v_raffle public.trc_platform_sponsored_raffles%rowtype;
 v_balance numeric(24,4);
 v_txn jsonb;
 v_entry uuid;
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 if not private.trc_account_has_18plus_attestation(v_uid) then raise exception 'You must confirm that you are 18 or older on your TRC account before entering'; end if;
 select * into v_raffle from public.trc_platform_sponsored_raffles where id=p_raffle_id for update;
 if not found then raise exception 'Platform-sponsored raffle not found'; end if;
 if v_raffle.status<>'open' or now()>=v_raffle.draw_at then raise exception 'Entries are closed for this raffle'; end if;
 if exists(select 1 from public.trc_platform_sponsored_raffle_entries where raffle_id=p_raffle_id and user_id=v_uid) then
  return jsonb_build_object('entered',true,'already_entered',true,'entry_fee',v_raffle.entry_fee);
 end if;
 perform public.trc_coin_ensure_user_accounts(v_uid,false);
 select coalesce(bp.balance,0) into v_balance
 from public.trc_coin_accounts a join public.trc_coin_balance_projections bp on bp.account_id=a.id
 where a.code='user:'||v_uid::text||':trc_coin' for update of a,bp;
 if coalesce(v_balance,0)<v_raffle.entry_fee then raise exception 'Insufficient Ordinary TRC Coin. Required: % TRC',v_raffle.entry_fee; end if;
 perform set_config('trc.finance_rpc','1',true);
 v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
  'idempotency_key','platform-sponsored-raffle-entry:'||p_raffle_id::text||':'||v_uid::text,
  'reference','PLATFORM-RAFFLE-ENTRY-'||substr(md5(p_raffle_id::text||':'||v_uid::text),1,24),
  'reason','platform_sponsored_raffle_entry_fee',
  'source_tag','platform_sponsored_raffle',
  'actor_user_id',v_uid,
  'metadata',jsonb_build_object('raffle_id',p_raffle_id,'entry_fee',v_raffle.entry_fee,'prize_pool_excluded',true),
  'postings',jsonb_build_array(
   jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_raffle.entry_fee,'reason','platform_raffle_entry_debit'),
   jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_entry_fees','amount',v_raffle.entry_fee,'reason','platform_raffle_entry_fee_held_separately')
  )
 ));
 insert into public.trc_platform_sponsored_raffle_entries(raffle_id,user_id,entry_fee,ledger_transaction_id)
 values(p_raffle_id,v_uid,v_raffle.entry_fee,(v_txn->>'transaction_id')::uuid)
 returning id into v_entry;
 update public.trc_platform_sponsored_raffles set entries_count=entries_count+1,updated_at=now() where id=p_raffle_id;
 return jsonb_build_object('entered',true,'already_entered',false,'entry_id',v_entry,'entry_fee',v_raffle.entry_fee);
end;
$$;
revoke all on function public.trc_platform_sponsored_raffle_enter(uuid) from public,anon;
grant execute on function public.trc_platform_sponsored_raffle_enter(uuid) to authenticated;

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
 if coalesce(auth.role(),'')<>'service_role' and session_user not in ('postgres','supabase_admin') then raise exception 'System draw worker required'; end if;
 v_run:=private.trc_finance_job_run_begin('trc-platform-sponsored-raffle-auto-draw');
 for r in select id from public.trc_platform_sponsored_raffles where status='open' and draw_at<=now() order by draw_at,id limit v_limit for update skip locked loop
  begin
   select * into v_raffle from public.trc_platform_sponsored_raffles where id=r.id for update;
   select count(*)::int,coalesce(sum(entry_fee),0) into v_count,v_fee_total from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id;
   select seed_hex into v_seed from private.trc_platform_sponsored_raffle_secrets where raffle_id=r.id;
   if v_seed is null or encode(extensions.digest(convert_to(v_seed,'UTF8'),'sha256'),'hex')<>v_raffle.seed_commit then raise exception 'Raffle seed commitment verification failed'; end if;
   select encode(extensions.digest(convert_to(string_agg(user_id::text,',' order by user_id::text),'UTF8'),'sha256'),'hex')
    into v_hash from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id;
   perform set_config('trc.finance_rpc','1',true);
   if v_count<2 then
    for v_uid in select user_id from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id order by user_id loop
     v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-entry-refund:'||r.id::text||':'||v_uid::text,
      'reference','PLATFORM-RAFFLE-ENTRY-REFUND-'||substr(md5(r.id::text||':'||v_uid::text),1,20),
      'reason','platform_sponsored_raffle_entry_refund','source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,'counterparty_user_id',v_uid,
      'metadata',jsonb_build_object('raffle_id',r.id,'reason','minimum_two_participants_not_met'),
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_entry_fees','amount',-(select entry_fee from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id and user_id=v_uid),'reason','entry_fee_refund'),
       jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',(select entry_fee from public.trc_platform_sponsored_raffle_entries where raffle_id=r.id and user_id=v_uid),'reason','entry_fee_refund')
      )
     ));
    end loop;
    v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-prize-refund:'||r.id::text,
      'reference','PLATFORM-RAFFLE-PRIZE-REFUND-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_prize_refund','source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_raffle.prize_pool,'reason','unused_prize_reserve_return'),
       jsonb_build_object('account_code','platform:trc_coin:treasury','amount',v_raffle.prize_pool,'reason','unused_prize_reserve_return')
      )
    ));
    update public.trc_platform_sponsored_raffles set status='cancelled',seed_reveal=v_seed,snapshot_hash=v_hash,draw_completed_at=now(),draw_result_note='Fewer than two participants. Entry fees were refunded and the prize reserve returned to treasury.',updated_at=now() where id=r.id;
   else
    v_rank:=0;
    for v_uid in
     select e.user_id from public.trc_platform_sponsored_raffle_entries e
     order by extensions.digest(convert_to(v_seed||':'||r.id::text||':'||e.user_id::text,'UTF8'),'sha256')
     limit least(v_raffle.winner_count,v_count)
    loop
     v_rank:=v_rank+1;
     perform public.trc_coin_ensure_member_classifications(v_uid);
     insert into public.trc_coin_accounts(code,owner_user_id,account_kind,asset_unit,allow_negative,metadata)
     values('user:'||v_uid::text||':trc_coin:withdrawable_prize',v_uid,'withdrawable_prize','trc_coin',false,'{"purpose":"raffle prize wallet"}'::jsonb)
     on conflict(code) do nothing;
     insert into public.trc_coin_balance_projections(account_id,balance)
     select id,0 from public.trc_coin_accounts where code='user:'||v_uid::text||':trc_coin:withdrawable_prize'
     on conflict(account_id) do nothing;
     v_txn:=public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-prize:'||r.id::text||':'||v_rank::text,
      'reference','PLATFORM-RAFFLE-WIN-'||substr(md5(r.id::text),1,16)||'-'||v_rank::text,
      'reason','platform_sponsored_raffle_prize','source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,'counterparty_user_id',v_uid,
      'metadata',jsonb_build_object('raffle_id',r.id,'winner_number',v_rank,'seed_commit',v_raffle.seed_commit),
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_raffle.prize_per_winner,'reason','platform_raffle_prize_payout'),
       jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin:withdrawable_prize','amount',v_raffle.prize_per_winner,'reason','platform_raffle_prize_payout')
      )
     ));
     insert into public.trc_platform_sponsored_raffle_winners(raffle_id,user_id,winner_number,prize_amount,ledger_transaction_id)
     values(r.id,v_uid,v_rank,v_raffle.prize_per_winner,(v_txn->>'transaction_id')::uuid);
    end loop;
    v_refund:=v_raffle.prize_pool-(v_rank*v_raffle.prize_per_winner);
    if v_refund>0 then
     perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-unused-prize:'||r.id::text,
      'reference','PLATFORM-RAFFLE-UNUSED-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_unused_prize_return','source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_prizes','amount',-v_refund,'reason','unused_prize_return'),
       jsonb_build_object('account_code','platform:trc_coin:treasury','amount',v_refund,'reason','unused_prize_return')
      )
     ));
    end if;
    if v_fee_total>0 then
     perform public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key','platform-sponsored-raffle-fees-release:'||r.id::text,
      'reference','PLATFORM-RAFFLE-FEES-'||substr(md5(r.id::text),1,20),
      'reason','platform_sponsored_raffle_entry_fees_release','source_tag','platform_sponsored_raffle',
      'actor_user_id',v_raffle.created_by,
      'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:platform_sponsored_raffle_entry_fees','amount',-v_fee_total,'reason','entry_fees_release'),
       jsonb_build_object('account_code','platform:trc_coin:fee','amount',v_fee_total,'reason','entry_fees_release')
      )
     ));
    end if;
    update public.trc_platform_sponsored_raffles set status='completed',seed_reveal=v_seed,snapshot_hash=v_hash,draw_completed_at=now(),draw_result_note='Winners were selected using the committed seed. Entry fees were accounted separately from the prize pool.',updated_at=now() where id=r.id;
   end if;
   v_processed:=v_processed+1;
  exception when others then
   v_failed:=v_failed+1; v_error:=sqlerrm;
  end;
 end loop;
 perform private.trc_finance_job_run_finish(v_run,v_failed=0,jsonb_build_object('processed',v_processed,'failed',v_failed),v_error);
 return jsonb_build_object('processed',v_processed,'failed',v_failed,'last_error',v_error);
end;
$$;
revoke all on function public.trc_platform_sponsored_raffle_process_due_draws(integer) from public,anon,authenticated;
grant execute on function public.trc_platform_sponsored_raffle_process_due_draws(integer) to service_role;

do $$
begin
 if exists(select 1 from cron.job where jobname='trc-platform-sponsored-raffle-auto-draw') then
  perform cron.unschedule('trc-platform-sponsored-raffle-auto-draw');
 end if;
 perform cron.schedule('trc-platform-sponsored-raffle-auto-draw','* * * * *','select public.trc_platform_sponsored_raffle_process_due_draws(20);');
end $$;
