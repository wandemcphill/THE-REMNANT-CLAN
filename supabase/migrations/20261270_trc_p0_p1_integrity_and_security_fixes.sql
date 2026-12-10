-- =============================================================================
-- 20261270: TRC Verified P0/P1 Integrity, Security, and Realtime Fixes (LOCAL)
-- Covers: D1 (P2P user_sells -> withdrawable_prize), D2 (complete reconcile_supply),
-- D3 (no premature fee freeze, owner-only 5/10/15/20% fee, copy audience_scope),
-- D4 (raffle cancel_refund 4-bug cluster + sponsor refunds), D6 (trader PII RLS),
-- D7 (owner promotional_allocation funding RPC), trc.trusted_rpc on 4 profile routines,
-- quiz answer-ahead exploit + affiliate oral quiz RLS, Realtime publication parity,
-- and search_path hardening.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. D1 (P0): P2P user_sells locks/refunds user:<uid>:trc_coin:withdrawable_prize
-- -----------------------------------------------------------------------------
create or replace function public.trc_p2p_create_order(
  p_offer_id uuid,
  p_coin_qty numeric,
  p_expected_rate numeric,
  p_idempotency_key text,
  p_payment_method text default null
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_offer public.trc_trader_offers;
  v_trader public.trc_trader_profiles;
  v_direction text;
  v_escrow_owner uuid;
  v_accounts jsonb;
  v_escrow_code text;
  v_wallet_code text;
  v_result jsonb;
  v_row public.trc_p2p_orders;
  v_fiat numeric(24, 2);
  v_method text := nullif(trim(p_payment_method), '');
  v_key text := nullif(trim(p_idempotency_key), '');
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency key required'; end if;

  select * into v_row from public.trc_p2p_orders where idempotency_key = v_key for update;
  if found then
    if v_row.customer_user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_row;
  end if;

  select * into v_offer from public.trc_trader_offers where id = p_offer_id for update;
  if not found or v_offer.status <> 'active' then raise exception 'offer unavailable'; end if;
  if v_offer.asset_unit <> 'trc_coin' then
    raise exception 'only TRC Coin offers create ledger escrow orders';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_offer.trader_user_id::text || ':trc_coin', 0));

  if abs(v_offer.rate_ngn - p_expected_rate) > 0.0001 then
    raise exception 'rate changed; refresh and confirm again';
  end if;

  select * into v_trader from public.trc_trader_profiles where id = v_offer.trader_profile_id;
  if v_trader.status <> 'approved' then raise exception 'trader not approved'; end if;
  if v_offer.trader_user_id = v_uid then raise exception 'cannot trade with yourself'; end if;

  if p_coin_qty < v_offer.min_qty or (v_offer.max_qty is not null and p_coin_qty > v_offer.max_qty) then
    raise exception 'quantity outside offer limits';
  end if;

  if v_method is null then
    raise exception 'payment method required';
  end if;
  if jsonb_typeof(v_offer.payment_methods) <> 'array'
     or not exists (
       select 1
       from jsonb_array_elements_text(v_offer.payment_methods) as m(val)
       where m.val = v_method
     ) then
    raise exception 'payment method not permitted by this offer';
  end if;

  v_direction := case when v_offer.side = 'sell' then 'user_buys' else 'user_sells' end;
  v_escrow_owner := case when v_direction = 'user_buys' then v_offer.trader_user_id else v_uid end;
  v_fiat := round(p_coin_qty * v_offer.rate_ngn, 2);

  if v_direction = 'user_buys' then
    if coalesce(v_offer.available_qty, 0) < p_coin_qty then
      raise exception 'insufficient offer inventory';
    end if;
    v_accounts := public.trc_coin_ensure_user_accounts(v_offer.trader_user_id, true);
    v_wallet_code := v_accounts->>'wallet_code';
    v_escrow_code := v_accounts->>'escrow_code';
  else
    if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
      raise exception 'insufficient trader buy capacity';
    end if;
    perform public.trc_coin_ensure_member_classifications(v_uid);
    v_accounts := public.trc_coin_ensure_user_accounts(v_uid, false);
    v_wallet_code := 'user:' || v_uid::text || ':trc_coin:withdrawable_prize';
    v_escrow_code := v_accounts->>'escrow_code';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':lock',
    'reference', 'P2P-LOCK-' || substr(v_key, 1, 20),
    'reason', 'p2p_escrow_lock',
    'source_tag', 'coin_trader_escrow_lock',
    'actor_user_id', v_uid,
    'counterparty_user_id', v_offer.trader_user_id,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_wallet_code, 'amount', -p_coin_qty),
      jsonb_build_object('account_code', v_escrow_code, 'amount', p_coin_qty)
    )
  ));

  if v_direction = 'user_buys' then
    update public.trc_trader_offers
    set available_qty = available_qty - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(available_qty, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient offer inventory (concurrent)';
    end if;
  else
    update public.trc_trader_offers
    set buy_capacity = buy_capacity - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(buy_capacity, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient buy capacity (concurrent)';
    end if;
  end if;

  begin
    insert into public.trc_p2p_orders (
      offer_id, direction, trader_user_id, customer_user_id, coin_qty,
      quoted_rate_ngn, fiat_total, fiat_currency, payment_method, status, escrow_owner_user_id,
      escrow_account_code, payment_window_expires_at, terms_snapshot, lock_txn_id,
      idempotency_key, capacity_restored
    ) values (
      p_offer_id, v_direction, v_offer.trader_user_id, v_uid, p_coin_qty,
      v_offer.rate_ngn, v_fiat, v_offer.fiat_currency, v_method, 'payment_pending', v_escrow_owner,
      v_escrow_code, now() + make_interval(mins => v_offer.payment_window_minutes),
      jsonb_build_object('terms', v_offer.terms_text, 'rate', v_offer.rate_ngn),
      (v_result->>'transaction_id')::uuid, v_key, false
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.trc_p2p_orders where idempotency_key = v_key;
    if v_row.customer_user_id is distinct from v_uid
       or v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
  end;

  return v_row;
end;
$$;

revoke all on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text) from public, anon;
grant execute on function public.trc_p2p_create_order(uuid, numeric, numeric, text, text)
  to authenticated, service_role;

create or replace function public.trc_p2p_expire_order(p_order_id uuid)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_p2p_orders;
  v_accounts jsonb;
  v_dest_code text;
  v_result jsonb;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'expire requires owner or service role';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  if v_order.status = 'expired' then
    return private.trc_p2p_restore_capacity_once(v_order);
  end if;

  if v_order.status in ('proof_submitted', 'disputed') then
    raise exception 'orders with payment proof or disputes cannot auto-expire';
  end if;

  if v_order.status not in ('created', 'payment_pending') then
    raise exception 'order status % cannot expire', v_order.status;
  end if;

  if v_order.payment_window_expires_at is not null
     and now() < v_order.payment_window_expires_at then
    raise exception 'payment window still open';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_order.trader_user_id::text || ':trc_coin', 0));

  if v_order.escrow_owner_user_id = v_order.trader_user_id then
    v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
    v_dest_code := v_accounts->>'wallet_code';
  else
    perform public.trc_coin_ensure_member_classifications(v_order.customer_user_id);
    v_dest_code := 'user:' || v_order.customer_user_id::text || ':trc_coin:withdrawable_prize';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':expire',
    'reference', 'P2P-EXP-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'p2p_escrow_expire',
    'source_tag', 'coin_trader_escrow_expire',
    'actor_user_id', (select auth.uid()),
    'counterparty_user_id', v_order.escrow_owner_user_id,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_p2p_orders
  set status = 'expired',
      release_txn_id = (v_result->>'transaction_id')::uuid,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return private.trc_p2p_restore_capacity_once(v_order);
