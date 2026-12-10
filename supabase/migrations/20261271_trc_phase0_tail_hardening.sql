-- TRC Phase 0 Tail Hardening (local handover branch — requires review before live apply)
-- 1. Add trc.trusted_rpc='1' + optional service_role auth to draw_giveaway_winners
-- 2. Enforce treasury delegate limits in trc_coin_confirm_buyback_payment
-- 3. Add idempotent trc_coin_cancel_buyback_order RPC
-- 4. Add persisted public.trc_live_chat_mutes table + RLS enforcement on live_chat_messages

-- -----------------------------------------------------------------------------
-- 1. draw_giveaway_winners: ensure winner +100 loyalty_points survives guard_profiles_before_update
-- -----------------------------------------------------------------------------
create or replace function public.draw_giveaway_winners(p_giveaway_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_winner_count smallint;
  v_type text;
  v_status text;
  v_drawn integer := 0;
  r record;
  v_pin_id uuid;
begin
  if auth.role() is distinct from 'service_role'
     and not (select private.is_admin()) then
    raise exception 'Only Mumcy Imisi or Chief Moderators can run the official draw';
  end if;

  select winner_count, giveaway_type, status
    into v_winner_count, v_type, v_status
  from public.giveaways
  where id = p_giveaway_id
  for update;

  if v_status is null then
    raise exception 'Giveaway not found';
  end if;

  if v_status = 'completed' then
    select count(*)::int into v_drawn
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and is_winner = true;
    return jsonb_build_object('winners_selected', v_drawn, 'replayed', true);
  end if;

  perform set_config('trc.trusted_rpc', '1', true);

  for r in (
    select id, user_id
    from public.giveaway_entries
    where giveaway_id = p_giveaway_id and is_winner = false
    order by random()
    limit coalesce(v_winner_count, 1)
  ) loop
    update public.giveaway_entries set is_winner = true where id = r.id;
    update public.profiles set loyalty_points = loyalty_points + 100 where id = r.user_id;

    if v_type = 'recharge_card' then
      select id into v_pin_id
      from public.recharge_pins
      where giveaway_id = p_giveaway_id and winner_user_id is null
      limit 1
      for update;

      if v_pin_id is not null then
        update public.recharge_pins
        set winner_user_id = r.user_id, revealed_at = now()
        where id = v_pin_id;
      end if;
    end if;

    v_drawn := v_drawn + 1;
  end loop;

  update public.giveaways set status = 'completed' where id = p_giveaway_id;
  return jsonb_build_object('winners_selected', v_drawn, 'replayed', false);
end;
$$;

revoke all on function public.draw_giveaway_winners(uuid) from public, anon;
grant execute on function public.draw_giveaway_winners(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. Enforce treasury delegate limits inside trc_coin_confirm_buyback_payment
-- -----------------------------------------------------------------------------
create or replace function public.trc_coin_confirm_buyback_payment(
  p_order_id uuid,
  p_bank_payment_ref text
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_buyback_orders;
  v_accounts jsonb;
  v_result jsonb;
  v_perm public.trc_coin_treasury_permissions;
  v_is_delegate boolean := false;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not v_perm.can_transfer then
      raise exception 'not authorised to confirm buyback';
    end if;
    v_is_delegate := true;
  end if;

  if nullif(trim(p_bank_payment_ref), '') is null then
    raise exception 'bank payment reference required';
  end if;

  select * into v_order from public.trc_coin_buyback_orders where id = p_order_id for update;
  if not found then raise exception 'buyback order not found'; end if;
  if v_order.status = 'settled' then
    if v_order.bank_payment_ref is distinct from btrim(p_bank_payment_ref) then
      raise exception 'buyback already settled with a different bank reference';
    end if;
    return v_order;
  end if;
  if v_order.status not in ('awaiting_bank_payment', 'reserved', 'paid') then
    raise exception 'buyback order not confirmable';
  end if;

  if v_is_delegate then
    if v_perm.max_transaction_amount is not null and v_order.coin_qty > v_perm.max_transaction_amount then
      raise exception 'buyback exceeds delegate max_transaction_amount';
    end if;
    if v_perm.approval_threshold is not null and v_order.coin_qty > v_perm.approval_threshold then
      raise exception 'buyback exceeds delegate approval_threshold; owner required';
    end if;
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':settle',
    'reference', 'BUYBACK-SET-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback',
    'actor_user_id', auth.uid(),
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', p_bank_payment_ref,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', 'platform:trc_coin:treasury', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_buyback_orders
  set status = 'settled',
      bank_payment_ref = p_bank_payment_ref,
      settlement_txn_id = (v_result->>'transaction_id')::uuid,
      confirmed_by = auth.uid(),
      settled_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_confirm_buyback_payment(uuid, text) from public, anon;
grant execute on function public.trc_coin_confirm_buyback_payment(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3. Add idempotent trc_coin_cancel_buyback_order RPC
-- -----------------------------------------------------------------------------
create or replace function public.trc_coin_cancel_buyback_order(
  p_order_id uuid,
  p_reason text default null
)
returns public.trc_coin_buyback_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.trc_coin_buyback_orders;
  v_perm public.trc_coin_treasury_permissions;
  v_accounts jsonb;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_order from public.trc_coin_buyback_orders where id = p_order_id for update;
  if not found then
    raise exception 'buyback order not found';
  end if;

  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(v_uid);
    if (v_uid is null or v_order.trader_user_id is distinct from v_uid)
       and (v_perm.id is null or not v_perm.can_transfer) then
      raise exception 'not authorised to cancel buyback';
    end if;
  end if;

  if v_order.status = 'cancelled' then
    return v_order;
  end if;

  if v_order.status not in ('reserved', 'awaiting_bank_payment') then
    raise exception 'buyback order cannot be cancelled in current status';
  end if;

  v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':cancel',
    'reference', 'BUYBACK-CAN-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'treasury_buyback',
    'source_tag', 'platform_buyback_cancel',
    'actor_user_id', v_uid,
    'counterparty_user_id', v_order.trader_user_id,
    'external_reference', v_reason,
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'escrow_code', 'amount', -v_order.coin_qty),
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', v_order.coin_qty)
    )
  ));

  update public.trc_coin_buyback_orders
  set status = 'cancelled',
      bank_payment_ref = coalesce(v_reason, bank_payment_ref)
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_cancel_buyback_order(uuid, text) from public, anon;
grant execute on function public.trc_coin_cancel_buyback_order(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. Persisted LIVE lounge chat mutes with RLS enforcement
-- -----------------------------------------------------------------------------
create table if not exists public.trc_live_chat_mutes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  muted_by uuid references public.profiles(id) on delete set null,
  reason text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_trc_live_chat_mutes_user_expires
  on public.trc_live_chat_mutes (user_id, expires_at);

alter table public.trc_live_chat_mutes enable row level security;

revoke all on table public.trc_live_chat_mutes from public, anon;
grant select, insert, update, delete on table public.trc_live_chat_mutes to authenticated, service_role;

drop policy if exists "trc_live_chat_mutes_select" on public.trc_live_chat_mutes;
create policy "trc_live_chat_mutes_select" on public.trc_live_chat_mutes
  as permissive for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_staff()));

drop policy if exists "trc_live_chat_mutes_insert_staff" on public.trc_live_chat_mutes;
create policy "trc_live_chat_mutes_insert_staff" on public.trc_live_chat_mutes
  as permissive for insert to authenticated
  with check ((select private.is_staff()));

drop policy if exists "trc_live_chat_mutes_update_staff" on public.trc_live_chat_mutes;
create policy "trc_live_chat_mutes_update_staff" on public.trc_live_chat_mutes
  as permissive for update to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

drop policy if exists "trc_live_chat_mutes_delete_staff" on public.trc_live_chat_mutes;
create policy "trc_live_chat_mutes_delete_staff" on public.trc_live_chat_mutes
  as permissive for delete to authenticated
  using ((select private.is_staff()));

drop policy if exists "live_chat_insert" on public.live_chat_messages;
create policy "live_chat_insert" on public.live_chat_messages
  as permissive for insert to authenticated
  with check (
    ((select auth.uid()) = user_id)
    and not exists (
      select 1 from public.trc_live_chat_mutes m
      where m.user_id = (select auth.uid())
        and (m.expires_at is null or m.expires_at > now())
    )
  );
