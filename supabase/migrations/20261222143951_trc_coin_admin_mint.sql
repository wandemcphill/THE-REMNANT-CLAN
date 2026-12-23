-- Admin-only TRC Coin issuance.
-- Keeps the original opening inventory immutable and records subsequent issuance
-- against a dedicated negative contra account so supply reconciliation remains exact.

begin;

do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.trc_coin_accounts'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%account_kind%'
  loop
    execute format('alter table public.trc_coin_accounts drop constraint %I', v_constraint.conname);
  end loop;
end;
$$;

alter table public.trc_coin_accounts
  add constraint trc_coin_accounts_account_kind_chk
  check (account_kind in (
    'treasury',
    'treasury_reservation',
    'user',
    'user_escrow',
    'user_promotional',
    'user_withdrawable_prize',
    'trader',
    'trader_escrow',
    'p2p_escrow',
    'raffle_pool',
    'prize_payable',
    'platform_fee',
    'promotional_allocation',
    'opening_contra',
    'mint_contra',
    'system',
    'company',
    'ad_prize_reserve',
    'dm_escrow',
    'burned'
  ));

insert into public.trc_coin_accounts (
  code,
  owner_user_id,
  account_kind,
  asset_unit,
  allow_negative,
  is_active,
  metadata
) values (
  'platform:trc_coin:mint_contra',
  null,
  'mint_contra',
  'trc_coin',
  true,
  true,
  jsonb_build_object('purpose', 'offset for explicitly authorised new TRC Coin issuance')
)
on conflict (code) do nothing;

do $$
declare
  v_account_id uuid;
  v_account_kind text;
begin
  select id, account_kind
    into v_account_id, v_account_kind
  from public.trc_coin_accounts
  where code = 'platform:trc_coin:mint_contra';

  if v_account_id is null or v_account_kind is distinct from 'mint_contra' then
    raise exception 'TRC Coin mint contra account is missing or misconfigured';
  end if;

  insert into public.trc_coin_balance_projections (account_id, balance)
  values (v_account_id, 0)
  on conflict (account_id) do nothing;
end;
$$;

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
  if v_uid is null then
    raise exception 'sign in required';
  end if;

  if not private.is_platform_owner() then
    raise exception 'only the two platform-owner admin accounts can mint TRC Coin';
  end if;

  if p_amount is null or p_amount <= 0 or v_amount <= 0 then
    raise exception 'mint amount must be positive';
  end if;
  if p_amount <> v_amount then
    raise exception 'mint amount may have at most four decimal places';
  end if;

  if v_reason is null or length(v_reason) < 4 or length(v_reason) > 250 then
    raise exception 'a reason between 4 and 250 characters is required';
  end if;
  if v_key is null or length(v_key) < 8 or length(v_key) > 180 then
    raise exception 'idempotency key must contain between 8 and 180 characters';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = p_to_user_id
  ) then
    raise exception 'recipient profile not found';
  end if;

  if p_as_trader and not exists (
    select 1
    from public.trc_trader_profiles tp
    where tp.user_id = p_to_user_id
      and tp.status = 'approved'
  ) then
    raise exception 'recipient is not an approved trader';
  end if;

  if not exists (
    select 1
    from public.trc_coin_accounts
    where code = 'platform:trc_coin:mint_contra'
      and account_kind = 'mint_contra'
      and is_active = true
      and allow_negative = true
  ) then
    raise exception 'TRC Coin mint contra account is unavailable';
  end if;

  v_dest := public.trc_coin_ensure_user_accounts(p_to_user_id, p_as_trader);
  v_dest_code := v_dest->>'wallet_code';
  if nullif(v_dest_code, '') is null then
    raise exception 'recipient wallet could not be initialised';
  end if;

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
      jsonb_build_object(
        'account_code', 'platform:trc_coin:mint_contra',
        'amount', -v_amount,
        'reason', 'admin_mint_authorised_supply'
      ),
      jsonb_build_object(
        'account_code', v_dest_code,
        'amount', v_amount,
        'reason', 'admin_mint_recipient_credit'
      )
    )
  ));

  if not coalesce((v_result->>'replayed')::boolean, false) then
    insert into public.trc_coin_audit_events (
      event_type,
      actor_user_id,
      subject_user_id,
      entity_type,
      entity_id,
      detail
    ) values (
      'coin_minted',
      v_uid,
      p_to_user_id,
      'trc_coin_transactions',
      v_result->>'transaction_id',
      jsonb_build_object(
        'amount', v_amount,
        'reason', v_reason,
        'wallet_type', case when p_as_trader then 'trader' else 'member' end,
        'idempotency_key', v_key,
        'source_tag', 'admin_mint'
      )
    );
  end if;

  return v_result || jsonb_build_object(
    'minted_amount', v_amount,
    'recipient_user_id', p_to_user_id,
    'recipient_wallet_code', v_dest_code,
    'new_supply', true
  );