end;
$$;

revoke all on function public.trc_p2p_expire_order(uuid) from public, anon, authenticated;
grant execute on function public.trc_p2p_expire_order(uuid) to service_role;

create or replace function public.trc_p2p_admin_resolve(
  p_order_id uuid,
  p_action text,
  p_reason text
)
returns public.trc_p2p_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order public.trc_p2p_orders;
  v_dest_code text;
  v_accounts jsonb;
  v_result jsonb;
  v_status text;
begin
  if not private.is_platform_owner() then
    raise exception 'admin resolution restricted';
  end if;
  if nullif(trim(p_reason), '') is null then raise exception 'resolution reason required'; end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status in ('released', 'admin_released', 'admin_refunded', 'cancelled', 'expired') then
    return v_order;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_order.trader_user_id::text || ':trc_coin', 0));

  if p_action = 'release' then
    v_status := 'admin_released';
    if v_order.direction = 'user_buys' then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
    else
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
    end if;
    v_dest_code := v_accounts->>'wallet_code';
  elsif p_action = 'refund' then
    v_status := 'admin_refunded';
    if v_order.escrow_owner_user_id = v_order.trader_user_id then
      v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
      v_dest_code := v_accounts->>'wallet_code';
    else
      perform public.trc_coin_ensure_member_classifications(v_order.customer_user_id);
      v_dest_code := 'user:' || v_order.customer_user_id::text || ':trc_coin:withdrawable_prize';
    end if;
  else
    raise exception 'action must be release or refund';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':admin:' || p_action,
    'reference', 'P2P-ADM-' || substr(v_order.idempotency_key, 1, 18),
    'reason', 'trade_settlement',
    'source_tag', 'coin_trader_admin_resolution',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object('reason', p_reason, 'action', p_action),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_order.escrow_account_code, 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_dest_code, 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_p2p_orders
  set status = v_status,
      release_txn_id = (v_result->>'transaction_id')::uuid,
      updated_at = now()
  where id = p_order_id
  returning * into v_order;

  if p_action = 'refund' then
    v_order := private.trc_p2p_restore_capacity_once(v_order);
  end if;

  update public.trc_p2p_disputes
  set status = 'resolved',
      resolution = p_reason,
      resolver_id = v_uid,
      resolution_txn_id = (v_result->>'transaction_id')::uuid,
      resolved_at = now()
  where order_id = p_order_id and status <> 'resolved';

  insert into public.trc_coin_audit_events(event_type, actor_user_id, entity_type, entity_id, detail)
  values ('p2p_admin_resolve', v_uid, 'trc_p2p_orders', p_order_id::text,
    jsonb_build_object('action', p_action, 'reason', p_reason, 'capacity_restored', v_order.capacity_restored));

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_admin_resolve(uuid, text, text) from public, anon;
grant execute on function public.trc_p2p_admin_resolve(uuid, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. D2 (P0): Complete trc_coin_reconcile_supply across ALL ledger account_kinds
-- -----------------------------------------------------------------------------
create or replace function public.trc_coin_reconcile_supply()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
  v_other numeric(24, 4) := 0;
  v_contra numeric(24, 4) := 0;
  v_sum_non_contra numeric(24, 4) := 0;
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
    coalesce(sum(case when a.account_kind = 'opening_contra' then p.balance else 0 end), 0),
    coalesce(sum(case when a.account_kind <> 'opening_contra' then p.balance else 0 end), 0)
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
    v_contra,
    v_sum_non_contra
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id;

  v_other := v_sum_non_contra - (
    v_treasury + v_reserved + v_users + v_users_promo + v_users_prize +
    v_traders + v_company + v_escrow + v_raffle + v_prize + v_fee + v_promo_alloc
  );

  return jsonb_build_object(
    'opening_inventory', v_opening,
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
    'other_non_contra', v_other,
    'opening_contra', v_contra,
    'circulating_plus_treasury', v_sum_non_contra,
    'balanced', (v_sum_non_contra + v_contra) = 0 and (v_opening = 0 or v_sum_non_contra = v_opening)
  );
end;
$$;

revoke all on function public.trc_coin_reconcile_supply() from public, anon;
grant execute on function public.trc_coin_reconcile_supply() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. D3 (P0): No premature fee freeze, owner-only 5/10/15/20% fee, copy audience_scope
-- -----------------------------------------------------------------------------
create or replace function public.trc_raffle_publish_seed_commit(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_seed text;
  v_commit text;
  v_algo text := 'rejection_sha256_v2';
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  if v_draw.seed_commit is not null then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'seed_commit', v_draw.seed_commit,
      'algorithm_version', coalesce(v_draw.selection_algorithm_version, v_algo)
    );
  end if;

  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'seed commit only allowed while draw is scheduled/open';
  end if;

  if exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'cannot create seed after tickets exist';
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
  values (p_draw_id, v_seed, v_algo);

  update public.trc_raffle_draws
  set seed_commit = v_commit,
      selection_algorithm_version = v_algo,
      status = case when status = 'scheduled' then 'open' else status end
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'seed_commit', v_commit,
    'algorithm_version', v_algo
  );
