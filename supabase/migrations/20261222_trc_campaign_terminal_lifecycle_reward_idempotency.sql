-- ============================================================================
-- PR B: terminal campaign closure, reward idempotency, ban new click-only,
-- scheduling, review history. Does not enable payments.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Tables: status history + review events
-- ---------------------------------------------------------------------------
create table if not exists public.trc_campaign_status_history (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  actor_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists trc_campaign_status_history_campaign_idx
  on public.trc_campaign_status_history (campaign_id, created_at desc);

alter table public.trc_campaign_status_history enable row level security;

drop policy if exists trc_campaign_status_history_staff_select on public.trc_campaign_status_history;
create policy trc_campaign_status_history_staff_select
  on public.trc_campaign_status_history
  for select to authenticated
  using (private.is_staff() or private.is_platform_owner());

grant select on public.trc_campaign_status_history to authenticated;
grant all on public.trc_campaign_status_history to service_role;
revoke insert, update, delete on public.trc_campaign_status_history from authenticated, anon;

create table if not exists public.trc_campaign_review_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.trc_campaign_submissions(id) on delete cascade,
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  from_status text,
  to_status text,
  notes text,
  created_at timestamptz not null default now(),
  constraint trc_campaign_review_events_type_chk
    check (event_type in ('approve', 'reject', 'resubmit', 'note'))
);

create index if not exists trc_campaign_review_events_submission_idx
  on public.trc_campaign_review_events (submission_id, created_at desc);

alter table public.trc_campaign_review_events enable row level security;

drop policy if exists trc_campaign_review_events_select on public.trc_campaign_review_events;
create policy trc_campaign_review_events_select
  on public.trc_campaign_review_events
  for select to authenticated
  using (
    private.is_staff()
    or private.is_platform_owner()
    or exists (
      select 1 from public.trc_campaign_submissions s
      where s.id = submission_id and s.user_id = auth.uid()
    )
  );

grant select on public.trc_campaign_review_events to authenticated;
grant all on public.trc_campaign_review_events to service_role;
revoke insert, update, delete on public.trc_campaign_review_events from authenticated, anon;

-- Block direct client writes to campaign status/rows (RPC-only mutations)
revoke insert, update, delete on public.trc_promotional_campaigns from authenticated, anon;

create or replace function private.trc_campaign_append_status_history(
  p_campaign_id uuid,
  p_from text,
  p_to text,
  p_reason text,
  p_actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.trc_campaign_status_history (
    campaign_id, from_status, to_status, reason, actor_user_id
  ) values (p_campaign_id, p_from, p_to, nullif(trim(coalesce(p_reason, '')), ''), p_actor);
end;
$$;

revoke all on function private.trc_campaign_append_status_history(uuid, text, text, text, uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Upsert: terminal close, no new click_receipt_only, schedule clear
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
  v_starts timestamptz;
  v_ends timestamptz;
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

  -- Schedule: distinguish omitted vs explicit null clear
  if p_payload ? 'starts_at' then
    v_starts := nullif(p_payload->>'starts_at', '')::timestamptz;
  end if;
  if p_payload ? 'ends_at' then
    v_ends := nullif(p_payload->>'ends_at', '')::timestamptz;
  end if;

  if v_id is null then
    -- New campaigns cannot use click_receipt_only
    if v_verify = 'click_receipt_only' then
      raise exception 'new campaigns must use manual_evidence verification';
    end if;
    if v_budget is null or v_budget <= 0 then raise exception 'budget_total required'; end if;
    if v_max is null or v_max <= 0 then raise exception 'max_recipients required'; end if;
    if p_payload ? 'starts_at' and p_payload ? 'ends_at'
       and v_starts is not null and v_ends is not null
       and v_starts >= v_ends then
      raise exception 'starts_at must be before ends_at';
    end if;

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
      case when p_payload ? 'starts_at' then v_starts else null end,
      case when p_payload ? 'ends_at' then v_ends else null end,
      nullif(p_payload->>'evidence_requirements', ''),
      'manual_evidence',
      'promotional',
      case when v_status = 'closed' then v_uid else null end,
      case when v_status = 'closed' then now() else null end
    ) returning * into v_row;

    perform private.trc_campaign_append_status_history(
      v_row.id, null, v_row.status, 'created', v_uid
    );
  else
    select * into v_row from public.trc_promotional_campaigns where id = v_id for update;
    if not found then raise exception 'campaign not found'; end if;
    v_prev_status := v_row.status;

    if v_prev_status = 'closed' and v_status in ('draft', 'active') then
      raise exception 'closed campaigns are terminal; use trc_campaign_reopen';
    end if;
    if v_prev_status is distinct from 'closed' and v_status = 'closed'
       and not private.is_platform_owner() then
      raise exception 'only platform owner can close campaigns';
    end if;

    -- Preserve verification_method unless explicitly changing (conversion is separate RPC)
    if p_payload ? 'verification_method' then
      if v_verify = 'click_receipt_only'
         and coalesce(v_row.verification_method, '') is distinct from 'click_receipt_only' then
        raise exception 'cannot switch a campaign to click_receipt_only';
      end if;
      if coalesce(v_row.verification_method, 'manual_evidence') = 'click_receipt_only'
         and v_verify = 'manual_evidence' then
        raise exception 'use trc_campaign_convert_to_manual_evidence to convert legacy click-only campaigns';
      end if;
      if v_verify is distinct from coalesce(v_row.verification_method, 'manual_evidence') then
        raise exception 'verification_method cannot be changed via upsert';
      end if;
    end if;
    v_verify := coalesce(v_row.verification_method, 'manual_evidence');

    if p_payload ? 'starts_at' and p_payload ? 'ends_at' then
      if v_starts is not null and v_ends is not null and v_starts >= v_ends then
        raise exception 'starts_at must be before ends_at';
      end if;
    elsif p_payload ? 'starts_at' then
      if v_starts is not null and v_row.ends_at is not null and v_starts >= v_row.ends_at then
        raise exception 'starts_at must be before ends_at';
      end if;
    elsif p_payload ? 'ends_at' then
      if v_ends is not null and v_row.starts_at is not null and v_row.starts_at >= v_ends then
        raise exception 'starts_at must be before ends_at';
      end if;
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
        starts_at = case
          when p_payload ? 'starts_at' then v_starts
          else starts_at
        end,
        ends_at = case
          when p_payload ? 'ends_at' then v_ends
          else ends_at
        end,
        evidence_requirements = coalesce(nullif(p_payload->>'evidence_requirements', ''), evidence_requirements),
        verification_method = v_verify,
        closed_by = case when v_status = 'closed' then coalesce(closed_by, v_uid) else closed_by end,
        closed_at = case when v_status = 'closed' then coalesce(closed_at, now()) else closed_at end
    where id = v_id
    returning * into v_row;

    if v_prev_status is distinct from v_row.status then
      perform private.trc_campaign_append_status_history(
        v_row.id, v_prev_status, v_row.status,
        case when v_row.status = 'closed' then 'closed via upsert' else 'status via upsert' end,
        v_uid
      );
    end if;
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'code', v_row.code, 'status', v_row.status,
    'reward_amount', v_row.reward_amount,
    'verification_method', v_row.verification_method,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at
  );
