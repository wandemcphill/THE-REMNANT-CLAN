-- Community-sponsored TRC Coin giveaways.
-- Separate from legacy giveaways and the paid /raffle draw engine.
create table if not exists public.trc_sponsored_giveaways (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  sponsor_name text not null,
  sponsor_user_id uuid references public.profiles(id) on delete set null,
  sponsor_image_url text,
  prize_pool numeric(24,4) not null check (prize_pool >= 20000),
  winner_count integer not null check (winner_count between 1 and 100),
  prize_per_winner numeric(24,4) not null check (prize_per_winner > 0),
  funding_source text not null check (funding_source in ('member_wallet','platform_cash')),
  funding_reference text,
  funding_transaction_id uuid references public.trc_coin_transactions(id),
  status text not null default 'open' check (status in ('draft','open','paused','drawing','completed','cancelled')),
  draw_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trc_sponsored_giveaway_pool_split_chk
    check (round(prize_per_winner * winner_count, 4) = prize_pool)
);

create table if not exists public.trc_sponsored_giveaway_entries (
  id uuid primary key default gen_random_uuid(),
  giveaway_id uuid not null references public.trc_sponsored_giveaways(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete restrict,
  entered_at timestamptz not null default now(),
  unique (giveaway_id, user_id)
);

create table if not exists public.trc_sponsored_giveaway_winners (
  id uuid primary key default gen_random_uuid(),
  giveaway_id uuid not null references public.trc_sponsored_giveaways(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  winner_number integer not null check (winner_number > 0),
  prize_amount numeric(24,4) not null check (prize_amount > 0),
  ledger_transaction_id uuid not null references public.trc_coin_transactions(id),
  selected_by uuid references public.profiles(id) on delete set null,
  selected_at timestamptz not null default now(),
  unique (giveaway_id, user_id),
  unique (giveaway_id, winner_number)
);

create index if not exists trc_sponsored_giveaways_public_idx
  on public.trc_sponsored_giveaways(status, created_at desc);
create index if not exists trc_sponsored_giveaway_entries_giveaway_idx
  on public.trc_sponsored_giveaway_entries(giveaway_id, entered_at);

insert into public.trc_coin_accounts(code, account_kind, allow_negative, metadata)
values ('platform:trc_coin:sponsored_giveaway_pool','prize_payable',false,'{"purpose":"segregated funded community sponsored giveaway reserve"}'::jsonb)
on conflict (code) do nothing;

alter table public.trc_sponsored_giveaways enable row level security;
alter table public.trc_sponsored_giveaway_entries enable row level security;
alter table public.trc_sponsored_giveaway_winners enable row level security;

drop policy if exists trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways;
create policy trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways
 for select to anon, authenticated using (status in ('open','paused','drawing','completed'));
drop policy if exists trc_sponsored_entries_own_read on public.trc_sponsored_giveaway_entries;
create policy trc_sponsored_entries_own_read on public.trc_sponsored_giveaway_entries
 for select to authenticated using (user_id = auth.uid() or (select private.is_admin()));
drop policy if exists trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners;
create policy trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners
 for select to anon, authenticated using (true);

revoke all on public.trc_sponsored_giveaways from anon, authenticated;
revoke all on public.trc_sponsored_giveaway_entries from anon, authenticated;
revoke all on public.trc_sponsored_giveaway_winners from anon, authenticated;
grant select on public.trc_sponsored_giveaways to anon, authenticated;
grant select on public.trc_sponsored_giveaway_entries to authenticated;
grant select on public.trc_sponsored_giveaway_winners to anon, authenticated;

create or replace function public.trc_sponsored_giveaway_create(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_title text := nullif(trim(p_payload->>'title'),'');
 v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_payload->>'slug'),''), gen_random_uuid()::text), '[^a-z0-9-]+','-','g'));
 v_sponsor text := nullif(trim(p_payload->>'sponsor_name'),'');
 v_pool numeric(24,4) := round((p_payload->>'prize_pool')::numeric,4);
 v_winners integer := (p_payload->>'winner_count')::integer;
 v_each numeric(24,4);
 v_txn jsonb;
 v_txn_id uuid;
 v_id uuid;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 if v_title is null or v_sponsor is null then raise exception 'Title and sponsor name are required'; end if;
 if v_pool is null or v_pool < 20000 or v_pool <> trunc(v_pool) then raise exception 'Minimum sponsorship is 20,000 whole TRC Coin'; end if;
 if v_winners is null or v_winners < 1 or v_winners > 100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_pool * 10000, v_winners) <> 0 then raise exception 'Prize pool must divide evenly across the selected winners'; end if;
 v_each := v_pool / v_winners;
 perform public.trc_coin_ensure_member_classifications(v_uid);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-fund:'||v_slug,
   'idempotency_key','community-giveaway-fund:'||v_slug,
   'reason','sponsored_giveaway_funding',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'metadata',jsonb_build_object('sponsor_name',v_sponsor,'slug',v_slug),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_pool,'reason','community_giveaway_sponsorship'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_pool,'reason','community_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaways(slug,title,description,sponsor_name,sponsor_user_id,sponsor_image_url,prize_pool,winner_count,prize_per_winner,funding_source,funding_transaction_id,created_by)
 values (v_slug,v_title,coalesce(p_payload->>'description',''),v_sponsor,v_uid,nullif(p_payload->>'sponsor_image_url',''),v_pool,v_winners,v_each,'member_wallet',v_txn_id,v_uid)
 returning id into v_id;
 return jsonb_build_object('giveaway_id',v_id,'slug',v_slug,'prize_pool',v_pool,'winner_count',v_winners,'prize_per_winner',v_each,'status','open');