end;
$$;

revoke all on function public.trc_raffle_publish_seed_commit(uuid) from public, anon, authenticated;
grant execute on function public.trc_raffle_publish_seed_commit(uuid) to service_role;

create or replace function public.trc_raffle_set_fee_bps(
  p_draw_id uuid,
  p_fee_bps integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
begin
  if not private.is_platform_owner() then
    raise exception 'only platform owner can configure raffle fee';
  end if;
  if p_fee_bps is null or p_fee_bps not in (500, 1000, 1500, 2000) then
    raise exception 'platform fee must be 500, 1000, 1500, or 2000 bps (5, 10, 15, or 20 percent)';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;
  if v_draw.fee_frozen_at is not null
     or coalesce(v_draw.config_frozen, false)
     or v_draw.status not in ('draft', 'scheduled', 'open')
     or exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'raffle fee is frozen for this draw';
  end if;

  update public.trc_raffle_draws
  set platform_fee_bps = p_fee_bps
  where id = p_draw_id;

  perform private.trc_raffle_refresh_provisional_pools(p_draw_id);

  return jsonb_build_object('draw_id', p_draw_id, 'platform_fee_bps', p_fee_bps);
end;
$$;

revoke all on function public.trc_raffle_set_fee_bps(uuid, integer) from public, anon;
grant execute on function public.trc_raffle_set_fee_bps(uuid, integer) to authenticated, service_role;

create or replace function public.trc_raffle_sponsor_contribute(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_draw_id uuid := (p_payload->>'raffle_draw_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_sponsor_profile uuid := nullif(p_payload->>'sponsor_profile_id', '')::uuid;
  v_funded_by_requested uuid := nullif(p_payload->>'funded_by_user_id', '')::uuid;
  v_funded_by uuid;
  v_role text;
  v_is_destiny boolean := false;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
  v_existing public.trc_raffle_sponsorships%rowtype;
  v_pools jsonb;
  v_company_code text;
  v_use_company boolean := false;
  v_can_spend boolean := false;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
  if found then
    return jsonb_build_object(
      'sponsorship_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount,
      'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  if v_draw.status in ('settled', 'cancelled_refunded', 'drawn', 'closed') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;
  if v_draw.sales_close_at is not null and now() >= v_draw.sales_close_at then
    raise exception 'sponsorship window closed';
  end if;
  if v_draw.status not in ('draft', 'scheduled', 'open') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;

  select role::text, coalesce(is_destiny_helper, false)
    into v_role, v_is_destiny
  from public.profiles where id = v_uid;

  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  v_funded_by := v_uid;

  if v_role = 'gifter'
     and (v_sponsor_profile = v_uid or (v_sponsor_profile is null and v_sponsor_id is null)) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_is_destiny
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter') or v_is_destiny then
    v_perm := 'post_for_sponsor';
    if v_role = 'mumcy_imisi' and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;
    if not (
      v_role = 'mumcy_imisi'
      or exists (
        select 1 from public.trc_raffle_sponsor_permissions p
        where p.actor_user_id = v_uid
          and p.permission = 'post_for_sponsor'
          and p.revoked_at is null
          and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
      )
    ) then
      if v_role is distinct from 'mumcy_imisi' then
        raise exception 'intermediary sponsorship permission not granted';
      end if;
    end if;
    if v_sponsor_profile is not null then
      v_funded_by := v_sponsor_profile;
    elsif v_sponsor_id is not null then
      v_use_company := true;
      select coalesce(can_spend_treasury, role = 'owner') into v_can_spend
      from public.trc_sponsor_operators
      where sponsor_id = v_sponsor_id and user_id = v_uid;
      if not found and v_role is distinct from 'mumcy_imisi' then
        raise exception 'not an authorised company operator';
      end if;
      if v_role is distinct from 'mumcy_imisi' and not coalesce(v_can_spend, false) then
        raise exception 'operator lacks company treasury spend authority';
      end if;
      v_funded_by := v_uid;
      perform public.trc_coin_ensure_company_accounts(v_sponsor_id);
      v_company_code := 'company:' || v_sponsor_id::text || ':trc_coin';
    end if;
    if v_funded_by_requested is not null and not v_use_company
       and v_funded_by_requested is distinct from v_funded_by then
      raise exception 'funded_by_user_id does not match authorised sponsor funding wallet';
    end if;
  else
    raise exception 'not authorised to sponsor';
  end if;

  if v_perm = 'sponsor_own' and v_funded_by_requested is not null and v_funded_by_requested is distinct from v_uid then
    raise exception 'cannot debit another wallet without intermediary authorisation';
  end if;

  if v_perm = 'sponsor_own' and v_sponsor_id is not null then
    if not exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = v_sponsor_id and o.user_id = v_uid
    ) then
      raise exception 'company sponsor id not authorised for this personal contribution';
    end if;
    v_use_company := false;
  end if;

  if v_use_company then
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = v_company_code
    for update of a;
    if v_bal < v_amount then
      raise exception 'insufficient company treasury for sponsorship';
    end if;
  else
    perform public.trc_coin_ensure_member_classifications(v_funded_by);
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'user:' || v_funded_by::text || ':trc_coin'
    for update of a;
    if v_bal < v_amount then
      raise exception 'insufficient Ordinary TRC for sponsorship';
    end if;
  end if;

  v_ref := 'raffle-sponsor:' || v_draw_id::text || ':' || v_idem;
  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'raffle_sponsor:' || v_idem,
    'actor_user_id', v_funded_by,
    'reason', 'raffle_sponsorship',
    'metadata', jsonb_build_object(
      'submitted_by_user_id', v_uid,
      'permission_used', v_perm,
      'sponsor_id', v_sponsor_id,
      'sponsor_profile_id', v_sponsor_profile,
      'raffle_draw_id', v_draw_id,
      'funding_account', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end,
        'amount', -v_amount, 'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount, 'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
        'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
        'idempotent', true
      );
    end if;
  end if;

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_raffle_sponsorships (
    raffle_draw_id, sponsor_id, sponsor_profile_id, funded_by_user_id,
    submitted_by_user_id, permission_used, amount, public_anonymous,
    reference, idempotency_key, ledger_transaction_id
  ) values (
    v_draw_id, v_sponsor_id, v_sponsor_profile, v_funded_by,
    v_uid, v_perm, v_amount, coalesce((p_payload->>'public_anonymous')::boolean, false),
    v_ref, v_idem, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    return jsonb_build_object(
      'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
      'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  if v_use_company then
    insert into public.trc_company_treasury_events (
      sponsor_id, event_type, amount, actor_user_id, ledger_transaction_id,
      reference, idempotency_key, metadata
    ) values (
      v_sponsor_id, 'raffle_sponsorship', -v_amount, v_uid, v_txn_id,
      v_ref, 'treasury:' || v_idem,
      jsonb_build_object('raffle_draw_id', v_draw_id, 'sponsorship_id', v_id)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  -- Keep fee provisional until first ticket purchase freezes fee & config
  if not coalesce(v_draw.config_frozen, false) and v_draw.fee_frozen_at is null then
    update public.trc_raffle_draws
    set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
        gross_pool = coalesce(gross_pool, 0) + v_amount
    where id = v_draw_id;
    perform private.trc_raffle_refresh_provisional_pools(v_draw_id);
  else
    if v_draw.fee_frozen_at is null then
      perform private.trc_raffle_freeze_fee_internal(p_draw_id => v_draw_id);
    end if;
    update public.trc_raffle_draws
    set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount
    where id = v_draw_id;
    v_pools := private.trc_raffle_post_frozen_contribution(
      v_draw_id, v_amount, 'raffle_sponsor:' || v_idem, 'raffle_sponsorship_allocation'
    );
  end if;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm,
    'idempotent', false,
    'pools', v_pools,
    'funding_account', case when v_use_company then v_company_code else 'user:' || v_funded_by::text || ':trc_coin' end
  );
end;
$$;

revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated, service_role;

create or replace function public.trc_raffle_generate_weekly_instances(
  p_from_date date default null::date,
  p_days integer default 14
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from_date, (now() at time zone 'Africa/Lagos')::date);
  v_days int := least(greatest(coalesce(p_days, 14), 1), 60);
  v_day date;
  v_wd int;
  v_tpl public.trc_raffle_templates;
  v_draw_at timestamptz;
  v_close_at timestamptz;
  v_draw_id uuid;
  v_created int := 0;
  v_skipped int := 0;
  i int;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  for i in 0..v_days - 1 loop
    v_day := v_from + i;
    v_wd := extract(isodow from v_day)::int;
    select * into v_tpl from public.trc_raffle_templates where weekday = v_wd and active;
    if not found then
      continue;
    end if;

    if exists (
      select 1 from public.trc_raffle_draw_instances
      where template_weekday = v_wd and local_draw_date = v_day
    ) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_draw_at := (
      (v_day::text || ' ' || v_tpl.draw_time_local::text)::timestamp
      at time zone coalesce(v_tpl.timezone, 'Africa/Lagos')
    );
    v_close_at := v_draw_at - interval '1 hour';

    insert into public.trc_raffle_draws (
      weekday, ticket_price, winner_count, draw_time_local, timezone, distribution,
      status, sales_close_at, draw_at, ranked_splits, selection_algorithm_version,
      audience_scope
    ) values (
      v_wd, v_tpl.ticket_price, v_tpl.winner_count, v_tpl.draw_time_local,
      coalesce(v_tpl.timezone, 'Africa/Lagos'),
      v_tpl.distribution, 'scheduled', v_close_at, v_draw_at, v_tpl.ranked_splits,
      'rejection_sha256_v2',
      coalesce(v_tpl.audience_scope, 'all')
    )
    returning id into v_draw_id;

    insert into public.trc_raffle_draw_instances (template_weekday, draw_id, local_draw_date)
    values (v_wd, v_draw_id, v_day);

    perform public.trc_raffle_publish_seed_commit(v_draw_id);
    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'from', v_from, 'days', v_days);
end;
$$;

revoke all on function public.trc_raffle_generate_weekly_instances(date, integer) from public, anon, authenticated;
grant execute on function public.trc_raffle_generate_weekly_instances(date, integer) to service_role;

-- -----------------------------------------------------------------------------
-- 4. D4 (P0): Fix trc_raffle_cancel_refund_draw 4-bug cluster & sponsor refunds
-- -----------------------------------------------------------------------------
do $$
declare
  v_con text;
begin
  select con.conname into v_con
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'trc_company_treasury_events'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%event_type%';

  if v_con is not null then
    execute format('alter table public.trc_company_treasury_events drop constraint %I', v_con);
  end if;

  alter table public.trc_company_treasury_events
    add constraint trc_company_treasury_events_event_type_check
    check (event_type in (
      'admin_fund',
      'raffle_sponsorship',
      'raffle_sponsorship_refund',
      'gift_debit',
      'adjustment'
    ));
end $$;

create or replace function public.trc_raffle_cancel_refund_draw(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_purchase record;
  v_spon record;
  v_result jsonb;
  v_refunded int := 0;
  v_spon_refunded int := 0;
  v_seed text;
  v_promo_refund numeric(24,4);
  v_ord_refund numeric(24,4);
  v_postings jsonb;
  v_purchase_fees_refunded numeric(24,4) := 0;
  v_purchase_prizes_refunded numeric(24,4) := 0;
  v_allocated numeric(24,4);
  v_fee_posted_total numeric(24,4);
  v_unalloc_rem numeric(24,4);
  v_fee_rem numeric(24,4);
  v_prize_rem numeric(24,4);
  v_take_unalloc numeric(24,4);
  v_take_fee numeric(24,4);
  v_take_prize numeric(24,4);
  v_needed numeric(24,4);
  v_dest_account text;
  v_spon_txn_id uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  if v_draw.status = 'cancelled_refunded' then
    return jsonb_build_object('ok', true, 'replayed', true, 'status', 'cancelled_refunded');
  end if;
  if v_draw.status = 'settled' then
    raise exception 'cannot refund a settled draw';
  end if;

  perform set_config('trc.finance_rpc', '1', true);

  for v_purchase in
    select * from public.trc_raffle_purchases
    where draw_id = p_draw_id
    order by created_at asc, id asc
  loop
    perform public.trc_coin_ensure_member_classifications(v_purchase.user_id);

    v_promo_refund := coalesce(v_purchase.promotional_amount, 0);
    v_ord_refund := v_purchase.total_amount - v_promo_refund;
    v_postings := '[]'::jsonb;

    if coalesce(v_purchase.prize_amount, 0) > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', -v_purchase.prize_amount)
      );
    end if;
    if coalesce(v_purchase.fee_amount, 0) > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', -v_purchase.fee_amount)
      );
    end if;
    if v_ord_refund > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_purchase.user_id::text || ':trc_coin', 'amount', v_ord_refund)
      );
    end if;
    if v_promo_refund > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_purchase.user_id::text || ':trc_coin:promotional', 'amount', v_promo_refund)
      );
    end if;

    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', 'raffle-refund:' || p_draw_id::text || ':' || v_purchase.id::text,
      'reference', 'RAFFLE-REFUND-' || substr(p_draw_id::text, 1, 8) || '-' || substr(v_purchase.id::text, 1, 12),
      'reason', 'raffle_refund',
      'source_tag', 'raffle_refund',
      'actor_user_id', v_purchase.user_id,
      'postings', v_postings
    ));

    v_purchase_fees_refunded := v_purchase_fees_refunded + coalesce(v_purchase.fee_amount, 0);
    v_purchase_prizes_refunded := v_purchase_prizes_refunded + coalesce(v_purchase.prize_amount, 0);

    if not coalesce((v_result->>'replayed')::boolean, false) then
      v_refunded := v_refunded + 1;
    end if;
  end loop;

  -- Refund sponsorships out of remaining unallocated raffle_pool, fee, and prize_payable
  v_allocated := coalesce(v_draw.ledger_allocated_gross, 0);
  v_fee_posted_total := case
    when v_allocated = 0 then 0
    else coalesce(nullif(v_draw.fee_posted_amount, 0), v_draw.fee_amount, 0)
  end;
  v_unalloc_rem := greatest(coalesce(v_draw.gross_pool, 0) - v_allocated, 0);
  v_fee_rem := greatest(v_fee_posted_total - v_purchase_fees_refunded, 0);
  v_prize_rem := greatest(v_allocated - v_fee_posted_total - v_purchase_prizes_refunded, 0);

  for v_spon in
    select
      s.*,
      tx.metadata->>'funding_account' as tx_funding_account
    from public.trc_raffle_sponsorships s
    left join public.trc_coin_transactions tx on tx.id = s.ledger_transaction_id
    where s.raffle_draw_id = p_draw_id
    order by s.created_at asc, s.id asc
  loop
    v_dest_account := nullif(trim(coalesce(v_spon.tx_funding_account, '')), '');
    if v_dest_account is null then
      if v_spon.sponsor_id is not null and v_spon.sponsor_profile_id is null then
        v_dest_account := 'company:' || v_spon.sponsor_id::text || ':trc_coin';
      else
        v_dest_account := 'user:' || v_spon.funded_by_user_id::text || ':trc_coin';
      end if;
    end if;

    if v_dest_account like 'company:%' and v_spon.sponsor_id is not null then
      perform public.trc_coin_ensure_company_accounts(v_spon.sponsor_id);
    else
      perform public.trc_coin_ensure_member_classifications(v_spon.funded_by_user_id);
    end if;

    v_needed := v_spon.amount;
    v_take_unalloc := least(v_unalloc_rem, v_needed);
    v_unalloc_rem := v_unalloc_rem - v_take_unalloc;
    v_needed := v_needed - v_take_unalloc;

    v_take_fee := least(v_fee_rem, v_needed);
    v_fee_rem := v_fee_rem - v_take_fee;
    v_needed := v_needed - v_take_fee;

    v_take_prize := least(v_prize_rem, v_needed);
    v_prize_rem := v_prize_rem - v_take_prize;
    v_needed := v_needed - v_take_prize;

    if v_needed <> 0 then
      raise exception 'raffle sponsorship refund pool mismatch for draw % (shortfall=%)', p_draw_id, v_needed;
    end if;

    v_postings := '[]'::jsonb;
    if v_take_unalloc > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_take_unalloc)
      );
    end if;
    if v_take_fee > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', -v_take_fee)
      );
    end if;
    if v_take_prize > 0 then
      v_postings := v_postings || jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', -v_take_prize)
      );
    end if;
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object('account_code', v_dest_account, 'amount', v_spon.amount)
    );

    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', 'raffle-spon-refund:' || p_draw_id::text || ':' || v_spon.id::text,
      'reference', 'RAFFLE-SPON-REF-' || substr(p_draw_id::text, 1, 8) || '-' || substr(v_spon.id::text, 1, 12),
      'reason', 'raffle_sponsorship_refund',
      'source_tag', 'raffle_refund',
      'actor_user_id', v_spon.funded_by_user_id,
      'postings', v_postings
    ));

    v_spon_txn_id := (v_result->>'transaction_id')::uuid;
    if v_dest_account like 'company:%' and v_spon.sponsor_id is not null then
      insert into public.trc_company_treasury_events (
        sponsor_id, event_type, amount, actor_user_id, ledger_transaction_id,
        reference, idempotency_key, metadata
      ) values (
        v_spon.sponsor_id, 'raffle_sponsorship_refund', v_spon.amount, v_spon.funded_by_user_id,
        v_spon_txn_id,
        'RAFFLE-SPON-REF-' || substr(p_draw_id::text, 1, 8) || '-' || substr(v_spon.id::text, 1, 12),
        'treasury-refund:' || p_draw_id::text || ':' || v_spon.id::text,
        jsonb_build_object('raffle_draw_id', p_draw_id, 'sponsorship_id', v_spon.id)
      )
      on conflict (idempotency_key) do nothing;
    end if;

    if not coalesce((v_result->>'replayed')::boolean, false) then
      v_spon_refunded := v_spon_refunded + 1;
    end if;
  end loop;

  select seed_hex into v_seed
  from private.trc_raffle_draw_secrets
  where draw_id = p_draw_id;

  update public.trc_raffle_draws
  set status = 'cancelled_refunded',
      seed_reveal = coalesce(seed_reveal, v_seed),
      gross_pool = 0,
      sponsorship_pool = 0,
      fee_amount = 0,
      fee_posted_amount = 0,
      prize_pool = 0,
      ledger_allocated_gross = 0
  where id = p_draw_id;

  update private.trc_raffle_draw_secrets
  set revealed_at = coalesce(revealed_at, now())
  where draw_id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'cancelled_refunded',
    'purchases_refunded', v_refunded,
    'sponsorships_refunded', v_spon_refunded,
    'seed_reveal', v_seed
  );
