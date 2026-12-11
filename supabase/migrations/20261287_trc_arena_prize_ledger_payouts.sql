-- Arena prize ledger: reserve → winner payout → cancel unwind.
-- Mirrors raffle settle-to-prize integrity (service-role / finance-worker gate,
-- trc.finance_rpc, idempotent trc_coin_post_transaction keys).
-- Owner must apply this migration before Arena winners receive withdrawable_prize credits.

-- Source account used for reserve (needed for cancel unwind without scanning entries).
alter table public.trc_prize_funding_reserves
  add column if not exists source_account_code text;

alter table public.trc_prize_funding_reserves
  add column if not exists event_id text;

create index if not exists idx_trc_prize_reserves_match
  on public.trc_prize_funding_reserves (arena_match_id)
  where arena_match_id is not null;

create unique index if not exists idx_trc_prize_reserves_match_active
  on public.trc_prize_funding_reserves (arena_match_id)
  where arena_match_id is not null
    and funding_status <> 'cancelled_refunded';

create unique index if not exists idx_trc_prize_reserves_event_active
  on public.trc_prize_funding_reserves (event_id)
  where event_id is not null
    and funding_status <> 'cancelled_refunded';

-- -----------------------------------------------------------------------------
-- Reserve reconciled TRC into platform:trc_coin:ad_prize_reserve
-- -----------------------------------------------------------------------------
create or replace function public.trc_arena_reserve_prize(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match_id uuid := nullif(p_payload->>'arena_match_id', '')::uuid;
  v_tournament_id uuid := nullif(p_payload->>'tournament_id', '')::uuid;
  v_settlement_id uuid := nullif(p_payload->>'settlement_id', '')::uuid;
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_event_id text := nullif(trim(coalesce(p_payload->>'event_id', '')), '');
  v_source_account text := nullif(trim(coalesce(p_payload->>'source_account_code', '')), '');
  v_required numeric(24, 4) := nullif(p_payload->>'required_prize_trc', '')::numeric(24, 4);
  v_amount numeric(24, 4) := nullif(p_payload->>'amount_trc', '')::numeric(24, 4);
  v_settlement public.trc_ad_revenue_settlements%rowtype;
  v_reserve public.trc_prize_funding_reserves%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_recon_ref text;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_match_id is null and v_tournament_id is null then
    raise exception 'arena_match_id or tournament_id required';
  end if;
  if v_settlement_id is null then
    raise exception 'settlement_id required';
  end if;
  if v_required is null or v_required <= 0 then
    raise exception 'required_prize_trc must be positive';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount_trc must be positive';
  end if;
  if v_amount < v_required then
    raise exception 'amount_trc must cover required_prize_trc';
  end if;
  if v_source_account is null then
    raise exception 'source_account_code required';
  end if;

  if v_event_id is null then
    v_event_id := coalesce(v_match_id::text, v_tournament_id::text);
  end if;

  select * into v_settlement
  from public.trc_ad_revenue_settlements
  where id = v_settlement_id
  for update;

  if not found then
    raise exception 'settlement not found';
  end if;
  if v_settlement.status <> 'reconciled' then
    raise exception 'settlement must be reconciled before prize reserve';
  end if;
  if v_settlement.reconciled_ngn <= 0 or nullif(trim(coalesce(v_settlement.external_reference, '')), '') is null then
    raise exception 'settlement lacks reconciled cash receipt';
  end if;

  v_recon_ref := trim(v_settlement.external_reference);

  if v_match_id is not null then
    select * into v_reserve
    from public.trc_prize_funding_reserves
    where arena_match_id = v_match_id
      and funding_status <> 'cancelled_refunded'
    for update;
  else
    select * into v_reserve
    from public.trc_prize_funding_reserves
    where tournament_id = v_tournament_id
      and funding_status <> 'cancelled_refunded'
    for update;
  end if;

  if found then
    if v_reserve.funding_status in ('reserved', 'prize_funded', 'winners_verified', 'payout_posted')
       and v_reserve.reserve_ledger_txn_id is not null then
      return jsonb_build_object(
        'ok', true,
        'replayed', true,
        'reserve_id', v_reserve.id,
        'funding_status', v_reserve.funding_status,
        'reserve_ledger_txn_id', v_reserve.reserve_ledger_txn_id,
        'event_id', v_reserve.event_id
      );
    end if;
    raise exception 'active prize reserve already exists for this event';
  end if;

  if not exists (
    select 1 from public.trc_coin_accounts a where a.code = v_source_account and a.is_active
  ) then
    raise exception 'source account not found: %', v_source_account;
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'ad-prize-reserve:' || v_event_id,
    'reference', 'AD-RESERVE-' || substr(v_event_id, 1, 12),
    'reason', 'ad_revenue_prize_reserve',
    'source_tag', 'ad_revenue_prize_reserve',
    'external_reference', v_recon_ref,
    'metadata', jsonb_build_object(
      'event_id', v_event_id,
      'arena_match_id', v_match_id,
      'tournament_id', v_tournament_id,
      'settlement_id', v_settlement_id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_source_account, 'amount', -v_amount),
      jsonb_build_object('account_code', 'platform:trc_coin:ad_prize_reserve', 'amount', v_amount)
    )
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_prize_funding_reserves (
    tournament_id,
    arena_match_id,
    settlement_id,
    sponsor_id,
    required_prize_trc,
    reserved_trc,
    funding_status,
    reserve_ledger_txn_id,
    source_account_code,
    event_id
  ) values (
    v_tournament_id,
    v_match_id,
    v_settlement_id,
    coalesce(v_sponsor_id, v_settlement.sponsor_id),
    v_required,
    v_amount,
    'prize_funded',
    v_txn_id,
    v_source_account,
    v_event_id
  )
  returning * into v_reserve;

  return jsonb_build_object(
    'ok', true,
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'reserve_id', v_reserve.id,
    'funding_status', v_reserve.funding_status,
    'reserve_ledger_txn_id', v_txn_id,
    'event_id', v_event_id,
    'reserved_trc', v_amount
  );
