-- ============================================================================
-- PR #17 forward repair:
-- 1) platform owner may grant (matches review authorization)
-- 2) review requires a locked receipt before submission lock
-- 3) reward_granted without receipt.rewarded re-enters grant
-- 4) evidence submit locks campaign before receipt/submission
-- Forward-only. No historical reward or schedule rewrites.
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

  -- Preserve idempotent success before expiry, status, cap, or budget gates.
  if v_receipt.rewarded then
    return jsonb_build_object(
      'idempotent', true,
      'receipt_id', v_receipt.id,
      'rewarded', true,
      'amount', v_receipt.reward_amount,
      'transaction_id', v_receipt.ledger_transaction_id
    );
  end if;

  -- Ledger already committed for this reward key: heal receipt/submission
  -- without consuming another cap/budget slot.
  v_ref := 'campaign-reward:' || p_campaign_id::text || ':' || p_user_id::text;
  select id into v_txn_id
  from public.trc_coin_transactions
  where reference = v_ref
  limit 1;

  if v_txn_id is not null then
    update public.trc_promotional_campaign_receipts
    set rewarded = true,
        reward_amount = coalesce(reward_amount, v_camp.reward_amount),
        ledger_transaction_id = coalesce(ledger_transaction_id, v_txn_id)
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

  select id into v_txn_id
  from public.trc_coin_transactions
  where reference = v_ref
  limit 1;

  if v_txn_id is null then
    raise exception 'campaign reward ledger transaction was not created';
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

revoke all on function public.trc_campaign_grant_reward(uuid, uuid)
  from public, anon;
grant execute on function public.trc_campaign_grant_reward(uuid, uuid)
  to authenticated, service_role;

create or replace function public.trc_campaign_review_submission(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sub_id uuid := nullif(p_payload->>'submission_id', '')::uuid;
  v_decision text := lower(trim(coalesce(p_payload->>'decision', '')));
  v_notes text := nullif(trim(coalesce(p_payload->>'review_notes', '')), '');
  v_campaign_id uuid;
  v_user_id uuid;
  v_camp public.trc_promotional_campaigns%rowtype;
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
  v_sub public.trc_campaign_submissions%rowtype;
  v_grant jsonb;
  v_prev text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_sub_id is null then raise exception 'submission_id required'; end if;
  if v_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject';
  end if;
  if v_decision = 'reject' and v_notes is null then
    raise exception 'reject reason required';
  end if;

  select s.campaign_id, s.user_id
    into v_campaign_id, v_user_id
  from public.trc_campaign_submissions s
  where s.id = v_sub_id;

  if not found then raise exception 'submission not found'; end if;

  select * into v_camp
  from public.trc_promotional_campaigns
  where id = v_campaign_id
  for update;

  if not found then raise exception 'campaign not found'; end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = v_campaign_id
    and user_id = v_user_id
  for update;

  -- Require receipt before taking the submission lock so review cannot
  -- deadlock with evidence submission that holds the new receipt row.
  if not found then
    raise exception 'action receipt required before reward';
  end if;

  select * into v_sub
  from public.trc_campaign_submissions
  where id = v_sub_id
  for update;

  if not found then raise exception 'submission not found'; end if;
  if v_sub.campaign_id is distinct from v_campaign_id
     or v_sub.user_id is distinct from v_user_id then
    raise exception 'submission identity changed while review was being locked';
  end if;

  v_prev := v_sub.status;

  if coalesce(v_receipt.rewarded, false) then
    if v_decision = 'reject' then
      raise exception 'cannot reject after reward granted';
    end if;
    if v_sub.reward_granted is distinct from true then
      update public.trc_campaign_submissions
      set reward_granted = true, updated_at = now()
      where id = v_sub.id;
    end if;
    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', v_sub.status,
      'reward_granted', true,
      'receipt_id', v_receipt.id,
      'reward_amount', v_receipt.reward_amount
    );
  end if;

  if v_sub.reward_granted and not coalesce(v_receipt.rewarded, false) then
    if v_decision = 'reject' then
      raise exception 'cannot reject after reward granted';
    end if;
    v_grant := public.trc_campaign_grant_reward(v_campaign_id, v_user_id);
    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', v_sub.status,
      'reward_granted', true,
      'grant', v_grant
    );
  end if;

  if v_sub.status = 'approved' and v_decision = 'approve' then
    v_grant := public.trc_campaign_grant_reward(v_campaign_id, v_user_id);

    update public.trc_campaign_submissions
    set reward_granted = true, updated_at = now()
    where id = v_sub_id
      and reward_granted is distinct from true;

    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', 'approved',
      'reward_granted', true,
      'grant', v_grant
    );
  end if;

  if v_decision = 'reject' then
    update public.trc_campaign_submissions
    set status = 'rejected',
        review_notes = v_notes,
        reviewed_by = v_uid,
        reviewed_at = now(),
        updated_at = now()
    where id = v_sub_id
    returning * into v_sub;

    insert into public.trc_campaign_review_events (
      submission_id, campaign_id, actor_user_id, event_type, from_status, to_status, notes
    ) values (
      v_sub.id, v_sub.campaign_id, v_uid, 'reject', v_prev, 'rejected', v_notes
    );

    return jsonb_build_object(
      'submission_id', v_sub.id,
      'status', 'rejected',
      'reward_granted', false
    );
  end if;

  if v_camp.status is distinct from 'active' then
    raise exception 'campaign not active';
  end if;

  update public.trc_campaign_submissions
  set status = 'approved',
      review_notes = coalesce(v_notes, review_notes),
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  where id = v_sub_id
  returning * into v_sub;

  insert into public.trc_campaign_review_events (
    submission_id, campaign_id, actor_user_id, event_type, from_status, to_status, notes
  ) values (
    v_sub.id, v_sub.campaign_id, v_uid, 'approve', v_prev, 'approved', v_notes
  );

  v_grant := public.trc_campaign_grant_reward(v_campaign_id, v_user_id);

  update public.trc_campaign_submissions
  set reward_granted = true,
      updated_at = now()
  where id = v_sub_id;

  return jsonb_build_object(
    'submission_id', v_sub.id,
    'status', 'approved',
    'reward_granted', true,
    'grant', v_grant
  );
