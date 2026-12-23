
begin;

create or replace function public.trc_coin_admin_mint(
  p_to_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_as_trader boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_amount numeric(24, 4) := round(coalesce(p_amount, 0), 4);
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_dest jsonb;
  v_dest_code text;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if not private.is_platform_owner() then
    raise exception 'only the two platform-owner admin accounts can mint TRC Coin';
  end if;
  if p_amount is null or p_amount <= 0 or v_amount <= 0 then
    raise exception 'mint amount must be positive';
  end if;
  if p_amount <> v_amount then raise exception 'mint amount may have at most four decimal places'; end if;
  if v_reason is null or length(v_reason) < 4 or length(v_reason) > 250 then
    raise exception 'a reason between 4 and 250 characters is required';
  end if;
  if v_key is null or length(v_key) < 8 or length(v_key) > 180 then
    raise exception 'idempotency key must contain between 8 and 180 characters';
  end if;

  -- New supply can only be issued into one of the two platform-owner wallets.
  if not exists (
    select 1 from public.profiles
    where id = p_to_user_id and role = 'mumcy_imisi'
  ) then
    raise exception 'mint destination must be one of the two admin accounts';
  end if;
  if p_as_trader and not exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id and tp.status = 'approved'
  ) then
    raise exception 'admin trader wallet is not approved';
  end if;
  if not exists (
    select 1 from public.trc_coin_accounts
    where code = 'platform:trc_coin:mint_contra'
      and account_kind = 'mint_contra' and is_active = true and allow_negative = true
  ) then
    raise exception 'TRC Coin mint contra account is unavailable';
  end if;

  v_dest := public.trc_coin_ensure_user_accounts(p_to_user_id, p_as_trader);
  v_dest_code := v_dest->>'wallet_code';
  if nullif(v_dest_code, '') is null then raise exception 'admin wallet could not be initialised'; end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'admin-mint:' || v_key,
    'reference', 'TRC-MINT-' || upper(substr(md5(v_key), 1, 18)),
    'reason', 'admin_mint',
    'source_tag', 'admin_mint',
    'actor_user_id', v_uid,
    'counterparty_user_id', p_to_user_id,
    'metadata', jsonb_build_object(
      'new_supply', true,
      'minted_by_admin_user_id', v_uid,
      'recipient_user_id', p_to_user_id,
      'recipient_wallet_type', case when p_as_trader then 'trader' else 'member' end,
      'admin_reason', v_reason
    ),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:mint_contra', 'amount', -v_amount, 'reason', 'admin_mint_authorised_supply'),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_amount, 'reason', 'admin_mint_recipient_credit')
    )
  ));

  if not coalesce((v_result->>'replayed')::boolean, false) then
    insert into public.trc_coin_audit_events (
      event_type, actor_user_id, subject_user_id, entity_type, entity_id, detail
    ) values (
      'coin_minted', v_uid, p_to_user_id, 'trc_coin_transactions', v_result->>'transaction_id',
      jsonb_build_object(
        'amount', v_amount, 'reason', v_reason,
        'wallet_type', case when p_as_trader then 'trader' else 'member' end,
        'idempotency_key', v_key, 'source_tag', 'admin_mint'
      )
    );
  end if;
  return v_result || jsonb_build_object(
    'minted_amount', v_amount, 'recipient_user_id', p_to_user_id,
    'recipient_wallet_code', v_dest_code, 'new_supply', true
  );
end;
$function$;