end;
$function$;

revoke all on function public.trc_arena_reserve_prize(jsonb) from public, anon, authenticated;
grant execute on function public.trc_arena_reserve_prize(jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Post winner payouts from ad_prize_reserve → withdrawable_prize
-- -----------------------------------------------------------------------------
create or replace function public.trc_arena_post_winner_payouts(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match_id uuid := nullif(p_payload->>'arena_match_id', '')::uuid;
  v_event_id text := nullif(trim(coalesce(p_payload->>'event_id', '')), '');
  v_payouts jsonb := coalesce(p_payload->'payouts', '[]'::jsonb);
  v_reserve public.trc_prize_funding_reserves%rowtype;
  v_postings jsonb := '[]'::jsonb;
  v_total numeric(24, 4) := 0;
  v_amount numeric(24, 4);
  v_user_id uuid;
  v_i int;
  v_n int;
  v_txn jsonb;
  v_txn_id uuid;
  v_winner uuid;
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_match_id is null then
    raise exception 'arena_match_id required';
  end if;
  if v_event_id is null then
    v_event_id := v_match_id::text;
  end if;
  if jsonb_typeof(v_payouts) <> 'array' or jsonb_array_length(v_payouts) < 1 then
    raise exception 'at least 1 winner payout required';
  end if;

  select * into v_reserve
  from public.trc_prize_funding_reserves
  where arena_match_id = v_match_id
    and funding_status <> 'cancelled_refunded'
  for update;

  if not found then
    raise exception 'prize reserve not found for match';
  end if;

  if v_reserve.funding_status = 'payout_posted' and v_reserve.payout_ledger_txn_id is not null then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reserve_id', v_reserve.id,
      'funding_status', 'payout_posted',
      'payout_ledger_txn_id', v_reserve.payout_ledger_txn_id,
      'event_id', coalesce(v_reserve.event_id, v_event_id)
    );
  end if;

  if v_reserve.funding_status not in ('prize_funded', 'winners_verified') then
    raise exception 'reserve must be prize_funded or winners_verified before payout (got %)',
      v_reserve.funding_status;
  end if;

  if v_reserve.settlement_id is null or v_reserve.reserved_trc < v_reserve.required_prize_trc then
    raise exception 'reserve is not fully funded';
  end if;

  v_n := jsonb_array_length(v_payouts);
  for v_i in 0..v_n - 1 loop
    v_user_id := nullif(v_payouts->v_i->>'user_id', '')::uuid;
    v_amount := nullif(v_payouts->v_i->>'amount_trc', '')::numeric(24, 4);
    if v_user_id is null then
      raise exception 'payout[%].user_id required', v_i;
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'payout[%].amount_trc must be positive', v_i;
    end if;
    v_total := v_total + v_amount;
    perform public.trc_coin_ensure_member_classifications(v_user_id);
    perform public.trc_coin_ensure_user_accounts(v_user_id, false);
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_user_id::text || ':trc_coin:withdrawable_prize',
        'amount', v_amount
      )
    );
    v_winner := coalesce(v_winner, v_user_id);
  end loop;

  v_total := round(v_total, 4);
  if v_total > v_reserve.reserved_trc then
    raise exception 'payout total % exceeds reserved_trc %', v_total, v_reserve.reserved_trc;
  end if;

  v_postings := jsonb_build_array(
    jsonb_build_object('account_code', 'platform:trc_coin:ad_prize_reserve', 'amount', -v_total)
  ) || v_postings;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'ad-prize-payout:' || v_event_id,
    'reference', 'AD-PAYOUT-' || substr(v_event_id, 1, 12),
    'reason', 'ad_prize_winner_payout',
    'source_tag', 'ad_prize_winner_payout',
    'external_reference', v_event_id,
    'actor_user_id', v_winner,
    'counterparty_user_id', v_winner,
    'metadata', jsonb_build_object(
      'event_id', v_event_id,
      'arena_match_id', v_match_id,
      'reserve_id', v_reserve.id,
      'payout_count', v_n
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;

  update public.trc_prize_funding_reserves
  set funding_status = 'payout_posted',
      payout_ledger_txn_id = v_txn_id,
      verified_at = coalesce(verified_at, now()),
      event_id = coalesce(event_id, v_event_id)
  where id = v_reserve.id;

  update public.trc_arena_matches
  set winner_user_id = coalesce(winner_user_id, v_winner)
  where id = v_match_id
    and winner_user_id is null
    and v_winner is not null;

  return jsonb_build_object(
    'ok', true,
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'reserve_id', v_reserve.id,
    'funding_status', 'payout_posted',
    'payout_ledger_txn_id', v_txn_id,
    'event_id', v_event_id,
    'total_trc', v_total
  );
end;
$function$;

revoke all on function public.trc_arena_post_winner_payouts(jsonb) from public, anon, authenticated;
grant execute on function public.trc_arena_post_winner_payouts(jsonb) to service_role;

-- -----------------------------------------------------------------------------
-- Unwind unused reserve on cancel (before payout_posted)
-- -----------------------------------------------------------------------------
create or replace function public.trc_arena_unwind_prize_reserve(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_match_id uuid := nullif(p_payload->>'arena_match_id', '')::uuid;
  v_event_id text := nullif(trim(coalesce(p_payload->>'event_id', '')), '');
  v_reserve public.trc_prize_funding_reserves%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_source text;
  v_amount numeric(24, 4);
begin
  if private.trc_finance_worker_authorized() is not true then
    raise exception 'owner or service role required';
  end if;

  if v_match_id is null then
    raise exception 'arena_match_id required';
  end if;

  select * into v_reserve
  from public.trc_prize_funding_reserves
  where arena_match_id = v_match_id
    and funding_status <> 'cancelled_refunded'
  for update;

  if not found then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'funding_status', 'cancelled_refunded',
      'reason', 'no_active_reserve'
    );
  end if;

  if v_event_id is null then
    v_event_id := coalesce(v_reserve.event_id, v_match_id::text);
  end if;

  if v_reserve.funding_status = 'payout_posted' then
    raise exception 'Cannot cancel prize funding after payout has been posted';
  end if;

  if v_reserve.funding_status = 'cancelled_refunded' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'reserve_id', v_reserve.id,
      'funding_status', 'cancelled_refunded'
    );
  end if;

  v_amount := v_reserve.reserved_trc;
  v_source := nullif(trim(coalesce(v_reserve.source_account_code, '')), '');

  if v_amount > 0 and v_reserve.reserve_ledger_txn_id is not null then
    if v_source is null then
      select a.code into v_source
      from public.trc_coin_entries e
      join public.trc_coin_accounts a on a.id = e.account_id
      where e.transaction_id = v_reserve.reserve_ledger_txn_id
        and e.amount < 0
      limit 1;
    end if;
    if v_source is null then
      raise exception 'cannot unwind reserve: source_account_code missing';
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_txn := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', 'ad-prize-reserve-unwind:' || v_event_id,
      'reference', 'AD-UNWIND-' || substr(v_event_id, 1, 12),
      'reason', 'ad_prize_reserve_unwind',
      'source_tag', 'ad_prize_reserve_unwind',
      'external_reference', v_event_id,
      'metadata', jsonb_build_object(
        'event_id', v_event_id,
        'arena_match_id', v_match_id,
        'reserve_id', v_reserve.id,
        'original_reserve_txn_id', v_reserve.reserve_ledger_txn_id
      ),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:ad_prize_reserve', 'amount', -v_amount),
        jsonb_build_object('account_code', v_source, 'amount', v_amount)
      )
    ));
    v_txn_id := (v_txn->>'transaction_id')::uuid;
  end if;

  update public.trc_prize_funding_reserves
  set funding_status = 'cancelled_refunded',
      event_id = coalesce(event_id, v_event_id)
  where id = v_reserve.id;

  return jsonb_build_object(
    'ok', true,
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'reserve_id', v_reserve.id,
    'funding_status', 'cancelled_refunded',
    'unwind_ledger_txn_id', v_txn_id,
    'event_id', v_event_id
  );
end;
$function$;

revoke all on function public.trc_arena_unwind_prize_reserve(jsonb) from public, anon, authenticated;
grant execute on function public.trc_arena_unwind_prize_reserve(jsonb) to service_role;
