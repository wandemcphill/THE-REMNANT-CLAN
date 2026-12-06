-- ============================================================================
-- Allow authorised SECURITY DEFINER money RPCs to post to the ledger.
-- Matches raffle settle pattern: set_config('trc.finance_rpc','1', true)
-- before trc_coin_post_transaction. Clients still cannot post directly.
-- ============================================================================

create or replace function public.trc_coin_convert_prize_to_ordinary(
  p_amount numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(24,4);
  v_prize_bal numeric(24,4);
  v_txn jsonb;
  v_ref text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  v_amount := round(p_amount, 4);
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 8 then
    raise exception 'idempotency key required';
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_prize_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:withdrawable_prize'
  for update of a;

  if v_prize_bal < v_amount then
    raise exception 'insufficient Withdrawable Prize TRC';
  end if;

  v_ref := 'prize-to-ordinary:' || v_uid::text || ':' || p_idempotency_key;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'prize_to_ordinary:' || p_idempotency_key,
    'actor_user_id', v_uid,
    'reason', 'prize_to_ordinary_conversion',
    'metadata', jsonb_build_object(
      'classification_from', 'withdrawable_prize',
      'classification_to', 'ordinary',
      'rate', '1:1',
      'fee', 0
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin:withdrawable_prize',
        'amount', -v_amount,
        'reason', 'prize_to_ordinary_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin',
        'amount', v_amount,
        'reason', 'prize_to_ordinary_credit'
      )
    )
  ));

  return jsonb_build_object(
    'converted', v_amount,
    'from', 'withdrawable_prize',
    'to', 'ordinary',
    'transaction', v_txn
  );
end;
$$;

create or replace function public.trc_send_gift(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_beneficiary uuid := (p_payload->>'beneficiary_profile_id')::uuid;
  v_posted_by uuid := coalesce((p_payload->>'posted_by_user_id')::uuid, v_uid);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_programme_code text := coalesce(nullif(p_payload->>'programme_code', ''), 'standard_member_gift');
  v_prog public.trc_gift_programmes%rowtype;
  v_host uuid := (p_payload->>'host_user_id')::uuid;
  v_anon boolean := coalesce((p_payload->>'public_anonymous')::boolean, false);
  v_ordinary_bal numeric(24,4);
  v_platform_amt numeric(24,4);
  v_host_amt numeric(24,4) := 0;
  v_ben_amt numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_existing public.trc_gifts%rowtype;
  v_postings jsonb;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'gift amount must be positive'; end if;
  if v_beneficiary is null then raise exception 'beneficiary required'; end if;
  if v_beneficiary = v_uid then raise exception 'cannot gift yourself'; end if;

  select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
  if found then
    return jsonb_build_object('gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference);
  end if;

  select * into v_prog from public.trc_gift_programmes
  where code = v_programme_code and is_active
  limit 1;
  if not found then raise exception 'gift programme not found'; end if;

  if v_prog.host_share_authorised then
    if v_host is null then raise exception 'host required for hosted programme split'; end if;
  else
    v_host := null;
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(v_beneficiary);
  if v_host is not null then
    perform public.trc_coin_ensure_member_classifications(v_host);
  end if;

  select coalesce(p.balance, 0) into v_ordinary_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if v_ordinary_bal < v_amount then
    raise exception 'insufficient Ordinary TRC Coin (Promotional and Withdrawable Prize cannot fund gifts)';
  end if;

  v_platform_amt := round(v_amount * v_prog.platform_bps / 10000.0, 4);
  if v_prog.host_share_authorised then
    v_host_amt := round(v_amount * v_prog.host_bps / 10000.0, 4);
  end if;
  v_ben_amt := v_amount - v_platform_amt - v_host_amt;
  if v_ben_amt < 0 then raise exception 'invalid gift split'; end if;

  v_ref := 'gift:' || v_uid::text || ':' || v_idem;
  v_postings := jsonb_build_array(
    jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_amount,
      'reason', 'gift_debit'
    ),
    jsonb_build_object(
      'account_code', 'platform:trc_coin:fee',
      'amount', v_platform_amt,
      'reason', 'gift_platform_fee'
    ),
    jsonb_build_object(
      'account_code', 'user:' || v_beneficiary::text || ':trc_coin:withdrawable_prize',
      'amount', v_ben_amt,
      'reason', 'gift_beneficiary'
    )
  );

  if v_host is not null and v_host_amt > 0 then
    v_postings := v_postings || jsonb_build_array(
      jsonb_build_object(
        'account_code', 'user:' || v_host::text || ':trc_coin:withdrawable_prize',
        'amount', v_host_amt,
        'reason', 'gift_host'
      )
    );
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'gift:' || v_idem,
    'actor_user_id', v_uid,
    'reason', 'trc_gift',
    'metadata', jsonb_build_object(
      'beneficiary_profile_id', v_beneficiary,
      'posted_by_user_id', v_posted_by,
      'host_user_id', v_host,
      'programme_code', v_prog.code,
      'public_anonymous', v_anon,
      'box_event_id', p_payload->>'box_event_id',
      'box_application_id', p_payload->>'box_application_id',
      'content_type', p_payload->>'content_type',
      'content_id', p_payload->>'content_id',
      'host_page_type', p_payload->>'host_page_type',
      'host_page_id', p_payload->>'host_page_id'
    ),
    'postings', v_postings
  ));

  v_txn_id := (v_txn->>'transaction_id')::uuid;
  if v_txn_id is null then
    select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;
  end if;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    posted_by_user_id, host_user_id, programme_id, content_type, content_id,
    box_event_id, box_application_id, host_page_type, host_page_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous, ledger_transaction_id
  ) values (
    v_ref, v_idem, v_uid, v_beneficiary,
    v_posted_by, v_host, v_prog.id,
    nullif(p_payload->>'content_type', ''),
    nullif(p_payload->>'content_id', '')::uuid,
    nullif(p_payload->>'box_event_id', '')::uuid,
    nullif(p_payload->>'box_application_id', '')::uuid,
    nullif(p_payload->>'host_page_type', ''),
    nullif(p_payload->>'host_page_id', '')::uuid,
    v_amount, v_platform_amt, v_host_amt, v_ben_amt,
    v_prog.platform_bps, v_prog.host_bps, v_prog.beneficiary_bps,
    v_anon, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_gift_id;

  if v_gift_id is null then
    select id into v_gift_id from public.trc_gifts where idempotency_key = v_idem;
  end if;

  if nullif(p_payload->>'box_application_id', '') is not null then
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, ledger_transaction_id, actor_user_id, metadata
    )
    select
      a.event_id, a.id, 'trc_gift', v_amount, v_txn_id, v_uid,
      jsonb_build_object('gift_id', v_gift_id, 'beneficiary_amount', v_ben_amt)
    from public.box_applications a
    where a.id = (p_payload->>'box_application_id')::uuid;

    update public.box_applications
    set support_trc_coins = coalesce(support_trc_coins, 0) + v_amount
    where id = (p_payload->>'box_application_id')::uuid;
  end if;

  perform public.trc_notify(
    v_beneficiary,
    case when v_anon then null else v_uid end,
    'gift_received',
    'You received a TRC gift',
    case when v_anon then 'An anonymous member sent you a gift' else 'You received a TRC Coin gift' end,
    'trc_gifts',
    v_gift_id,
    jsonb_build_object(
      'gross_amount', v_amount,
      'beneficiary_amount', v_ben_amt,
      'public_anonymous', v_anon,
      'sender_user_id', v_uid
    ),
    'gift_notify:' || v_idem
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'reference', v_ref,
    'idempotent', false,
    'platform_fee_amount', v_platform_amt,
    'host_amount', v_host_amt,
    'beneficiary_amount', v_ben_amt,
    'ledger_transaction_id', v_txn_id
  );