create or replace function public.trc_coin_admin_wallet_transfer(
  p_from_admin_user_id uuid,
  p_from_trader boolean,
  p_to_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_to_trader boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_amount numeric(24,4) := round(coalesce(p_amount,0),4);
  v_reason text := nullif(trim(coalesce(p_reason,'')),'');
  v_key text := nullif(trim(coalesce(p_idempotency_key,'')),'');
  v_source jsonb;
  v_dest jsonb;
  v_source_code text;
  v_dest_code text;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if not private.is_platform_owner() then raise exception 'admin access required'; end if;
  -- An admin may spend only the balance in their own wallet, never the other admin's.
  if p_from_admin_user_id is distinct from v_uid then
    raise exception 'you can transfer only from your own admin wallet';
  end if;
  if not exists (select 1 from public.profiles where id = p_from_admin_user_id and role = 'mumcy_imisi') then
    raise exception 'source wallet is not an admin wallet';
  end if;
  if not exists (select 1 from public.profiles where id = p_to_user_id) then
    raise exception 'recipient profile not found';
  end if;
  if p_from_trader and not exists (
    select 1 from public.trc_trader_profiles where user_id = p_from_admin_user_id and status = 'approved'
  ) then raise exception 'admin trader wallet is not approved'; end if;
  if p_to_trader and not exists (
    select 1 from public.trc_trader_profiles where user_id = p_to_user_id and status = 'approved'
  ) then raise exception 'recipient is not an approved trader'; end if;
  if p_amount is null or p_amount <= 0 or v_amount <= 0 or p_amount <> v_amount then
    raise exception 'transfer amount must be positive with at most four decimal places';
  end if;
  if v_reason is null or length(v_reason) < 4 or length(v_reason) > 250 then
    raise exception 'a reason between 4 and 250 characters is required';
  end if;
  if v_key is null or length(v_key) < 8 or length(v_key) > 180 then
    raise exception 'idempotency key must contain between 8 and 180 characters';
  end if;

  v_source := public.trc_coin_ensure_user_accounts(p_from_admin_user_id, p_from_trader);
  v_dest := public.trc_coin_ensure_user_accounts(p_to_user_id, p_to_trader);
  v_source_code := v_source->>'wallet_code';
  v_dest_code := v_dest->>'wallet_code';
  if nullif(v_source_code,'') is null or nullif(v_dest_code,'') is null then
    raise exception 'source or destination wallet could not be initialised';
  end if;

  perform set_config('trc.finance_rpc','1',true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key','admin-wallet-transfer:' || v_key,
    'reference','TRC-ADMIN-XFER-' || upper(substr(md5(v_key),1,18)),
    'reason','admin_wallet_transfer',
    'source_tag','admin_wallet_transfer',
    'actor_user_id',v_uid,
    'counterparty_user_id',p_to_user_id,
    'metadata',jsonb_build_object(
      'source_admin_user_id',p_from_admin_user_id,
      'source_wallet_type',case when p_from_trader then 'trader' else 'member' end,
      'destination_user_id',p_to_user_id,
      'destination_wallet_type',case when p_to_trader then 'trader' else 'member' end,
      'admin_reason',v_reason
    ),
    'postings',jsonb_build_array(
      jsonb_build_object('account_code',v_source_code,'amount',-v_amount,'reason','admin_wallet_debit'),
      jsonb_build_object('account_code',v_dest_code,'amount',v_amount,'reason','admin_wallet_credit')
    )
  ));
  if not coalesce((v_result->>'replayed')::boolean,false) then
    insert into public.trc_coin_audit_events(
      event_type,actor_user_id,subject_user_id,entity_type,entity_id,detail
    ) values (
      'admin_wallet_transfer',v_uid,p_to_user_id,'trc_coin_transactions',v_result->>'transaction_id',
      jsonb_build_object(
        'amount',v_amount,'reason',v_reason,'source_admin_user_id',p_from_admin_user_id,
        'source_wallet_type',case when p_from_trader then 'trader' else 'member' end,
        'destination_wallet_type',case when p_to_trader then 'trader' else 'member' end,
        'idempotency_key',v_key
      )
    );
  end if;
  return v_result || jsonb_build_object(
    'transferred_amount',v_amount,'source_wallet_code',v_source_code,'destination_wallet_code',v_dest_code
  );
end;
$function$;

revoke all on function public.trc_coin_admin_mint(uuid,numeric,text,text,boolean) from public, anon, service_role;
grant execute on function public.trc_coin_admin_mint(uuid,numeric,text,text,boolean) to authenticated;
revoke all on function public.trc_coin_admin_wallet_transfer(uuid,boolean,uuid,numeric,text,text,boolean) from public, anon, service_role;
grant execute on function public.trc_coin_admin_wallet_transfer(uuid,boolean,uuid,numeric,text,text,boolean) to authenticated;

comment on function public.trc_coin_admin_mint(uuid,numeric,text,text,boolean) is
  'Platform-owner admins may mint only into either of the two admin member or approved-trader wallets.';
comment on function public.trc_coin_admin_wallet_transfer(uuid,boolean,uuid,numeric,text,text,boolean) is
  'Platform-owner admin may transfer from their own member or trader wallet to any member or approved trader wallet; balanced ledger and audit event.';

commit;

