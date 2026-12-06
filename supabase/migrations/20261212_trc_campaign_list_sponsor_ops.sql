-- ============================================================================
-- Integrity follow-through
-- - Public/safe active campaign list (no budget leakage)
-- - Campaign grant sets trc.finance_rpc
-- - Caller sponsor-company listing helper
-- Keep payments paused
-- ============================================================================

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
          'status', c.status
        )
        order by c.created_at desc
      )
      from public.trc_promotional_campaigns c
      where c.status = 'active'
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_campaign_list_active() from public, anon;
grant execute on function public.trc_campaign_list_active() to authenticated, anon;

create or replace function public.trc_my_sponsor_companies()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'company_name', s.company_name,
          'slug', s.slug,
          'role', o.role,
          'is_active', s.is_active
        )
        order by s.company_name
      )
      from public.trc_sponsor_operators o
      join public.trc_sponsors s on s.id = o.sponsor_id
      where o.user_id = v_uid
        and s.is_active
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.trc_my_sponsor_companies() from public, anon;
grant execute on function public.trc_my_sponsor_companies() to authenticated;

-- Fix grant path: set finance_rpc before ledger post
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

  perform set_config('trc.finance_rpc', '1', true);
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

update public.trc_coin_finance_settings
set payment_mode = 'paused',
    paystack_enabled = false,
    korapay_enabled = false
where true;
