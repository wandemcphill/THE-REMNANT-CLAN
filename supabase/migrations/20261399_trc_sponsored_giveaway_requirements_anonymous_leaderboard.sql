-- Sponsored giveaway requirements, winner verification, anonymous sponsorship and gifter leaderboard.

-- Member-funded campaigns wait for admin approval before opening.
alter table public.trc_sponsored_giveaways
  drop constraint if exists trc_sponsored_giveaways_status_check;
alter table public.trc_sponsored_giveaways
  add constraint trc_sponsored_giveaways_status_check
  check (status in ('draft','pending_review','open','paused','drawing','completed','cancelled'));
alter table public.trc_sponsored_giveaways
  add column if not exists sponsor_url text,
  add column if not exists sponsor_message text not null default '',
  add column if not exists is_anonymous boolean not null default false,
  add column if not exists follow_required boolean not null default false;

alter table public.trc_sponsored_giveaway_entries
  add column if not exists sponsor_follow_acknowledged boolean not null default false,
  add column if not exists sponsor_action_handle text;
alter table public.trc_sponsored_giveaway_winners
  add column if not exists sponsor_action_handle text;

alter table public.trc_sponsored_giveaway_winners
  alter column ledger_transaction_id drop not null,
  add column if not exists payout_status text not null default 'pending_verification',
  add column if not exists follow_verified_at timestamptz,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add constraint trc_sponsored_winner_payout_status_chk
    check (payout_status in ('pending_verification','paid','forfeited'));

alter table public.trc_notifications drop constraint if exists trc_notifications_kind_check;
alter table public.trc_notifications add constraint trc_notifications_kind_check check (kind in (
  'gift_received','comment','like','vote','follow','entry_featured','campaign_reward',
  'competition_status','live_alert','raffle_result','arena_result','sponsor_message',
  'communication','milestone','dm_request','dm_accepted','sticker_pack_gift',
  'challenge_invite','level_up','gifter_tier_up','box_game_winner','p2p_trade',
  'connections','ajo','sponsored_giveaway_result'
));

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
 v_url text := nullif(trim(p_payload->>'sponsor_url'),'');
 v_message text := coalesce(nullif(trim(p_payload->>'sponsor_message'),''),'');
 v_anon boolean := coalesce((p_payload->>'is_anonymous')::boolean,false);
 v_follow boolean := coalesce((p_payload->>'follow_required')::boolean,false);
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 if v_title is null or (v_sponsor is null and not v_anon) then raise exception 'Title and sponsor name are required unless sponsorship is anonymous'; end if;
 if v_pool is null or v_pool < 20000 or v_pool <> trunc(v_pool) then raise exception 'Minimum sponsorship is 20,000 whole TRC Coin'; end if;
 if v_winners is null or v_winners < 1 or v_winners > 100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_pool * 10000, v_winners) <> 0 then raise exception 'Prize pool must divide evenly across the selected winners'; end if;
 if v_url is not null and v_url !~* '^https?://' then raise exception 'Sponsor URL must be an http or https link'; end if;
 if v_follow and v_url is null then raise exception 'A sponsor URL is required when a follow action is required'; end if;
 v_each := v_pool / v_winners;
 perform public.trc_coin_ensure_member_classifications(v_uid);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-fund:'||v_slug,'idempotency_key','community-giveaway-fund:'||v_slug,
   'reason','sponsored_giveaway_funding','source_tag','community_sponsored_giveaway','actor_user_id',v_uid,
   'metadata',jsonb_build_object('sponsor_name',coalesce(v_sponsor,'Anonymous Sponsor'),'slug',v_slug),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_pool,'reason','community_giveaway_sponsorship'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_pool,'reason','community_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaways(
   slug,title,description,sponsor_name,sponsor_user_id,sponsor_image_url,prize_pool,winner_count,
   prize_per_winner,funding_source,funding_transaction_id,created_by,status,sponsor_url,
   sponsor_message,is_anonymous,follow_required
 ) values (
   v_slug,v_title,coalesce(p_payload->>'description',''),coalesce(v_sponsor,'Anonymous Sponsor'),v_uid,
   case when v_anon then null else nullif(p_payload->>'sponsor_image_url','') end,
   v_pool,v_winners,v_each,'member_wallet',v_txn_id,v_uid,'pending_review',v_url,v_message,v_anon,v_follow
 ) returning id into v_id;
 return jsonb_build_object('giveaway_id',v_id,'slug',v_slug,'prize_pool',v_pool,'winner_count',v_winners,'prize_per_winner',v_each,'status','pending_review');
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
 v_url text := nullif(trim(p_payload->>'sponsor_url'),'');
 v_message text := coalesce(nullif(trim(p_payload->>'sponsor_message'),''),'');
 v_anon boolean := coalesce((p_payload->>'is_anonymous')::boolean,false);
 v_follow boolean := coalesce((p_payload->>'follow_required')::boolean,false);
 v_txn jsonb;
 v_txn_id uuid;
 v_id uuid;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if v_title is null or (v_sponsor is null and not v_anon) or v_receipt is null then raise exception 'Title, sponsor and cash receipt reference are required'; end if;
 if v_pool is null or v_pool < 20000 or v_pool <> trunc(v_pool) then raise exception 'Minimum sponsored prize pool is 20,000 whole TRC Coin'; end if;
 if v_winners is null or v_winners < 1 or v_winners > 100 then raise exception 'Winner count must be between 1 and 100'; end if;
 if mod(v_pool * 10000, v_winners) <> 0 then raise exception 'Prize pool must divide evenly across the selected winners'; end if;
 if v_url is not null and v_url !~* '^https?://' then raise exception 'Sponsor URL must be an http or https link'; end if;
 if v_follow and v_url is null then raise exception 'A sponsor URL is required when a follow action is required'; end if;
 v_each := v_pool / v_winners;
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-cash:'||v_slug,'idempotency_key','community-giveaway-cash:'||v_slug,
   'reason','sponsored_giveaway_external_cash_backing','source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,'external_reference',v_receipt,
   'metadata',jsonb_build_object('sponsor_name',coalesce(v_sponsor,'Anonymous Sponsor'),'slug',v_slug,'cash_equivalent_ngn',v_pool,'funding_reference',v_receipt),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:treasury','amount',-v_pool,'reason','cash_backed_prize_pool_from_existing_treasury_inventory'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_pool,'reason','cash_backed_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 insert into public.trc_sponsored_giveaways(
   slug,title,description,sponsor_name,prize_pool,winner_count,prize_per_winner,
   funding_source,funding_reference,funding_transaction_id,created_by,status,
   sponsor_url,sponsor_message,is_anonymous,follow_required
 ) values (
   v_slug,v_title,coalesce(p_payload->>'description',''),coalesce(v_sponsor,'Anonymous Sponsor'),
   v_pool,v_winners,v_each,'platform_cash',v_receipt,v_txn_id,v_uid,'open',
   v_url,v_message,v_anon,v_follow
 ) returning id into v_id;
 return jsonb_build_object('giveaway_id',v_id,'slug',v_slug,'prize_pool',v_pool,'winner_count',v_winners,'prize_per_winner',v_each,'status','open','funding_source','platform_cash');
