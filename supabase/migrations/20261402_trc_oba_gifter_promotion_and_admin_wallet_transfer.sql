-- Ensure OBA's invitation-created profile is promoted only after the account exists.
-- Fund the ordinary admin wallet from treasury first, then transfer exactly 50,000 to OBA.
-- All postings remain balanced; the prior cash-backed seed reserve is returned to treasury.

-- Keep the OBA campaign available as a draft even when the initial migration runs
-- before treasury inventory is funded. The actual TRC Coin funding is performed later
-- through the audited admin-wallet transfer below.
insert into public.trc_sponsored_giveaways(
  slug,title,description,sponsor_name,sponsor_url,sponsor_message,follow_required,
  is_anonymous,sponsor_image_url,prize_pool,winner_count,prize_per_winner,
  funding_source,funding_reference,funding_transaction_id,status
) values (
  'oba-nimlan-50000-trc-sponsored-giveaway',
  'OBA NIMLAN 50,000 TRC Coin Sponsored Giveaway',
  'Free entry. Five winners receive 10,000 TRC Coin each. One entry per TRC ID. Winners receive withdrawable prize TRC Coin.',
  'OBA NIMLAN',
  'https://www.tiktok.com/@obasuri678?_r=1&_t=ZS-9CPndnkWQFA',
  'OBA NIMLAN would appreciate your support. Following her TikTok account is optional and does not affect entry, winner selection or prize payment.',
  false,true,null,50000,5,10000,
  'platform_cash','HOST-RECEIVED-OBA-NIMLAN-50000-NGN',null,'draft'
)
on conflict (slug) do nothing;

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
 v_admin_credit jsonb;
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
 -- Older installations may already have reserved the cash-backed seed in the
 -- sponsored pool. Reverse that reserve only when this campaign has its seed ledger
 -- transaction; a draft placeholder has no reserve to release.
 if v_g.funding_transaction_id is not null then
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
 end if;
 v_admin_credit := public.trc_coin_post_transaction(jsonb_build_object(
   'reference','oba-admin-wallet-seed:'||p_giveaway_id::text,
   'idempotency_key','oba-admin-wallet-seed:'||p_giveaway_id::text,
   'reason','sponsored_giveaway_admin_wallet_funding',
   'source_tag','community_sponsored_giveaway',
   'actor_user_id',v_uid,
   'metadata',jsonb_build_object('giveaway_id',p_giveaway_id,'purpose','fund OBA member wallet through the admin wallet as instructed'),
   'postings',jsonb_build_array(
     jsonb_build_object('account_code','platform:trc_coin:treasury','amount',-v_g.prize_pool,'reason','seed_admin_wallet_for_oba_transfer'),
     jsonb_build_object('account_code','user:'||v_uid::text||':trc_coin','amount',v_g.prize_pool,'reason','credit_admin_ordinary_wallet_for_oba_transfer')
   )
 ));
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
 update public.profiles
 set role='gifter',is_verified=true,hide_from_leaderboards=true,updated_at=now()
 where id=v_sponsor;

 update public.trc_sponsored_giveaways
 set sponsor_user_id=v_sponsor,created_by=v_sponsor,sponsor_name='OBA NIMLAN',
     sponsor_image_url=null,is_anonymous=true,funding_source='member_wallet',
     funding_reference=null,funding_transaction_id=null,status='draft',updated_at=now()
 where id=p_giveaway_id;
 return jsonb_build_object('transferred',true,'sponsor_user_id',v_sponsor,'amount',v_g.prize_pool,
   'status','draft','message','Admin wallet transfer completed. OBA can now fund and publish the giveaway from her own TRC Coin wallet.');
end;
$$;