end;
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

  perform set_config('trc.finance_rpc', '1', true);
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

-- Also patch raffle sponsorship contribute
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
  v_funded_by uuid := coalesce(nullif(p_payload->>'funded_by_user_id', '')::uuid, v_uid);
  v_role text;
  v_perm text;
  v_bal numeric(24,4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_id uuid;
  v_draw public.trc_raffle_draws%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'amount required'; end if;
  if v_sponsor_id is null and v_sponsor_profile is null then
    raise exception 'sponsor identity required';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = v_draw_id for update;
  if not found then raise exception 'draw not found'; end if;

  perform public.trc_raffle_freeze_fee(v_draw_id);

  select role into v_role from public.profiles where id = v_uid;
  if v_role = 'moderator' then
    raise exception 'ordinary moderators cannot post sponsorships';
  end if;

  if v_role = 'gifter'
     and v_funded_by = v_uid
     and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
  elsif exists (
      select 1 from public.profiles p
      where p.id = v_uid and p.is_destiny_helper = true
    )
    and v_funded_by = v_uid
    and (v_sponsor_profile = v_uid or v_sponsor_profile is null) then
    v_perm := 'sponsor_own';
  elsif v_role in ('mumcy_imisi', 'chief_moderator', 'gifter')
        or exists (select 1 from public.profiles p where p.id = v_uid and p.is_destiny_helper) then
    v_perm := 'post_for_sponsor';
    if v_role = 'mumcy_imisi' and v_funded_by = v_uid and v_sponsor_profile = v_uid then
      raise exception 'platform host cannot sponsor as themselves';
    end if;
    if v_role = 'chief_moderator' and not exists (
      select 1 from public.trc_raffle_sponsor_permissions p
      where p.actor_user_id = v_uid
        and p.permission = 'post_for_sponsor'
        and p.revoked_at is null
        and (p.scope = 'global' or p.raffle_draw_id = v_draw_id)
    ) then
      raise exception 'chief moderator intermediary power not granted';
    end if;
  else
    raise exception 'not authorised to sponsor';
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
        'amount', -v_amount,
        'reason', 'raffle_sponsorship_debit'
      ),
      jsonb_build_object(
        'account_code', 'platform:trc_coin:raffle_pool',
        'amount', v_amount,
        'reason', 'raffle_sponsorship_credit'
      )
    )
  ));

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

  update public.trc_raffle_draws
  set sponsorship_pool = coalesce(sponsorship_pool, 0) + v_amount,
      prize_pool = coalesce(prize_pool, 0) + v_amount
  where id = v_draw_id;

  perform public.trc_raffle_recompute_lead_sponsors(v_draw_id);

  return jsonb_build_object(
    'sponsorship_id', v_id,
    'reference', v_ref,
    'amount', v_amount,
    'permission_used', v_perm
  );
end;
$$;

revoke all on function public.trc_coin_convert_prize_to_ordinary(numeric, text) from public, anon;
grant execute on function public.trc_coin_convert_prize_to_ordinary(numeric, text) to authenticated;
revoke all on function public.trc_send_gift(jsonb) from public, anon;
grant execute on function public.trc_send_gift(jsonb) to authenticated;
revoke all on function public.trc_claim_daily_promotional() from public, anon;
grant execute on function public.trc_claim_daily_promotional() to authenticated;
revoke all on function public.trc_campaign_grant_reward(uuid, uuid) from public, anon;
grant execute on function public.trc_campaign_grant_reward(uuid, uuid) to authenticated, service_role;
revoke all on function public.trc_raffle_sponsor_contribute(jsonb) from public, anon;
grant execute on function public.trc_raffle_sponsor_contribute(jsonb) to authenticated;