end;
$$;

drop function if exists public.trc_sponsored_giveaway_enter(uuid);
drop function if exists public.trc_sponsored_giveaway_enter(uuid,boolean);
create function public.trc_sponsored_giveaway_enter(
 p_giveaway_id uuid,p_follow_acknowledged boolean default false,p_action_handle text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_status text;
 v_follow_required boolean;
 v_entry_id uuid;
 v_handle text := nullif(trim(p_action_handle),'');
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 select status,follow_required into v_status,v_follow_required
 from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
 if not exists (
   select 1 from public.trc_account_age_attestations a
   where a.user_id=v_uid and a.status in ('attested','staff_resolved')
     and a.date_of_birth <= (current_date - interval '18 years')::date
 ) then raise exception 'You must have a valid 18+ age declaration on your TRC account to enter'; end if;
 if v_follow_required and p_follow_acknowledged is not true then
   raise exception 'You must confirm that you have followed the sponsor account before entering';
 end if;
 if v_follow_required and v_handle is null then
   raise exception 'Enter your TikTok username so the sponsor can verify your follow';
 end if;
 insert into public.trc_sponsored_giveaway_entries(giveaway_id,user_id,sponsor_follow_acknowledged,sponsor_action_handle)
 values (p_giveaway_id,v_uid,v_follow_required and p_follow_acknowledged,v_handle)
 on conflict (giveaway_id,user_id) do nothing returning id into v_entry_id;
 if v_entry_id is null then return jsonb_build_object('entered',true,'already_entered',true); end if;
 update public.trc_sponsored_giveaways set entries_count=entries_count+1,updated_at=now() where id=p_giveaway_id;
 return jsonb_build_object('entered',true,'already_entered',false,'follow_acknowledged',v_follow_required and p_follow_acknowledged);
end;
$$;

create or replace function public.trc_sponsored_giveaway_draw_next(p_giveaway_id uuid,p_action_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_giveaway public.trc_sponsored_giveaways%rowtype;
 v_user uuid;
 v_trc_id text;
 v_action_handle text;
 v_rank integer;
 v_existing public.trc_sponsored_giveaway_winners%rowtype;
 v_txn jsonb;
 v_txn_id uuid;
 v_winner_id uuid;
 v_body text;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if p_action_id is null then raise exception 'Draw action id required'; end if;
 select * into v_existing from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id and draw_action_id=p_action_id;
 if found then
   return jsonb_build_object('completed',v_giveaway.status='completed','winner_number',v_existing.winner_number,
     'winner_trc_id',v_existing.winner_trc_id,'prize_amount',v_existing.prize_amount,'payout_status',v_existing.payout_status,
     'winners_selected',(select count(*)::int from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id),'replayed',true);
 end if;
 select count(*)::int into v_rank from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id;
 if v_giveaway.status='completed' or v_rank >= v_giveaway.winner_count then
   return jsonb_build_object('completed',true,'winners_selected',v_rank,'replayed',true);
 end if;
 if v_giveaway.status not in ('open','drawing') then raise exception 'Giveaway is not ready for winner selection'; end if;
 if v_giveaway.draw_at is not null and now() < v_giveaway.draw_at then raise exception 'Winner generation is scheduled for %',v_giveaway.draw_at; end if;
 select e.user_id,p.seal_serial_code,e.sponsor_action_handle into v_user,v_trc_id,v_action_handle
 from public.trc_sponsored_giveaway_entries e join public.profiles p on p.id=e.user_id
 where e.giveaway_id=p_giveaway_id
   and not exists (select 1 from public.trc_sponsored_giveaway_winners w where w.giveaway_id=p_giveaway_id and w.user_id=e.user_id)
 order by extensions.gen_random_bytes(16) limit 1;
 if v_user is null then raise exception 'No eligible non-winning entries remain'; end if;
 v_rank := v_rank + 1;
 insert into public.trc_sponsored_giveaway_winners(
   giveaway_id,user_id,winner_trc_id,sponsor_action_handle,draw_action_id,winner_number,prize_amount,ledger_transaction_id,selected_by,payout_status
 ) values (
   p_giveaway_id,v_user,v_trc_id,v_action_handle,p_action_id,v_rank,v_giveaway.prize_per_winner,null,v_uid,
   case when v_giveaway.follow_required then 'pending_verification' else 'pending_verification' end
 ) returning id into v_winner_id;
 update public.trc_sponsored_giveaways set status=case when v_rank >= winner_count then 'completed' else 'drawing' end,updated_at=now()
 where id=p_giveaway_id;
 v_body := case when v_giveaway.follow_required
   then 'You were selected as a winner for '||v_giveaway.title||'. Your '||trim(to_char(v_giveaway.prize_per_winner,'FM999999999999990'))||
        ' TRC Coin prize is held pending sponsor-follow verification. Open the giveaway to review the requirement.'
   else 'You were selected as a winner for '||v_giveaway.title||'. Your prize is awaiting payout processing.'
 end;
 perform public.trc_notify(
   v_user,null,'sponsored_giveaway_result','You won a sponsored giveaway',v_body,
   'sponsored_giveaway',p_giveaway_id,
   jsonb_build_object('url','/giveaways/'||v_giveaway.slug,'winner_number',v_rank,'prize_amount',v_giveaway.prize_per_winner,'payout_status','pending_verification'),
   'sponsored-giveaway-selected:'||v_winner_id::text
 );
 if not v_giveaway.follow_required then
   perform public.trc_sponsored_giveaway_verify_winner(p_giveaway_id,v_winner_id,true);
 end if;
 return jsonb_build_object('completed',v_rank >= v_giveaway.winner_count,'winner_id',v_winner_id,'winner_number',v_rank,'winner_user_id',v_user,
   'winner_trc_id',v_trc_id,'prize_amount',v_giveaway.prize_per_winner,
   'payout_status',case when v_giveaway.follow_required then 'pending_verification' else 'paid' end,'winners_selected',v_rank,'replayed',false);
end;
$$;

create or replace function public.trc_sponsored_giveaway_verify_winner(
 p_giveaway_id uuid,p_winner_id uuid,p_follow_verified boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_g public.trc_sponsored_giveaways%rowtype;
 v_w public.trc_sponsored_giveaway_winners%rowtype;
 v_txn jsonb;
 v_txn_id uuid;
 v_destination text;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_g from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 select * into v_w from public.trc_sponsored_giveaway_winners
 where giveaway_id=p_giveaway_id and id=p_winner_id for update;
 if not found then raise exception 'Winner not found'; end if;
 if v_w.payout_status='paid' then return jsonb_build_object('paid',true,'replayed',true,'prize_amount',v_w.prize_amount); end if;
 if v_w.payout_status='forfeited' then raise exception 'Winner prize has already been forfeited'; end if;
 if v_g.follow_required and p_follow_verified is not true then
   v_destination := case when v_g.funding_source='member_wallet'
     then 'user:'||v_g.sponsor_user_id::text||':trc_coin' else 'platform:trc_coin:treasury' end;
   perform set_config('trc.finance_rpc','1',true);
   v_txn := public.trc_coin_post_transaction(jsonb_build_object(
     'reference','community-giveaway-forfeit:'||v_w.id::text,
     'idempotency_key','community-giveaway-forfeit:'||v_w.id::text,
     'reason','sponsored_giveaway_prize_forfeited','source_tag','community_sponsored_giveaway',
     'actor_user_id',v_uid,'counterparty_user_id',v_g.sponsor_user_id,
     'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'winner_id',v_w.id,'reason','sponsor_follow_not_verified'),
     'postings',jsonb_build_array(
       jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_w.prize_amount,'reason','unverified_winner_prize_return'),
       jsonb_build_object('account_code',v_destination,'amount',v_w.prize_amount,'reason','unverified_winner_prize_refund')
     )
   ));
   update public.trc_sponsored_giveaway_winners set payout_status='forfeited',verified_by=v_uid,follow_verified_at=null where id=v_w.id;
   perform public.trc_notify(v_w.user_id,null,'sponsored_giveaway_result','Giveaway prize not approved',
     'The sponsor-follow requirement could not be verified, so this giveaway prize will not be paid.',
     'sponsored_giveaway',p_giveaway_id,jsonb_build_object('url','/giveaways/'||v_g.slug,'payout_status','forfeited'),
     'sponsored-giveaway-forfeited:'||v_w.id::text);
   return jsonb_build_object('paid',false,'forfeited',true,'prize_amount',v_w.prize_amount);
 end if;
 perform public.trc_coin_ensure_member_classifications(v_w.user_id);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-prize:'||p_giveaway_id::text||':'||v_w.winner_number::text,
   'idempotency_key','community-giveaway-prize:'||p_giveaway_id::text||':'||v_w.winner_number::text,
   'reason','sponsored_giveaway_prize','source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,'counterparty_user_id',v_w.user_id,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'winner_number',v_w.winner_number,'sponsor_name',case when v_g.is_anonymous then 'Anonymous Sponsor' else v_g.sponsor_name end),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_w.prize_amount,'reason','sponsored_giveaway_prize_paid'),
     jsonb_build_object('account_code','user:'||v_w.user_id::text||':trc_coin:withdrawable_prize','amount',v_w.prize_amount,'reason','sponsored_giveaway_withdrawable_prize')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 update public.trc_sponsored_giveaway_winners
 set payout_status='paid',ledger_transaction_id=v_txn_id,verified_by=v_uid,
     follow_verified_at=case when v_g.follow_required then now() else null end
 where id=v_w.id;
 perform public.trc_notify(v_w.user_id,null,'sponsored_giveaway_result','Your TRC Coin prize has been credited',
   trim(to_char(v_w.prize_amount,'FM999999999999990'))||' TRC Coin (₦'||trim(to_char(v_w.prize_amount,'FM999999999999990'))||
   ') has been credited to your Withdrawable Prize wallet. Tap to sell it to a verified trader on the P2P marketplace.',
   'sponsored_giveaway',p_giveaway_id,
   jsonb_build_object('url','/marketplace/sell?asset=trc_coin','winner_number',v_w.winner_number,'prize_amount',v_w.prize_amount,'payout_status','paid'),
   'sponsored-giveaway-paid:'||v_w.id::text
 );
 insert into public.trc_giveaway_gifter_contributions(
   sponsor_name,sponsor_user_id,is_anonymous,prize_type,amount_ngn,trc_coin_equivalent,
   source_giveaway_id,source_winner_id,created_by
 ) values (
   case when v_g.is_anonymous then 'Anonymous Sponsor' else v_g.sponsor_name end,
   v_g.sponsor_user_id,v_g.is_anonymous,'trc_coin',v_w.prize_amount,v_w.prize_amount,
   p_giveaway_id,v_w.id,v_uid
 ) on conflict (source_winner_id) do nothing;
 return jsonb_build_object('paid',true,'replayed',false,'prize_amount',v_w.prize_amount,'ledger_transaction_id',v_txn_id);
end;
$$;

create table if not exists public.trc_giveaway_gifter_contributions (
 id uuid primary key default gen_random_uuid(),
 sponsor_name text not null,
 sponsor_user_id uuid references public.profiles(id) on delete set null,
 is_anonymous boolean not null default false,
 prize_type text not null check (prize_type in ('trc_coin','recharge_card','other')),
 amount_ngn numeric(24,2) not null check (amount_ngn > 0),
 trc_coin_equivalent numeric(24,4) not null check (trc_coin_equivalent > 0),
 source_giveaway_id uuid references public.trc_sponsored_giveaways(id) on delete set null,
 source_winner_id uuid unique references public.trc_sponsored_giveaway_winners(id) on delete set null,
 reference text,
 created_by uuid references public.profiles(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table public.trc_giveaway_gifter_contributions enable row level security;
revoke all on public.trc_giveaway_gifter_contributions from anon,authenticated;
grant select on public.trc_giveaway_gifter_contributions to authenticated;

create or replace view public.trc_giveaway_gifter_leaderboard as
 select
   case when bool_or(is_anonymous) then 'Anonymous Gifter' else max(sponsor_name) end as sponsor_name,
   sum(trc_coin_equivalent) as total_trc_coin,
   sum(amount_ngn) as total_naira_value,
   count(*)::integer as gifts_count
 from public.trc_giveaway_gifter_contributions
 group by case when is_anonymous then 'anonymous'
               else 'member:'||coalesce(sponsor_user_id::text,sponsor_name) end
 order by sum(trc_coin_equivalent) desc;
grant select on public.trc_giveaway_gifter_leaderboard to anon,authenticated;

create unique index if not exists trc_giveaway_gifter_external_reference_uidx
 on public.trc_giveaway_gifter_contributions(reference) where reference is not null;

-- Existing recharge-card giveaway winners are automatically counted at the PIN's face value.
create or replace function private.trg_trc_giveaway_gifter_recharge_pin()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
 v_sponsor uuid;
 v_name text;
 v_value numeric(24,2);
begin
 if new.winner_user_id is null or new.revealed_at is null or new.winner_user_id is not distinct from old.winner_user_id then
   return new;
 end if;
 select g.created_by,coalesce(p.display_name,p.username,'TRC member')
 into v_sponsor,v_name
 from public.giveaways g
 left join public.profiles p on p.id=g.created_by
 where g.id=new.giveaway_id and g.giveaway_type='recharge_card';
 v_value := nullif(regexp_replace(coalesce(new.denomination,''),'[^0-9.]','','g'),'')::numeric(24,2);
 if v_value is null or v_value<=0 then return new; end if;
 insert into public.trc_giveaway_gifter_contributions(
   sponsor_name,sponsor_user_id,is_anonymous,prize_type,amount_ngn,trc_coin_equivalent,
   reference,created_by
 ) values (
   coalesce(v_name,'TRC member'),v_sponsor,false,'recharge_card',v_value,v_value,
   'recharge-pin:'||new.id::text,v_sponsor
 ) on conflict (reference) where reference is not null do nothing;
 return new;
end;
$$;

insert into public.trc_giveaway_gifter_contributions(
 sponsor_name,sponsor_user_id,is_anonymous,prize_type,amount_ngn,trc_coin_equivalent,reference,created_by
)
select coalesce(p.display_name,p.username,'TRC member'),g.created_by,false,'recharge_card',
       nullif(regexp_replace(coalesce(rp.denomination,''),'[^0-9.]','','g'),'')::numeric(24,2),
       nullif(regexp_replace(coalesce(rp.denomination,''),'[^0-9.]','','g'),'')::numeric(24,2),
       'recharge-pin:'||rp.id::text,g.created_by
from public.recharge_pins rp
join public.giveaways g on g.id=rp.giveaway_id
left join public.profiles p on p.id=g.created_by
where rp.winner_user_id is not null and rp.revealed_at is not null and g.giveaway_type='recharge_card'
  and nullif(regexp_replace(coalesce(rp.denomination,''),'[^0-9.]','','g'),'') is not null
  and nullif(regexp_replace(coalesce(rp.denomination,''),'[^0-9.]','','g'),'')::numeric>0
on conflict (reference) where reference is not null do nothing;

drop trigger if exists trg_trc_giveaway_gifter_recharge_pin on public.recharge_pins;
create trigger trg_trc_giveaway_gifter_recharge_pin
 after update of winner_user_id on public.recharge_pins
 for each row execute function private.trg_trc_giveaway_gifter_recharge_pin();

create or replace function public.trc_giveaway_gifter_record_external(
 p_sponsor_name text,p_amount_ngn numeric,p_prize_type text,p_reference text default null,p_is_anonymous boolean default false
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if nullif(trim(p_sponsor_name),'') is null then raise exception 'Sponsor name required'; end if;
 if p_amount_ngn is null or p_amount_ngn <= 0 then raise exception 'Prize value must be positive'; end if;
 if p_prize_type not in ('recharge_card','other') then raise exception 'External prize type must be recharge_card or other'; end if;
 insert into public.trc_giveaway_gifter_contributions(
  sponsor_name,is_anonymous,prize_type,amount_ngn,trc_coin_equivalent,reference,created_by
 ) values (
  case when p_is_anonymous then 'Anonymous Sponsor' else trim(p_sponsor_name) end,
  p_is_anonymous,p_prize_type,p_amount_ngn,p_amount_ngn,p_reference,v_uid
 ) returning id into v_id;
 return jsonb_build_object('recorded',true,'contribution_id',v_id,'trc_coin_equivalent',p_amount_ngn);
end;
$$;

-- Public campaign view keeps internal funding and account references private.
create or replace view public.trc_sponsored_giveaway_public as
 select id,slug,title,description,
        case when is_anonymous then 'Anonymous Sponsor' else sponsor_name end as sponsor_name,
        case when is_anonymous then null else sponsor_image_url end as sponsor_image_url,
        prize_pool,winner_count,prize_per_winner,status,draw_at,entries_count,created_at,
        sponsor_url,sponsor_message,is_anonymous,follow_required
 from public.trc_sponsored_giveaways
 where status in ('open','paused','drawing','completed');
create or replace view public.trc_sponsored_giveaway_public_winners as
 select giveaway_id,winner_trc_id,winner_number,prize_amount,selected_at,payout_status,id
 from public.trc_sponsored_giveaway_winners;

revoke all on function public.trc_sponsored_giveaway_create(jsonb) from public,anon;
revoke all on function public.trc_sponsored_giveaway_create_cash_backed(jsonb) from public,anon;
revoke all on function public.trc_sponsored_giveaway_enter(uuid,boolean,text) from public,anon;
revoke all on function public.trc_sponsored_giveaway_draw_next(uuid,uuid) from public,anon;
revoke all on function public.trc_sponsored_giveaway_verify_winner(uuid,uuid,boolean) from public,anon;
revoke all on function public.trc_giveaway_gifter_record_external(text,numeric,text,text,boolean) from public,anon;
grant execute on function public.trc_sponsored_giveaway_create(jsonb) to authenticated;
grant execute on function public.trc_sponsored_giveaway_create_cash_backed(jsonb) to authenticated;
grant execute on function public.trc_sponsored_giveaway_enter(uuid,boolean,text) to authenticated;
grant execute on function public.trc_sponsored_giveaway_draw_next(uuid,uuid) to authenticated;
grant execute on function public.trc_sponsored_giveaway_verify_winner(uuid,uuid,boolean) to authenticated;
grant execute on function public.trc_giveaway_gifter_record_external(text,numeric,text,text,boolean) to authenticated;

-- Seed OBA's TikTok follow requirement into the first cash-backed round.
update public.trc_sponsored_giveaways
set sponsor_url='https://www.tiktok.com/@obasuri678?_r=1&_t=ZS-9CPndnkWQFA',
    sponsor_message='Follow OBA NIMLAN on TikTok before entering. A TikTok account is required. If you do not have one, create one and follow the sponsor account. Winners must still be following this account when checked; a prize will not be paid if the follow requirement is not met.',
    follow_required=true,
    is_anonymous=false,
    status='draft',
    updated_at=now()
where slug='oba-nimlan-50000-trc-sponsored-giveaway';


-- Transfer the initial OBA funding from the authenticated admin's ordinary wallet,
-- then return the earlier treasury-backed seed reserve so OBA can fund the campaign herself.
create or replace function public.trc_sponsored_giveaway_transfer_admin_to_sponsor(
 p_giveaway_id uuid,p_sponsor_email text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_g public.trc_sponsored_giveaways%rowtype;
 v_sponsor uuid;
 v_transfer jsonb;
 v_release jsonb;
begin
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 if nullif(trim(p_sponsor_email),'') is null then raise exception 'Sponsor email required'; end if;
 select * into v_g from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found or v_g.slug<>'oba-nimlan-50000-trc-sponsored-giveaway' then
   raise exception 'OBA NIMLAN campaign not found';
 end if;
 if v_g.funding_source<>'platform_cash' or v_g.status not in ('draft','open') then
   raise exception 'OBA campaign has already been assigned or funded';
 end if;
 if v_g.entries_count>0 or exists(select 1 from public.trc_sponsored_giveaway_winners where giveaway_id=p_giveaway_id) then
   raise exception 'Cannot change the funding source after entries or winners exist';
 end if;
 select p.id into v_sponsor
 from auth.users au join public.profiles p on p.id=au.id
 where lower(au.email)=lower(trim(p_sponsor_email))
 limit 1;
 if v_sponsor is null then raise exception 'No TRC member account found for that email. Send the secure invitation first.'; end if;
 if v_sponsor=v_uid then raise exception 'The sponsor account must be different from the admin account'; end if;
 perform public.trc_coin_ensure_member_classifications(v_uid);
 perform public.trc_coin_ensure_member_classifications(v_sponsor);
 perform set_config('trc.finance_rpc','1',true);
 v_transfer := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','oba-admin-to-sponsor:'||p_giveaway_id::text,
   'idempotency_key','oba-admin-to-sponsor:'||p_giveaway_id::text,
   'reason','sponsored_giveaway_admin_sponsor_transfer',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,'counterparty_user_id',v_sponsor,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'sponsor_email',lower(trim(p_sponsor_email)),'sponsor_name','OBA NIMLAN'),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_g.prize_pool,'reason','admin_funds_oba_nimlan_sponsor_wallet'),
     jsonb_build_object('account_code','user:'||v_sponsor::text||':trc_coin','amount',v_g.prize_pool,'reason','oba_nimlan_sponsor_wallet_credit')
   )
 ));
 v_release := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','oba-cash-seed-release:'||p_giveaway_id::text,
   'idempotency_key','oba-cash-seed-release:'||p_giveaway_id::text,
   'reason','sponsored_giveaway_seed_funding_reclassification',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'note','Return the earlier platform-cash seed reserve before OBA funds the campaign from her member wallet.'),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',-v_g.prize_pool,'reason','release_original_platform_cash_seed'),
     jsonb_build_object('account_code','platform:trc_coin:treasury','amount',v_g.prize_pool,'reason','return_original_platform_cash_seed_to_treasury')
   )
 ));
 update public.trc_sponsored_giveaways
 set sponsor_user_id=v_sponsor,created_by=v_sponsor,sponsor_name='OBA NIMLAN',
     sponsor_image_url=null,is_anonymous=false,funding_source='member_wallet',
     funding_reference=null,funding_transaction_id=null,status='draft',updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('transferred',true,'sponsor_user_id',v_sponsor,'amount',v_g.prize_pool,
   'status','draft','message','Admin wallet transfer completed. OBA can now fund and publish the giveaway from her own TRC Coin wallet.');
