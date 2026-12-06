-- ============================================================================
-- P0 continued: ticket buy + sponsorship use combined cumulative fee
-- ============================================================================

create or replace function public.trc_raffle_publish_seed_commit(p_draw_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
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
    perform public.trc_raffle_freeze_fee(p_draw_id);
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
      seed_cipher = null,
      selection_algorithm_version = v_algo,
      status = case when status = 'scheduled' then 'open' else status end
  where id = p_draw_id;

  -- Fee freezes at publish / sales open; allocates any draft sponsorship gross
  perform public.trc_raffle_freeze_fee(p_draw_id);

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

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text,
  p_promotional_amount numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draw public.trc_raffle_draws%rowtype;
  v_existing int;
  v_total numeric(24, 4);
  v_promo numeric(24, 4) := round(coalesce(p_promotional_amount, 0), 4);
  v_ordinary numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases%rowtype;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
  v_ord_bal numeric(24,4);
  v_promo_bal numeric(24,4);
  v_postings jsonb := '[]'::jsonb;
  v_new_gross numeric(24,4);
  v_target_fee numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_promo < 0 then raise exception 'promotional amount cannot be negative'; end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase from public.trc_raffle_purchases where idempotency_key = v_key;
  if found then
    if v_purchase.user_id is distinct from auth.uid() then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true, 'replayed', true, 'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count, 'debited', v_purchase.total_amount,
      'ordinary_amount', v_purchase.ordinary_amount,
      'promotional_amount', v_purchase.promotional_amount
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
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
    update public.trc_raffle_draws set config_frozen = true, status = 'open' where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  -- Freeze fee at sales open (allocates any prior draft sponsorship)
  perform public.trc_raffle_freeze_fee(p_draw_id);
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id;

  v_total := p_ticket_count * v_draw.ticket_price;
  if v_promo > v_total then raise exception 'promotional amount exceeds ticket total'; end if;
  v_ordinary := v_total - v_promo;

  perform public.trc_coin_ensure_user_accounts(auth.uid(), false);
  perform public.trc_coin_ensure_member_classifications(auth.uid());

  select coalesce(p.balance, 0) into v_ord_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin'
  for update of a;

  select coalesce(p.balance, 0) into v_promo_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || auth.uid()::text || ':trc_coin:promotional'
  for update of a;

  if v_ordinary > 0 and v_ord_bal < v_ordinary then
    raise exception 'insufficient Ordinary TRC for raffle entry';
  end if;
  if v_promo > 0 and v_promo_bal < v_promo then
    raise exception 'insufficient Promotional TRC for raffle entry';
  end if;

  if v_ordinary > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || auth.uid()::text || ':trc_coin',
      'amount', -v_ordinary, 'reason', 'raffle_entry_ordinary'
    ));
  end if;
  if v_promo > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || auth.uid()::text || ':trc_coin:promotional',
      'amount', -v_promo, 'reason', 'raffle_entry_promotional'
    ));
  end if;
  v_postings := v_postings || jsonb_build_array(jsonb_build_object(
    'account_code', 'platform:trc_coin:raffle_pool',
    'amount', v_total, 'reason', 'raffle_entry_credit'
  ));

  perform set_config('trc.finance_rpc', '1', true);
  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', case
      when v_promo > 0 and v_ordinary > 0 then 'raffle_entry_mixed'
      when v_promo > 0 then 'raffle_entry_promotional'
      else 'raffle_entry_ordinary'
    end,
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'metadata', jsonb_build_object(
      'ordinary_amount', v_ordinary,
      'promotional_amount', v_promo,
      'draw_id', p_draw_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  -- Cumulative fee on combined gross (tickets + prior sponsorship)
  v_new_gross := coalesce(v_draw.gross_pool, 0) + v_total;
  v_target_fee := private.trc_raffle_fee_on_gross(v_new_gross, v_draw.platform_fee_bps);
  v_fee_delta := v_target_fee - coalesce(v_draw.fee_amount, 0);
  v_prize_delta := v_total - v_fee_delta;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', auth.uid(),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta),
      jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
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
    ) returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id,
    ordinary_amount, promotional_amount
  ) values (
    p_draw_id, auth.uid(), v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee_delta, v_prize_delta,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid,
    v_ordinary, v_promo
  ) returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = v_new_gross,
      fee_amount = v_target_fee,
      prize_pool = v_new_gross - v_target_fee,
      ledger_allocated_gross = coalesce(ledger_allocated_gross, 0) + v_total
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ordinary_amount', v_ordinary,
    'promotional_amount', v_promo,
    'fee_delta', v_fee_delta,
    'prize_delta', v_prize_delta,
    'gross_pool', v_new_gross,
    'fee_amount', v_target_fee,
    'prize_pool', v_new_gross - v_target_fee,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric)
  from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric)
  to authenticated, service_role;

