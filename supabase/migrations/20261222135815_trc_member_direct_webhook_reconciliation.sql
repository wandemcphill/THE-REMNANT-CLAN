
create or replace function public.trc_coin_stamp_member_direct_purchase_provider_reference(
  p_order_id uuid,
  p_provider_reference text,
  p_checkout_url text
)
returns public.trc_coin_member_purchase_orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.trc_coin_member_purchase_orders;
  v_reference text := nullif(trim(p_provider_reference), '');
  v_checkout_url text := nullif(trim(p_checkout_url), '');
begin
  if coalesce((select auth.jwt()->>'role'), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if v_reference is null then
    raise exception 'provider reference is required';
  end if;

  select * into v_order
  from public.trc_coin_member_purchase_orders
  where id = p_order_id
  for update;
  if not found then raise exception 'direct purchase order not found'; end if;
  if v_order.status not in ('payment_pending', 'manual_review') then
    raise exception 'direct purchase order is not awaiting checkout or reconciliation';
  end if;
  if v_order.provider_reference is not null
     and v_order.provider_reference is distinct from v_reference then
    raise exception 'provider reference is already stamped differently';
  end if;
  if v_order.provider_reference is not null
     and (v_order.checkout_url is not null or v_checkout_url is null) then
    return v_order;
  end if;
  if exists (
    select 1
    from public.trc_coin_member_purchase_orders o
    where o.provider = v_order.provider
      and o.provider_reference = v_reference
      and o.id <> v_order.id
  ) then
    raise exception 'provider reference already belongs to another direct purchase';
  end if;

  update public.trc_coin_member_purchase_orders
  set provider_reference = v_reference,
      checkout_url = coalesce(v_checkout_url, checkout_url)
  where id = p_order_id
  returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.trc_coin_stamp_member_direct_purchase_provider_reference(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.trc_coin_stamp_member_direct_purchase_provider_reference(uuid, text, text)
  to service_role;