end;
$$;

create or replace function public.trc_sponsored_giveaway_fund_existing(p_giveaway_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_g public.trc_sponsored_giveaways%rowtype;
 v_txn jsonb;
 v_txn_id uuid;
begin
 if v_uid is null then raise exception 'Sign in required'; end if;
 select * into v_g from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found or v_g.sponsor_user_id is distinct from v_uid then raise exception 'Only the sponsor can fund this campaign'; end if;
 if v_g.status<>'draft' or v_g.funding_source<>'member_wallet' then raise exception 'This campaign is not awaiting sponsor funding'; end if;
 perform public.trc_coin_ensure_member_classifications(v_uid);
 perform set_config('trc.finance_rpc','1',true);
 v_txn := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','community-giveaway-fund-existing:'||p_giveaway_id::text,
   'idempotency_key','community-giveaway-fund-existing:'||p_giveaway_id::text,
   'reason','sponsored_giveaway_funding','source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'sponsor_name',v_g.sponsor_name),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',-v_g.prize_pool,'reason','sponsor_funds_existing_giveaway'),
     jsonb_build_object('account_code','platform:trc_coin:sponsored_giveaway_pool','amount',v_g.prize_pool,'reason','sponsor_giveaway_reserve')
   )
 ));
 v_txn_id := (v_txn->>'transaction_id')::uuid;
 update public.trc_sponsored_giveaways set funding_transaction_id=v_txn_id,status='open',updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('funded',true,'giveaway_id',p_giveaway_id,'slug',v_g.slug,'prize_pool',v_g.prize_pool,'status','open');
