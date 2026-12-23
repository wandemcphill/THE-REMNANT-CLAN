-- Phase 8 P0: raffle freeze snapshot + atomic settle/refund
-- Target: jjpuqygbteoqeutgvuab only. Forward-only.

create extension if not exists pgcrypto with schema extensions;

alter table public.trc_raffle_draws
  add column if not exists snapshot_hash text,
  add column if not exists selection_algorithm_version text,
  add column if not exists ranked_splits jsonb,
  add column if not exists seed_cipher text;

-- Hide seed material from authenticated clients until reveal
revoke select (seed_cipher) on table public.trc_raffle_draws from authenticated;

create table if not exists public.trc_raffle_ticket_snapshots (
  id uuid primary key default gen_random_uuid(),
  draw_id uuid not null references public.trc_raffle_draws(id) on delete restrict,
  ticket_id uuid not null references public.trc_raffle_tickets(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  ordinal integer not null,
  created_at timestamptz not null default now(),
  unique (draw_id, ticket_id),
  unique (draw_id, ordinal)
);

create index if not exists trc_raffle_ticket_snapshots_draw_idx
  on public.trc_raffle_ticket_snapshots (draw_id);

alter table public.trc_raffle_ticket_snapshots enable row level security;

drop policy if exists trc_raffle_snapshots_select on public.trc_raffle_ticket_snapshots;
create policy trc_raffle_snapshots_select on public.trc_raffle_ticket_snapshots
  for select to authenticated
  using (true);

revoke insert, update, delete on table public.trc_raffle_ticket_snapshots from anon, authenticated;
grant select on table public.trc_raffle_ticket_snapshots to authenticated;
grant all on table public.trc_raffle_ticket_snapshots to service_role;

-- Default 5-rank template when ranked + winner_count=5 and splits unset
create or replace function private.trc_raffle_default_ranked_splits(p_winner_count integer)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_winner_count = 5 then
    return '[40,25,15,12,8]'::jsonb;
  end if;
  -- Equal percentages for other ranked sizes (must sum 100)
  return (
    select jsonb_agg(round((100.0 / p_winner_count)::numeric, 8))
    from generate_series(1, p_winner_count)
  );
end;
$$;

create or replace function private.trc_raffle_validate_ranked_splits(
  p_splits jsonb,
  p_winner_count integer
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_sum numeric := 0;
  v_n int;
  v_el numeric;
begin
  if p_splits is null or jsonb_typeof(p_splits) <> 'array' then
    raise exception 'ranked_splits must be a JSON array of percentages';
  end if;
  v_n := jsonb_array_length(p_splits);
  if v_n <> p_winner_count then
    raise exception 'ranked_splits length must equal winner_count';
  end if;
  for i in 0..v_n - 1 loop
    v_el := (p_splits->>i)::numeric;
    if v_el is null or v_el < 0 then
      raise exception 'ranked_splits entries must be non-negative numbers';
    end if;
    v_sum := v_sum + v_el;
  end loop;
  if round(v_sum, 8) <> 100 then
    raise exception 'ranked_splits must sum to exactly 100 (got %)', v_sum;
  end if;
end;
$$;

-- Rejection-sampling index from seed:counter into [0, n)
create or replace function private.trc_raffle_sample_index(
  p_seed text,
  p_counter integer,
  p_n integer
)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digest bytea;
  v_val numeric;
  v_limit numeric;
  v_attempt int := 0;
  v_max numeric := power(2::numeric, 64);
begin
  if p_n is null or p_n < 1 then
    raise exception 'pool size must be >= 1';
  end if;
  v_limit := (floor((v_max - 1) / p_n) * p_n);
  loop
    v_digest := extensions.digest(
      convert_to(p_seed || ':' || (p_counter + v_attempt)::text, 'UTF8'),
      'sha256'
    );
    -- first 8 bytes as uint64
    v_val := (
      get_byte(v_digest, 0)::numeric * 72057594037927936
      + get_byte(v_digest, 1)::numeric * 281474976710656
      + get_byte(v_digest, 2)::numeric * 1099511627776
      + get_byte(v_digest, 3)::numeric * 4294967296
      + get_byte(v_digest, 4)::numeric * 16777216
      + get_byte(v_digest, 5)::numeric * 65536
      + get_byte(v_digest, 6)::numeric * 256
      + get_byte(v_digest, 7)::numeric
    );
    if v_val < v_limit then
      return (v_val % p_n)::integer;
    end if;
    v_attempt := v_attempt + 1;
    if v_attempt > 64 then
      raise exception 'rejection sampling failed to converge';
    end if;
  end loop;
end;
$$;

create or replace function public.trc_raffle_publish_seed_commit(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_seed text;
  v_commit text;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'seed commit only allowed while draw is open/scheduled';
  end if;
  if v_draw.seed_commit is not null then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'seed_commit', v_draw.seed_commit
    );
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  update public.trc_raffle_draws
  set seed_commit = v_commit,
      seed_cipher = v_seed,
      selection_algorithm_version = coalesce(selection_algorithm_version, 'rejection_sha256_v1')
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'seed_commit', v_commit
  );
end;
$$;

revoke all on function public.trc_raffle_publish_seed_commit(uuid) from public, anon;
grant execute on function public.trc_raffle_publish_seed_commit(uuid) to authenticated, service_role;

create or replace function public.trc_raffle_freeze_draw(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_count int := 0;
  v_hash text;
  v_ticket record;
  v_ordinal int := 0;
  v_concat text := '';
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  if v_draw.status in ('closed', 'drawn', 'settled') and v_draw.snapshot_hash is not null then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'status', v_draw.status,
      'snapshot_hash', v_draw.snapshot_hash,
      'ticket_count', (
        select count(*)::int from public.trc_raffle_ticket_snapshots where draw_id = p_draw_id
      )
    );
  end if;

  if v_draw.status in ('settled', 'cancelled_refunded') then
    raise exception 'draw already finished';
  end if;

  if v_draw.sales_close_at is not null and now() < v_draw.sales_close_at
     and v_draw.status in ('scheduled', 'open') then
    raise exception 'sales not yet closed';
  end if;

  -- Ensure seed commit exists before freeze (generate if missing)
  if v_draw.seed_commit is null then
    perform public.trc_raffle_publish_seed_commit(p_draw_id);
    select * into v_draw from public.trc_raffle_draws where id = p_draw_id;
  end if;

  if exists (
    select 1 from public.trc_raffle_ticket_snapshots where draw_id = p_draw_id
  ) then
    raise exception 'snapshot already present for unfinished freeze';
  end if;

  for v_ticket in
    select id, user_id
    from public.trc_raffle_tickets
    where draw_id = p_draw_id
    order by created_at asc, id asc
  loop
    v_ordinal := v_ordinal + 1;
    insert into public.trc_raffle_ticket_snapshots (draw_id, ticket_id, user_id, ordinal)
    values (p_draw_id, v_ticket.id, v_ticket.user_id, v_ordinal);
    v_concat := v_concat || v_ticket.id::text || ':' || v_ticket.user_id::text || ';';
    v_count := v_count + 1;
  end loop;

  v_hash := encode(extensions.digest(convert_to(v_concat, 'UTF8'), 'sha256'), 'hex');

  update public.trc_raffle_draws
  set status = 'closed',
      snapshot_hash = v_hash,
      selection_algorithm_version = coalesce(selection_algorithm_version, 'rejection_sha256_v1'),
      ranked_splits = case
        when distribution = 'ranked' and ranked_splits is null
          then private.trc_raffle_default_ranked_splits(winner_count)
        else ranked_splits
      end
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'closed',
    'snapshot_hash', v_hash,
    'ticket_count', v_count,
    'seed_commit', v_draw.seed_commit
  );
