-- Phase 8.1 Gate 2: raffle seed privacy, pre-sale commitment, timing, selection v2
-- Forward-only. Target: jjpuqygbteoqeutgvuab.

create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to postgres, service_role;

-- ---------------------------------------------------------------------------
-- Private seed storage (never grant to anon/authenticated)
-- ---------------------------------------------------------------------------
create table if not exists private.trc_raffle_draw_secrets (
  draw_id uuid primary key references public.trc_raffle_draws(id) on delete restrict,
  seed_hex text not null,
  algorithm_version text not null,
  created_at timestamptz not null default now(),
  revealed_at timestamptz
);

revoke all on table private.trc_raffle_draw_secrets from public, anon, authenticated;
grant all on table private.trc_raffle_draw_secrets to postgres, service_role;

-- Migrate any existing plaintext seed_cipher rows (legacy / none expected)
insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
select id, seed_cipher, coalesce(selection_algorithm_version, 'rejection_sha256_v1')
from public.trc_raffle_draws
where seed_cipher is not null
  and not exists (
    select 1 from private.trc_raffle_draw_secrets s where s.draw_id = trc_raffle_draws.id
  );

-- Clear public plaintext; keep column for compatibility but force null going forward
update public.trc_raffle_draws set seed_cipher = null where seed_cipher is not null;

-- Effective privilege: revoke table select then re-grant excluding seed_cipher is hard;
-- instead drop column access by replacing grants and using a safe view for clients.
revoke select on table public.trc_raffle_draws from authenticated;
grant select (
  id, weekday, ticket_price, winner_count, draw_time_local, timezone, distribution,
  status, config_frozen, sales_close_at, draw_at, seed_commit, seed_reveal,
  gross_pool, fee_amount, prize_pool, created_at, snapshot_hash,
  selection_algorithm_version, ranked_splits
) on table public.trc_raffle_draws to authenticated;

-- ---------------------------------------------------------------------------
-- Selection algorithm v2: uint64 space 2^64, domain-separated counters
-- ---------------------------------------------------------------------------
create or replace function private.trc_raffle_sample_index_v2(
  p_seed text,
  p_draw_id uuid,
  p_global_counter integer,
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
  v_max numeric := power(2::numeric, 64); -- range [0, 2^64)
  v_material text;
begin
  if p_n is null or p_n < 1 then
    raise exception 'pool size must be >= 1';
  end if;
  -- floor(2^64 / n) * n
  v_limit := (floor(v_max / p_n) * p_n);
  v_material := p_seed
    || '|draw:' || p_draw_id::text
    || '|ctr:' || p_global_counter::text;
  v_digest := extensions.digest(convert_to(v_material, 'UTF8'), 'sha256');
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
  if v_val >= v_limit then
    return null; -- caller advances counter and retries
  end if;
  return (v_val % p_n)::integer;
end;
$$;

create or replace function private.trc_raffle_require_schedule(p_draw public.trc_raffle_draws)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_draw.draw_at is null or p_draw.sales_close_at is null then
    raise exception 'draw schedule incomplete (draw_at and sales_close_at required)';
  end if;
  if p_draw.sales_close_at <> (p_draw.draw_at - interval '1 hour') then
    raise exception 'sales_close_at must be exactly 1 hour before draw_at';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Publish seed commit BEFORE sales (immutable once set)
-- ---------------------------------------------------------------------------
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
  v_algo text := 'rejection_sha256_v2';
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

  -- Do not allow commit regeneration after tickets exist
  if exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'cannot create seed after tickets exist';
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
  values (p_draw_id, v_seed, v_algo);

  update public.trc_raffle_draws
  set seed_commit = v_commit,
      seed_cipher = null,
      selection_algorithm_version = v_algo
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'seed_commit', v_commit,
    'algorithm_version', v_algo
  );
end;
$$;

revoke all on function public.trc_raffle_publish_seed_commit(uuid) from public, anon;
grant execute on function public.trc_raffle_publish_seed_commit(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Buy tickets: require schedule + pre-sale commit; reject null cutoffs
-- ---------------------------------------------------------------------------
create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
  v_existing int;
  v_accounts jsonb;
  v_total numeric(24, 4);
  v_fee numeric(24, 4);
  v_prize numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
begin
  if auth.uid() is null then
    raise exception 'sign in required';
  end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then
    raise exception 'idempotency_key required';
  end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase
  from public.trc_raffle_purchases
  where idempotency_key = v_key;

  if found then
    if v_purchase.user_id is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true,
      'replayed', true,
      'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count,
      'debited', v_purchase.total_amount
    );
  end if;

  select * into v_draw
  from public.trc_raffle_draws
  where id = p_draw_id
  for update;

  if not found then
    raise exception 'draw not found';
  end if;

  perform private.trc_raffle_require_schedule(v_draw);

  if v_draw.seed_commit is null then
    raise exception 'seed commitment required before ticket sales';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  select count(*)::int into v_existing
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();

  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws
    set config_frozen = true,
        status = 'open'
    where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  v_total := p_ticket_count * v_draw.ticket_price;
  v_fee := round(v_total * 0.10, 4);
  v_prize := v_total - v_fee;
  v_accounts := public.trc_coin_ensure_user_accounts(auth.uid(), false);

  perform set_config('trc.finance_rpc', '1', true);

  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', 'raffle_entry',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', v_accounts->>'wallet_code', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', v_total)
    )
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee),
      jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize)
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = auth.uid();

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, auth.uid(), v_next + i, (v_entry->>'transaction_id')::uuid, now(), true
    )
    returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id
  ) values (
    p_draw_id, auth.uid(), v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee, v_prize,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid
  )
  returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = gross_pool + v_total,
      fee_amount = fee_amount + v_fee,
      prize_pool = prize_pool + v_prize
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text)
  from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Freeze: require draw_at reached (not merely sales closed)