end;
$$;

revoke all on function public.trc_sponsored_giveaway_transfer_admin_to_sponsor(uuid,text) from public,anon;
revoke all on function public.trc_sponsored_giveaway_fund_existing(uuid) from public,anon;
grant execute on function public.trc_sponsored_giveaway_transfer_admin_to_sponsor(uuid,text) to authenticated;
grant execute on function public.trc_sponsored_giveaway_fund_existing(uuid) to authenticated;


-- Expose only the intended public campaign and winner columns through invoker views.
-- Private campaign rows are available only through a scoped owner/admin view.
drop policy if exists trc_sponsored_giveaways_owner_admin_read on public.trc_sponsored_giveaways;
drop policy if exists trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways;
create policy trc_sponsored_giveaways_public_read on public.trc_sponsored_giveaways
 for select to anon,authenticated
 using (status in ('open','paused','drawing','completed'));
create policy trc_sponsored_giveaways_owner_admin_read on public.trc_sponsored_giveaways
 for select to authenticated
 using (sponsor_user_id=auth.uid() or (select private.is_admin()));
revoke all on public.trc_sponsored_giveaways from anon,authenticated;
grant select (
 id,slug,title,description,sponsor_name,sponsor_image_url,prize_pool,winner_count,
 prize_per_winner,status,draw_at,entries_count,created_at,sponsor_url,sponsor_message,
 is_anonymous,follow_required
) on public.trc_sponsored_giveaways to anon,authenticated;