-- Sponsorship: draft does not freeze; frozen draws use cumulative fee
create or replace function public.trc_raffle_sponsor_contribute(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_draw_id uuid := (p_payload->>'raffle_draw_id')::uuid;
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_sponsor_id uuid := nullif(p_payload->>'sponsor_id', '')::uuid;
  v_sponsor_profile uuid := nullif(p_payload->>'sponsor_profile_id', '')::uuid;
  v_funded_by_requested uuid := nullif(p_payload->>'funded_by_user_id', '')::uuid;
  v_funded_by uuid;
  v_role text;
  v_is_destiny boolean := false;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
  v_existing public.trc_raffle_sponsorships%rowtype;
  v_pools jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
  if found then
    return jsonb_build_object(
      'sponsorship_id', v_existing.id,
      'reference', v_existing.reference,
      'amount', v_existing.amount,
      'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  if v_draw.status in ('settled', 'cancelled_refunded', 'drawn', 'closed') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;
  if v_draw.sales_close_at is not null and now() >= v_draw.sales_close_at then
    raise exception 'sponsorship window closed';
  end if;
  if v_draw.status not in ('draft', 'scheduled', 'open') then
    raise exception 'sponsorship not allowed for draw status %', v_draw.status;
  end if;

  select role, coalesce(is_destiny_helper, false)
    into v_role, v_is_destiny
  from public.profiles where id = v_uid;

  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  v_funded_by := v_uid;

  if v_role = 'gifter'
     and (v_sponsor_profile = v_uid or (v_sponsor_profile is null and v_sponsor_id is null)) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_is_destiny
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
    v_sponsor_profile := coalesce(v_sponsor_profile, v_uid);
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter') or v_is_destiny then
    v_perm := 'post_for_sponsor';
    if v_role = 'mumcy_imisi' and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;
    if not (
      v_role = 'mumcy_imisi'
      or exists (
        select 1 from public.trc_raffle_sponsor_permissions p
        where p.actor_user_id = v_uid
          and p.permission = 'post_for_sponsor'
          and p.revoked_at is null
          and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
      )
    ) then
      if v_role is distinct from 'mumcy_imisi' then
        raise exception 'intermediary sponsorship permission not granted';
      end if;
    end if;
    if v_sponsor_profile is not null then
      v_funded_by := v_sponsor_profile;
    elsif v_sponsor_id is not null then
      -- TODO(20261216): debit company treasury account, not owner personal wallet
      select user_id into v_funded_by
      from public.trc_sponsor_operators
      where sponsor_id = v_sponsor_id and role = 'owner'
      order by created_at asc limit 1;
      if v_funded_by is null then
        raise exception 'sponsor company has no funding operator';
      end if;
    end if;
    if v_funded_by_requested is not null and v_funded_by_requested is distinct from v_funded_by then
      raise exception 'funded_by_user_id does not match authorised sponsor funding wallet';
    end if;
  else
    raise exception 'not authorised to sponsor';
  end if;

  if v_perm = 'sponsor_own' and v_funded_by_requested is not null and v_funded_by_requested is distinct from v_uid then
    raise exception 'cannot debit another wallet without intermediary authorisation';
  end if;

  -- Personal sponsor must not attach an unrelated company id
  if v_perm = 'sponsor_own' and v_sponsor_id is not null then
    if not exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = v_sponsor_id and o.user_id = v_uid
    ) then
      raise exception 'company sponsor id not authorised for this personal contribution';
    end if;
  end if;

  perform public.trc_coin_ensure_member_classifications(v_funded_by);
  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_funded_by::text || ':trc_coin'
  for update of a;
  if v_bal < v_amount then
    raise exception 'insufficient Ordinary TRC for sponsorship';
  end if;

  v_ref := 'raffle-sponsor:' || v_draw_id::text || ':' || v_idem;
  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'raffle_sponsor:' || v_idem,
    'actor_user_id', v_funded_by,
    'reason', 'raffle_sponsorship',
    'metadata', jsonb_build_object(
      'submitted_by_user_id', v_uid,
      'permission_used', v_perm,
      'sponsor_id', v_sponsor_id,
      'sponsor_profile_id', v_sponsor_profile,
      'raffle_draw_id', v_draw_id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_funded_by::text || ':trc_coin',
        'amount', -v_amount, 'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount, 'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
        'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
        'idempotent', true
      );
    end if;
  end if;

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_raffle_sponsorships (
    raffle_draw_id, sponsor_id, sponsor_profile_id, funded_by_user_id,
    submitted_by_user_id, permission_used, amount, public_anonymous,
    reference, idempotency_key, ledger_transaction_id
  ) values (
    v_draw_id, v_sponsor_id, v_sponsor_profile, v_funded_by,
    v_uid, v_perm, v_amount, coalesce((p_payload->>'public_anonymous')::boolean, false),
    v_ref, v_idem, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_id;

  if v_id is null then
    select * into v_existing from public.trc_raffle_sponsorships where idempotency_key = v_idem;
    return jsonb_build_object(
      'sponsorship_id', v_existing.id, 'reference', v_existing.reference,
      'amount', v_existing.amount, 'permission_used', v_existing.permission_used,
      'idempotent', true
    );
  end if;

  if v_draw.status = 'draft' and v_draw.fee_frozen_at is null then
    -- Draft: do not freeze fee; hold in raffle_pool; provisional display pools only
    update public.trc_raffle_draws
    set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
        gross_pool = coalesce(gross_pool, 0) + v_amount
    where id = v_draw_id;
    perform private.trc_raffle_refresh_provisional_pools(v_draw_id);
  else
    -- Sales open / fee frozen path: freeze if needed then allocate cumulative fee delta
    if v_draw.fee_frozen_at is null then
      perform public.trc_raffle_freeze_fee(v_draw_id);
      -- freeze may have allocated prior gross; add this amount via post_frozen
      update public.trc_raffle_draws
      set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount
      where id = v_draw_id;
      -- gross not yet including this amount if freeze ran on prior gross only
      v_pools := private.trc_raffle_post_frozen_contribution(
        v_draw_id, v_amount, 'raffle_sponsor:' || v_idem, 'raffle_sponsorship_allocation'
      );
    else
      update public.trc_raffle_draws
      set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount
      where id = v_draw_id;
      v_pools := private.trc_raffle_post_frozen_contribution(
        v_draw_id, v_amount, 'raffle_sponsor:' || v_idem, 'raffle_sponsorship_allocation'
      );
    end if;
  end if;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm,
    'idempotent', false,
    'pools', v_pools
  );
end;
$$;

revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated;

update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