end;
$$;

revoke all on function public.trc_raffle_freeze_draw(uuid) from public, anon;
grant execute on function public.trc_raffle_freeze_draw(uuid) to authenticated, service_role;

create or replace function public.trc_raffle_cancel_refund_draw(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_purchase record;
  v_accounts jsonb;
  v_result jsonb;
  v_refunded int := 0;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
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
    select *
    from public.trc_raffle_purchases
    where draw_id = p_draw_id
    order by created_at asc
  loop
    v_accounts := public.trc_coin_ensure_user_accounts(v_purchase.user_id, false);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', 'raffle-refund:' || p_draw_id::text || ':' || v_purchase.id::text,
      'reference', 'RAFFLE-REFUND-' || substr(p_draw_id::text, 1, 8) || '-' || substr(v_purchase.user_id::text, 1, 8),
      'reason', 'raffle_refund',
      'source_tag', 'raffle_refund',
      'actor_user_id', v_purchase.user_id,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', -v_purchase.prize_amount),
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', -v_purchase.fee_amount),
        jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', v_purchase.total_amount)
      )
    ));
    if not coalesce((v_result->>'replayed')::boolean, false) then
      v_refunded := v_refunded + 1;
    end if;
  end loop;

  update public.trc_raffle_draws
  set status = 'cancelled_refunded',
      seed_reveal = coalesce(seed_reveal, seed_cipher)
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'cancelled_refunded',
    'purchases_refunded', v_refunded
  );