end;
$$;

revoke all on function public.trc_campaign_upsert(jsonb) from public, anon;
grant execute on function public.trc_campaign_upsert(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Set status: block closed → draft|active
-- ---------------------------------------------------------------------------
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
  v_prev text;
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

  select * into v_row from public.trc_promotional_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;
  v_prev := v_row.status;

  if v_prev = 'closed' and p_status in ('draft', 'active') then
    raise exception 'closed campaigns are terminal; use trc_campaign_reopen';
  end if;

  update public.trc_promotional_campaigns
  set status = p_status,
      closed_by = case when p_status = 'closed' then coalesce(closed_by, v_uid) else closed_by end,
      closed_at = case when p_status = 'closed' then coalesce(closed_at, now()) else closed_at end
  where id = p_campaign_id
  returning * into v_row;

  if v_prev is distinct from v_row.status then
    perform private.trc_campaign_append_status_history(
      v_row.id, v_prev, v_row.status, 'set_status', v_uid
    );
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'status', v_row.status,
    'closed_by', v_row.closed_by, 'closed_at', v_row.closed_at
  );
end;
$$;

revoke all on function public.trc_campaign_set_status(uuid, text) from public, anon;
grant execute on function public.trc_campaign_set_status(uuid, text) to authenticated;

-- Owner-only reopen with non-empty reason
create or replace function public.trc_campaign_reopen(
  p_campaign_id uuid,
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
  v_prev text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not private.is_platform_owner() then
    raise exception 'only platform owner can reopen campaigns';
  end if;
  if v_reason is null then raise exception 'reopen reason required'; end if;

  select * into v_row from public.trc_promotional_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;
  if v_row.status is distinct from 'closed' then
    raise exception 'only closed campaigns can be reopened';
  end if;
  v_prev := v_row.status;

  update public.trc_promotional_campaigns
  set status = 'draft',
      closed_by = null,
      closed_at = null
  where id = p_campaign_id
  returning * into v_row;

  perform private.trc_campaign_append_status_history(
    v_row.id, v_prev, 'draft', v_reason, v_uid
  );

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'reason', v_reason);
end;
$$;

revoke all on function public.trc_campaign_reopen(uuid, text) from public, anon;
grant execute on function public.trc_campaign_reopen(uuid, text) to authenticated;

-- Convert legacy click-only → manual_evidence (requires instructions + evidence reqs)
create or replace function public.trc_campaign_convert_to_manual_evidence(
  p_campaign_id uuid,
  p_instructions text,
  p_evidence_requirements text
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
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if not (private.is_staff() or private.is_platform_owner()) then
    raise exception 'not authorised';
  end if;
  if v_instr is null then raise exception 'instructions required for conversion'; end if;
  if v_reqs is null then raise exception 'evidence_requirements required for conversion'; end if;

  select * into v_row from public.trc_promotional_campaigns where id = p_campaign_id for update;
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
    v_row.id, v_row.status, v_row.status, 'converted to manual_evidence', v_uid
  );

  return jsonb_build_object(
    'id', v_row.id,
    'verification_method', v_row.verification_method,
    'status', v_row.status
  );
