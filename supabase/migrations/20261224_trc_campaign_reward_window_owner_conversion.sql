-- ============================================================================
-- PR #17 follow-up: reward-window enforcement, owner-only legacy conversion,
-- schedule CHECK constraint, and consistent campaign lock ordering.
-- Forward-only. No historical rewards or campaign schedules are rewritten.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- B1: Database-level schedule relationship.
-- Fail rather than silently modifying any pre-existing invalid campaign rows.
-- ---------------------------------------------------------------------------
do $$
declare
  v_invalid_count bigint;
  v_constraint_exists boolean;
begin
  select count(*) into v_invalid_count
  from public.trc_promotional_campaigns
  where starts_at is not null
    and ends_at is not null
    and starts_at >= ends_at;

  if v_invalid_count > 0 then
    raise exception
      'Cannot add campaign schedule constraint: % existing rows have starts_at >= ends_at; review them explicitly',
      v_invalid_count;
  end if;

  select exists (
    select 1
    from pg_constraint
    where conrelid = 'public.trc_promotional_campaigns'::regclass
      and conname = 'trc_promo_campaigns_schedule_order_chk'
  ) into v_constraint_exists;

  if not v_constraint_exists then
    alter table public.trc_promotional_campaigns
      add constraint trc_promo_campaigns_schedule_order_chk
      check (starts_at is null or ends_at is null or starts_at < ends_at);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- B2: Replace the 3-argument conversion entry point. No old staff-callable
-- overload remains; conversion is explicitly platform-owner-only and reasoned.
-- ---------------------------------------------------------------------------
drop function if exists public.trc_campaign_convert_to_manual_evidence(uuid, text, text);

create function public.trc_campaign_convert_to_manual_evidence(
  p_campaign_id uuid,
  p_instructions text,
  p_evidence_requirements text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.trc_promotional_campaigns%rowtype;
  v_instr text := nullif(trim(coalesce(p_instructions, '')), '');
  v_reqs text := nullif(trim(coalesce(p_evidence_requirements, '')), '');
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not private.is_platform_owner() then
    raise exception 'only platform owner can convert legacy click-only campaigns';
  end if;
  if v_instr is null then raise exception 'instructions required for conversion'; end if;
  if v_reqs is null then raise exception 'evidence_requirements required for conversion'; end if;
  if v_reason is null then raise exception 'conversion reason required'; end if;

  select * into v_row
  from public.trc_promotional_campaigns
  where id = p_campaign_id
  for update;

  if not found then raise exception 'campaign not found'; end if;
  if coalesce(v_row.verification_method, '') is distinct from 'click_receipt_only' then
    raise exception 'campaign is not click_receipt_only';
  end if;
  if v_row.status = 'closed' then
    raise exception 'reopen closed campaign before conversion';
  end if;

  update public.trc_promotional_campaigns
  set verification_method = 'manual_evidence',
      instructions = v_instr,
      evidence_requirements = v_reqs
  where id = p_campaign_id
  returning * into v_row;

  perform private.trc_campaign_append_status_history(
    v_row.id,
    v_row.status,
    v_row.status,
    'legacy click_receipt_only converted to manual_evidence: ' || v_reason,
    v_uid
  );

  return jsonb_build_object(
    'id', v_row.id,
    'verification_method', v_row.verification_method,
    'status', v_row.status,
    'conversion_reason', v_reason
  );
end;
$$;

revoke all on function public.trc_campaign_convert_to_manual_evidence(uuid, text, text, text)
  from public, anon;
grant execute on function public.trc_campaign_convert_to_manual_evidence(uuid, text, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- B3: Consistent review lock order: campaign -> receipt -> submission.
-- This matches trc_campaign_grant_reward and prevents inverted lock ordering.
-- ---------------------------------------------------------------------------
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

  -- Non-locking identity read only to discover the parent campaign. Identity is
  -- rechecked after all locks are acquired in the canonical order below.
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

  if v_sub.reward_granted or coalesce(v_receipt.rewarded, false) then
    if v_decision = 'reject' then
      raise exception 'cannot reject after reward granted';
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

  if v_sub.status = 'approved' and v_decision = 'approve' then
    -- Campaign, receipt, and submission are already locked in the same order
    -- used by trc_campaign_grant_reward.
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

  -- The reward RPC independently rechecks the campaign window. If it rejects,
  -- the approval and review-event inserts above roll back with this transaction.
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

-- ---------------------------------------------------------------------------
-- B4: Enforce the campaign schedule again at the final reward authority.
-- A previously rewarded receipt remains idempotently readable after expiry.
-- ---------------------------------------------------------------------------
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
  if not private.is_staff() and auth.role() is distinct from 'service_role' then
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

  v_ref := 'campaign-reward:' || p_campaign_id::text || ':' || p_user_id::text;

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
