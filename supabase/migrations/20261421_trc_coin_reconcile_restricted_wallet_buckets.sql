-- Reconcile the restricted Referral and Daily Bonus wallet classes explicitly.
-- They are member balances, not unclassified non-contra supply.
CREATE OR REPLACE FUNCTION public.trc_coin_reconcile_supply()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_opening numeric(24, 4) := 0;
  v_treasury numeric(24, 4) := 0;
  v_reserved numeric(24, 4) := 0;
  v_users numeric(24, 4) := 0;
  v_users_promo numeric(24, 4) := 0;
  v_users_referral numeric(24, 4) := 0;
  v_users_daily_bonus numeric(24, 4) := 0;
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
    coalesce(sum(case when a.account_kind = 'user_referral' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind = 'user_daily_bonus' then p.balance else 0 end), 0),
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
    v_users_referral,
    v_users_daily_bonus,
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
    v_treasury + v_reserved + v_users + v_users_promo + v_users_referral + v_users_daily_bonus + v_users_prize +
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
    'user_referral_wallets', v_users_referral,
    'user_daily_bonus_wallets', v_users_daily_bonus,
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
