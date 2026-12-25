-- TRC Daily Bonus classification and the daily 20 TRC claim.
-- Daily Bonus cannot be sold, transferred, used in Ajo or used for raffles.
ALTER TABLE public.trc_coin_accounts
  DROP CONSTRAINT IF EXISTS trc_coin_accounts_account_kind_chk;
ALTER TABLE public.trc_coin_accounts
  ADD CONSTRAINT trc_coin_accounts_account_kind_chk
  CHECK (account_kind = ANY (ARRAY[
    'treasury','treasury_reservation','user','user_escrow','user_promotional',
    'user_withdrawable_prize','user_referral','user_daily_bonus','trader',
    'trader_escrow','p2p_escrow','raffle_pool','prize_payable','platform_fee',
    'promotional_allocation','opening_contra','mint_contra','system','company',
    'ad_prize_reserve','dm_escrow','burned'
  ]));

ALTER TABLE public.trc_daily_promotional_claims
  ADD COLUMN IF NOT EXISTS classification text NOT NULL DEFAULT 'promotional';
ALTER TABLE public.trc_daily_promotional_claims
  DROP CONSTRAINT IF EXISTS trc_daily_promotional_claims_classification_check;
ALTER TABLE public.trc_daily_promotional_claims
  ADD CONSTRAINT trc_daily_promotional_claims_classification_check
  CHECK (classification IN ('promotional','daily_bonus'));

ALTER TABLE public.trc_daily_promotional_claims
  DROP CONSTRAINT IF EXISTS trc_daily_promotional_claims_amount_check;
ALTER TABLE public.trc_daily_promotional_claims
  ADD CONSTRAINT trc_daily_promotional_claims_amount_check
  CHECK (
    (classification = 'promotional' AND amount = 5)
    OR (classification = 'daily_bonus' AND amount = 20)
  );

CREATE OR REPLACE FUNCTION private.trc_coin_ensure_daily_bonus_account(p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user id required';
  END IF;

  INSERT INTO public.trc_coin_accounts
    (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  VALUES (
    'user:' || p_user_id::text || ':trc_coin:daily_bonus',
    p_user_id,
    'user_daily_bonus',
    'trc_coin',
    false,
    jsonb_build_object(
      'classification', 'daily_bonus',
      'withdrawable', false,
      'raffle_allowed', false,
      'ajo_allowed', false,
      'allowed_use', 'game_wagers'
    )
  )
  ON CONFLICT (code) DO NOTHING;

  SELECT id INTO v_id
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin:daily_bonus';

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'daily bonus account could not be created';
  END IF;

  INSERT INTO public.trc_coin_balance_projections (account_id, balance)
  VALUES (v_id, 0)
  ON CONFLICT (account_id) DO NOTHING;

  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trc_claim_daily_bonus()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_day date := public.trc_lagos_today();
  v_existing public.trc_daily_promotional_claims%rowtype;
  v_txn jsonb;
  v_txn_id uuid;
  v_ref text;
  v_daily_account_id uuid;
  v_treasury_balance numeric(24,4) := 0;
  v_amount numeric(24,4) := 20;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':daily-promo:' || v_day::text, 0)
  );

  SELECT * INTO v_existing
  FROM public.trc_daily_promotional_claims
  WHERE user_id = v_uid AND claim_day = v_day;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'claim_id', v_existing.id,
      'claim_day', v_day,
      'amount', v_existing.amount,
      'classification', v_existing.classification,
      'idempotent', true,
      'withdrawable', false,
      'raffle_allowed', false,
      'ajo_allowed', false
    );
  END IF;

  PERFORM public.trc_coin_ensure_member_classifications(v_uid);
  v_daily_account_id := private.trc_coin_ensure_daily_bonus_account(v_uid);

  SELECT coalesce(bp.balance, 0) INTO v_treasury_balance
  FROM public.trc_coin_accounts a
  LEFT JOIN public.trc_coin_balance_projections bp ON bp.account_id = a.id
  WHERE a.code = 'platform:trc_coin:treasury'
  FOR UPDATE OF a;

  IF coalesce(v_treasury_balance, 0) < v_amount THEN
    RAISE EXCEPTION 'daily bonus treasury exhausted';
  END IF;

  v_ref := 'daily-bonus:' || v_uid::text || ':' || v_day::text;
  PERFORM set_config('trc.finance_rpc', '1', true);

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'reason', 'daily_bonus_claim',
    'source_tag', 'daily_bonus',
    'metadata', jsonb_build_object(
      'claim_day', v_day,
      'timezone', 'Africa/Lagos',
      'amount', v_amount,
      'classification', 'daily_bonus',
      'withdrawable', false,
      'raffle_allowed', false,
      'ajo_allowed', false,
      'allowed_use', 'game_wagers'
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', -v_amount,
        'reason', 'daily_bonus_treasury_debit'
      ),
      jsonb_build_object(
        'account_id', v_daily_account_id,
        'amount', v_amount,
        'reason', 'daily_bonus_claim'
      )
    )
  ));

  SELECT id INTO v_txn_id
  FROM public.trc_coin_transactions
  WHERE reference = v_ref
  LIMIT 1;

  INSERT INTO public.trc_daily_promotional_claims
    (user_id, claim_day, amount, ledger_transaction_id, classification)
  VALUES
    (v_uid, v_day, v_amount, v_txn_id, 'daily_bonus')
  ON CONFLICT (user_id, claim_day) DO NOTHING
  RETURNING * INTO v_existing;

  IF v_existing.id IS NULL THEN
    SELECT * INTO v_existing
    FROM public.trc_daily_promotional_claims
    WHERE user_id = v_uid AND claim_day = v_day;
    IF v_existing.id IS NULL THEN
      RAISE EXCEPTION 'daily bonus claim already taken for Africa/Lagos day';
    END IF;
    RETURN jsonb_build_object(
      'claim_id', v_existing.id,
      'claim_day', v_day,
      'amount', v_existing.amount,
      'classification', v_existing.classification,
      'idempotent', true,
      'withdrawable', false,
      'raffle_allowed', false,
      'ajo_allowed', false
    );
  END IF;

  RETURN jsonb_build_object(
    'claim_id', v_existing.id,
    'claim_day', v_day,
    'amount', v_amount,
    'classification', 'daily_bonus',
    'idempotent', coalesce((v_txn->>'replayed')::boolean, false),
    'withdrawable', false,
    'raffle_allowed', false,
    'ajo_allowed', false
  );