end;
$$;

create or replace function public.trc_sponsored_giveaway_create_cash_backed(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_title text := nullif(trim(p_payload->>'title'),'');
 v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_payload->>'slug'),''), gen_random_uuid()::text), '[^a-z0-9-]+','-','g'));
 v_sponsor text := nullif(trim(p_payload->>'sponsor_name'),'');
 v_pool numeric(24,4) := round((p_payload->>'prize_pool')::numeric,4);
 v_winners integer := (p_payload->>'winner_count')::integer;
 v_each numeric(24,4);
 v_receipt text := nullif(trim(p_payload->>'funding_reference'),'');
 v_txn jsonb;
 v_txn_id uuid;
 v_id uuid;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if v_title is null or v_sponsor is null or v_receipt is null then raise exception 'Title, sponsor and cash receipt reference are required'; end if;
 if v_pool is null or v_pool < 20000 or v_pool <> trunc(v_pool) then raise exception 'Minimum sponsored prize pool is 20,000 whole TRC Coin'; end if;
 if v_winners is null or v_winners < 1 or v_winners > 100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_pool * 10000, v_winners) <> 0 then raise exception 'Prize pool must divide evenly across the selected winners'; end if;
 v_each := v_pool / v_winners;
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-cash:'||v_slug,
   'idempotency_key','community-giveaway-cash:'||v_slug,
   'reason','sponsored_giveaway_external_cash_backing',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'external_reference',v_receipt,
   'metadata',jsonb_build_object('sponsor_name',v_sponsor,'slug',v_slug,'cash_equivalent_ngn',v_pool,'funding_reference',v_receipt),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:treasury','amount',-v_pool,'reason','cash_backed_prize_pool_from_existing_treasury_inventory'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_pool,'reason','cash_backed_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaways(slug,title,description,sponsor_name,prize_pool,winner_count,prize_per_winner,funding_source,funding_reference,funding_transaction_id,created_by)
 values (v_slug,v_title,coalesce(p_payload->>'description',''),v_sponsor,v_pool,v_winners,v_each,'platform_cash',v_receipt,v_txn_id,v_uid)
 returning id into v_id;
 return jsonb_build_object('giveaway_id',v_id,'slug',v_slug,'prize_pool',v_pool,'winner_count',v_winners,'prize_per_winner',v_each,'status','open','funding_source','platform_cash');
end;
$$;

