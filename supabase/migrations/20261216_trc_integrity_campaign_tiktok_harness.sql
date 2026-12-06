-- ============================================================================
-- Campaign upsert: owner-only close (+ closed_by/closed_at)
-- TikTok box support: bind canonical gift event (harness-safe)
-- Finance test accounts + keep payment_mode paused
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Campaign upsert — reject status='closed' unless platform owner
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

  if v_id is null then
    if v_budget is null or v_budget <= 0 then raise exception 'budget_total required'; end if;
    if v_max is null or v_max <= 0 then raise exception 'max_recipients required'; end if;
    insert into public.trc_promotional_campaigns (
      code, title, campaign_type, reward_amount, budget_total, max_recipients,
      status, description, created_by
    ) values (
      v_code, v_title, v_type, v_reward, v_budget, v_max,
      v_status, nullif(p_payload->>'description', ''), v_uid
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
        closed_by = case when v_status = 'closed' then v_uid else closed_by end,
        closed_at = case when v_status = 'closed' then coalesce(closed_at, now()) else closed_at end
    where id = v_id
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'id', v_row.id, 'code', v_row.code, 'status', v_row.status,
    'reward_amount', v_row.reward_amount
  );
end;
$$;

revoke all on function public.trc_campaign_upsert(jsonb) from public, anon;
grant execute on function public.trc_campaign_upsert(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. TikTok support ingest — bind canonical gift event
-- ---------------------------------------------------------------------------
create or replace function public.trc_box_ingest_tiktok_support(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app_id uuid := (p_payload->>'box_application_id')::uuid;
  v_coins numeric(24,4) := round((p_payload->>'tiktok_coins')::numeric, 4);
  v_ext text := nullif(trim(p_payload->>'external_event_id'), '');
  v_tiktok_gift_id uuid := nullif(p_payload->>'tiktok_gift_event_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_gift public.tiktok_gift_events%rowtype;
  v_support_id uuid;
  v_existing uuid;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    raise exception 'authentication required';
  end if;
  if auth.role() is distinct from 'service_role' and not private.is_staff() then
    raise exception 'only staff or service role may ingest TikTok support';
  end if;
  if v_app_id is null then raise exception 'box_application_id required'; end if;
  if v_ext is null then raise exception 'external_event_id required'; end if;

  select id into v_existing
  from public.box_support_events
  where source = 'tiktok_external' and external_event_id = v_ext;
  if found then
    return jsonb_build_object('support_event_id', v_existing, 'idempotent', true);
  end if;

  -- Bind to canonical gift event (by id or external id)
  if v_tiktok_gift_id is not null then
    select * into v_gift from public.tiktok_gift_events where id = v_tiktok_gift_id;
  else
    select * into v_gift from public.tiktok_gift_events where external_event_id = v_ext;
  end if;
  if not found then
    raise exception 'canonical TikTok gift event not found';
  end if;
  if v_gift.external_event_id is distinct from v_ext then
    raise exception 'external_event_id does not match canonical gift event';
  end if;
  if v_coins is not null and round(v_gift.coins_spent::numeric, 4) is distinct from v_coins then
    raise exception 'tiktok_coins does not match canonical gift event';
  end if;
  if v_gift.gift_scope is distinct from 'box_contestant' then
    raise exception 'gift scope is not box_contestant';
  end if;

  -- One external event may fund only one application
  if exists (
    select 1 from public.box_support_events s
    where s.source = 'tiktok_external' and s.external_event_id = v_ext
  ) then
    select id into v_existing from public.box_support_events
    where source = 'tiktok_external' and external_event_id = v_ext;
    return jsonb_build_object('support_event_id', v_existing, 'idempotent', true);
  end if;

  select * into v_app from public.box_applications where id = v_app_id for update;
  if not found then raise exception 'contestant entry not found'; end if;
  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then raise exception 'box event not found'; end if;

  -- Recipient handle must match contestant TikTok when present
  if v_gift.recipient_handle is not null and v_app.tiktok_handle is not null then
    if lower(regexp_replace(v_gift.recipient_handle, '^@', ''))
       is distinct from lower(regexp_replace(v_app.tiktok_handle, '^@', '')) then
      raise exception 'gift recipient does not match contestant TikTok handle';
    end if;
  end if;

  insert into public.box_support_events (
    event_id, application_id, source, coin_units, external_event_id,
    actor_user_id, metadata
  ) values (
    v_event.id, v_app.id, 'tiktok_external', round(v_gift.coins_spent::numeric, 4), v_ext,
    auth.uid(),
    jsonb_build_object(
      'tiktok_gift_event_id', v_gift.id,
      'verification', 'canonical_gift_event_bound',
      'trusted_ingestion', true,
      'provider_independently_verified', false,
      'sender_handle', v_gift.sender_handle,
      'gift_name', v_gift.gift_name
    )
  )
  returning id into v_support_id;

  update public.box_applications
  set support_tiktok_coins = coalesce(support_tiktok_coins, 0) + round(v_gift.coins_spent::numeric, 4)
  where id = v_app.id;

  return jsonb_build_object(
    'support_event_id', v_support_id,
    'application_id', v_app.id,
    'tiktok_coins', round(v_gift.coins_spent::numeric, 4),
    'idempotent', false,
    'verification', 'canonical_gift_event_bound'
  );
end;
$$;

revoke all on function public.trc_box_ingest_tiktok_support(jsonb) from public, anon;
grant execute on function public.trc_box_ingest_tiktok_support(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Finance test accounts (owner-only RLS)
-- ---------------------------------------------------------------------------
create table if not exists public.trc_finance_test_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  label text not null,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null
);
alter table public.trc_finance_test_accounts enable row level security;
drop policy if exists trc_finance_test_accounts_staff on public.trc_finance_test_accounts;
create policy trc_finance_test_accounts_staff on public.trc_finance_test_accounts
  for all to authenticated
  using (private.is_platform_owner())
  with check (private.is_platform_owner());
grant select on public.trc_finance_test_accounts to authenticated;
grant all on public.trc_finance_test_accounts to service_role;

-- ---------------------------------------------------------------------------
-- 4. Keep payment_mode paused
-- ---------------------------------------------------------------------------
update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