create or replace view public.trc_sponsored_giveaway_public
with (security_invoker=true)
as
 select id,slug,title,description,
        case when is_anonymous then 'Anonymous Sponsor' else sponsor_name end as sponsor_name,
        case when is_anonymous then null else sponsor_image_url end as sponsor_image_url,
        prize_pool,winner_count,prize_per_winner,status,draw_at,entries_count,created_at,
        sponsor_url,sponsor_message,is_anonymous,follow_required
 from public.trc_sponsored_giveaways
 where status in ('open','paused','drawing','completed');
grant select on public.trc_sponsored_giveaway_public to anon,authenticated;

create or replace view public.trc_sponsored_giveaway_owner as
 select *
 from public.trc_sponsored_giveaways
 where sponsor_user_id=auth.uid() or (select private.is_admin());
grant select on public.trc_sponsored_giveaway_owner to authenticated;

drop policy if exists trc_sponsored_winners_admin_read on public.trc_sponsored_giveaway_winners;
drop policy if exists trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners;
create policy trc_sponsored_winners_public_read on public.trc_sponsored_giveaway_winners
 for select to anon,authenticated using (true);
revoke all on public.trc_sponsored_giveaway_winners from anon,authenticated;
grant select (
 id,giveaway_id,winner_trc_id,winner_number,prize_amount,selected_at,payout_status
) on public.trc_sponsored_giveaway_winners to anon,authenticated;

