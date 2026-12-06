-- ============================================================================
-- Forward repair: a rewarded receipt must resolve to its canonical ledger row.
-- Missing pointers are healed only from the stable campaign reward reference.
-- Missing/mismatched transactions fail closed; no balances are edited here.
-- ============================================================================

create or replace function public.trc_campaign_grant_reward(p_campaign_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.trc_promotional_campaigns%rowtype;
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
  v_sub public.trc_campaign_submissions%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_txn_status text;
  v_ref text;
  v_alloc numeric(24,4);
begin
  if not (
    private.is_staff()
    or private.is_platform_owner()
    or auth.role() = 'service_role'
  ) then
    raise exception 'not authorised';
  end if;

  select * into v_camp
  from public.trc_promotional_campaigns
  where id = p_campaign_id
  for update;

  if not found then raise exception 'campaign not found'; end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = p_campaign_id
    and user_id = p_user_id
  for update;

  if not found then raise exception 'action receipt required before reward'; end if;

  -- Resolve the canonical ledger reference before accepting any rewarded receipt.
  -- A rewarded flag alone is not proof that value was actually posted.
  v_ref := 'campaign-reward:' || p_campaign_id::text || ':' || p_user_id::text;

  if v_receipt.rewarded then
    if v_receipt.reward_amount is null or v_receipt.reward_amount <= 0 then
      raise exception 'rewarded receipt has no valid reward amount; manual reconciliation required';
    end if;

    if v_receipt.ledger_transaction_id is null then
      select id, status into v_txn_id, v_txn_status
      from public.trc_coin_transactions
      where reference = v_ref
      limit 1;

      if v_txn_id is null or v_txn_status is distinct from 'committed' then
        raise exception 'receipt marked rewarded but canonical ledger transaction is missing or not committed; manual reconciliation required';
      end if;

      update public.trc_promotional_campaign_receipts
      set ledger_transaction_id = v_txn_id
      where id = v_receipt.id
      returning * into v_receipt;
    else
      select id, status into v_txn_id, v_txn_status
      from public.trc_coin_transactions
      where id = v_receipt.ledger_transaction_id
        and reference = v_ref
      limit 1;

      if v_txn_id is null or v_txn_status is distinct from 'committed' then
        raise exception 'rewarded receipt ledger pointer does not match a committed canonical campaign reward; manual reconciliation required';
      end if;
    end if;

    -- Keep the associated submission state aligned when repairing a legacy
    -- rewarded receipt's missing ledger pointer.
    update public.trc_campaign_submissions
    set reward_granted = true,
        updated_at = now()
    where campaign_id = p_campaign_id
      and user_id = p_user_id
      and reward_granted is distinct from true;

    return jsonb_build_object(
      'idempotent', true,
      'receipt_id', v_receipt.id,
      'rewarded', true,
      'amount', v_receipt.reward_amount,
      'transaction_id', v_txn_id
    );
  end if;

  -- A ledger transaction may exist after a legacy partial repair. Recover its
  -- receipt pointer without spending again or consuming another campaign slot.
  select id, status into v_txn_id, v_txn_status
  from public.trc_coin_transactions
  where reference = v_ref
  limit 1;

  if v_txn_id is not null and v_txn_status is distinct from 'committed' then
    raise exception 'canonical campaign ledger transaction is not committed; manual reconciliation required';
  end if;

  if v_txn_id is not null then
    update public.trc_promotional_campaign_receipts
    set rewarded = true,
        reward_amount = coalesce(reward_amount, v_camp.reward_amount),
        ledger_transaction_id = v_txn_id
    where id = v_receipt.id
    returning * into v_receipt;

    update public.trc_campaign_submissions
    set reward_granted = true,
        updated_at = now()
    where campaign_id = p_campaign_id
      and user_id = p_user_id
      and reward_granted is distinct from true;

    return jsonb_build_object(
      'idempotent', true,
      'replayed', true,
      'receipt_id', v_receipt.id,
      'rewarded', true,
      'amount', v_receipt.reward_amount,
      'transaction_id', v_txn_id
    );
  end if;

  if v_camp.status is distinct from 'active' then
    raise exception 'campaign not active';
  end if;
  if v_camp.starts_at is not null and v_camp.starts_at > now() then
    raise exception 'campaign has not started';
  end if;
  if v_camp.ends_at is not null and v_camp.ends_at <= now() then
    raise exception 'campaign has ended';
  end if;

  if coalesce(v_camp.verification_method, 'manual_evidence') = 'click_receipt_only' then
    raise exception 'click_receipt_only campaigns cannot grant new rewards; convert to manual_evidence';
  end if;

  if v_camp.recipients_funded >= v_camp.max_recipients then
    raise exception 'campaign recipient cap reached';
  end if;
  if v_camp.budget_reserved + v_camp.reward_amount > v_camp.budget_total then
    raise exception 'campaign budget exhausted';
  end if;

  select * into v_sub
  from public.trc_campaign_submissions
  where campaign_id = p_campaign_id
    and user_id = p_user_id
  for update;

  if not found or v_sub.status is distinct from 'approved' then
    raise exception 'approved evidence submission required before reward';
  end if;

  perform public.trc_coin_ensure_member_classifications(p_user_id);

  select coalesce(p.balance, 0) into v_alloc
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:promotional_allocation'
  for update of a;

  if v_alloc is null or v_alloc < v_camp.reward_amount then
    raise exception 'promotional allocation exhausted';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', p_user_id,
    'reason', 'campaign_promotional_reward',
    'metadata', jsonb_build_object(
      'campaign_id', p_campaign_id,
      'verification_method', v_camp.verification_method,
      'submission_id', v_sub.id
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:promotional_allocation',
        'amount', -v_camp.reward_amount,
        'reason', 'campaign_promotional_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || p_user_id::text || ':trc_coin:promotional',
        'amount', v_camp.reward_amount,
        'reason', 'campaign_promotional_reward'
      )
    )
  ));

  select id, status into v_txn_id, v_txn_status
  from public.trc_coin_transactions
  where reference = v_ref
  limit 1;

  if v_txn_id is null or v_txn_status is distinct from 'committed' then
    raise exception 'campaign reward ledger transaction was not committed';
  end if;

  update public.trc_promotional_campaign_receipts
  set rewarded = true,
      reward_amount = v_camp.reward_amount,
      ledger_transaction_id = v_txn_id
  where id = v_receipt.id;

  update public.trc_promotional_campaigns
  set recipients_funded = recipients_funded + 1,
      budget_reserved = budget_reserved + reward_amount
  where id = p_campaign_id
    and recipients_funded < max_recipients
    and budget_reserved + reward_amount <= budget_total;

  if not found then
    raise exception 'campaign cap or budget raced to exhaustion';
  end if;

  update public.trc_campaign_submissions
  set reward_granted = true,
      updated_at = now()
  where id = v_sub.id;

  perform public.trc_notify(
    p_user_id, null, 'campaign_reward',
    'Promotional reward received',
    'You received Promotional TRC from a campaign',
    'trc_promotional_campaigns', p_campaign_id,
    jsonb_build_object('amount', v_camp.reward_amount),
    'campaign_reward:' || p_campaign_id::text || ':' || p_user_id::text
  );

  return jsonb_build_object(
    'rewarded', true,
    'amount', v_camp.reward_amount,
    'classification', 'promotional',
    'transaction', v_txn,
    'transaction_id', v_txn_id
  );
end;
$$;

revoke all on function public.trc_campaign_grant_reward(uuid, uuid) from public, anon;
grant execute on function public.trc_campaign_grant_reward(uuid, uuid) to authenticated, service_role;