-- ---------------------------------------------------------------------------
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

  perform private.trc_raffle_require_schedule(v_draw);

  if now() < v_draw.sales_close_at then
    raise exception 'sales not yet closed';
  end if;
  if now() < v_draw.draw_at then
    raise exception 'draw_at not reached';
  end if;

  if v_draw.seed_commit is null then
    raise exception 'seed commitment missing — cannot freeze';
  end if;

  if not exists (
    select 1 from private.trc_raffle_draw_secrets where draw_id = p_draw_id
  ) then
    raise exception 'private seed missing — cannot freeze';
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
      selection_algorithm_version = coalesce(selection_algorithm_version, 'rejection_sha256_v2'),
      ranked_splits = case
        when distribution = 'ranked' and ranked_splits is null
          then private.trc_raffle_default_ranked_splits(winner_count)
        else ranked_splits
      end,
      seed_cipher = null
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

-- ---------------------------------------------------------------------------
-- Cancel/refund: reveal seed only after terminal state; read from private
-- ---------------------------------------------------------------------------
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
  v_seed text;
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
    select * from public.trc_raffle_purchases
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

  select seed_hex into v_seed
  from private.trc_raffle_draw_secrets
  where draw_id = p_draw_id;

  update public.trc_raffle_draws
  set status = 'cancelled_refunded',
      seed_reveal = coalesce(seed_reveal, v_seed),
      seed_cipher = null
  where id = p_draw_id;

  update private.trc_raffle_draw_secrets
  set revealed_at = coalesce(revealed_at, now())
  where draw_id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'cancelled_refunded',
    'purchases_refunded', v_refunded,
    'seed_reveal', v_seed
  );
end;
$$;

revoke all on function public.trc_raffle_cancel_refund_draw(uuid) from public, anon;
grant execute on function public.trc_raffle_cancel_refund_draw(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Settle with v2 selection + private seed
-- ---------------------------------------------------------------------------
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
  v_global_ctr int := 0;
  v_attempts int;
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
      ), '[]'::jsonb),
      'seed_reveal', v_draw.seed_reveal
    );
  end if;

  if v_draw.status = 'cancelled_refunded' then
    raise exception 'draw already cancelled';
  end if;

  perform private.trc_raffle_require_schedule(v_draw);
  if now() < v_draw.draw_at then
    raise exception 'draw_at not reached';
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

  select seed_hex into v_seed
  from private.trc_raffle_draw_secrets
  where draw_id = p_draw_id;
  if v_seed is null then
    raise exception 'private seed missing';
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
    v_attempts := 0;
    loop
      v_idx := private.trc_raffle_sample_index_v2(v_seed, p_draw_id, v_global_ctr, v_n);
      v_global_ctr := v_global_ctr + 1;
      v_attempts := v_attempts + 1;
      exit when v_idx is not null;
      if v_attempts > 128 then
        raise exception 'rejection sampling failed to converge';
      end if;
    end loop;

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
      seed_cipher = null,
      selection_algorithm_version = coalesce(selection_algorithm_version, 'rejection_sha256_v2')
  where id = p_draw_id;

  update private.trc_raffle_draw_secrets
  set revealed_at = now()
  where draw_id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'status', 'settled',
    'winners', v_winners,
    'seed_reveal', v_seed,
    'snapshot_hash', v_draw.snapshot_hash,
    'seed_commit', v_draw.seed_commit,
    'algorithm_version', coalesce(v_draw.selection_algorithm_version, 'rejection_sha256_v2')
  );
end;
$$;

revoke all on function public.trc_raffle_settle_draw(uuid) from public, anon;
grant execute on function public.trc_raffle_settle_draw(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Harden weekly instance generator: schedule + pre-sale seed commit
-- ---------------------------------------------------------------------------
create or replace function public.trc_raffle_generate_weekly_instances(
  p_from_date date default null,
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
  if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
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
      status, sales_close_at, draw_at, ranked_splits, selection_algorithm_version
    ) values (
      v_wd, v_tpl.ticket_price, v_tpl.winner_count, v_tpl.draw_time_local,
      coalesce(v_tpl.timezone, 'Africa/Lagos'),
      v_tpl.distribution, 'scheduled', v_close_at, v_draw_at, v_tpl.ranked_splits,
      'rejection_sha256_v2'
    )
    returning id into v_draw_id;

    insert into public.trc_raffle_draw_instances (template_weekday, draw_id, local_draw_date)
    values (v_wd, v_draw_id, v_day);

    -- Pre-sale seed commitment (immutable)
    perform public.trc_raffle_publish_seed_commit(v_draw_id);

    v_created := v_created + 1;
  end loop;

  return jsonb_build_object('created', v_created, 'skipped', v_skipped, 'from', v_from, 'days', v_days);
end;
$$;

revoke all on function public.trc_raffle_generate_weekly_instances(date, integer) from public, anon;
grant execute on function public.trc_raffle_generate_weekly_instances(date, integer)
  to authenticated, service_role;

-- Retire legacy unschedulable permanent draws (no tickets, no money at risk)
update public.trc_raffle_draws d
set status = 'cancelled_refunded',
    seed_cipher = null
where (d.sales_close_at is null or d.draw_at is null)
  and d.status in ('scheduled', 'open')
  and not exists (select 1 from public.trc_raffle_tickets t where t.draw_id = d.id)
  and not exists (select 1 from public.trc_raffle_purchases p where p.draw_id = d.id);
