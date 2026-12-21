-- Immediate sponsored giveaway payouts, opt-in sponsor requests, public winner announcements,
-- and a persistent leaderboard privacy control.

alter table public.profiles
  add column if not exists hide_from_leaderboards boolean not null default false;
comment on column public.profiles.hide_from_leaderboards
  is 'When true, omit this member from public competitive and gifter leaderboard tables.';

alter table public.trc_sponsored_giveaway_winners
  add column if not exists winner_username text,
  add column if not exists winner_display_name text;
update public.trc_sponsored_giveaway_winners w
set winner_username=p.username,winner_display_name=p.display_name
from public.profiles p where p.id=w.user_id;
grant select (winner_username,winner_display_name) on public.trc_sponsored_giveaway_winners to anon,authenticated;

-- Public profile presentation only needs this switch to be queryable by leaderboard APIs.
grant select (hide_from_leaderboards) on public.profiles to anon, authenticated;

-- The OBA NIMLAN TikTok link is a request for support, not a condition of entry or payment.
update public.trc_sponsored_giveaways
set sponsor_url='https://www.tiktok.com/@obasuri678?_r=1&_t=ZS-9CPndnkWQFA',
    sponsor_message='OBA NIMLAN would appreciate your support. Please follow her TikTok account here: https://www.tiktok.com/@obasuri678?_r=1&_t=ZS-9CPndnkWQFA. Following is optional and does not affect your entry, winner selection or prize payment.',
    follow_required=false,
    is_anonymous=true,
    sponsor_image_url=null,
    sponsor_name='OBA NIMLAN',
    status='draft',
    updated_at=now()
where slug='oba-nimlan-50000-trc-sponsored-giveaway';

-- Sponsor action is informational only. One-entry and age rules remain enforced.
drop function if exists public.trc_sponsored_giveaway_enter(uuid,boolean,text);
create function public.trc_sponsored_giveaway_enter(
 p_giveaway_id uuid,p_follow_acknowledged boolean default false,p_action_handle text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
 v_status text;
 v_entry_id uuid;
begin
 if v_uid is null then raise exception 'Sign in to enter'; end if;
 select status into v_status
 from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
 if v_status <> 'open' then raise exception 'This sponsored giveaway is not accepting entries'; end if;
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
$$;
revoke all on function public.trc_sponsored_giveaway_enter(uuid,boolean,text) from public,anon;
grant execute on function public.trc_sponsored_giveaway_enter(uuid,boolean,text) to authenticated;

-- Every draw action selects one winner, credits Withdrawable Prize immediately, and
-- publishes a public announcement. Draw-action and payout ledger keys are idempotent.
create or replace function public.trc_sponsored_giveaway_draw_next(p_giveaway_id uuid,p_action_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_uid uuid := auth.uid();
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
 if v_uid is null or not (select private.is_admin()) then raise exception 'Admin access required'; end if;
 select * into v_giveaway from public.trc_sponsored_giveaways where id=p_giveaway_id for update;
 if not found then raise exception 'Sponsored giveaway not found'; end if;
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
   'actor_user_id',v_uid,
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
   p_giveaway_id,v_winner_id,v_uid
 ) on conflict (source_winner_id) do nothing;

 -- Platform-wide public event; the giveaway page adds direct winner/profile links.
 insert into public.broadcasts(
   author_id,title,body,category,action_label,action_url,is_live_ticker
 ) values (
   v_uid,'Sponsored giveaway winner announced',v_body,'giveaway',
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
$$;

-- The public winner view supplies safe public profile labels and direct links.
drop view if exists public.trc_sponsored_giveaway_public_winners;
create view public.trc_sponsored_giveaway_public_winners
with (security_invoker=true)
as
 select
   w.id,w.giveaway_id,w.winner_trc_id,w.winner_number,w.prize_amount,
   w.selected_at,w.payout_status,w.winner_username,w.winner_display_name,
   g.slug as giveaway_slug,g.title as giveaway_title,
   case when g.is_anonymous then 'Anonymous Sponsor' else g.sponsor_name end as sponsor_display_name
 from public.trc_sponsored_giveaway_winners w
 join public.trc_sponsored_giveaways g on g.id=w.giveaway_id
 where w.payout_status='paid'
   and g.status in ('drawing','completed');
grant select on public.trc_sponsored_giveaway_public_winners to anon,authenticated;

-- Keep the gifter programme inclusive without revealing or ranking members who opted out.
drop view if exists public.trc_giveaway_gifter_leaderboard;
create view public.trc_giveaway_gifter_leaderboard as
 select
   case when bool_or(c.is_anonymous) then 'Anonymous Gifter' else max(c.sponsor_name) end as sponsor_name,
   sum(c.trc_coin_equivalent) as total_trc_coin,
   sum(c.amount_ngn) as total_naira_value,
   count(*)::integer as gifts_count
 from public.trc_giveaway_gifter_contributions c
 left join public.profiles p on p.id=c.sponsor_user_id
 where c.sponsor_user_id is null or coalesce(p.hide_from_leaderboards,false)=false
 group by case when c.is_anonymous then 'anonymous'
               else 'member:'||coalesce(c.sponsor_user_id::text,c.sponsor_name) end
 order by sum(c.trc_coin_equivalent) desc;
grant select on public.trc_giveaway_gifter_leaderboard to anon,authenticated;
