-- Phase 8.2 Gates E–G: KYC storage hardening, wholesale stamp RPC, raffle splits/seed cleanup

-- E: remove broad reviewer storage SELECT (signed URL path only)
drop policy if exists trc_trader_kyc_reviewer_select on storage.objects;

-- F: authoritative provider-reference stamp
create or replace function public.trc_coin_stamp_wholesale_provider_reference(
  p_order_id uuid,
  p_provider_reference text
)
returns public.trc_coin_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_purchase_orders;
  v_ref text := nullif(trim(p_provider_reference), '');
begin
  if coalesce(auth.role(), '') is distinct from 'service_role'
     and not private.is_platform_owner() then
    raise exception 'provider reference stamp restricted';
  end if;
  if v_ref is null then raise exception 'provider reference required'; end if;

  select * into v_order
  from public.trc_coin_purchase_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'purchase order not found'; end if;

  if v_order.status = 'settled' then
    return v_order;
  end if;
  if v_order.status not in ('inventory_reserved', 'payment_pending') then
    raise exception 'order status % cannot accept provider reference', v_order.status;
  end if;

  if v_order.provider_reference is not null
     and v_order.provider_reference is distinct from v_ref then
    raise exception 'provider reference already bound to a different value';
  end if;

  if exists (
    select 1 from public.trc_coin_purchase_orders o
    where o.provider = v_order.provider
      and o.provider_reference = v_ref
      and o.id is distinct from v_order.id
  ) then
    raise exception 'provider reference already used on another order';
  end if;

  update public.trc_coin_purchase_orders
  set provider_reference = v_ref,
      status = 'payment_pending'
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.trc_coin_stamp_wholesale_provider_reference(uuid, text)
  from public, anon, authenticated;
grant execute on function public.trc_coin_stamp_wholesale_provider_reference(uuid, text)
  to service_role;

-- G: ranked splits must sum to exactly 100
create or replace function private.trc_raffle_default_ranked_splits(p_winner_count integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_each numeric(24, 8);
  v_acc numeric(24, 8) := 0;
  v_arr jsonb := '[]'::jsonb;
  i int;
begin
  if p_winner_count is null or p_winner_count < 1 then
    raise exception 'winner_count must be >= 1';
  end if;
  if p_winner_count = 5 then
    return '[40,25,15,12,8]'::jsonb;
  end if;
  v_each := round((100.0 / p_winner_count)::numeric, 8);
  for i in 1..p_winner_count loop
    if i = p_winner_count then
      v_arr := v_arr || to_jsonb(round((100.0 - v_acc)::numeric, 8));
    else
      v_arr := v_arr || to_jsonb(v_each);
      v_acc := v_acc + v_each;
    end if;
  end loop;
  return v_arr;
end;
$$;

-- Drop public seed_cipher once private secrets are the source of truth
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'trc_raffle_draws'
      and column_name = 'seed_cipher'
  ) then
    -- Ensure no non-null live values remain unmigrated
    if exists (
      select 1 from public.trc_raffle_draws d
      where d.seed_cipher is not null
        and not exists (
          select 1 from private.trc_raffle_draw_secrets s where s.draw_id = d.id
        )
    ) then
      raise exception 'cannot drop seed_cipher: unmigrated private secrets remain';
    end if;
    alter table public.trc_raffle_draws drop column seed_cipher;
  end if;
end $$;

insert into public.trc_coin_audit_events (event_type, entity_type, entity_id, detail)
values (
  'phase82_kyc_wholesale_raffle',
  'trc_coin_finance_settings',
  'trc',
  jsonb_build_object(
    'kyc_reviewer_storage_select', 'dropped',
    'wholesale_stamp_rpc', true,
    'ranked_splits_remainder', true,
    'seed_cipher_column', 'dropped_if_safe'
  )
);