END;
$function$;

create or replace function public.trc_claim_daily_promotional()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := public.trc_lagos_today();
  v_existing uuid;
  v_existing_amount numeric(24,4);
  v_existing_classification text;
  v_txn jsonb;
  v_txn_id uuid;
  v_ref text;
  v_alloc_bal numeric(24,4);
  v_amount numeric(24,4) := 5;
begin
  if v_uid is null then raise exception 'authentication required'; end if;

  -- Serialize same-user same-Lagos-day claims before reading/writing money.
  perform pg_advisory_xact_lock(
    hashtextextended(v_uid::text || ':daily-promo:' || v_day::text, 0)
  );

  select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
  from public.trc_daily_promotional_claims
  where user_id = v_uid and claim_day = v_day;

  if v_existing is not null then
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', coalesce(v_existing_classification, 'promotional'),
      'idempotent', true
    );
  end if;

  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_alloc_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'platform:trc_coin:promotional_allocation'
  for update of a;

  if v_alloc_bal < v_amount then
    raise exception 'promotional allocation exhausted';
  end if;

  v_ref := 'daily-promo:' || v_uid::text || ':' || v_day::text;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'reason', 'daily_promotional_claim',
    'metadata', jsonb_build_object(
      'claim_day', v_day,
      'timezone', 'Africa/Lagos',
      'amount', v_amount,
      'classification', 'promotional'
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:promotional_allocation',
        'amount', -v_amount,
        'reason', 'daily_promotional_claim_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || v_uid::text || ':trc_coin:promotional',
        'amount', v_amount,
        'reason', 'daily_promotional_claim'
      )
    )
  ));

  select id into v_txn_id from public.trc_coin_transactions where reference = v_ref limit 1;

  insert into public.trc_daily_promotional_claims (user_id, claim_day, amount, ledger_transaction_id, classification)
  values (v_uid, v_day, v_amount, v_txn_id, 'promotional')
  on conflict (user_id, claim_day) do nothing
  returning id into v_existing;

  if v_existing is null then
    -- Lost the insert race after advisory lock release edge; return committed claim.
    select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is null then
      raise exception 'daily promotional claim already taken for Africa/Lagos day';
    end if;
    return jsonb_build_object(
      'claim_id', v_existing,
      'claim_day', v_day,
      'amount', coalesce(v_existing_amount, v_amount),
      'classification', coalesce(v_existing_classification, 'promotional'),
      'idempotent', true
    );
  end if;

  return jsonb_build_object(
    'claim_id', v_existing,
    'claim_day', v_day,
    'amount', v_amount,
    'classification', 'promotional',
    'idempotent', coalesce((v_txn->>'replayed')::boolean, false)
  );
