-- ============================================================================
-- TRC Phase 7: Manual daily Promotional TRC claim (5 / Africa/Lagos day)
-- + promotional reward campaigns with budgets, caps, public privacy
-- ============================================================================

create table if not exists public.trc_daily_promotional_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  claim_day date not null,
  amount numeric(24,4) not null default 5 check (amount = 5),
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (user_id, claim_day)
);

create table if not exists public.trc_promotional_campaigns (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  description text,
  campaign_type text not null check (campaign_type in (
    'website_visit', 'app_discovery', 'social_discovery', 'store_discovery',
    'survey', 'registration_task', 'other'
  )),
  reward_amount numeric(24,4) not null check (reward_amount > 0),
  budget_total numeric(24,4) not null check (budget_total > 0),
  budget_reserved numeric(24,4) not null default 0,
  max_recipients int not null check (max_recipients > 0),
  recipients_funded int not null default 0,
  status text not null default 'active' check (status in ('draft', 'active', 'closed')),
  closed_by uuid references public.profiles(id) on delete set null,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.trc_promotional_campaign_receipts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.trc_promotional_campaigns(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  action_kind text not null default 'click',
  external_ref text,
  rewarded boolean not null default false,
  reward_amount numeric(24,4),
  ledger_transaction_id uuid references public.trc_coin_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (campaign_id, user_id)
);

create index if not exists idx_trc_promo_campaign_receipts_campaign
  on public.trc_promotional_campaign_receipts (campaign_id);

alter table public.trc_daily_promotional_claims enable row level security;
alter table public.trc_promotional_campaigns enable row level security;
alter table public.trc_promotional_campaign_receipts enable row level security;

drop policy if exists trc_daily_claims_select_own on public.trc_daily_promotional_claims;
create policy trc_daily_claims_select_own on public.trc_daily_promotional_claims
  for select to authenticated using (user_id = auth.uid() or private.is_staff());

-- Public campaigns: hide budget/recipient counters
drop policy if exists trc_promo_campaigns_public_select on public.trc_promotional_campaigns;
create policy trc_promo_campaigns_public_select on public.trc_promotional_campaigns
  for select to authenticated, anon
  using (status in ('active', 'closed'));

drop policy if exists trc_promo_receipts_select_own on public.trc_promotional_campaign_receipts;
create policy trc_promo_receipts_select_own on public.trc_promotional_campaign_receipts
  for select to authenticated
  using (user_id = auth.uid() or private.is_staff());

grant select on public.trc_daily_promotional_claims to authenticated;
grant select on public.trc_promotional_campaigns to authenticated, anon;
grant select on public.trc_promotional_campaign_receipts to authenticated;
grant all on public.trc_daily_promotional_claims to service_role;
grant all on public.trc_promotional_campaigns to service_role;
grant all on public.trc_promotional_campaign_receipts to service_role;

create or replace function public.trc_lagos_today()
returns date
language sql
stable
as $$
  select (timezone('Africa/Lagos', now()))::date;
$$;

create or replace function public.trc_claim_daily_promotional()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.trc_lagos_today();
  v_existing uuid;
  v_txn jsonb;
  v_txn_id uuid;
  v_ref text;
  v_alloc_bal numeric(24,4);
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  select id into v_existing
  from public.trc_daily_promotional_claims
  where user_id = v_uid and claim_day = v_day;
  if v_existing is not null then
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_alloc_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:promotional_allocation'
  for update of a;

  if v_alloc_bal < 5 then
    raise exception 'promotional allocation exhausted';
  end if;

  v_ref := 'daily-promo:' || v_uid::text || ':' || v_day::text;
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'reason', 'daily_promotional_claim',
    'metadata', jsonb_build_object('claim_day', v_day, 'timezone', 'Africa/Lagos'),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:promotional_allocation',
        'amount', -5,
        'reason', 'daily_promotional_claim_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin:promotional',
        'amount', 5,
        'reason', 'daily_promotional_claim'
      )
    )
  ));

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_daily_promotional_claims (user_id, claim_day, amount, ledger_transaction_id)
  values (v_uid, v_day, 5, v_txn_id)
  on conflict (user_id, claim_day) do nothing
  returning id into v_existing;

  if v_existing is null then
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
  end if;

  return jsonb_build_object(
    'claim_id', v_existing,
    'claim_day', v_day,
    'amount', 5,
    'classification', 'promotional'
  );
exception
  when unique_violation then
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
end;
$$;

revoke all on function public.trc_claim_daily_promotional() from public, anon;
grant execute on function public.trc_claim_daily_promotional() to authenticated;

create or replace function public.trc_daily_claim_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.trc_lagos_today();
  v_claimed boolean;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select exists(
    select 1 from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day
  ) into v_claimed;
  return jsonb_build_object(
    'claim_day', v_day,
    'timezone', 'Africa/Lagos',
    'available', not v_claimed,
    'claimed', v_claimed,
    'amount', 5
  );
end;
$$;

revoke all on function public.trc_daily_claim_status() from public, anon;
grant execute on function public.trc_daily_claim_status() to authenticated;

-- Record campaign action receipt BEFORE redirect; reward is separate confirmation path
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

  insert into public.trc_promotional_campaign_receipts (
    campaign_id, user_id, action_kind, external_ref
  ) values (p_campaign_id, v_uid, coalesce(p_action_kind, 'click'), p_external_ref)
  on conflict (campaign_id, user_id) do update
    set action_kind = excluded.action_kind
  returning id into v_id;

  -- Public response intentionally omits remaining slots / click counts
  return jsonb_build_object(
    'receipt_id', v_id,
    'campaign_id', p_campaign_id,
    'recorded', true
  );
end;
$$;

revoke all on function public.trc_campaign_record_action(uuid, text, text) from public, anon;
grant execute on function public.trc_campaign_record_action(uuid, text, text) to authenticated;

create or replace function public.trc_campaign_grant_reward(p_campaign_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.trc_promotional_campaigns%rowtype;
  v_receipt public.trc_promotional_campaign_receipts%rowtype;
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
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', p_user_id,
    'reason', 'campaign_promotional_reward',
    'metadata', jsonb_build_object('campaign_id', p_campaign_id),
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

-- Administrator-only campaign close
create or replace function public.trc_campaign_close(p_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not private.is_platform_owner() then
    raise exception 'only an administrator may close a promotional campaign';
  end if;

  update public.trc_promotional_campaigns
  set status = 'closed', closed_by = v_uid, closed_at = now()
  where id = p_campaign_id and status is distinct from 'closed';

  return jsonb_build_object('campaign_id', p_campaign_id, 'status', 'closed');
end;
$$;

revoke all on function public.trc_campaign_close(uuid) from public, anon;
grant execute on function public.trc_campaign_close(uuid) to authenticated;

-- Public campaign view strips scarcity counters
create or replace function public.trc_campaign_public_view(p_campaign_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_camp public.trc_promotional_campaigns%rowtype;
begin
  select * into v_camp from public.trc_promotional_campaigns where id = p_campaign_id;
  if not found then raise exception 'campaign not found'; end if;
  return jsonb_build_object(
    'id', v_camp.id,
    'code', v_camp.code,
    'title', v_camp.title,
    'description', v_camp.description,
    'campaign_type', v_camp.campaign_type,
    'reward_amount', v_camp.reward_amount,
    'status', v_camp.status
    -- intentionally omit: budget_total, budget_reserved, max_recipients, recipients_funded
  );
end;
$$;

revoke all on function public.trc_campaign_public_view(uuid) from public;
grant execute on function public.trc_campaign_public_view(uuid) to authenticated, anon, service_role;
