-- ============================================================================
-- Forward repair: a rewarded receipt must resolve to its canonical ledger row.
-- A committed reference is not proof of payment. The persisted transaction,
-- its actor, metadata and two ledger entries must match the campaign reward.
-- Missing or malformed rows fail closed. This function does not edit balances.
-- ============================================================================

create or replace function private.trc_campaign_reward_ledger_matches(
  p_transaction_id uuid,
  p_campaign_id uuid,
  p_user_id uuid,
  p_expected_amount numeric,
  p_context text
)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ref text := 'campaign-reward:' || p_campaign_id::text || ':' || p_user_id::text;
  v_txn public.trc_coin_transactions%rowtype;
  v_expected numeric(24,4) := p_expected_amount;
  v_entry_count integer;
  v_debit_count integer;
  v_credit_count integer;
  v_entry_sum numeric(24,4);
  v_sub_id uuid;
  v_meta_submission text;
begin
  if v_expected is null or v_expected <= 0 then
    raise exception 'rewarded receipt has no valid reward amount; manual reconciliation required';
  end if;

  if p_transaction_id is null then
    select * into v_txn
    from public.trc_coin_transactions
    where reference = v_ref;
  else
    select * into v_txn
    from public.trc_coin_transactions
    where id = p_transaction_id;
  end if;

  if not found or v_txn.reference is distinct from v_ref then
    if p_context = 'rewarded_lookup' then
      raise exception 'receipt marked rewarded but canonical ledger transaction is missing or not committed; manual reconciliation required';
    elsif p_context = 'posted' then
      raise exception 'campaign reward ledger transaction was not committed';
    else
      raise exception 'rewarded receipt ledger pointer does not match a committed canonical campaign reward; manual reconciliation required';
    end if;
  end if;

  if v_txn.status is distinct from 'committed' then
    if p_context = 'rewarded_lookup' then
      raise exception 'receipt marked rewarded but canonical ledger transaction is missing or not committed; manual reconciliation required';
    elsif p_context = 'existing' then
      raise exception 'canonical campaign ledger transaction is not committed; manual reconciliation required';
    elsif p_context = 'posted' then
      raise exception 'campaign reward ledger transaction was not committed';
    else
      raise exception 'rewarded receipt ledger pointer does not match a committed canonical campaign reward; manual reconciliation required';
    end if;
  end if;

  v_meta_submission := nullif(v_txn.metadata->>'submission_id', '');

  if v_meta_submission is null then
    if v_txn.metadata ? 'verification_method' then
      -- 20261220 still permitted click-receipt-only rewards and wrote this
      -- marker with a null submission_id. Preserve only those committed before
      -- the 20261229 guard cutover, with the campaign and receipt already in
      -- existence at the time of posting.
      if v_txn.metadata->>'verification_method' is distinct from 'click_receipt_only'
         or v_txn.created_at >= timestamptz '2026-12-29 00:00:00+00'
         or not exists (
           select 1
           from public.trc_promotional_campaign_receipts r
           join public.trc_promotional_campaigns c on c.id = r.campaign_id
           where r.campaign_id = p_campaign_id
             and r.user_id = p_user_id
             and r.created_at <= v_txn.created_at
             and c.created_at <= v_txn.created_at
         )
      then
        raise exception 'canonical campaign ledger transaction is missing required legacy submission evidence; manual reconciliation required';
      end if;
    else
      -- The original 20261209 grant RPC wrote only campaign_id. Preserve that
      -- exact pre-evidence-review format only when the transaction, campaign
      -- and receipt all predate the 20261220 submission cutover.
      if v_txn.created_at >= timestamptz '2026-12-20 00:00:00+00'
         or not exists (
           select 1
           from public.trc_promotional_campaign_receipts r
           join public.trc_promotional_campaigns c on c.id = r.campaign_id
           where r.campaign_id = p_campaign_id
             and r.user_id = p_user_id
             and r.created_at < timestamptz '2026-12-20 00:00:00+00'
             and c.created_at < timestamptz '2026-12-20 00:00:00+00'
         )
      then
        raise exception 'canonical campaign ledger transaction is missing required legacy submission evidence; manual reconciliation required';
      end if;
    end if;
  else
    select id into v_sub_id
    from public.trc_campaign_submissions
    where campaign_id = p_campaign_id
      and user_id = p_user_id;
    if v_sub_id is null
       or v_meta_submission is distinct from v_sub_id::text
       or v_txn.metadata->>'verification_method' is distinct from 'manual_evidence'
    then
      raise exception 'canonical campaign ledger transaction does not match the reward posting; manual reconciliation required';
    end if;
  end if;

  if v_txn.idempotency_key is distinct from v_ref
     or v_txn.reason is distinct from 'campaign_promotional_reward'
     or v_txn.actor_user_id is distinct from p_user_id
     or v_txn.counterparty_user_id is not null
     or v_txn.source_tag is not null
     or v_txn.external_reference is not null
     or v_txn.committed_at is null
     or v_txn.committed_at < v_txn.created_at
     or (v_txn.metadata->>'campaign_id') is distinct from p_campaign_id::text
  then
    raise exception 'canonical campaign ledger transaction does not match the reward posting; manual reconciliation required';
  end if;

  select
    count(*)::integer,
    count(*) filter (
      where a.code = 'platform:trc_coin:promotional_allocation'
        and e.asset_unit = 'trc_coin'
        and e.reason = 'campaign_promotional_debit'
        and e.amount = -v_expected
    )::integer,
    count(*) filter (
      where a.code = ('user:' || p_user_id::text || ':trc_coin:promotional')
        and e.asset_unit = 'trc_coin'
        and e.reason = 'campaign_promotional_reward'
        and e.amount = v_expected
    )::integer,
    coalesce(sum(e.amount), 0)::numeric(24,4)
  into v_entry_count, v_debit_count, v_credit_count, v_entry_sum
  from public.trc_coin_entries e
  join public.trc_coin_accounts a on a.id = e.account_id
  where e.transaction_id = v_txn.id;

  if v_entry_count is distinct from 2
     or v_debit_count is distinct from 1
     or v_credit_count is distinct from 1
     or v_entry_sum is distinct from 0
  then
    raise exception 'canonical campaign ledger transaction does not match the reward posting; manual reconciliation required';
  end if;

  return v_txn.id;