end;
$$;

revoke all on function public.trc_campaign_review_submission(jsonb) from public, anon;
grant execute on function public.trc_campaign_review_submission(jsonb) to authenticated;

create or replace function public.trc_campaign_submit_evidence(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_campaign_id uuid := (p_payload->>'campaign_id')::uuid;
  v_text text := nullif(trim(coalesce(p_payload->>'evidence_text', '')), '');
  v_url text := nullif(trim(coalesce(p_payload->>'evidence_url', '')), '');
  v_camp public.trc_promotional_campaigns%rowtype;
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
  v_sub public.trc_campaign_submissions%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_campaign_id is null then raise exception 'campaign_id required'; end if;
  if v_text is null and v_url is null then
    raise exception 'evidence_text or evidence_url required';
  end if;

  -- Canonical lock order: campaign -> receipt -> submission
  select * into v_camp
  from public.trc_promotional_campaigns
  where id = v_campaign_id
  for update;

  if not found then raise exception 'campaign not found'; end if;
  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;
  if v_camp.starts_at is not null and v_camp.starts_at > now() then
    raise exception 'campaign has not started';
  end if;
  if v_camp.ends_at is not null and v_camp.ends_at <= now() then
    raise exception 'campaign has ended';
  end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = v_campaign_id and user_id = v_uid
  for update;

  if not found then
    insert into public.trc_promotional_campaign_receipts (campaign_id, user_id, action_kind)
    values (v_campaign_id, v_uid, 'evidence_pending')
    returning * into v_receipt;
  end if;

  select * into v_sub
  from public.trc_campaign_submissions
  where campaign_id = v_campaign_id and user_id = v_uid
  for update;

  if found then
    if v_sub.status = 'approved' and v_sub.reward_granted then
      raise exception 'submission already rewarded';
    end if;
    if v_sub.status = 'approved' then
      raise exception 'submission already approved';
    end if;

    insert into public.trc_campaign_review_events (
      submission_id, campaign_id, actor_user_id, event_type, from_status, to_status, notes
    ) values (
      v_sub.id, v_campaign_id, v_uid, 'resubmit', v_sub.status, 'pending',
      left(coalesce(v_sub.review_notes, ''), 500)
    );

    update public.trc_campaign_submissions
    set evidence_text = v_text,
        evidence_url = v_url,
        status = 'pending',
        review_notes = null,
        reviewed_by = null,
        reviewed_at = null,
        receipt_id = v_receipt.id,
        updated_at = now()
    where id = v_sub.id
    returning * into v_sub;
  else
    insert into public.trc_campaign_submissions (
      campaign_id, user_id, receipt_id, evidence_text, evidence_url, status
    ) values (
      v_campaign_id, v_uid, v_receipt.id, v_text, v_url, 'pending'
    ) returning * into v_sub;
  end if;

  return jsonb_build_object(
    'submission_id', v_sub.id,
    'status', v_sub.status,
    'campaign_id', v_campaign_id,
    'receipt_id', v_receipt.id
  );
end;
$$;

revoke all on function public.trc_campaign_submit_evidence(jsonb) from public, anon;
grant execute on function public.trc_campaign_submit_evidence(jsonb) to authenticated;
