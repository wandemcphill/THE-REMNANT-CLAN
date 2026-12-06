-- ============================================================================
-- PR C: Campaign evidence submission + admin review desk
-- Click receipts are participation only — rewards require approved evidence
-- when verification_method = manual_evidence (default)
-- Keep payment_mode paused
-- ============================================================================

alter table public.trc_promotional_campaigns
  add column if not exists instructions text;
alter table public.trc_promotional_campaigns
  add column if not exists target_url text;
alter table public.trc_promotional_campaigns
  add column if not exists starts_at timestamptz;
alter table public.trc_promotional_campaigns
  add column if not exists ends_at timestamptz;
alter table public.trc_promotional_campaigns
  add column if not exists evidence_requirements text;
alter table public.trc_promotional_campaigns
  add column if not exists verification_method text not null default 'manual_evidence';
alter table public.trc_promotional_campaigns
  add column if not exists reward_wallet_class text not null default 'promotional';

do $$
begin
  alter table public.trc_promotional_campaigns
    add constraint trc_promo_campaigns_verification_chk
    check (verification_method in ('manual_evidence', 'click_receipt_only'));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.trc_promotional_campaigns
    add constraint trc_promo_campaigns_reward_wallet_chk
    check (reward_wallet_class = 'promotional');
exception when duplicate_object then null;
end $$;

create table if not exists public.trc_campaign_submissions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  receipt_id uuid references public.trc_promotional_campaign_receipts(id) on delete set null,
  evidence_text text,
  evidence_url text,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  review_notes text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  reward_granted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);

create index if not exists trc_campaign_submissions_status_idx
  on public.trc_campaign_submissions (status, created_at desc);
create index if not exists trc_campaign_submissions_campaign_idx
  on public.trc_campaign_submissions (campaign_id, status);

alter table public.trc_campaign_submissions enable row level security;

drop policy if exists trc_campaign_submissions_select on public.trc_campaign_submissions;
create policy trc_campaign_submissions_select on public.trc_campaign_submissions
  for select to authenticated
  using (user_id = auth.uid() or private.is_staff() or private.is_platform_owner());

grant select on public.trc_campaign_submissions to authenticated;
grant all on public.trc_campaign_submissions to service_role;

-- ---------------------------------------------------------------------------
-- Upsert with configuration fields + owner-only close
-- ---------------------------------------------------------------------------
create or replace function public.trc_campaign_upsert(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid := nullif(p_payload->>'id', '')::uuid;
  v_code text := lower(trim(coalesce(p_payload->>'code', '')));
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_type text := coalesce(nullif(p_payload->>'campaign_type', ''), 'other');
  v_reward numeric(24,4) := coalesce((p_payload->>'reward_amount')::numeric, 0);
  v_budget numeric(24,4) := nullif(p_payload->>'budget_total', '')::numeric;
  v_max int := nullif(p_payload->>'max_recipients', '')::int;
  v_status text := coalesce(nullif(p_payload->>'status', ''), 'draft');
  v_verify text := coalesce(nullif(p_payload->>'verification_method', ''), 'manual_evidence');
  v_row public.trc_promotional_campaigns%rowtype;
  v_prev_status text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised to manage campaigns';
  end if;
  if v_code = '' or v_title = '' then raise exception 'code and title required'; end if;
  if v_reward <= 0 then raise exception 'reward_amount must be positive'; end if;
  if v_status not in ('draft', 'active', 'closed') then raise exception 'invalid status'; end if;
  if v_status = 'closed' and not private.is_platform_owner() then
    raise exception 'only platform owner can close campaigns';
  end if;
  if v_type not in (
    'website_visit','app_discovery','social_discovery','store_discovery',
    'survey','registration_task','other'
  ) then
    raise exception 'invalid campaign_type';
  end if;
  if v_verify not in ('manual_evidence', 'click_receipt_only') then
    raise exception 'invalid verification_method';
  end if;

  if v_id is null then
    if v_budget is null or v_budget <= 0 then raise exception 'budget_total required'; end if;
    if v_max is null or v_max <= 0 then raise exception 'max_recipients required'; end if;
    insert into public.trc_promotional_campaigns (
      code, title, campaign_type, reward_amount, budget_total, max_recipients,
      status, description, created_by, instructions, target_url, starts_at, ends_at,
      evidence_requirements, verification_method, reward_wallet_class,
      closed_by, closed_at
    ) values (
      v_code, v_title, v_type, v_reward, v_budget, v_max,
      v_status, nullif(p_payload->>'description', ''), v_uid,
      nullif(p_payload->>'instructions', ''),
      nullif(p_payload->>'target_url', ''),
      nullif(p_payload->>'starts_at', '')::timestamptz,
      nullif(p_payload->>'ends_at', '')::timestamptz,
      nullif(p_payload->>'evidence_requirements', ''),
      v_verify,
      'promotional',
      case when v_status = 'closed' then v_uid else null end,
      case when v_status = 'closed' then now() else null end
    ) returning * into v_row;
  else
    select status into v_prev_status from public.trc_promotional_campaigns where id = v_id for update;
    if not found then raise exception 'campaign not found'; end if;
    if v_prev_status is distinct from 'closed' and v_status = 'closed'
       and not private.is_platform_owner() then
      raise exception 'only platform owner can close campaigns';
    end if;
    update public.trc_promotional_campaigns
    set code = v_code,
        title = v_title,
        campaign_type = v_type,
        reward_amount = v_reward,
        budget_total = coalesce(v_budget, budget_total),
        max_recipients = coalesce(v_max, max_recipients),
        status = v_status,
        description = coalesce(nullif(p_payload->>'description', ''), description),
        instructions = coalesce(nullif(p_payload->>'instructions', ''), instructions),
        target_url = coalesce(nullif(p_payload->>'target_url', ''), target_url),
        starts_at = coalesce(nullif(p_payload->>'starts_at', '')::timestamptz, starts_at),
        ends_at = coalesce(nullif(p_payload->>'ends_at', '')::timestamptz, ends_at),
        evidence_requirements = coalesce(nullif(p_payload->>'evidence_requirements', ''), evidence_requirements),
        verification_method = v_verify,
        closed_by = case when v_status = 'closed' then coalesce(closed_by, v_uid) else closed_by end,
        closed_at = case when v_status = 'closed' then coalesce(closed_at, now()) else closed_at end
    where id = v_id
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'code', v_row.code, 'status', v_row.status,
    'reward_amount', v_row.reward_amount,
    'verification_method', v_row.verification_method
  );
