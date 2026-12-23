create or replace function public.trc_coin_create_member_direct_purchase_order(
  p_coin_qty numeric,
  p_provider text,
  p_idempotency_key text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_settings public.trc_coin_finance_settings;
  v_rate numeric(24, 8);
  v_fiat numeric(24, 2);
  v_ref text;
  v_result jsonb;
  v_row public.trc_coin_member_purchase_orders;
  v_existing public.trc_coin_member_purchase_orders;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'coin quantity must be positive';
  end if;
  if nullif(trim(p_idempotency_key), '') is null then
    raise exception 'idempotency key required';
  end if;
  if p_provider not in ('paystack', 'korapay') then
    raise exception 'unsupported direct purchase provider';
  end if;

  select * into v_existing
  from public.trc_coin_member_purchase_orders
  where idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing.user_id is distinct from v_uid
       or v_existing.coin_qty is distinct from p_coin_qty
       or v_existing.provider is distinct from p_provider then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_existing;
  end if;

  select * into v_settings
  from public.trc_coin_finance_settings
  where id = 'trc'
  for update;
  if not found then
    raise exception 'TRC finance settings are not configured';
  end if;
  if v_settings.payment_mode <> 'automatic' then
    raise exception 'Direct online coin purchases are not currently available';
  end if;
  if p_provider = 'paystack' and not v_settings.paystack_enabled then
    raise exception 'Paystack direct checkout is disabled';
  end if;
  if p_provider = 'korapay' and not v_settings.korapay_enabled then
    raise exception 'Korapay direct checkout is disabled';
  end if;

  v_rate := v_settings.direct_member_sell_rate_ngn;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Direct member TRC Coin rate is not configured';
  end if;
  if v_settings.min_order_qty is not null and p_coin_qty < v_settings.min_order_qty then
    raise exception 'Quantity is below the minimum direct purchase order';
  end if;
  if v_settings.max_order_qty is not null and p_coin_qty > v_settings.max_order_qty then
    raise exception 'Quantity is above the maximum direct purchase order';
  end if;

  v_fiat := round(p_coin_qty * v_rate, 2);
  if v_fiat <= 0 then
    raise exception 'Direct purchase amount must be positive';
  end if;
  if p_provider = 'paystack' and v_fiat < 50 then
    raise exception 'Paystack direct purchases must be at least ₦50.00';
  end if;
  if v_settings.high_value_approval_threshold is not null
     and v_fiat >= v_settings.high_value_approval_threshold then
    raise exception 'Direct purchase amount exceeds the automatic checkout approval threshold';
  end if;
  if p_provider = 'korapay' and v_fiat <> trunc(v_fiat) then
    raise exception 'Korapay requires a whole-naira amount at the direct TRC rate; adjust the coin quantity';
  end if;

  v_ref := 'MD-' ||
    to_char(now() at time zone 'utc', 'YYYYMMDD') || '-' ||
    upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  perform set_config('trc.finance_rpc', '1', true);
  v_result := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':reserve',
    'reference', v_ref || '-RES',
    'reason', 'member_direct_purchase_reserve',
    'source_tag', 'member_direct_purchase',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'provider', p_provider,
      'coin_qty', p_coin_qty,
      'rate_ngn', v_rate,
      'fiat_amount_ngn', v_fiat
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', -p_coin_qty,
        'reason', 'reserve_direct_member_coin_purchase'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury_reservation',
        'amount', p_coin_qty,
        'reason', 'reserve_direct_member_coin_purchase'
      )
    )
  ));

  insert into public.trc_coin_member_purchase_orders (
    user_id, coin_qty, fiat_amount, rate_snapshot, provider,
    internal_reference, status, expires_at, reservation_txn_id,
    payment_mode_snapshot, metadata, idempotency_key
  ) values (
    v_uid, p_coin_qty, v_fiat, v_rate, p_provider,
    v_ref, 'inventory_reserved', now() + interval '45 minutes',
    (v_result->>'transaction_id')::uuid,
    v_settings.payment_mode,
    jsonb_build_object('checkout_kind', 'direct_member', 'provider', p_provider),
    p_idempotency_key
  )
  returning * into v_row;

  update public.trc_coin_member_purchase_orders
  set status = 'payment_pending'
  where id = v_row.id
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.trc_coin_create_member_direct_purchase_order(numeric, text, text)
  from public, anon;
grant execute on function public.trc_coin_create_member_direct_purchase_order(numeric, text, text)
  to authenticated, service_role;