end;
$function$;

revoke all on function public.trc_coin_admin_mint(uuid, numeric, text, text, boolean)
  from public, anon, service_role;
grant execute on function public.trc_coin_admin_mint(uuid, numeric, text, text, boolean)
  to authenticated;

create or replace function public.trc_coin_reconcile_supply()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_opening numeric(24, 4) := 0;
  v_treasury numeric(24, 4) := 0;
  v_reserved numeric(24, 4) := 0;
  v_users numeric(24, 4) := 0;
  v_users_promo numeric(24, 4) := 0;
  v_users_prize numeric(24, 4) := 0;
  v_traders numeric(24, 4) := 0;
  v_company numeric(24, 4) := 0;
  v_escrow numeric(24, 4) := 0;
  v_raffle numeric(24, 4) := 0;
  v_prize numeric(24, 4) := 0;
  v_fee numeric(24, 4) := 0;
  v_promo_alloc numeric(24, 4) := 0;
  v_ad_prize numeric(24, 4) := 0;
  v_dm_escrow numeric(24, 4) := 0;
  v_burned numeric(24, 4) := 0;
  v_other numeric(24, 4) := 0;
  v_contra numeric(24, 4) := 0;
  v_mint_contra numeric(24, 4) := 0;
  v_sum_non_contra numeric(24, 4) := 0;
  v_authorized_supply numeric(24, 4) := 0;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.is_platform_owner() then
    raise exception 'reconciliation restricted';
  end if;

  select coalesce(quantity, 0) into v_opening
  from public.trc_coin_opening_inventory
  where id = 'trc';

  select
    coalesce(sum(case when a.account_kind = 'treasury' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'treasury_reservation' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user'
                       and coalesce(a.metadata->>'role', '') is distinct from 'escrow'
                       and a.code not like '%:escrow'
                      then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user_promotional' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user_withdrawable_prize' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'trader' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'company' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind in ('user_escrow', 'trader_escrow', 'p2p_escrow')
                       or (a.account_kind in ('user', 'system')
                           and (coalesce(a.metadata->>'role', '') = 'escrow' or a.code like '%:escrow'))
                      then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'raffle_pool' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'prize_payable' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'platform_fee' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'promotional_allocation' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'ad_prize_reserve' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'dm_escrow' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'burned' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'opening_contra' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'mint_contra' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind not in ('opening_contra', 'mint_contra') then p.balance else 0 end), 0)
  into
    v_treasury,
    v_reserved,
    v_users,
    v_users_promo,
    v_users_prize,
    v_traders,
    v_company,
    v_escrow,
    v_raffle,
    v_prize,
    v_fee,
    v_promo_alloc,
    v_ad_prize,
    v_dm_escrow,
    v_burned,
    v_contra,
    v_mint_contra,
    v_sum_non_contra
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id;

  v_other := v_sum_non_contra - (
    v_treasury + v_reserved + v_users + v_users_promo + v_users_prize +
    v_traders + v_company + v_escrow + v_raffle + v_prize + v_fee +
    v_promo_alloc + v_ad_prize + v_dm_escrow + v_burned
  );

  v_authorized_supply := v_opening - v_mint_contra;

  return jsonb_build_object(
    'opening_inventory', v_opening,
    'minted_supply', -v_mint_contra,
    'total_authorized_supply', v_authorized_supply,
    'treasury', v_treasury,
    'treasury_reserved', v_reserved,
    'user_wallets', v_users,
    'user_promotional_wallets', v_users_promo,
    'user_withdrawable_prize_wallets', v_users_prize,
    'trader_wallets', v_traders,
    'company_sponsor_wallets', v_company,
    'escrow', v_escrow,
    'raffle_pool', v_raffle,
    'prize_payable', v_prize,
    'platform_fee', v_fee,
    'promotional_allocation', v_promo_alloc,
    'ad_prize_reserve', v_ad_prize,
    'dm_escrow', v_dm_escrow,
    'burned_supply', v_burned,
    'active_supply_ex_burned', v_sum_non_contra - v_burned,
    'other_non_contra', v_other,
    'opening_contra', v_contra,
    'mint_contra', v_mint_contra,
    'circulating_plus_treasury', v_sum_non_contra,
    'balanced',
      (v_sum_non_contra + v_contra + v_mint_contra) = 0
      and (v_opening = 0 or v_sum_non_contra = v_authorized_supply)
  );
end;
$function$;

comment on function public.trc_coin_admin_mint(uuid, numeric, text, text, boolean) is
  'Admin-only new TRC Coin issuance. Credits an ordinary or approved-trader wallet through the immutable double-entry ledger and a dedicated mint contra-account; only platform-owner admins may execute it.';

commit;