end;
$$;

revoke all on function public.trc_campaign_upsert(jsonb) from public, anon;
grant execute on function public.trc_campaign_upsert(jsonb) to authenticated;

create or replace function public.trc_campaign_set_status(
  p_campaign_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.trc_promotional_campaigns%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if p_status not in ('draft', 'active', 'closed') then
    raise exception 'invalid status';
  end if;
  if p_status = 'closed' and not private.is_platform_owner() then
    raise exception 'only platform owner can close campaigns';
  end if;

  update public.trc_promotional_campaigns
  set status = p_status,
      closed_by = case when p_status = 'closed' then coalesce(closed_by, v_uid) else closed_by end,
      closed_at = case when p_status = 'closed' then coalesce(closed_at, now()) else closed_at end
  where id = p_campaign_id
  returning * into v_row;
  if not found then raise exception 'campaign not found'; end if;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'closed_by', v_row.closed_by, 'closed_at', v_row.closed_at);
end;
$$;

revoke all on function public.trc_campaign_set_status(uuid, text) from public, anon;
grant execute on function public.trc_campaign_set_status(uuid, text) to authenticated;

create or replace function public.trc_campaign_list_active()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'code', c.code,
          'title', c.title,
          'description', c.description,
          'campaign_type', c.campaign_type,
          'reward_amount', c.reward_amount,
          'status', c.status,
          'instructions', c.instructions,
          'target_url', c.target_url,
          'evidence_requirements', c.evidence_requirements,
          'verification_method', c.verification_method,
          'starts_at', c.starts_at,
          'ends_at', c.ends_at
        )
        order by c.created_at desc
      )
      from public.trc_promotional_campaigns c
      where c.status = 'active'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at > now())
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_campaign_list_active() from public, anon;
grant execute on function public.trc_campaign_list_active() to authenticated, anon;

-- Member: submit evidence (creates/updates pending submission)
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

  select * into v_camp from public.trc_promotional_campaigns where id = v_campaign_id;
  if not found then raise exception 'campaign not found'; end if;
  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;
  if v_camp.starts_at is not null and v_camp.starts_at > now() then
    raise exception 'campaign has not started';
  end if;
  if v_camp.ends_at is not null and v_camp.ends_at <= now() then
    raise exception 'campaign has ended';
  end if;

  -- Ensure participation receipt exists (click is not completion)
  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = v_campaign_id and user_id = v_uid;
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
    if v_sub.status = 'approved' then
      raise exception 'submission already approved';
    end if;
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