end;
$$;

revoke all on function public.trc_raffle_cancel_refund_draw(uuid) from public, anon;
grant execute on function public.trc_raffle_cancel_refund_draw(uuid) to authenticated, service_role;

create or replace function public.trc_raffle_settle_draw(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_seed text;
  v_commit text;
  v_remaining jsonb := '[]'::jsonb;
  v_next_pool jsonb;
  v_n int;
  v_idx int;
  v_pick jsonb;
  v_winners jsonb := '[]'::jsonb;
  v_rank int := 0;
  v_distinct int;
  v_splits jsonb;
  v_prize numeric(24, 4);
  v_paid numeric(24, 4) := 0;
  v_amount numeric(24, 4);
  v_accounts jsonb;
  v_txn jsonb;
  v_i int;
  v_pct numeric;
  v_snap_hash text;
  v_concat text := '';
  r record;
  el jsonb;
begin
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  if v_draw.status = 'settled' then
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'status', 'settled',
      'winners', coalesce((
        select jsonb_agg(jsonb_build_object(
          'rank', rank,
          'ticket_id', ticket_id,
          'user_id', winner_user_id,
          'payout_amount', payout_amount
        ) order by rank)
        from public.trc_raffle_results
        where draw_id = p_draw_id
      ), '[]'::jsonb)
    );
  end if;

  if v_draw.status = 'cancelled_refunded' then
    raise exception 'draw already cancelled';
  end if;

  if v_draw.status <> 'closed' or v_draw.snapshot_hash is null then
    raise exception 'draw must be frozen before settle';
  end if;

  for r in
    select ticket_id, user_id
    from public.trc_raffle_ticket_snapshots
    where draw_id = p_draw_id
    order by ordinal asc
  loop
    v_concat := v_concat || r.ticket_id::text || ':' || r.user_id::text || ';';
  end loop;
  v_snap_hash := encode(extensions.digest(convert_to(v_concat, 'UTF8'), 'sha256'), 'hex');
  if v_snap_hash is distinct from v_draw.snapshot_hash then
    raise exception 'snapshot hash mismatch';
  end if;

  select count(distinct user_id)::int into v_distinct
  from public.trc_raffle_ticket_snapshots
  where draw_id = p_draw_id;

  if v_distinct < v_draw.winner_count then
    return public.trc_raffle_cancel_refund_draw(p_draw_id)
      || jsonb_build_object('reason', 'insufficient_distinct_accounts');
  end if;

  v_seed := v_draw.seed_cipher;
  if v_seed is null then
    raise exception 'seed missing — publish_seed_commit required before settle';
  end if;
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');
  if v_commit is distinct from v_draw.seed_commit then
    raise exception 'seed commit mismatch';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('ticket_id', ticket_id, 'user_id', user_id)
      order by ordinal
    ),
    '[]'::jsonb
  )
  into v_remaining
  from public.trc_raffle_ticket_snapshots
  where draw_id = p_draw_id;

  v_n := jsonb_array_length(v_remaining);

  while v_rank < v_draw.winner_count and v_n > 0 loop
    v_idx := private.trc_raffle_sample_index(v_seed, v_rank, v_n);
    v_pick := v_remaining->v_idx;
    v_rank := v_rank + 1;
    v_winners := v_winners || jsonb_build_array(jsonb_build_object(
      'rank', v_rank,
      'ticket_id', v_pick->>'ticket_id',
      'user_id', v_pick->>'user_id'
    ));

    v_next_pool := '[]'::jsonb;
    for el in select value from jsonb_array_elements(v_remaining) as t(value)
    loop
      if el->>'user_id' is distinct from v_pick->>'user_id' then
        v_next_pool := v_next_pool || jsonb_build_array(el);
      end if;
    end loop;
    v_remaining := v_next_pool;
    v_n := jsonb_array_length(v_remaining);
  end loop;

  if v_rank < v_draw.winner_count then
    return public.trc_raffle_cancel_refund_draw(p_draw_id)
      || jsonb_build_object('reason', 'insufficient_eligible_tickets');
  end if;

  v_prize := v_draw.prize_pool;
  if v_draw.distribution = 'ranked' then
    v_splits := coalesce(v_draw.ranked_splits, private.trc_raffle_default_ranked_splits(v_draw.winner_count));
    perform private.trc_raffle_validate_ranked_splits(v_splits, v_draw.winner_count);
  end if;

  perform set_config('trc.finance_rpc', '1', true);

  for v_i in 0..v_rank - 1 loop
    if v_draw.distribution = 'equal' then
      if v_i = v_rank - 1 then
        v_amount := v_prize - v_paid;
      else
        v_amount := round(v_prize / v_rank, 4);
        v_paid := v_paid + v_amount;
      end if;
    else
      v_pct := (v_splits->>v_i)::numeric;
      if v_i = v_rank - 1 then
        v_amount := v_prize - v_paid;
      else
        v_amount := round(v_prize * (v_pct / 100.0), 4);
        v_paid := v_paid + v_amount;
      end if;
    end if;

    v_accounts := public.trc_coin_ensure_user_accounts((v_winners->v_i->>'user_id')::uuid, false);
    v_txn := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', 'raffle-payout:' || p_draw_id::text || ':' || (v_i + 1)::text,
      'reference', 'RAFFLE-WIN-' || substr(p_draw_id::text, 1, 8) || '-' || (v_i + 1)::text,
      'reason', 'raffle_prize',
      'source_tag', 'raffle_prize',
      'actor_user_id', (v_winners->v_i->>'user_id')::uuid,
      'counterparty_user_id', (v_winners->v_i->>'user_id')::uuid,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', -v_amount),
        jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', v_amount)
      )
    ));

    insert into public.trc_raffle_results (
      draw_id, rank, ticket_id, winner_user_id, payout_amount, payout_txn_id
    ) values (
      p_draw_id,
      v_i + 1,
      (v_winners->v_i->>'ticket_id')::uuid,
      (v_winners->v_i->>'user_id')::uuid,
      v_amount,
      (v_txn->>'transaction_id')::uuid
    )
    on conflict (draw_id, rank) do nothing;

    v_winners := jsonb_set(
      v_winners,
      array[v_i::text, 'payout_amount'],
      to_jsonb(v_amount)
    );
  end loop;

  update public.trc_raffle_draws
  set status = 'settled',
      seed_reveal = v_seed,
      seed_cipher = null
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'settled',
    'winners', v_winners,
    'seed_reveal', v_seed
  );
end;
$$;

revoke all on function public.trc_raffle_settle_draw(uuid) from public, anon;
grant execute on function public.trc_raffle_settle_draw(uuid) to authenticated, service_role;
