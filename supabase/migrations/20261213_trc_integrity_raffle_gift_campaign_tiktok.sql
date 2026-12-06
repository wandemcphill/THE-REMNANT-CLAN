-- ============================================================================
-- TRC integrity completion (forward-only)
-- P0: combined raffle gross + fee freeze rules + sponsorship state gates
-- P1: gift full idempotency + Affiliate-only host share
-- P1: campaign upsert cannot bypass owner-only close
-- P1: TikTok box support bound to canonical gift events
-- Keep payment_mode paused — do not enable providers
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helpers: fee math
-- ---------------------------------------------------------------------------
create or replace function private.trc_raffle_fee_on_gross(
  p_gross numeric,
  p_fee_bps int
)
returns numeric
language sql
immutable
as $$
  select round(coalesce(p_gross, 0) * coalesce(p_fee_bps, 1000) / 10000.0, 4);
$$;

alter table public.trc_raffle_draws
  add column if not exists ledger_allocated_gross numeric(24,4) not null default 0;

-- Freeze fee ONLY when sales open / published — never as a side-effect of draft sponsorship
create or replace function public.trc_raffle_freeze_fee(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_target_fee numeric(24,4);
  v_unalloc numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
  v_was_frozen boolean;
begin
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  v_was_frozen := v_draw.fee_frozen_at is not null;

  update public.trc_raffle_draws
  set fee_frozen_at = coalesce(fee_frozen_at, now()),
      platform_fee_bps = coalesce(platform_fee_bps, 1000)
  where id = p_draw_id
  returning * into v_draw;

  -- On first freeze: allocate any unallocated gross sitting in raffle_pool
  if not v_was_frozen then
    v_unalloc := coalesce(v_draw.gross_pool, 0) - coalesce(v_draw.ledger_allocated_gross, 0);
    if v_unalloc > 0 then
      v_target_fee := private.trc_raffle_fee_on_gross(v_draw.gross_pool, v_draw.platform_fee_bps);
      v_fee_delta := v_target_fee - coalesce(v_draw.fee_amount, 0);
      v_prize_delta := v_unalloc - v_fee_delta;

      perform set_config('trc.finance_rpc', '1', true);
      perform public.trc_coin_post_transaction(jsonb_build_object(
        'idempotency_key', 'raffle-freeze-alloc:' || p_draw_id::text,
        'reference', 'RAFFLE-FREEZE-ALLOC-' || substr(p_draw_id::text, 1, 8),
        'reason', 'raffle_fee_freeze_allocation',
        'source_tag', 'raffle_fee',
        'actor_user_id', auth.uid(),
        'postings', jsonb_build_array(
          jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_unalloc),
          jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta),
          jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
        )
      ));

      update public.trc_raffle_draws
      set fee_amount = v_target_fee,
          prize_pool = coalesce(gross_pool, 0) - v_target_fee,
          ledger_allocated_gross = coalesce(gross_pool, 0)
      where id = p_draw_id;
    else
      update public.trc_raffle_draws
      set fee_amount = private.trc_raffle_fee_on_gross(gross_pool, platform_fee_bps),
          prize_pool = coalesce(gross_pool, 0)
            - private.trc_raffle_fee_on_gross(gross_pool, platform_fee_bps)
      where id = p_draw_id;
    end if;
  end if;
end;
$$;

revoke all on function public.trc_raffle_freeze_fee(uuid) from public, anon;
grant execute on function public.trc_raffle_freeze_fee(uuid) to authenticated, service_role;

-- Recalculate provisional display pools while draft (fee not frozen)
create or replace function private.trc_raffle_refresh_provisional_pools(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_fee numeric(24,4);
begin
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then return; end if;
  if v_draw.fee_frozen_at is not null then return; end if;
  v_fee := private.trc_raffle_fee_on_gross(v_draw.gross_pool, coalesce(v_draw.platform_fee_bps, 1000));
  update public.trc_raffle_draws
  set fee_amount = v_fee,
      prize_pool = coalesce(gross_pool, 0) - v_fee
  where id = p_draw_id;
end;
$$;

create or replace function public.trc_raffle_set_fee_bps(
  p_draw_id uuid,
  p_fee_bps int
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
begin
  if not private.is_platform_owner() and not private.is_staff() then
    raise exception 'not authorised';
  end if;
  if p_fee_bps is null or p_fee_bps < 0 or p_fee_bps > 5000 then
    raise exception 'fee bps out of allowed range';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  if v_draw.fee_frozen_at is not null then
    raise exception 'raffle fee is frozen for this draw';
  end if;
  if v_draw.status not in ('draft', 'scheduled') then
    raise exception 'raffle fee is frozen for this draw';
  end if;

  update public.trc_raffle_draws
  set platform_fee_bps = p_fee_bps
  where id = p_draw_id;

  perform private.trc_raffle_refresh_provisional_pools(p_draw_id);

  return jsonb_build_object('draw_id', p_draw_id, 'platform_fee_bps', p_fee_bps);
end;
$$;

revoke all on function public.trc_raffle_set_fee_bps(uuid, int) from public, anon;
grant execute on function public.trc_raffle_set_fee_bps(uuid, int) to authenticated;

-- Apply a frozen-draw contribution with cumulative fee delta
create or replace function private.trc_raffle_post_frozen_contribution(
  p_draw_id uuid,
  p_amount numeric,
  p_idempotency_key text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_new_gross numeric(24,4);
  v_target_fee numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
begin
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if v_draw.fee_frozen_at is null then
    raise exception 'fee must be frozen before allocating contribution';
  end if;

  v_new_gross := coalesce(v_draw.gross_pool, 0) + p_amount;
  v_target_fee := private.trc_raffle_fee_on_gross(v_new_gross, v_draw.platform_fee_bps);
  v_fee_delta := v_target_fee - coalesce(v_draw.fee_amount, 0);
  v_prize_delta := p_amount - v_fee_delta;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', p_idempotency_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(p_idempotency_key), 1, 12),
    'reason', p_reason,
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -p_amount),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta),
      jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
    )
  ));

  update public.trc_raffle_draws
  set gross_pool = v_new_gross,
      fee_amount = v_target_fee,
      prize_pool = v_new_gross - v_target_fee,
      ledger_allocated_gross = coalesce(ledger_allocated_gross, 0) + p_amount
  where id = p_draw_id;

  return jsonb_build_object(
    'gross_pool', v_new_gross,
    'fee_amount', v_target_fee,
    'prize_pool', v_new_gross - v_target_fee,
    'fee_delta', v_fee_delta,
    'prize_delta', v_prize_delta
  );
end;
$$;
