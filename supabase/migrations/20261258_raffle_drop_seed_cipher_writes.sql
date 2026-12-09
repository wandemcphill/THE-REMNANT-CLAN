-- Raffle lifecycle on live is broken: four RPCs write public.trc_raffle_draws.seed_cipher, a column
-- 20261208 dropped (secrets moved to private.trc_raffle_draw_secrets). Live errors with
-- 'column "seed_cipher" of relation "trc_raffle_draws" does not exist', so no draw can get a seed commit
-- or settle, and the daily generator (pg_cron) fails after the gate fix in 20261257.
--
-- This removes the seed_cipher writes from the four live definitions. The secrets table stays the only source
-- of seed material (unchanged reads). publish_seed_commit keeps the 20261257 worker gate. No other statement,
-- grant, RLS policy or ownership changes.

CREATE OR REPLACE FUNCTION public.trc_raffle_cancel_refund_draw(p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_draw public.trc_raffle_draws;
  v_purchase record;
  v_accounts jsonb;
  v_result jsonb;
  v_refunded int := 0;
  v_seed text;
begin
  if private.trc_finance_worker_authorized() is not true then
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
      seed_reveal = coalesce(seed_reveal, v_seed)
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
$function$;

CREATE OR REPLACE FUNCTION public.trc_raffle_freeze_draw(p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_draw public.trc_raffle_draws;
  v_count int := 0;
  v_hash text;
  v_ticket record;
  v_ordinal int := 0;
  v_concat text := '';
begin
  if private.trc_finance_worker_authorized() is not true then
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
$function$;

CREATE OR REPLACE FUNCTION public.trc_raffle_publish_seed_commit(p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_seed text;
  v_commit text;
  v_algo text := 'rejection_sha256_v2';
begin
  if private.trc_finance_worker_authorized() is not true then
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
    perform private.trc_raffle_freeze_fee_internal(p_draw_id);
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

  if exists (select 1 from public.trc_raffle_tickets where draw_id = p_draw_id) then
    raise exception 'cannot create seed after tickets exist';
  end if;

  v_seed := encode(extensions.gen_random_bytes(32), 'hex');
  v_commit := encode(extensions.digest(convert_to(v_seed, 'UTF8'), 'sha256'), 'hex');

  insert into private.trc_raffle_draw_secrets (draw_id, seed_hex, algorithm_version)
  values (p_draw_id, v_seed, v_algo);

  update public.trc_raffle_draws
  set seed_commit = v_commit,
      selection_algorithm_version = v_algo,
      status = case when status = 'scheduled' then 'open' else status end
  where id = p_draw_id;

  perform private.trc_raffle_freeze_fee_internal(p_draw_id);

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'seed_commit', v_commit,
    'algorithm_version', v_algo
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.trc_raffle_settle_draw(p_draw_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

    perform public.trc_coin_ensure_member_classifications((v_winners->v_i->>'user_id')::uuid);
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
        jsonb_build_object('account_code', 'user:' || (v_winners->v_i->>'user_id') || ':trc_coin:withdrawable_prize', 'amount', v_amount)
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
$function$;