create or replace function public.trc_sponsored_giveaway_enter(p_giveaway_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_status text;
 v_existing uuid;
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 select status into v_status from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
 if not exists (
   select 1 from public.trc_account_age_attestations a
   where a.user_id=v_uid and a.status in ('attested','staff_resolved')
     and a.date_of_birth <= (current_date - interval '18 years')::date
 ) then raise exception 'You must have a valid 18+ age declaration on your TRC account to enter'; end if;
 insert into public.trc_sponsored_giveaway_entries(giveaway_id,user_id)
 values (p_giveaway_id,v_uid)
 on conflict (giveaway_id,user_id) do nothing
 returning id into v_existing;
 if v_existing is null then
   return jsonb_build_object('entered',true,'already_entered',true);
 end if;
 return jsonb_build_object('entered',true,'already_entered',false);
end;
$$;

create or replace function public.trc_sponsored_giveaway_draw_next(p_giveaway_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_user uuid;
 v_rank integer;
 v_txn jsonb;
 v_txn_id uuid;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 select count(*)::int into v_rank from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id;
 if v_giveaway.status='completed' or v_rank >= v_giveaway.winner_count then
   return jsonb_build_object('completed',true,'winners_selected',v_rank,'replayed',true);
 end if;
 if v_giveaway.status not in ('open','drawing') then raise exception 'Giveaway is not ready for winner selection'; end if;
 select e.user_id into v_user
 from public.trc_sponsored_giveaway_entries e
 where e.giveaway_id=p_giveaway_id
   and not exists (select 1 from public.trc_sponsored_giveaway_winners w where w.giveaway_id=p_giveaway_id and w.user_id=e.user_id)
 order by extensions.gen_random_bytes(16)
 limit 1;
 if v_user is null then raise exception 'No eligible non-winning entries remain'; end if;
 v_rank := v_rank + 1;
 perform public.trc_coin_ensure_member_classifications(v_user);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'idempotency_key','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'reason','sponsored_giveaway_prize',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'counterparty_user_id',v_user,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'winner_number',v_rank,'sponsor_name',v_giveaway.sponsor_name),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_giveaway.prize_per_winner,'reason','sponsored_giveaway_prize_paid'),
     jsonb_build_object('account_code','user:'||v_user::text||':trc_coin:withdrawable_prize','amount',v_giveaway.prize_per_winner,'reason','sponsored_giveaway_withdrawable_prize')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaway_winners(giveaway_id,user_id,winner_number,prize_amount,ledger_transaction_id,selected_by)
 values (p_giveaway_id,v_user,v_rank,v_giveaway.prize_per_winner,v_txn_id,v_uid);
 update public.trc_sponsored_giveaways
 set status=case when v_rank >= winner_count then 'completed' else 'drawing' end,
     updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('completed',v_rank >= v_giveaway.winner_count,'winner_number',v_rank,'winner_user_id',v_user,'prize_amount',v_giveaway.prize_per_winner,'winners_selected',v_rank,'replayed',false);
end;
$$;

revoke all on function public.trc_sponsored_giveaway_create(jsonb) from public, anon;
revoke all on function public.trc_sponsored_giveaway_create_cash_backed(jsonb) from public, anon;
revoke all on function public.trc_sponsored_giveaway_enter(uuid) from public, anon;
revoke all on function public.trc_sponsored_giveaway_draw_next(uuid) from public, anon;
grant execute on function public.trc_sponsored_giveaway_create(jsonb) to authenticated;
grant execute on function public.trc_sponsored_giveaway_create_cash_backed(jsonb) to authenticated;
grant execute on function public.trc_sponsored_giveaway_enter(uuid) to authenticated;
grant execute on function public.trc_sponsored_giveaway_draw_next(uuid) to authenticated;


-- Public entry totals are denormalised to avoid exposing entrant identities.
alter table public.trc_sponsored_giveaways
  add column if not exists entries_count integer not null default 0 check (entries_count >= 0);

create or replace function public.trc_sponsored_giveaway_enter(p_giveaway_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_status text;
 v_entry_id uuid;
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 select status into v_status from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
 if not exists (
   select 1 from public.trc_account_age_attestations a
   where a.user_id=v_uid and a.status in ('attested','staff_resolved')
     and a.date_of_birth <= (current_date - interval '18 years')::date
 ) then raise exception 'You must have a valid 18+ age declaration on your TRC account to enter'; end if;
 insert into public.trc_sponsored_giveaway_entries(giveaway_id,user_id)
 values (p_giveaway_id,v_uid)
 on conflict (giveaway_id,user_id) do nothing
 returning id into v_entry_id;
 if v_entry_id is null then
   return jsonb_build_object('entered',true,'already_entered',true);
 end if;
 update public.trc_sponsored_giveaways set entries_count=entries_count+1,updated_at=now() where id=p_giveaway_id;
 return jsonb_build_object('entered',true,'already_entered',false);
end;
$$;

create or replace function public.trc_sponsored_giveaway_admin_update(p_giveaway_id uuid,p_sponsor_name text,p_sponsor_image_url text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 update public.trc_sponsored_giveaways
 set sponsor_name=coalesce(nullif(trim(p_sponsor_name),''),sponsor_name),
     sponsor_image_url=nullif(trim(p_sponsor_image_url),''),
     updated_at=now()
 where id=p_giveaway_id;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 return jsonb_build_object('updated',true,'giveaway_id',p_giveaway_id);
end;
$$;
revoke all on function public.trc_sponsored_giveaway_admin_update(uuid,text,text) from public,anon;
grant execute on function public.trc_sponsored_giveaway_admin_update(uuid,text,text) to authenticated;


-- Member-funded campaigns are held for platform review before entries open.
alter table public.trc_sponsored_giveaways drop constraint if exists trc_sponsored_giveaways_status_check;
alter table public.trc_sponsored_giveaways add constraint trc_sponsored_giveaways_status_check
 check (status in ('draft','pending_review','open','paused','drawing','completed','cancelled'));
drop policy if exists trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways;
create policy trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways
 for select to anon, authenticated
 using (status in ('open','paused','drawing','completed') or sponsor_user_id=auth.uid() or (select private.is_admin()));

create or replace function public.trc_sponsored_giveaway_create(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_title text := nullif(trim(p_payload->>'title'),'');
 v_slug text := lower(regexp_replace(coalesce(nullif(trim(p_payload->>'slug'),''), gen_random_uuid()::text), '[^a-z0-9-]+','-','g'));
 v_sponsor text := nullif(trim(p_payload->>'sponsor_name'),'');
 v_pool numeric(24,4) := round((p_payload->>'prize_pool')::numeric,4);
 v_winners integer := (p_payload->>'winner_count')::integer;
 v_each numeric(24,4);
 v_txn jsonb;
 v_txn_id uuid;
 v_id uuid;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 if v_title is null or v_sponsor is null then raise exception 'Title and sponsor name are required'; end if;
 if v_pool is null or v_pool < 20000 then raise exception 'Minimum sponsorship is 20,000 TRC Coin'; end if;
 if v_winners is null or v_winners < 1 or v_winners > 100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_pool * 10000, v_winners) <> 0 then raise exception 'Prize pool must divide evenly across the selected winners'; end if;
 v_each := v_pool / v_winners;
 perform public.trc_coin_ensure_member_classifications(v_uid);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-fund:'||v_slug,
   'idempotency_key','community-giveaway-fund:'||v_slug,
   'reason','sponsored_giveaway_funding',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'metadata',jsonb_build_object('sponsor_name',v_sponsor,'slug',v_slug),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_pool,'reason','community_giveaway_sponsorship'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_pool,'reason','community_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaways(slug,title,description,sponsor_name,sponsor_user_id,sponsor_image_url,prize_pool,winner_count,prize_per_winner,funding_source,funding_transaction_id,created_by,status)
 values (v_slug,v_title,coalesce(p_payload->>'description',''),v_sponsor,v_uid,nullif(p_payload->>'sponsor_image_url',''),v_pool,v_winners,v_each,'member_wallet',v_txn_id,v_uid,'pending_review')
 returning id into v_id;
 return jsonb_build_object('giveaway_id',v_id,'slug',v_slug,'prize_pool',v_pool,'winner_count',v_winners,'prize_per_winner',v_each,'status','pending_review');
end;
$$;


create or replace function public.trc_sponsored_giveaway_admin_review(p_giveaway_id uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_txn jsonb;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found or v_giveaway.status <> 'pending_review' then raise exception 'Giveaway is not awaiting review'; end if;
 if p_approve then
   update public.trc_sponsored_giveaways set status='open',updated_at=now() where id=p_giveaway_id;
   return jsonb_build_object('giveaway_id',p_giveaway_id,'status','open');
 end if;
 if v_giveaway.funding_source='member_wallet' then
   perform set_config('trc.finance_rpc','1',true);
   v_txn := public.trc_coin_post_transaction(jsonb_build_object(
     'reference','community-giveaway-refund:'||p_giveaway_id::text,
     'idempotency_key','community-giveaway-refund:'||p_giveaway_id::text,
     'reason','sponsored_giveaway_refund',
     'source_tag','community_sponsored_giveaway',
     'actor_user_id',v_uid,
     'counterparty_user_id',v_giveaway.sponsor_user_id,
     'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'reason','admin_rejected'),
     'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_giveaway.prize_pool,'reason','rejected_giveaway_refund'),
       jsonb_build_object('account_code','user:'||v_giveaway.sponsor_user_id::text||':trc_coin','amount',v_giveaway.prize_pool,'reason','rejected_giveaway_sponsor_refund')
     )
   ));
 end if;
 update public.trc_sponsored_giveaways set status='cancelled',updated_at=now() where id=p_giveaway_id;
 return jsonb_build_object('giveaway_id',p_giveaway_id,'status','cancelled','refunded',v_giveaway.funding_source='member_wallet');
end;
$$;
revoke all on function public.trc_sponsored_giveaway_admin_review(uuid,boolean) from public,anon;
grant execute on function public.trc_sponsored_giveaway_admin_review(uuid,boolean) to authenticated;


create or replace function public.trc_sponsored_giveaway_set_draw_at(p_giveaway_id uuid,p_draw_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if p_draw_at is not null and p_draw_at < now() then raise exception 'Draw time must be in the future'; end if;
 update public.trc_sponsored_giveaways set draw_at=p_draw_at,updated_at=now()
 where id=p_giveaway_id and status in ('open','drawing');
 if not found then raise exception 'Giveaway is not open for scheduling'; end if;
 return jsonb_build_object('giveaway_id',p_giveaway_id,'draw_at',p_draw_at);
end;
$$;


alter table public.trc_sponsored_giveaway_winners
 add column if not exists draw_action_id uuid;
update public.trc_sponsored_giveaway_winners
 set draw_action_id=gen_random_uuid()
 where draw_action_id is null;
alter table public.trc_sponsored_giveaway_winners
 alter column draw_action_id set not null;
create unique index if not exists trc_sponsored_giveaway_winners_action_id_uidx
 on public.trc_sponsored_giveaway_winners(draw_action_id);

drop function if exists public.trc_sponsored_giveaway_draw_next(uuid);
create function public.trc_sponsored_giveaway_draw_next(p_giveaway_id uuid,p_action_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_user uuid;
 v_trc_id text;
 v_rank integer;
 v_txn jsonb;
 v_txn_id uuid;
 v_existing public.trc_sponsored_giveaway_winners%rowtype;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if p_action_id is null then raise exception 'Draw action id required'; end if;
 select * into v_existing from public.trc_sponsored_giveaway_winners
 where giveaway_id=p_giveaway_id and draw_action_id=p_action_id;
 if found then
   return jsonb_build_object('completed',v_giveaway.status='completed','winner_number',v_existing.winner_number,
     'winner_trc_id',v_existing.winner_trc_id,'prize_amount',v_existing.prize_amount,'winners_selected',
     (select count(*)::int from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id),'replayed',true);
 end if;
 select count(*)::int into v_rank from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id;
 if v_giveaway.status='completed' or v_rank >= v_giveaway.winner_count then
   return jsonb_build_object('completed',true,'winners_selected',v_rank,'replayed',true);
 end if;
 if v_giveaway.status not in ('open','drawing') then raise exception 'Giveaway is not ready for winner selection'; end if;
 if v_giveaway.draw_at is not null and now() < v_giveaway.draw_at then
   raise exception 'Winner generation is scheduled for %',v_giveaway.draw_at;
 end if;
 select e.user_id,p.seal_serial_code into v_user,v_trc_id
 from public.trc_sponsored_giveaway_entries e
 join public.profiles p on p.id=e.user_id
 where e.giveaway_id=p_giveaway_id
   and not exists (select 1 from public.trc_sponsored_giveaway_winners w where w.giveaway_id=p_giveaway_id and w.user_id=e.user_id)
 order by random()
 limit 1;
 if v_user is null then raise exception 'No eligible non-winning entries remain'; end if;
 v_rank := v_rank + 1;
 perform public.trc_coin_ensure_member_classifications(v_user);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'idempotency_key','community-giveaway-prize:'||p_giveaway_id::text||':'||v_rank::text,
   'reason','sponsored_giveaway_prize',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'counterparty_user_id',v_user,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'winner_number',v_rank,'sponsor_name',v_giveaway.sponsor_name),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_giveaway.prize_per_winner,'reason','sponsored_giveaway_prize_paid'),
     jsonb_build_object('account_code','user:'||v_user::text||':trc_coin:withdrawable_prize','amount',v_giveaway.prize_per_winner,'reason','sponsored_giveaway_withdrawable_prize')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaway_winners(giveaway_id,user_id,winner_trc_id,draw_action_id,winner_number,prize_amount,ledger_transaction_id,selected_by)
 values (p_giveaway_id,v_user,v_trc_id,p_action_id,v_rank,v_giveaway.prize_per_winner,v_txn_id,v_uid);
 update public.trc_sponsored_giveaways
 set status=case when v_rank >= winner_count then 'completed' else 'drawing' end,
     updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('completed',v_rank >= v_giveaway.winner_count,'winner_number',v_rank,'winner_user_id',v_user,'prize_amount',v_giveaway.prize_per_winner,'winners_selected',v_rank,'replayed',false);
end;
$$;
revoke all on function public.trc_sponsored_giveaway_set_draw_at(uuid,timestamptz) from public,anon;
grant execute on function public.trc_sponsored_giveaway_set_draw_at(uuid,timestamptz) to authenticated;

alter table public.trc_sponsored_giveaways
 add constraint trc_sponsored_giveaway_whole_coin_amounts_chk
 check (prize_pool=trunc(prize_pool) and prize_per_winner=trunc(prize_per_winner));


-- First cash-backed round: OBA NIMLAN has already paid ₦50,000 to the platform host.
-- This is an internal cash-receipt reference, not a claim that the sponsor bought TRC Coin.
do $$
declare
 v_txn jsonb;
 v_txn_id uuid;
begin
 if not exists (select 1 from public.trc_sponsored_giveaways where slug='oba-nimlan-50000-trc-sponsored-giveaway')
    and coalesce((
      select p.balance from public.trc_coin_accounts a
      left join public.trc_coin_balance_projections p on p.account_id=a.id
      where a.code='platform:trc_coin:treasury'
    ),0) >= 50000 then
   perform set_config('trc.finance_rpc','1',true);
   v_txn := public.trc_coin_post_transaction(jsonb_build_object(
     'reference','community-giveaway-cash:oba-nimlan-50000-trc-sponsored-giveaway',
     'idempotency_key','community-giveaway-cash:oba-nimlan-50000-trc-sponsored-giveaway',
     'reason','sponsored_giveaway_external_cash_backing',
     'source_tag','community_sponsored_giveaway',
     'external_reference','HOST-RECEIVED-OBA-NIMLAN-50000-NGN',
     'metadata',jsonb_build_object(
       'sponsor_name','OBA NIMLAN',
       'cash_received_ngn',50000,
       'cash_equivalent_trc_coin',50000,
       'conversion_rate','1 TRC Coin = 1 NGN',
       'funding_basis','Platform host has already received ₦50,000 cash from OBA NIMLAN; no TRC Coin purchase or sponsor wallet debit.'
     ),
     'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:treasury','amount',-50000,'reason','oba_nimlan_cash_backed_prize_pool_from_existing_treasury_inventory'),
       jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',50000,'reason','oba_nimlan_sponsored_prize_reserve')
     )
   ));
   v_txn_id := (v_txn->>'transaction_id')::uuid;
   insert into public.trc_sponsored_giveaways(
     slug,title,description,sponsor_name,prize_pool,winner_count,prize_per_winner,
     funding_source,funding_reference,funding_transaction_id,status
   ) values (
     'oba-nimlan-50000-trc-sponsored-giveaway',
     'OBA NIMLAN 50,000 TRC Coin Sponsored Giveaway',
     'Free entry. Maximum of five winners, with 10,000 TRC Coin for each winner. One entry per TRC ID. 1 TRC Coin = ₦1. Winners receive withdrawable prize TRC Coin.',
     'OBA NIMLAN',
     50000,5,10000,
     'platform_cash','HOST-RECEIVED-OBA-NIMLAN-50000-NGN',v_txn_id,'open'
   );
 elsif not exists (select 1 from public.trc_sponsored_giveaways where slug='oba-nimlan-50000-trc-sponsored-giveaway') then
   raise notice 'OBA NIMLAN giveaway seed deferred: platform treasury has less than 50,000 TRC Coin; fund the treasury before opening the campaign.';
 end if;
end;
$$;


create or replace function public.trc_sponsored_giveaway_admin_cancel(p_giveaway_id uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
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
 if not found or v_giveaway.status not in ('open','drawing','paused') then raise exception 'Giveaway cannot be cancelled from its current status'; end if;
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
$$;
revoke all on function public.trc_sponsored_giveaway_admin_cancel(uuid,text) from public,anon;
grant execute on function public.trc_sponsored_giveaway_admin_cancel(uuid,text) to authenticated;


-- Public winner view exposes only the TRC ID, not the internal auth/profile UUID.
alter table public.trc_sponsored_giveaway_winners
 add column if not exists winner_trc_id text;
update public.trc_sponsored_giveaway_winners w
set winner_trc_id=p.seal_serial_code
from public.profiles p
where p.id=w.user_id and w.winner_trc_id is null;
alter table public.trc_sponsored_giveaway_winners
 alter column winner_trc_id set not null;
drop policy if exists trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners;
drop policy if exists trc_sponsored_winners_admin_read on public.trc_sponsored_giveaway_winners;
create policy trc_sponsored_winners_admin_read on public.trc_sponsored_giveaway_winners
 for select to authenticated using ((select private.is_admin()));
revoke all on public.trc_sponsored_giveaway_winners from anon,authenticated;
grant select on public.trc_sponsored_giveaway_winners to authenticated;
create or replace view public.trc_sponsored_giveaway_public_winners as
 select giveaway_id,winner_trc_id,winner_number,prize_amount,selected_at
 from public.trc_sponsored_giveaway_winners;
grant select on public.trc_sponsored_giveaway_public_winners to anon,authenticated;


-- Keep funding references and internal sponsor/user IDs private; expose a minimal public campaign view.
drop policy if exists trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways;
drop policy if exists trc_sponsored_giveaways_owner_admin_read on public.trc_sponsored_giveaways;
create policy trc_sponsored_giveaways_owner_admin_read on public.trc_sponsored_giveaways
 for select to authenticated
 using (sponsor_user_id=auth.uid() or (select private.is_admin()));
revoke all on public.trc_sponsored_giveaways from anon,authenticated;
grant select on public.trc_sponsored_giveaways to authenticated;
create or replace view public.trc_sponsored_giveaway_public as
 select id,slug,title,description,sponsor_name,sponsor_image_url,prize_pool,winner_count,
        prize_per_winner,status,draw_at,entries_count,created_at
 from public.trc_sponsored_giveaways
 where status in ('open','paused','drawing','completed');
grant select on public.trc_sponsored_giveaway_public to anon,authenticated;

revoke all on function public.trc_sponsored_giveaway_draw_next(uuid,uuid) from public,anon;
grant execute on function public.trc_sponsored_giveaway_draw_next(uuid,uuid) to authenticated;