end;
$$;

revoke all on function public.trc_raffle_cancel_refund_draw(uuid) from public, anon, authenticated;
grant execute on function public.trc_raffle_cancel_refund_draw(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 5. D6 (P1): Protect approved trader PII via RLS + safe marketplace card RPC
-- -----------------------------------------------------------------------------
drop policy if exists trc_trader_profiles_select on public.trc_trader_profiles;
create policy trc_trader_profiles_select on public.trc_trader_profiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.trc_coin_is_finance_reviewer())
  );

create or replace function public.trc_list_approved_trader_cards(
  p_profile_ids uuid[] default null
)
returns table (
  id uuid,
  user_id uuid,
  username text,
  nationality text,
  country_of_operation text,
  status text,
  payment_methods jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    tp.id,
    tp.user_id,
    tp.username,
    tp.nationality,
    tp.country_of_operation,
    tp.status,
    tp.payment_methods
  from public.trc_trader_profiles tp
  where tp.status = 'approved'
    and (p_profile_ids is null or tp.id = any (p_profile_ids));
$$;

revoke all on function public.trc_list_approved_trader_cards(uuid[]) from public;
grant execute on function public.trc_list_approved_trader_cards(uuid[]) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. D7 (P1): Owner funding RPC for platform:trc_coin:promotional_allocation
-- -----------------------------------------------------------------------------
create or replace function public.trc_coin_fund_promotional_allocation(
  p_amount numeric,
  p_idempotency_key text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_amount numeric(24,4) := round(coalesce(p_amount, 0), 4);
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_bal numeric(24,4);
  v_txn jsonb;
begin
  if (select auth.role()) is distinct from 'service_role'
     and not private.is_platform_owner() then
    raise exception 'only platform owner can fund promotional allocation';
  end if;
  if v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if v_idem is null or length(v_idem) < 8 then
    raise exception 'idempotency_key required (min 8 chars)';
  end if;

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:treasury'
  for update of a;

  if coalesce(v_bal, 0) < v_amount then
    raise exception 'insufficient platform treasury balance';
  end if;

  if not exists (
    select 1 from public.trc_coin_accounts
    where code = 'platform:trc_coin:promotional_allocation'
  ) then
    raise exception 'promotional allocation account missing';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'promo-alloc-fund:' || v_idem,
    'reference', 'PROMO-FUND-' || substr(md5(v_idem), 1, 14),
    'reason', 'promotional_allocation_fund',
    'source_tag', 'admin_promotional_fund',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object('note', nullif(trim(coalesce(p_note, '')), '')),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', -v_amount),
      jsonb_build_object('account_code', 'platform:trc_coin:promotional_allocation', 'amount', v_amount)
    )
  ));

  return jsonb_build_object(
    'ok', true,
    'funded', v_amount,
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'transaction', v_txn
  );