end;
$$;

revoke all on function public.trc_campaign_convert_to_manual_evidence(uuid, text, text)
  from public, anon;
grant execute on function public.trc_campaign_convert_to_manual_evidence(uuid, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Record action: enforce schedule window
-- ---------------------------------------------------------------------------
create or replace function public.trc_campaign_record_action(
  p_campaign_id uuid,
  p_action_kind text default 'click',
  p_external_ref text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_camp public.trc_promotional_campaigns%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select * into v_camp from public.trc_promotional_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;
  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;
  if v_camp.starts_at is not null and v_camp.starts_at > now() then
    raise exception 'campaign has not started';
  end if;
  if v_camp.ends_at is not null and v_camp.ends_at <= now() then
    raise exception 'campaign has ended';
  end if;

  insert into public.trc_promotional_campaign_receipts (
    campaign_id, user_id, action_kind, external_ref
  ) values (p_campaign_id, v_uid, coalesce(p_action_kind, 'click'), p_external_ref)
  on conflict (campaign_id, user_id) do update
    set action_kind = excluded.action_kind
  returning id into v_id;

  return jsonb_build_object(
    'receipt_id', v_id,
    'campaign_id', p_campaign_id,
    'recorded', true
  );
end;
$$;

revoke all on function public.trc_campaign_record_action(uuid, text, text) from public, anon;
grant execute on function public.trc_campaign_record_action(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Submit evidence: preserve prior review history on resubmit
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Review: cannot reject after rewarded; require reject reason; history events
-- ---------------------------------------------------------------------------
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

  select * into v_sub from public.trc_campaign_submissions where id = v_sub_id for update;
  if not found then raise exception 'submission not found'; end if;
  v_prev := v_sub.status;

  if v_sub.reward_granted or (v_sub.status = 'approved' and v_sub.reward_granted) then
    if v_decision = 'reject' then
      raise exception 'cannot reject after reward granted';
    end if;
    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', v_sub.status,
      'reward_granted', true
    );
  end if;

  if v_sub.status = 'approved' and v_decision = 'approve' then
    -- Duplicate approve: attempt grant (idempotent) without rewriting history noise
    v_grant := public.trc_campaign_grant_reward(v_sub.campaign_id, v_sub.user_id);
    update public.trc_campaign_submissions
    set reward_granted = true, updated_at = now()
    where id = v_sub_id and reward_granted is distinct from true;
    return jsonb_build_object(
      'idempotent', true,
      'submission_id', v_sub.id,
      'status', 'approved',
      'reward_granted', true,
      'grant', v_grant
    );
  end if;

  if v_decision = 'reject' then
    if v_notes is null then raise exception 'reject reason required'; end if;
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
    ) values (v_sub.id, v_sub.campaign_id, v_uid, 'reject', v_prev, 'rejected', v_notes);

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

  insert into public.trc_campaign_review_events (
    submission_id, campaign_id, actor_user_id, event_type, from_status, to_status, notes
  ) values (v_sub.id, v_sub.campaign_id, v_uid, 'approve', v_prev, 'approved', v_notes);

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

-- ---------------------------------------------------------------------------
-- Grant reward: lock → rewarded short-circuit → gates → single ledger post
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

  select * into v_camp from public.trc_promotional_campaigns where id = p_campaign_id for update;
  if not found then raise exception 'campaign not found'; end if;

  select * into v_receipt
  from public.trc_promotional_campaign_receipts
  where campaign_id = p_campaign_id and user_id = p_user_id
  for update;
  if not found then raise exception 'action receipt required before reward'; end if;

  -- Idempotent success BEFORE cap/budget exhaustion checks
  if v_receipt.rewarded then
    return jsonb_build_object(
      'idempotent', true,
      'receipt_id', v_receipt.id,
      'rewarded', true,
      'amount', v_receipt.reward_amount
    );
  end if;

  if v_camp.status is distinct from 'active' then raise exception 'campaign not active'; end if;

  -- Block new grants on legacy click-only method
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
  where campaign_id = p_campaign_id and user_id = p_user_id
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
  where id = p_campaign_id
    and recipients_funded < max_recipients
    and budget_reserved + reward_amount <= budget_total;
  if not found then
    raise exception 'campaign cap or budget raced to exhaustion';
  end if;

  update public.trc_campaign_submissions
  set reward_granted = true, updated_at = now()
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
    'transaction', v_txn
  );
end;
$$;

revoke all on function public.trc_campaign_grant_reward(uuid, uuid) from public, anon;
grant execute on function public.trc_campaign_grant_reward(uuid, uuid) to authenticated, service_role;

-- List active already filters schedule; keep as-is (from 20261220)
-- Reaffirm paused
update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