create or replace function public.trc_campaign_my_participation(p_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
  v_sub public.trc_campaign_submissions%rowtype;
  v_has_receipt boolean := false;
  v_has_sub boolean := false;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = p_campaign_id and user_id = v_uid;
  v_has_receipt := found;

  select * into v_sub
  from public.trc_campaign_submissions
  where campaign_id = p_campaign_id and user_id = v_uid;
  v_has_sub := found;

  return jsonb_build_object(
    'has_receipt', v_has_receipt,
    'receipt_id', case when v_has_receipt then v_receipt.id else null end,
    'rewarded', case when v_has_receipt then v_receipt.rewarded else false end,
    'submission_id', case when v_has_sub then v_sub.id else null end,
    'submission_status', case when v_has_sub then v_sub.status else null end,
    'review_notes', case when v_has_sub and v_sub.status = 'rejected' then v_sub.review_notes else null end
  );
end;
$$;

revoke all on function public.trc_campaign_my_participation(uuid) from public, anon;
grant execute on function public.trc_campaign_my_participation(uuid) to authenticated;

-- Admin review queue
create or replace function public.trc_campaign_list_submissions(
  p_campaign_id uuid default null,
  p_status text default 'pending'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if p_status is not null and p_status not in ('pending', 'approved', 'rejected') then
    raise exception 'invalid status filter';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'campaign_id', s.campaign_id,
          'campaign_code', c.code,
          'campaign_title', c.title,
          'user_id', s.user_id,
          'username', p.username,
          'display_name', p.display_name,
          'evidence_text', s.evidence_text,
          'evidence_url', s.evidence_url,
          'status', s.status,
          'review_notes', s.review_notes,
          'reward_granted', s.reward_granted,
          'created_at', s.created_at,
          'reviewed_at', s.reviewed_at
        )
        order by s.created_at asc
      )
      from public.trc_campaign_submissions s
      join public.trc_promotional_campaigns c on c.id = s.campaign_id
      join public.profiles p on p.id = s.user_id
      where (p_campaign_id is null or s.campaign_id = p_campaign_id)
        and (p_status is null or s.status = p_status)
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_campaign_list_submissions(uuid, text) from public, anon;
grant execute on function public.trc_campaign_list_submissions(uuid, text) to authenticated;

-- Approve or reject; approve grants reward once
create or replace function public.trc_campaign_review_submission(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sub_id uuid := (p_payload->>'submission_id')::uuid;
  v_decision text := lower(trim(coalesce(p_payload->>'decision', '')));
  v_notes text := nullif(trim(coalesce(p_payload->>'review_notes', '')), '');
  v_sub public.trc_campaign_submissions%rowtype;
  v_camp public.trc_promotional_campaigns%rowtype;
  v_grant jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_sub_id is null then raise exception 'submission_id required'; end if;
  if v_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject';
  end if;

  select * into v_sub from public.trc_campaign_submissions where id = v_sub_id for update;
  if not found then raise exception 'submission not found'; end if;

  if v_sub.status = 'approved' and v_sub.reward_granted then
    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', v_sub.status,
      'reward_granted', true
    );
  end if;

  if v_decision = 'reject' then
    update public.trc_campaign_submissions
    set status = 'rejected',
        review_notes = coalesce(v_notes, review_notes),
        reviewed_by = v_uid,
        reviewed_at = now(),
        updated_at = now()
    where id = v_sub_id
    returning * into v_sub;
    return jsonb_build_object(
      'submission_id', v_sub.id,
      'status', 'rejected',
      'reward_granted', false
    );
  end if;

  select * into v_camp from public.trc_promotional_campaigns where id = v_sub.campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;
  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;

  update public.trc_campaign_submissions
  set status = 'approved',
      review_notes = coalesce(v_notes, review_notes),
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  where id = v_sub_id
  returning * into v_sub;

  -- Grant through authoritative reward RPC (idempotent)
  v_grant := public.trc_campaign_grant_reward(v_sub.campaign_id, v_sub.user_id);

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

-- Gate direct grant: manual_evidence campaigns require approved submission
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

  select * into v_camp from public.trc_promotional_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;
  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;
  if v_camp.recipients_funded >= v_camp.max_recipients then
    raise exception 'campaign recipient cap reached';
  end if;
  if v_camp.budget_reserved + v_camp.reward_amount > v_camp.budget_total then
    raise exception 'campaign budget exhausted';
  end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = p_campaign_id and user_id = p_user_id
  for update;
  if not found then raise exception 'action receipt required before reward'; end if;
  if v_receipt.rewarded then
    return jsonb_build_object('idempotent', true, 'receipt_id', v_receipt.id);
  end if;

  if coalesce(v_camp.verification_method, 'manual_evidence') = 'manual_evidence' then
    select * into v_sub
    from public.trc_campaign_submissions
    where campaign_id = p_campaign_id and user_id = p_user_id
    for update;
    if not found or v_sub.status is distinct from 'approved' then
      raise exception 'approved evidence submission required before reward';
    end if;
  end if;

  perform public.trc_coin_ensure_member_classifications(p_user_id);

  select coalesce(p.balance, 0) into v_alloc
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:promotional_allocation'
  for update of a;
  if v_alloc < v_camp.reward_amount then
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

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  update public.trc_promotional_campaign_receipts
  set rewarded = true,
      reward_amount = v_camp.reward_amount,
      ledger_transaction_id = v_txn_id
  where id = v_receipt.id;

  update public.trc_promotional_campaigns
  set recipients_funded = recipients_funded + 1,
      budget_reserved = budget_reserved + reward_amount
  where id = p_campaign_id;

  if v_sub.id is not null then
    update public.trc_campaign_submissions
    set reward_granted = true, updated_at = now()
    where id = v_sub.id;
  end if;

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
    'classification', 'promotional'
  );
end;
$$;

revoke all on function public.trc_campaign_grant_reward(uuid, uuid) from public, anon;
grant execute on function public.trc_campaign_grant_reward(uuid, uuid) to authenticated, service_role;

update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