end;
$$;

revoke all on function public.trc_coin_fund_promotional_allocation(numeric, text, text) from public, anon;
grant execute on function public.trc_coin_fund_promotional_allocation(numeric, text, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 7. P0: Fix silent profile-guard reverts (trc.trusted_rpc = '1') on 4 routines
-- -----------------------------------------------------------------------------
create or replace function public.enter_clan_giveaway(p_giveaway_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_scope text;
  v_status text;
  v_cost integer;
  v_is_sub boolean;
  v_role public.clan_role;
  v_tickets integer;
  v_entry_id uuid;
begin
  if v_uid is null then
    raise exception 'Sign in required to enter giveaway';
  end if;

  select audience_scope, status, ticket_cost
    into v_scope, v_status, v_cost
  from public.giveaways
  where id = p_giveaway_id
  for update;

  if v_status is null then
    raise exception 'Giveaway not found';
  end if;
  if v_status <> 'active' then
    raise exception 'This giveaway is no longer active';
  end if;

  if exists (
    select 1
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and user_id = v_uid
  ) then
    return jsonb_build_object('entered', true, 'replayed', true);
  end if;

  select is_subscriber, role, raffle_tickets
    into v_is_sub, v_role, v_tickets
  from public.profiles
  where id = v_uid
  for update;

  if v_scope = 'subscribers_only'
     and not coalesce(v_is_sub, false)
     and v_role not in ('mumcy_imisi', 'chief_moderator') then
    raise exception 'This giveaway is exclusively for Mumcy Imisi Subscribers';
  end if;

  if coalesce(v_cost, 0) > 0 and coalesce(v_tickets, 0) < v_cost then
    raise exception 'Not enough Raffle Tickets — complete Missions to earn more';
  end if;

  insert into public.giveaway_entries (giveaway_id, user_id, tickets_spent)
  values (p_giveaway_id, v_uid, greatest(1, coalesce(v_cost, 1)))
  on conflict (giveaway_id, user_id) do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    return jsonb_build_object('entered', true, 'replayed', true);
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  if coalesce(v_cost, 0) > 0 then
    update public.profiles
    set raffle_tickets = raffle_tickets - v_cost
    where id = v_uid;
  end if;

  update public.giveaways
  set entries_count = entries_count + 1
  where id = p_giveaway_id;

  update public.profiles
  set loyalty_points = loyalty_points + 10
  where id = v_uid;

  return jsonb_build_object('entered', true, 'replayed', false);
end;
$$;

revoke all on function public.enter_clan_giveaway(uuid) from public, anon;
grant execute on function public.enter_clan_giveaway(uuid) to authenticated, service_role;

create or replace function public.complete_clan_mission(
  p_mission_id uuid,
  p_proof text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pts integer;
  v_tickets integer;
  v_new_pts integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select points_reward, raffle_reward into v_pts, v_tickets
  from public.missions
  where id = p_mission_id and is_active = true;

  if v_pts is null then
    raise exception 'Mission not found or inactive';
  end if;

  insert into public.user_missions (user_id, mission_id, completed_date, proof_note)
  values (v_uid, p_mission_id, current_date, p_proof);

  perform set_config('trc.trusted_rpc', '1', true);
  update public.profiles
  set loyalty_points = loyalty_points + v_pts,
      raffle_tickets = raffle_tickets + coalesce(v_tickets, 0)
  where id = v_uid
  returning loyalty_points into v_new_pts;

  return jsonb_build_object('points_awarded', v_pts, 'raffle_awarded', v_tickets, 'loyalty_points', v_new_pts);
end;
$$;

revoke all on function public.complete_clan_mission(uuid, text) from public, anon;
grant execute on function public.complete_clan_mission(uuid, text) to authenticated, service_role;

create or replace function private.reward_birthday_wish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_id <> new.celebrant_id then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 5
    where id = new.sender_id;
  end if;
  return new;
end;
$$;

revoke all on function private.reward_birthday_wish() from public, anon, authenticated;

create or replace function private.sync_box_votes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.box_applications set votes_count = votes_count + 1 where id = new.application_id;
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles set loyalty_points = loyalty_points + 15 where id = new.voter_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.box_applications set votes_count = greatest(0, votes_count - 1) where id = old.application_id;
    return old;
  end if;
  return null;
end;
$$;

revoke all on function private.sync_box_votes_count() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. P0/P1: Quiz answer-ahead exploit + Affiliate Oral Quiz scoring RLS
-- -----------------------------------------------------------------------------
create or replace function public.submit_quiz_answer(
  p_question_id uuid,
  p_selected_index smallint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_uname text;
  v_session_id uuid;
  v_correct smallint;
  v_pts integer;
  v_open boolean;
  v_status text;
  v_current_idx integer;
  v_opt_count integer;
  v_active_question_id uuid;
  v_is_right boolean;
  v_awarded integer;
begin
  if v_uid is null then
    raise exception 'Sign in free to play & earn points on the Quiz Scoreboard';
  end if;

  select username into v_uname from public.profiles where id = v_uid;

  select
    q.session_id,
    q.correct_index,
    q.points,
    s.question_open,
    s.status,
    s.current_question_index,
    case when jsonb_typeof(q.options) = 'array' then jsonb_array_length(q.options) else 4 end
  into
    v_session_id,
    v_correct,
    v_pts,
    v_open,
    v_status,
    v_current_idx,
    v_opt_count
  from public.quiz_questions q
  join public.quiz_sessions s on s.id = q.session_id
  where q.id = p_question_id;

  if v_session_id is null then
    raise exception 'Question not found';
  end if;
  if v_status is distinct from 'live' then
    raise exception 'Quiz session is not live';
  end if;
  if not coalesce(v_open, false) then
    raise exception 'Answers are locked for this question';
  end if;
  if p_selected_index is null or p_selected_index < 0 or p_selected_index >= v_opt_count then
    raise exception 'Selected option index is out of range';
  end if;

  select q2.id
    into v_active_question_id
  from public.quiz_questions q2
  where q2.session_id = v_session_id
  order by q2.sort_order asc, q2.id asc
  offset greatest(coalesce(v_current_idx, 0), 0)
  limit 1;

  if v_active_question_id is distinct from p_question_id then
    raise exception 'Only the currently active quiz question can be answered';
  end if;

  if exists (
    select 1 from public.quiz_responses
    where question_id = p_question_id and user_id = v_uid
  ) then
    return jsonb_build_object('already_answered', true);
  end if;

  v_is_right := (p_selected_index = v_correct);
  v_awarded := case when v_is_right then coalesce(v_pts, 10) else 0 end;

  insert into public.quiz_responses (
    question_id, user_id, selected_index, is_correct, points_awarded
  ) values (
    p_question_id, v_uid, p_selected_index, v_is_right, v_awarded
  );

  insert into public.quiz_scores (
    session_id, user_id, participant_label, correct_count, total_points, updated_at
  )
  values (
    v_session_id,
    v_uid,
    '@' || v_uname,
    case when v_is_right then 1 else 0 end,
    v_awarded,
    now()
  )
  on conflict (session_id, participant_label) do update
    set correct_count = public.quiz_scores.correct_count + (case when v_is_right then 1 else 0 end),
        total_points = public.quiz_scores.total_points + v_awarded,
        updated_at = now();

  if v_is_right then
    perform set_config('trc.trusted_rpc', '1', true);
    update public.profiles
    set loyalty_points = loyalty_points + 5
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'already_answered', false,
    'is_correct', v_is_right,
    'points_awarded', v_awarded
  );
end;
$$;

revoke all on function public.submit_quiz_answer(uuid, smallint) from public, anon;
grant execute on function public.submit_quiz_answer(uuid, smallint) to authenticated, service_role;

drop policy if exists quiz_scores_write_staff on public.quiz_scores;
create policy quiz_scores_write_staff on public.quiz_scores
  for all to authenticated
  using (
    (select private.is_staff())
    or exists (
      select 1
      from public.quiz_sessions qs
      where qs.id = quiz_scores.session_id
        and qs.affiliate_id is not null
        and (select private.is_affiliate_staff(qs.affiliate_id))
    )
  )
  with check (
    (select private.is_staff())
    or exists (
      select 1
      from public.quiz_sessions qs
      where qs.id = quiz_scores.session_id
        and qs.affiliate_id is not null
        and (select private.is_affiliate_staff(qs.affiliate_id))
    )
  );

-- -----------------------------------------------------------------------------
-- 9. P1: Realtime publication repo parity + trc_notifications
-- -----------------------------------------------------------------------------
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'dm_messages',
    'live_chat_messages',
    'birthday_wishes',
    'coin_cashout_requests',
    'trc_notifications'
  ]
  loop
    if to_regclass('public.' || v_tbl) is not null
       and exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
         select 1
         from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = v_tbl
       ) then
      execute format('alter publication supabase_realtime add table public.%I', v_tbl);
    end if;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 10. Security advisor cleanup: immutable search_path on helper functions
-- -----------------------------------------------------------------------------
alter function private.trc_raffle_fee_on_gross(numeric, integer) set search_path = '';
alter function public.trc_lagos_today() set search_path = '';
