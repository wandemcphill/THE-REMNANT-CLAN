-- Phase 8 P1: p2p escrow expiry worker + RLS on rate audit / ratings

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
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire requires owner or service role';
  end if;

  select * into v_order from public.trc_p2p_orders where id = p_order_id for update;
  if not found then raise exception 'order not found'; end if;

  if v_order.status = 'expired' then
    return v_order;
  end if;

  if v_order.status = 'disputed' then
    raise exception 'disputed orders cannot expire; resolve via admin desk';
  end if;

  if v_order.status not in ('created', 'payment_pending', 'proof_submitted') then
    raise exception 'order status % cannot expire', v_order.status;
  end if;

  if v_order.payment_window_expires_at is not null
     and now() < v_order.payment_window_expires_at then
    raise exception 'payment window still open';
  end if;

  -- Release escrow back to escrow owner
  if v_order.escrow_owner_user_id = v_order.trader_user_id then
    v_accounts := public.trc_coin_ensure_user_accounts(v_order.trader_user_id, true);
  else
    v_accounts := public.trc_coin_ensure_user_accounts(v_order.customer_user_id, false);
  end if;
  v_dest_code := v_accounts->>'wallet_code';

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_order.idempotency_key || ':expire',
    'reference', 'P2P-EXP-' || substr(v_order.idempotency_key, 1, 20),
    'reason', 'p2p_escrow_expire',
    'source_tag', 'coin_trader_escrow_expire',
    'actor_user_id', auth.uid(),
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

  -- Restore offer capacity once
  if v_order.direction = 'user_buys' then
    update public.trc_trader_offers
    set available_qty = coalesce(available_qty, 0) + v_order.coin_qty,
        updated_at = now()
    where id = v_order.offer_id;
  else
    update public.trc_trader_offers
    set buy_capacity = coalesce(buy_capacity, 0) + v_order.coin_qty,
        updated_at = now()
    where id = v_order.offer_id;
  end if;

  return v_order;
end;
$$;

revoke all on function public.trc_p2p_expire_order(uuid) from public, anon;
grant execute on function public.trc_p2p_expire_order(uuid) to authenticated, service_role;

create or replace function public.trc_p2p_expire_due_orders(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 200);
  r record;
  v_ok int := 0;
  v_skip int := 0;
  v_err text;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire worker requires owner or service role';
  end if;

  for r in
    select id
    from public.trc_p2p_orders
    where status in ('created', 'payment_pending', 'proof_submitted')
      and payment_window_expires_at is not null
      and payment_window_expires_at <= now()
    order by payment_window_expires_at asc
    limit v_limit
  loop
    begin
      perform public.trc_p2p_expire_order(r.id);
      v_ok := v_ok + 1;
    exception when others then
      v_skip := v_skip + 1;
      v_err := SQLERRM;
    end;
  end loop;

  return jsonb_build_object('expired', v_ok, 'skipped', v_skip, 'last_error', v_err);
end;
$$;

revoke all on function public.trc_p2p_expire_due_orders(integer) from public, anon;
grant execute on function public.trc_p2p_expire_due_orders(integer) to authenticated, service_role;

-- RLS gaps
alter table public.trc_trader_offer_rate_audit enable row level security;
alter table public.trc_p2p_ratings enable row level security;

drop policy if exists trc_offer_rate_audit_select on public.trc_trader_offer_rate_audit;
create policy trc_offer_rate_audit_select on public.trc_trader_offer_rate_audit
  for select to authenticated
  using (
    private.is_platform_owner()
    or exists (
      select 1 from public.trc_trader_offers o
      where o.id = offer_id and o.trader_user_id = auth.uid()
    )
  );

drop policy if exists trc_p2p_ratings_select on public.trc_p2p_ratings;
create policy trc_p2p_ratings_select on public.trc_p2p_ratings
  for select to authenticated
  using (
    rater_user_id = auth.uid()
    or ratee_user_id = auth.uid()
    or private.is_platform_owner()
  );

revoke insert, update, delete on table public.trc_trader_offer_rate_audit from anon, authenticated;
revoke insert, update, delete on table public.trc_p2p_ratings from anon, authenticated;
grant select on table public.trc_trader_offer_rate_audit to authenticated;
grant select on table public.trc_p2p_ratings to authenticated;
grant all on table public.trc_trader_offer_rate_audit to service_role;
grant all on table public.trc_p2p_ratings to service_role;
