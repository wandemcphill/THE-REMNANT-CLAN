-- Make admin publishing retry-safe: the slug is the stable idempotency key.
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
 v_seed text;
 v_commit text;
 v_balance numeric(24,4);
 v_txn jsonb;
 v_id uuid;
 v_existing public.trc_platform_sponsored_raffles%rowtype;
begin
 if v_uid is null or not (select private.is_admin()) then
  raise exception 'Admin access required';
 end if;
 if v_title is null or length(v_title)>120 then
  raise exception 'Title is required (maximum 120 characters)';
 end if;
 if v_slug is null or v_slug='' or length(v_slug)>100 then
  raise exception 'A valid raffle request key is required';
 end if;
 if v_prize is null or v_prize<=0 or v_prize<>trunc(v_prize) then
  raise exception 'Prize pool must be a positive whole TRC amount';
 end if;
 if v_winners is null or v_winners<1 or v_winners>100 then
  raise exception 'Winner count must be between 1 and 100';
 end if;
 if mod(v_prize*10000,v_winners)<>0 then
  raise exception 'Prize pool must divide evenly across winners';
 end if;
 if v_fee is null or v_fee<=0 or v_fee<>trunc(v_fee) then
  raise exception 'Entry requirement must be a positive whole TRC amount';
 end if;
 if v_draw is null or v_draw<=now() then
  raise exception 'Draw date and time must be in the future';
 end if;

 -- Serialize retries using the caller-supplied slug before inspecting or funding.
 perform pg_advisory_xact_lock(hashtextextended('platform-sponsored-raffle:'||v_slug,0));

 select * into v_existing
 from public.trc_platform_sponsored_raffles
 where slug=v_slug
 for update;

 if found then
  if v_existing.created_by is distinct from v_uid
     or v_existing.title is distinct from v_title
     or v_existing.description is distinct from v_desc
     or v_existing.prize_pool is distinct from v_prize
     or v_existing.winner_count is distinct from v_winners
     or v_existing.entry_fee is distinct from v_fee
     or v_existing.draw_at is distinct from v_draw then
   raise exception 'This raffle request key was already used with different raffle details';
  end if;
  return jsonb_build_object(
   'raffle_id',v_existing.id,
   'slug',v_existing.slug,
   'prize_pool',v_existing.prize_pool,
   'winner_count',v_existing.winner_count,
   'prize_per_winner',v_existing.prize_per_winner,
   'entry_fee',v_existing.entry_fee,
   'draw_at',v_existing.draw_at,
   'status',v_existing.status,
   'seed_commit',v_existing.seed_commit,
   'replayed',true
  );
 end if;

 v_each:=v_prize/v_winners;
 v_seed:=encode(extensions.gen_random_bytes(32),'hex');
 v_commit:=encode(extensions.digest(convert_to(v_seed,'UTF8'),'sha256'),'hex');

 select coalesce(bp.balance,0) into v_balance
 from public.trc_coin_accounts a
 left join public.trc_coin_balance_projections bp on bp.account_id=a.id
 where a.code='platform:trc_coin:treasury'
 for update of a;

 if coalesce(v_balance,0)<v_prize then
  raise exception 'Insufficient platform treasury balance to fund this prize pool';
 end if;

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

 insert into public.trc_platform_sponsored_raffles(
  slug,title,description,prize_pool,winner_count,prize_per_winner,entry_fee,status,draw_at,seed_commit,funding_transaction_id,created_by
 )
 values(v_slug,v_title,v_desc,v_prize,v_winners,v_each,v_fee,'open',v_draw,v_commit,(v_txn->>'transaction_id')::uuid,v_uid)
 returning id into v_id;

 insert into private.trc_platform_sponsored_raffle_secrets(raffle_id,seed_hex)
 values(v_id,v_seed);

 return jsonb_build_object(
  'raffle_id',v_id,
  'slug',v_slug,
  'prize_pool',v_prize,
  'winner_count',v_winners,
  'prize_per_winner',v_each,
  'entry_fee',v_fee,
  'draw_at',v_draw,
  'status','open',
  'seed_commit',v_commit,
  'replayed',false
 );
end;
$$;

revoke all on function public.trc_platform_sponsored_raffle_create(jsonb) from public,anon;
grant execute on function public.trc_platform_sponsored_raffle_create(jsonb) to authenticated;

