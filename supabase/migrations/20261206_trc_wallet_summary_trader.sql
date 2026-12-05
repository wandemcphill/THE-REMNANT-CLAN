-- Phase 8 P0: split user vs trader wallet summary; treasury destination search helper
-- Target: jjpuqygbteoqeutgvuab only.

create or replace function public.trc_coin_wallet_summary(p_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_user_available numeric(24, 4) := 0;
  v_user_escrow numeric(24, 4) := 0;
  v_trader_available numeric(24, 4) := 0;
  v_trader_escrow numeric(24, 4) := 0;
  v_purchased numeric(24, 4) := 0;
  v_received numeric(24, 4) := 0;
  v_transferred numeric(24, 4) := 0;
  v_is_trader boolean := false;
  v_trader jsonb := null;
begin
  if v_uid is null then
    raise exception 'sign in required';
  end if;

  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from v_uid
     and not private.is_platform_owner() then
    raise exception 'cannot view another user wallet';
  end if;

  perform public.trc_coin_ensure_user_accounts(v_uid, false);

  select coalesce(p.balance, 0) into v_user_available
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin';

  select coalesce(p.balance, 0) into v_user_escrow
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:escrow';

  select exists (
    select 1 from public.trc_trader_profiles tp
    where tp.user_id = v_uid and tp.status = 'approved'
  ) into v_is_trader;

  if v_is_trader then
    perform public.trc_coin_ensure_user_accounts(v_uid, true);

    select coalesce(p.balance, 0) into v_trader_available
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || v_uid::text || ':trc_coin';

    select coalesce(p.balance, 0) into v_trader_escrow
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'trader:' || v_uid::text || ':trc_coin:escrow';

    v_trader := jsonb_build_object(
      'available', coalesce(v_trader_available, 0),
      'escrow_locked', coalesce(v_trader_escrow, 0),
      'reserved', 0
    );
  end if;

  select coalesce(sum(e.amount), 0) into v_purchased
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount > 0
    and e.reason in ('wholesale_purchase', 'purchase_settlement');

  select coalesce(sum(e.amount), 0) into v_received
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount > 0
    and e.reason in ('p2p_release', 'treasury_transfer', 'raffle_prize', 'trade_settlement');

  select coalesce(sum(-e.amount), 0) into v_transferred
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where a.code in (
      'user:' || v_uid::text || ':trc_coin',
      'trader:' || v_uid::text || ':trc_coin'
    )
    and e.amount < 0
    and e.reason in ('p2p_escrow_lock', 'raffle_entry', 'treasury_buyback', 'trade_settlement');

  return jsonb_build_object(
    'user_id', v_uid,
    'asset_unit', 'trc_coin',
    -- Back-compat top-level = member wallet only (not merged with trader)
    'available', coalesce(v_user_available, 0),
    'escrow_locked', coalesce(v_user_escrow, 0),
    'reserved', 0,
    'lifetime_purchased', coalesce(v_purchased, 0),
    'lifetime_received', coalesce(v_received, 0),
    'lifetime_transferred', coalesce(v_transferred, 0),
    'user', jsonb_build_object(
      'available', coalesce(v_user_available, 0),
      'escrow_locked', coalesce(v_user_escrow, 0),
      'reserved', 0
    ),
    'trader', v_trader
  );
end;
$$;

revoke all on function public.trc_coin_wallet_summary(uuid) from public, anon;
grant execute on function public.trc_coin_wallet_summary(uuid) to authenticated, service_role;

-- Destination search for treasury transfers (username / display name)
create or replace function public.trc_treasury_search_recipients(p_query text, p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(trim(p_query), '');
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_perm public.trc_coin_treasury_permissions;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;

  if not private.is_platform_owner() then
    v_perm := private.trc_coin_active_treasury_perm(auth.uid());
    if v_perm.id is null or not (v_perm.can_transfer or v_perm.can_view_treasury) then
      raise exception 'treasury permission denied';
    end if;
  end if;

  if v_q is null or char_length(v_q) < 2 then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb)
    from (
      select
        p.id as user_id,
        p.username,
        p.display_name,
        p.role,
        exists (
          select 1 from public.trc_trader_profiles tp
          where tp.user_id = p.id and tp.status = 'approved'
        ) as is_approved_trader,
        case
          when exists (
            select 1 from public.trc_trader_profiles tp
            where tp.user_id = p.id and tp.status = 'approved'
          ) then 'approved_trader'
          when p.role = 'mumcy_imisi' then 'owner'
          when p.role in ('chief_mod', 'mod') then p.role::text
          else 'member'
        end as destination_type
      from public.profiles p
      where p.username ilike '%' || v_q || '%'
         or p.display_name ilike '%' || v_q || '%'
      order by
        case when p.username ilike v_q then 0 else 1 end,
        p.username
      limit v_limit
    ) x
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.trc_treasury_search_recipients(text, integer) from public, anon;
grant execute on function public.trc_treasury_search_recipients(text, integer) to authenticated, service_role;