create or replace view public.trc_sponsored_giveaway_public_winners
with (security_invoker=true)
as
 select giveaway_id,winner_trc_id,winner_number,prize_amount,selected_at,payout_status,id
 from public.trc_sponsored_giveaway_winners;
grant select on public.trc_sponsored_giveaway_public_winners to anon,authenticated;


create or replace view public.trc_sponsored_giveaway_admin_winners as
 select id,giveaway_id,user_id,winner_trc_id,sponsor_action_handle,winner_number,
        prize_amount,selected_at,payout_status
 from public.trc_sponsored_giveaway_winners
 where (select private.is_admin());
grant select on public.trc_sponsored_giveaway_admin_winners to authenticated;


-- Do not expose internal sponsor account UUIDs in the public leaderboard.
drop view if exists public.trc_giveaway_gifter_leaderboard;
create view public.trc_giveaway_gifter_leaderboard as
 select
   case when bool_or(is_anonymous) then 'Anonymous Gifter' else max(sponsor_name) end as sponsor_name,
   sum(trc_coin_equivalent) as total_trc_coin,
   sum(amount_ngn) as total_naira_value,
   count(*)::integer as gifts_count
 from public.trc_giveaway_gifter_contributions
 group by case when is_anonymous then 'anonymous'
               else 'member:'||coalesce(sponsor_user_id::text,sponsor_name) end
 order by sum(trc_coin_equivalent) desc;
grant select on public.trc_giveaway_gifter_leaderboard to anon,authenticated;