end;
$$;

revoke all on function private.trc_campaign_reward_ledger_matches(uuid, uuid, uuid, numeric, text)
  from public, anon, authenticated;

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
  v_ref text;
  v_alloc numeric(24,4);
  v_expected numeric(24,4);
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

    v_txn_id := private.trc_campaign_reward_ledger_matches(
      v_receipt.ledger_transaction_id,
      p_campaign_id,
      p_user_id,
      v_receipt.reward_amount,
      case
        when v_receipt.ledger_transaction_id is null then 'rewarded_lookup'
        else 'rewarded_pointer'
      end
    );

    if v_receipt.ledger_transaction_id is distinct from v_txn_id then
      update public.trc_promotional_campaign_receipts
      set ledger_transaction_id = v_txn_id
      where id = v_receipt.id
      returning * into v_receipt;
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
  select id into v_txn_id
  from public.trc_coin_transactions
  where reference = v_ref
  limit 1;

  if v_txn_id is not null then
    v_expected := coalesce(v_receipt.reward_amount, v_camp.reward_amount);
    v_txn_id := private.trc_campaign_reward_ledger_matches(
      v_txn_id,
      p_campaign_id,
      p_user_id,
      v_expected,
      'existing'
    );

    update public.trc_promotional_campaign_receipts
    set rewarded = true,
        reward_amount = v_expected,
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

  v_txn_id := private.trc_campaign_reward_ledger_matches(
    null,
    p_campaign_id,
    p_user_id,
    v_camp.reward_amount,
    'posted'
  );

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