exception
  when unique_violation then
    select id, amount, classification into v_existing, v_existing_amount, v_existing_classification
    from public.trc_daily_promotional_claims
    where user_id = v_uid and claim_day = v_day;
    if v_existing is not null then
      return jsonb_build_object(
        'claim_id', v_existing,
        'claim_day', v_day,
        'amount', coalesce(v_existing_amount, 5),
        'classification', coalesce(v_existing_classification, 'promotional'),
        'idempotent', true
      );
    end if;
    raise exception 'daily promotional claim already taken for Africa/Lagos day';
end;
$$;

CREATE OR REPLACE FUNCTION public.trc_daily_claim_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_day date := public.trc_lagos_today();
  v_existing public.trc_daily_promotional_claims%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  SELECT * INTO v_existing
  FROM public.trc_daily_promotional_claims
  WHERE user_id = v_uid AND claim_day = v_day;

  RETURN jsonb_build_object(
    'claim_day', v_day,
    'timezone', 'Africa/Lagos',
    'available', v_existing.id IS NULL,
    'claimed', v_existing.id IS NOT NULL,
    'amount', coalesce(v_existing.amount, 20),
    'classification', coalesce(v_existing.classification, 'daily_bonus'),
    'withdrawable', false,
    'raffle_allowed', false,
    'ajo_allowed', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.trc_coin_wallet_summary(p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := coalesce(p_user_id, auth.uid());
  v_ordinary numeric(24,4) := 0;
  v_promo numeric(24,4) := 0;
  v_prize numeric(24,4) := 0;
  v_referral numeric(24,4) := 0;
  v_daily_bonus numeric(24,4) := 0;
  v_user_escrow numeric(24,4) := 0;
  v_trader_available numeric(24,4) := 0;
  v_trader_escrow numeric(24,4) := 0;
  v_purchased numeric(24,4) := 0;
  v_received numeric(24,4) := 0;
  v_transferred numeric(24,4) := 0;
  v_is_trader boolean := false;
  v_trader jsonb := null;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'sign in required'; END IF;

  IF auth.role() IS DISTINCT FROM 'service_role'
     AND auth.uid() IS DISTINCT FROM v_uid
     AND NOT private.is_platform_owner() THEN
    RAISE EXCEPTION 'cannot view another user wallet';
  END IF;

  PERFORM public.trc_coin_ensure_member_classifications(v_uid);
  PERFORM private.trc_coin_ensure_daily_bonus_account(v_uid);

  SELECT coalesce(p.balance, 0) INTO v_ordinary
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin';

  SELECT coalesce(p.balance, 0) INTO v_promo
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:promotional';

  SELECT coalesce(p.balance, 0) INTO v_prize
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:withdrawable_prize';

  SELECT coalesce(p.balance, 0) INTO v_referral
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:referral';

  SELECT coalesce(p.balance, 0) INTO v_daily_bonus
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:daily_bonus';

  SELECT coalesce(p.balance, 0) INTO v_user_escrow
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:escrow';

  SELECT EXISTS (
    SELECT 1 FROM public.trc_trader_profiles tp
    WHERE tp.user_id = v_uid AND tp.status = 'approved'
  ) INTO v_is_trader;

  IF v_is_trader THEN
    PERFORM public.trc_coin_ensure_user_accounts(v_uid, true);
    SELECT coalesce(p.balance, 0) INTO v_trader_available
    FROM public.trc_coin_accounts a
    JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
    WHERE a.code = 'trader:' || v_uid::text || ':trc_coin';
    SELECT coalesce(p.balance, 0) INTO v_trader_escrow
    FROM public.trc_coin_accounts a
    JOIN public.trc_coin_balance_projections p ON p.account_id = a.id
    WHERE a.code = 'trader:' || v_uid::text || ':trc_coin:escrow';
    v_trader := jsonb_build_object(
      'available', coalesce(v_trader_available, 0),
      'escrow_locked', coalesce(v_trader_escrow, 0),
      'reserved', 0
    );
  END IF;

  SELECT coalesce(sum(e.amount), 0) INTO v_purchased
  FROM public.trc_coin_entries e
  JOIN public.trc_coin_accounts a ON a.id = e.account_id
  WHERE a.owner_user_id = v_uid AND e.amount > 0
    AND e.reason IN ('wholesale_purchase', 'purchase_settlement');

  SELECT coalesce(sum(e.amount), 0) INTO v_received
  FROM public.trc_coin_entries e
  JOIN public.trc_coin_accounts a ON a.id = e.account_id
  WHERE a.owner_user_id = v_uid AND e.amount > 0
    AND e.reason IN (
      'p2p_release', 'treasury_transfer', 'raffle_prize', 'trade_settlement',
      'gift_beneficiary', 'gift_host', 'daily_promotional_claim',
      'campaign_promotional_reward', 'prize_to_ordinary_credit',
      'referral_campaign_reward'
    );

  SELECT coalesce(sum(-e.amount), 0) INTO v_transferred
  FROM public.trc_coin_entries e
  JOIN public.trc_coin_accounts a ON a.id = e.account_id
  WHERE a.owner_user_id = v_uid AND e.amount < 0
    AND e.reason IN (
      'p2p_escrow_lock', 'raffle_entry', 'treasury_buyback', 'trade_settlement',
      'gift_debit', 'prize_to_ordinary_debit', 'raffle_entry_ordinary',
      'raffle_entry_promotional', 'sponsored_raffle_referral_entry'
    );

  RETURN jsonb_build_object(
    'user_id', v_uid,
    'asset_unit', 'trc_coin',
    'available', coalesce(v_ordinary, 0),
    'escrow_locked', coalesce(v_user_escrow, 0),
    'reserved', 0,
    'lifetime_purchased', coalesce(v_purchased, 0),
    'lifetime_received', coalesce(v_received, 0),
    'lifetime_transferred', coalesce(v_transferred, 0),
    'user', jsonb_build_object(
      'available', coalesce(v_ordinary, 0),
      'escrow_locked', coalesce(v_user_escrow, 0),
      'reserved', 0
    ),
    'classifications', jsonb_build_object(
      'ordinary', coalesce(v_ordinary, 0),
      'promotional', coalesce(v_promo, 0),
      'withdrawable_prize', coalesce(v_prize, 0),
      'referral', coalesce(v_referral, 0),
      'daily_bonus', coalesce(v_daily_bonus, 0)
    ),
    'trader', v_trader
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.trc_p2p_create_order(p_offer_id uuid, p_coin_qty numeric, p_expected_rate numeric, p_idempotency_key text, p_payment_method text DEFAULT NULL::text, p_trade_details jsonb DEFAULT '{}'::jsonb)
 RETURNS trc_p2p_orders
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_offer public.trc_trader_offers;
  v_trader public.trc_trader_profiles;
  v_trader_profile_row public.profiles;
  v_customer_profile_row public.profiles;
  v_direction text;
  v_escrow_owner uuid;
  v_accounts jsonb;
  v_escrow_code text;
  v_wallet_code text;
  v_withdrawable_balance numeric(24,4) := 0;
  v_result jsonb;
  v_lock_txn_id uuid := null;
  v_row public.trc_p2p_orders;
  v_fiat numeric(24, 2);
  v_method text := nullif(trim(p_payment_method), '');
  v_key text := nullif(trim(p_idempotency_key), '');
  v_details jsonb := coalesce(p_trade_details, '{}'::jsonb);
  v_recipient_handle text;
  v_sender_handle text;
  v_trader_tiktok text;
  v_trader_whatsapp text;
  v_customer_whatsapp text;
  v_trader_settlement jsonb;
  v_customer_settlement jsonb;
  v_asset_label text;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if v_key is null then raise exception 'idempotency key required'; end if;

  select * into v_row from public.trc_p2p_orders where idempotency_key = v_key for update;
  if found then
    if v_row.customer_user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return v_row;
  end if;

  select * into v_offer from public.trc_trader_offers where id = p_offer_id for update;
  if not found or v_offer.status <> 'active' then raise exception 'offer unavailable'; end if;
  if v_offer.asset_unit not in ('trc_coin', 'tiktok_coin') then
    raise exception 'unsupported marketplace asset';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_offer.trader_user_id::text || ':' || v_offer.asset_unit, 0));

  if abs(v_offer.rate_ngn - p_expected_rate) > 0.0001 then
    raise exception 'rate changed; refresh and confirm again';
  end if;

  select * into v_trader from public.trc_trader_profiles where id = v_offer.trader_profile_id;
  if v_trader.status <> 'approved' then raise exception 'trader not approved'; end if;
  if v_offer.trader_user_id = v_uid then raise exception 'cannot trade with yourself'; end if;

  if p_coin_qty is null or p_coin_qty <= 0 then
    raise exception 'quantity must be positive';
  end if;
  if p_coin_qty < v_offer.min_qty or (v_offer.max_qty is not null and p_coin_qty > v_offer.max_qty) then
    raise exception 'quantity outside offer limits';
  end if;

  if v_method is null then
    raise exception 'payment method required';
  end if;
  if jsonb_typeof(v_offer.payment_methods) <> 'array'
     or not exists (
       select 1
       from jsonb_array_elements_text(v_offer.payment_methods) as m(val)
       where m.val = v_method
     ) then
    raise exception 'payment method not permitted by this offer';
  end if;

  select * into v_trader_profile_row from public.profiles where id = v_offer.trader_user_id;
  select * into v_customer_profile_row from public.profiles where id = v_uid;

  v_direction := case when v_offer.side = 'sell' then 'user_buys' else 'user_sells' end;
  v_escrow_owner := case when v_direction = 'user_buys' then v_offer.trader_user_id else v_uid end;
  v_fiat := round(p_coin_qty * v_offer.rate_ngn, 2);
  IF v_offer.asset_unit = 'trc_coin'
     AND v_offer.fiat_currency = 'NGN'
     AND v_direction = 'user_sells'
     AND v_fiat < 1000 THEN
    RAISE EXCEPTION 'Minimum TRC Coin withdrawal is ₦1,000. Increase the coin quantity or choose another offer.';
  END IF;

  v_trader_tiktok := coalesce(
    nullif(trim(v_trader.settlement_json->>'tiktok_handle'), ''),
    nullif(trim(v_trader.contact_json->>'tiktok_handle'), ''),
    nullif(trim(v_trader_profile_row.tiktok_handle), '')
  );

  v_recipient_handle := coalesce(
    nullif(trim(v_details->>'recipient_tiktok_handle'), ''),
    nullif(trim(v_details->>'tiktok_handle'), ''),
    nullif(trim(v_customer_profile_row.tiktok_handle), '')
  );
  v_sender_handle := coalesce(
    nullif(trim(v_details->>'sender_tiktok_handle'), ''),
    nullif(trim(v_details->>'tiktok_handle'), ''),
    nullif(trim(v_customer_profile_row.tiktok_handle), '')
  );

  v_trader_whatsapp := coalesce(
    nullif(trim(v_trader.settlement_json->>'whatsapp_number'), ''),
    nullif(trim(v_trader.contact_json->>'whatsapp_number'), ''),
    nullif(trim(v_trader.contact_json->>'phone'), '')
  );
  v_customer_whatsapp := nullif(trim(v_details->>'whatsapp_number'), '');

  if v_trader_whatsapp is not null then
    if v_trader_whatsapp !~ '^(\+|00|0)'
       and regexp_replace(v_trader_whatsapp,'[^0-9]','','g') not like '234%' then
      raise exception 'Trader WhatsApp number must include an international country code or a Nigerian local prefix';
    end if;
    v_trader_whatsapp := regexp_replace(v_trader_whatsapp,'[^0-9]','','g');
    if v_trader_whatsapp like '00%' then
      v_trader_whatsapp := substring(v_trader_whatsapp from 3);
    elsif v_trader_whatsapp like '0%' then
      v_trader_whatsapp := '234'||substring(v_trader_whatsapp from 2);
    end if;
    v_trader_whatsapp := '+'||v_trader_whatsapp;
  end if;

  if v_customer_whatsapp is not null then
    if v_customer_whatsapp !~ '^(\+|00|0)'
       and regexp_replace(v_customer_whatsapp,'[^0-9]','','g') not like '234%' then
      raise exception 'Customer WhatsApp number must include an international country code or a Nigerian local prefix';
    end if;
    v_customer_whatsapp := regexp_replace(v_customer_whatsapp,'[^0-9]','','g');
    if v_customer_whatsapp like '00%' then
      v_customer_whatsapp := substring(v_customer_whatsapp from 3);
    elsif v_customer_whatsapp like '0%' then
      v_customer_whatsapp := '234'||substring(v_customer_whatsapp from 2);
    end if;
    v_customer_whatsapp := '+'||v_customer_whatsapp;
  end if;

  if v_offer.asset_unit = 'trc_coin'
     and (v_trader_whatsapp is null
       or length(regexp_replace(v_trader_whatsapp,'[^0-9]','','g')) not between 8 and 15) then
    raise exception 'This trader has not added a valid WhatsApp number yet. Please choose another offer or ask the trader to update their contact details.';
  end if;
  if v_offer.asset_unit = 'trc_coin'
     and (v_customer_whatsapp is null
       or length(regexp_replace(v_customer_whatsapp,'[^0-9]','','g')) not between 8 and 15) then
    raise exception 'Enter a valid WhatsApp number with country code so the trader can contact you about this order.';
  end if;

  if v_offer.asset_unit = 'trc_coin' then
    if v_direction = 'user_buys' then
      if coalesce(v_offer.available_qty, 0) < p_coin_qty then
        raise exception 'insufficient offer inventory';
      end if;
      v_accounts := public.trc_coin_ensure_user_accounts(v_offer.trader_user_id, true);
      v_wallet_code := v_accounts->>'wallet_code';
      v_escrow_code := v_accounts->>'escrow_code';
    else
      if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
        raise exception 'insufficient trader buy capacity';
      end if;
      perform public.trc_coin_ensure_member_classifications(v_uid);
      v_accounts := public.trc_coin_ensure_user_accounts(v_uid, false);
      v_wallet_code := 'user:' || v_uid::text || ':trc_coin:withdrawable_prize';
      select coalesce(bp.balance, 0) into v_withdrawable_balance from public.trc_coin_accounts a left join public.trc_coin_balance_projections bp on bp.account_id = a.id where a.code = v_wallet_code;
      if p_coin_qty > coalesce(v_withdrawable_balance, 0) then raise exception 'Requested quantity exceeds your withdrawable prize balance (available: % TRC)', coalesce(v_withdrawable_balance, 0); end if;
      v_escrow_code := v_accounts->>'escrow_code';
    end if;

    perform set_config('trc.finance_rpc', '1', true);
    v_result := public.trc_coin_post_transaction(jsonb_build_object(
      'idempotency_key', v_key || ':lock',
      'reference', 'P2P-LOCK-' || md5(v_key),
      'reason', 'p2p_escrow_lock',
      'source_tag', 'coin_trader_escrow_lock',
      'actor_user_id', v_uid,
      'counterparty_user_id', v_offer.trader_user_id,
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', v_wallet_code, 'amount', -p_coin_qty),
        jsonb_build_object('account_code', v_escrow_code, 'amount', p_coin_qty)
      )
    ));
    v_lock_txn_id := (v_result->>'transaction_id')::uuid;
  else
    -- TikTok Coin P2P order: reserves offer inventory/buy capacity and tracks bilateral escrow without TRC ledger minting.
    if v_direction = 'user_buys' then
      if coalesce(v_offer.available_qty, 0) < p_coin_qty then
        raise exception 'insufficient offer inventory';
      end if;
      if v_recipient_handle is null then
        raise exception 'recipient TikTok @handle is required for TikTok Coin purchases';
      end if;
    else
      if coalesce(v_offer.buy_capacity, 0) < p_coin_qty then
        raise exception 'insufficient trader buy capacity';
      end if;
      if v_sender_handle is null then
        raise exception 'your TikTok @handle is required when selling TikTok Coins';
      end if;
    end if;
    v_escrow_code := 'external:tiktok_coin:p2p';
  end if;

  if v_direction = 'user_buys' then
    update public.trc_trader_offers
    set available_qty = available_qty - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(available_qty, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient offer inventory (concurrent)';
    end if;
  else
    update public.trc_trader_offers
    set buy_capacity = buy_capacity - p_coin_qty,
        updated_at = now()
    where id = p_offer_id
      and coalesce(buy_capacity, 0) >= p_coin_qty;
    if not found then
      raise exception 'insufficient buy capacity (concurrent)';
    end if;
  end if;

  v_trader_settlement := jsonb_strip_nulls(jsonb_build_object(
    'bank_name', v_trader.settlement_json->>'bank_name',
    'account_number', v_trader.settlement_json->>'account_number',
    'account_name', v_trader.settlement_json->>'account_name',
    'wallet_tag', v_trader.settlement_json->>'wallet_tag',
    'tiktok_handle', v_trader_tiktok,
    'whatsapp_number', v_trader_whatsapp,
    'instructions', v_trader.settlement_json->>'instructions'
  ));

  v_customer_settlement := jsonb_strip_nulls(jsonb_build_object(
    'recipient_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_buys' then v_recipient_handle else null end,
    'sender_tiktok_handle', case when v_offer.asset_unit = 'tiktok_coin' and v_direction = 'user_sells' then v_sender_handle else null end,
    'bank_name', nullif(trim(v_details->>'bank_name'), ''),
    'account_number', nullif(trim(v_details->>'account_number'), ''),
    'account_name', nullif(trim(v_details->>'account_name'), ''),
    'whatsapp_number', case when v_offer.asset_unit = 'trc_coin' then v_customer_whatsapp else null end,
    'wallet_tag', nullif(trim(v_details->>'wallet_tag'), ''),
    'note', nullif(trim(v_details->>'note'), '')
  ));

  begin
    insert into public.trc_p2p_orders (
      offer_id, direction, trader_user_id, customer_user_id, asset_unit, coin_qty,
      quoted_rate_ngn, fiat_total, fiat_currency, payment_method, status, escrow_owner_user_id,
      escrow_account_code, payment_window_expires_at, terms_snapshot, delivery_details,
      lock_txn_id, idempotency_key, capacity_restored
    ) values (
      p_offer_id, v_direction, v_offer.trader_user_id, v_uid, v_offer.asset_unit, p_coin_qty,
      v_offer.rate_ngn, v_fiat, v_offer.fiat_currency, v_method, 'payment_pending', v_escrow_owner,
      v_escrow_code, now() + make_interval(mins => v_offer.payment_window_minutes),
      jsonb_build_object(
        'terms', v_offer.terms_text,
        'rate', v_offer.rate_ngn,
        'asset_unit', v_offer.asset_unit,
        'fiat_currency', v_offer.fiat_currency,
        'trader_settlement', v_trader_settlement,
        'customer_settlement', v_customer_settlement
      ),
      jsonb_build_object(
        'asset_unit', v_offer.asset_unit,
        'trader_settlement', v_trader_settlement,
        'customer_settlement', v_customer_settlement
      ),
      v_lock_txn_id, v_key, false
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.trc_p2p_orders where idempotency_key = v_key;
    if v_row.customer_user_id is distinct from v_uid
       or v_row.offer_id is distinct from p_offer_id
       or v_row.coin_qty is distinct from p_coin_qty
       or v_row.quoted_rate_ngn is distinct from p_expected_rate
       or coalesce(v_row.payment_method, '') is distinct from coalesce(v_method, '') then
      raise exception 'idempotency key already used with different arguments';
    end if;
  end;

  v_asset_label := case when v_offer.asset_unit = 'tiktok_coin' then 'TikTok Coins' else 'TRC Coins' end;
  perform private.trc_p2p_notify_party(
    v_offer.trader_user_id,
    v_uid,
    'New P2P ' || v_asset_label || ' order',
    case
      when v_direction = 'user_buys'
        then 'A member ordered ' || trim(to_char(p_coin_qty, 'FM9999999990.##')) || ' ' || v_asset_label || ' (' || v_offer.fiat_currency || ' ' || trim(to_char(v_fiat, 'FM9999999990.00')) || ').'
      else 'A member is selling ' || trim(to_char(p_coin_qty, 'FM9999999990.##')) || ' ' || v_asset_label || ' (' || v_offer.fiat_currency || ' ' || trim(to_char(v_fiat, 'FM9999999990.00')) || ').'
    end,
    v_row.id,
    '/trader/orders',
    'p2p-created:' || v_row.id::text
  );

  return v_row;
end;
$function$;

REVOKE ALL ON FUNCTION private.trc_coin_ensure_daily_bonus_account(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trc_claim_daily_bonus() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_claim_daily_bonus() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_claim_daily_promotional() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_claim_daily_promotional() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_daily_claim_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_daily_claim_status() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_coin_wallet_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_coin_wallet_summary(uuid) TO authenticated, service_role;