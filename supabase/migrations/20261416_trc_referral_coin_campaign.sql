-- 20261416: TRC referral campaign and restricted Referral TRC wallet.
-- Referral TRC is non-withdrawable, cannot be transferred or used in Ajo/ordinary raffles.
-- It is permitted only for explicitly supported game/shop/room spend paths and
-- coin-entry platform-sponsored raffles.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_campaign_count integer NOT NULL DEFAULT 0;
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS referral_code text
  GENERATED ALWAYS AS ('TRC' || upper(substr(replace(id::text, '-', ''), 1, 16))) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_uidx
  ON public.profiles (referral_code);
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_referral_campaign_count_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_referral_campaign_count_check CHECK (referral_campaign_count >= 0);

ALTER TABLE public.trc_coin_accounts
  DROP CONSTRAINT IF EXISTS trc_coin_accounts_account_kind_chk;
ALTER TABLE public.trc_coin_accounts
  ADD CONSTRAINT trc_coin_accounts_account_kind_chk
  CHECK (account_kind = ANY (ARRAY[
    'treasury','treasury_reservation','user','user_escrow','user_promotional',
    'user_withdrawable_prize','user_referral','trader','trader_escrow','p2p_escrow',
    'raffle_pool','prize_payable','platform_fee','promotional_allocation',
    'opening_contra','mint_contra','system','company','ad_prize_reserve','dm_escrow','burned'
  ]));

CREATE TABLE IF NOT EXISTS public.trc_referral_coin_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  milestone_count integer NOT NULL CHECK (milestone_count >= 10 AND milestone_count % 10 = 0),
  reward_amount numeric(24,4) NOT NULL DEFAULT 1000 CHECK (reward_amount = 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  idempotency_key text NOT NULL UNIQUE,
  ledger_transaction_id uuid REFERENCES public.trc_coin_transactions(id),
  attempt_count integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE (referrer_user_id, milestone_count)
);
CREATE INDEX IF NOT EXISTS trc_referral_coin_rewards_user_idx
  ON public.trc_referral_coin_rewards (referrer_user_id, milestone_count DESC);
ALTER TABLE public.trc_referral_coin_rewards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS trc_referral_coin_rewards_read_own
  ON public.trc_referral_coin_rewards;
CREATE POLICY trc_referral_coin_rewards_read_own
  ON public.trc_referral_coin_rewards
  FOR SELECT TO authenticated
  USING (referrer_user_id = (SELECT auth.uid()));
GRANT SELECT ON public.trc_referral_coin_rewards TO authenticated;
GRANT ALL ON public.trc_referral_coin_rewards TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.trc_referral_coin_rewards FROM anon, authenticated;

ALTER TABLE public.trc_platform_sponsored_raffle_entries
  ADD COLUMN IF NOT EXISTS referral_amount numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_platform_sponsored_raffle_entries
  ADD COLUMN IF NOT EXISTS ordinary_amount numeric(24,4) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION private.trc_referral_award_milestone(p_referrer_user_id uuid, p_milestone_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reward public.trc_referral_coin_rewards%rowtype;
  v_treasury_balance numeric(24,4) := 0;
  v_txn jsonb;
BEGIN
  IF p_referrer_user_id IS NULL
     OR p_milestone_count IS NULL
     OR p_milestone_count < 10
     OR mod(p_milestone_count, 10) <> 0 THEN
    RAISE EXCEPTION 'invalid referral milestone';
  END IF;

  INSERT INTO public.trc_referral_coin_rewards (
    referrer_user_id, milestone_count, reward_amount, idempotency_key
  )
  VALUES (
    p_referrer_user_id,
    p_milestone_count,
    1000,
    'referral-campaign:' || p_referrer_user_id::text || ':' || p_milestone_count::text
  )
  ON CONFLICT (referrer_user_id, milestone_count) DO NOTHING;

  SELECT * INTO v_reward
  FROM public.trc_referral_coin_rewards
  WHERE referrer_user_id = p_referrer_user_id
    AND milestone_count = p_milestone_count
  FOR UPDATE;

  IF v_reward.status = 'paid' THEN
    RETURN jsonb_build_object('status', 'paid', 'replayed', true, 'amount', v_reward.reward_amount);
  END IF;

  SELECT coalesce(bp.balance, 0) INTO v_treasury_balance
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections bp ON bp.account_id = a.id
  WHERE a.code = 'platform:trc_coin:treasury'
  FOR UPDATE OF a, bp;

  IF coalesce(v_treasury_balance, 0) < v_reward.reward_amount THEN
    UPDATE public.trc_referral_coin_rewards
    SET attempt_count = attempt_count + 1,
        last_attempt_at = now(),
        last_error = 'Awaiting sufficient platform treasury balance'
    WHERE id = v_reward.id;
    RETURN jsonb_build_object('status', 'pending', 'amount', v_reward.reward_amount);
  END IF;

  PERFORM public.trc_coin_ensure_member_classifications(p_referrer_user_id);
  PERFORM set_config('trc.finance_rpc', '1', true);

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_reward.idempotency_key,
    'reference', 'TRC-REFERRAL-' || substr(md5(v_reward.idempotency_key), 1, 20),
    'reason', 'referral_campaign_reward',
    'source_tag', 'referral_campaign',
    'actor_user_id', p_referrer_user_id,
    'metadata', jsonb_build_object(
      'milestone_count', p_milestone_count,
      'reward_amount', v_reward.reward_amount,
      'classification', 'referral',
      'withdrawable', false
    ),
    'postings', jsonb_build_array(
      jsonb_build_object(
        'account_code', 'platform:trc_coin:treasury',
        'amount', -v_reward.reward_amount,
        'reason', 'referral_campaign_treasury_debit'
      ),
      jsonb_build_object(
        'account_code', 'user:' || p_referrer_user_id::text || ':trc_coin:referral',
        'amount', v_reward.reward_amount,
        'reason', 'referral_campaign_reward'
      )
    )
  ));

  UPDATE public.trc_referral_coin_rewards
  SET status = 'paid',
      ledger_transaction_id = (v_txn->>'transaction_id')::uuid,
      attempt_count = attempt_count + 1,
      last_attempt_at = now(),
      last_error = NULL,
      paid_at = now()
  WHERE id = v_reward.id;

  RETURN jsonb_build_object(
    'status', 'paid',
    'replayed', coalesce((v_txn->>'replayed')::boolean, false),
    'amount', v_reward.reward_amount,
    'transaction_id', v_txn->>'transaction_id'
  );
EXCEPTION WHEN OTHERS THEN
  -- The failed ledger attempt is rolled back to this exception block's savepoint.
  UPDATE public.trc_referral_coin_rewards
  SET attempt_count = attempt_count + 1,
      last_attempt_at = now(),
      last_error = left(SQLERRM, 300)
  WHERE referrer_user_id = p_referrer_user_id
    AND milestone_count = p_milestone_count
    AND status = 'pending';
  RETURN jsonb_build_object('status', 'pending', 'amount', 1000, 'error', left(SQLERRM, 180));
END;
$function$;


CREATE OR REPLACE FUNCTION public.trc_coin_ensure_member_classifications(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_ordinary uuid;
  v_promo uuid;
  v_prize uuid;
  v_referral uuid;
  v_escrow uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user id required';
  END IF;

  PERFORM public.trc_coin_ensure_user_accounts(p_user_id, false);

  INSERT INTO public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  VALUES (
    'user:' || p_user_id::text || ':trc_coin:promotional',
    p_user_id, 'user_promotional', 'trc_coin', false,
    jsonb_build_object('classification', 'promotional')
  )
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  VALUES (
    'user:' || p_user_id::text || ':trc_coin:withdrawable_prize',
    p_user_id, 'user_withdrawable_prize', 'trc_coin', false,
    jsonb_build_object('classification', 'withdrawable_prize')
  )
  ON CONFLICT (code) DO NOTHING;

  INSERT INTO public.trc_coin_accounts (code, owner_user_id, account_kind, asset_unit, allow_negative, metadata)
  VALUES (
    'user:' || p_user_id::text || ':trc_coin:referral',
    p_user_id, 'user_referral', 'trc_coin', false,
    jsonb_build_object(
      'classification', 'referral',
      'withdrawable', false,
      'ajo_allowed', false,
      'standard_raffle_allowed', false
    )
  )
  ON CONFLICT (code) DO NOTHING;

  UPDATE public.trc_coin_accounts
  SET metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('classification', 'ordinary')
  WHERE code = 'user:' || p_user_id::text || ':trc_coin';

  SELECT id INTO v_ordinary
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin';

  SELECT id INTO v_promo
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin:promotional';

  SELECT id INTO v_prize
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin:withdrawable_prize';

  SELECT id INTO v_referral
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin:referral';

  SELECT id INTO v_escrow
  FROM public.trc_coin_accounts
  WHERE code = 'user:' || p_user_id::text || ':trc_coin:escrow';

  INSERT INTO public.trc_coin_balance_projections (account_id, balance)
  VALUES (v_promo, 0), (v_prize, 0), (v_referral, 0)
  ON CONFLICT (account_id) DO NOTHING;

  RETURN jsonb_build_object(
    'ordinary_account_id', v_ordinary,
    'promotional_account_id', v_promo,
    'withdrawable_prize_account_id', v_prize,
    'referral_account_id', v_referral,
    'escrow_account_id', v_escrow
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.claim_referral_code(p_referrer_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_clean text;
  v_existing_ref uuid;
  v_referrer_id uuid;
  v_referrer_username text;
  v_referrer_display text;
  v_referrer_code text;
  v_campaign_count integer;
  v_coin_award jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_clean := lower(trim(both '@' from coalesce(p_referrer_username, '')));
  IF v_clean = '' THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'empty_code');
  END IF;

  SELECT p.referred_by INTO v_existing_ref
  FROM public.profiles p
  WHERE p.id = v_uid
  FOR UPDATE;

  IF v_existing_ref IS NOT NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'already_referred');
  END IF;

  SELECT p.id, p.username, p.display_name, p.referral_code
    INTO v_referrer_id, v_referrer_username, v_referrer_display, v_referrer_code
  FROM public.profiles p
  WHERE lower(p.username) = v_clean
     OR lower(p.referral_code) = v_clean
  LIMIT 1;

  IF v_referrer_id IS NULL THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'referrer_not_found');
  END IF;

  IF v_referrer_id = v_uid THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'self_referral');
  END IF;

  PERFORM set_config('trc.trusted_rpc', '1', true);

  UPDATE public.profiles
  SET referred_by = v_referrer_id,
      loyalty_points = loyalty_points + 25
  WHERE id = v_uid
    AND referred_by IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'already_referred');
  END IF;

  UPDATE public.profiles
  SET referrals_count = referrals_count + 1,
      referral_campaign_count = referral_campaign_count + 1,
      loyalty_points = loyalty_points + 50,
      raffle_tickets = raffle_tickets + 1
  WHERE id = v_referrer_id
  RETURNING referral_campaign_count INTO v_campaign_count;

  IF mod(v_campaign_count, 10) = 0 THEN
    v_coin_award := private.trc_referral_award_milestone(v_referrer_id, v_campaign_count);
  END IF;

  RETURN jsonb_build_object(
    'applied', true,
    'referrer_username', v_referrer_username,
    'referrer_code', v_referrer_code,
    'referrer_display_name', v_referrer_display,
    'invitee_bonus_points', 25,
    'referrer_bonus_points', 50,
    'referral_campaign_count', v_campaign_count,
    'referral_coin_reward', coalesce(v_coin_award, jsonb_build_object('status', 'progress_only'))
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.trc_referral_claim_pending_rewards()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  r record;
  v_paid integer := 0;
  v_pending integer := 0;
  v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  FOR r IN
    SELECT milestone_count
    FROM public.trc_referral_coin_rewards
    WHERE referrer_user_id = v_uid AND status = 'pending'
    ORDER BY milestone_count
    FOR UPDATE
  LOOP
    v_result := private.trc_referral_award_milestone(v_uid, r.milestone_count);
    IF v_result->>'status' = 'paid' THEN
      v_paid := v_paid + 1;
    ELSE
      v_pending := v_pending + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('paid_milestones', v_paid, 'pending_milestones', v_pending);
END;
$function$;


CREATE OR REPLACE FUNCTION public.trc_referral_campaign_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_code text;
  v_count integer := 0;
  v_all_time integer := 0;
  v_earned numeric(24,4) := 0;
  v_pending numeric(24,4) := 0;
  v_balance numeric(24,4) := 0;
  v_next integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;

  PERFORM public.trc_referral_claim_pending_rewards();
  PERFORM public.trc_coin_ensure_member_classifications(v_uid);

  SELECT referral_code, referral_campaign_count, referrals_count
  INTO v_code, v_count, v_all_time
  FROM public.profiles
  WHERE id = v_uid;

  SELECT coalesce(sum(reward_amount) FILTER (WHERE status = 'paid'), 0),
         coalesce(sum(reward_amount) FILTER (WHERE status = 'pending'), 0)
  INTO v_earned, v_pending
  FROM public.trc_referral_coin_rewards
  WHERE referrer_user_id = v_uid;

  SELECT coalesce(bp.balance, 0) INTO v_balance
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections bp ON bp.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:referral';

  v_next := ((v_count / 10) + 1) * 10;

  RETURN jsonb_build_object(
    'referral_code', v_code,
    'registered_count', coalesce(v_count, 0),
    'all_time_referrals', coalesce(v_all_time, 0),
    'earned_referral_trc', v_earned,
    'pending_referral_trc', v_pending,
    'referral_wallet_balance', v_balance,
    'next_milestone_count', v_next,
    'progress_to_next', mod(coalesce(v_count, 0), 10),
    'reward_per_milestone', 1000,
    'reward_every_signups', 10,
    'milestones', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'milestone_count', milestone_count,
        'reward_amount', reward_amount,
        'status', status,
        'paid_at', paid_at
      ) ORDER BY milestone_count)
      FROM public.trc_referral_coin_rewards
      WHERE referrer_user_id = v_uid
    ), '[]'::jsonb)
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.trc_platform_sponsored_raffle_enter(p_raffle_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_raffle public.trc_platform_sponsored_raffles%rowtype;
  v_referral_balance numeric(24,4) := 0;
  v_ordinary_balance numeric(24,4) := 0;
  v_referral_amount numeric(24,4) := 0;
  v_ordinary_amount numeric(24,4) := 0;
  v_txn jsonb;
  v_entry uuid;
  v_postings jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to enter';
  END IF;
  IF NOT private.trc_account_has_18plus_attestation(v_uid) THEN
    RAISE EXCEPTION 'You must confirm that you are 18 or older on your TRC account before entering';
  END IF;

  SELECT * INTO v_raffle
  FROM public.trc_platform_sponsored_raffles
  WHERE id = p_raffle_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Platform-sponsored raffle not found';
  END IF;
  IF v_raffle.status <> 'open' OR now() >= v_raffle.draw_at THEN
    RAISE EXCEPTION 'Entries are closed for this raffle';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.trc_platform_sponsored_raffle_entries
    WHERE raffle_id = p_raffle_id AND user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('entered', true, 'already_entered', true, 'entry_fee', v_raffle.entry_fee);
  END IF;

  PERFORM public.trc_coin_ensure_member_classifications(v_uid);

  SELECT coalesce(bp.balance, 0) INTO v_referral_balance
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections bp ON bp.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin:referral'
  FOR UPDATE OF a, bp;

  SELECT coalesce(bp.balance, 0) INTO v_ordinary_balance
  FROM public.trc_coin_accounts a
  JOIN public.trc_coin_balance_projections bp ON bp.account_id = a.id
  WHERE a.code = 'user:' || v_uid::text || ':trc_coin'
  FOR UPDATE OF a, bp;

  v_referral_amount := least(v_referral_balance, v_raffle.entry_fee);
  v_ordinary_amount := v_raffle.entry_fee - v_referral_amount;

  IF v_ordinary_balance < v_ordinary_amount THEN
    RAISE EXCEPTION 'Insufficient eligible TRC Coin. Referral balance: %, ordinary needed: %, ordinary available: %',
      v_referral_amount, v_ordinary_amount, v_ordinary_balance;
  END IF;

  IF v_referral_amount > 0 THEN
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin:referral',
      'amount', -v_referral_amount,
      'reason', 'sponsored_raffle_referral_entry'
    ));
  END IF;
  IF v_ordinary_amount > 0 THEN
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_ordinary_amount,
      'reason', 'platform_raffle_entry_debit'
    ));
  END IF;
  v_postings := v_postings || jsonb_build_array(jsonb_build_object(
    'account_code', 'platform:trc_coin:platform_sponsored_raffle_entry_fees',
    'amount', v_raffle.entry_fee,
    'reason', 'platform_raffle_entry_fee_held_separately'
  ));

  PERFORM set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', 'platform-sponsored-raffle-entry:' || p_raffle_id::text || ':' || v_uid::text,
    'reference', 'PLATFORM-RAFFLE-ENTRY-' || substr(md5(p_raffle_id::text || ':' || v_uid::text), 1, 24),
    'reason', 'platform_sponsored_raffle_entry_fee',
    'source_tag', 'platform_sponsored_raffle',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'raffle_id', p_raffle_id,
      'entry_fee', v_raffle.entry_fee,
      'referral_amount', v_referral_amount,
      'ordinary_amount', v_ordinary_amount,
      'prize_pool_excluded', true
    ),
    'postings', v_postings
  ));

  INSERT INTO public.trc_platform_sponsored_raffle_entries (
    raffle_id, user_id, entry_fee, referral_amount, ordinary_amount, ledger_transaction_id
  )
  VALUES (
    p_raffle_id, v_uid, v_raffle.entry_fee, v_referral_amount, v_ordinary_amount,
    (v_txn->>'transaction_id')::uuid
  )
  RETURNING id INTO v_entry;

  UPDATE public.trc_platform_sponsored_raffles
  SET entries_count = entries_count + 1, updated_at = now()
  WHERE id = p_raffle_id;

  RETURN jsonb_build_object(
    'entered', true,
    'already_entered', false,
    'entry_id', v_entry,
    'entry_fee', v_raffle.entry_fee,
    'referral_amount', v_referral_amount,
    'ordinary_amount', v_ordinary_amount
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
      'referral', coalesce(v_referral, 0)
    ),
    'trader', v_trader
  );
END;
$function$;


REVOKE ALL ON FUNCTION private.trc_referral_award_milestone(uuid, integer)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_referral_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_referral_code(text) TO authenticated;
REVOKE ALL ON FUNCTION public.trc_referral_claim_pending_rewards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_referral_claim_pending_rewards() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_referral_campaign_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_referral_campaign_summary() TO authenticated;
REVOKE ALL ON FUNCTION public.trc_platform_sponsored_raffle_enter(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_platform_sponsored_raffle_enter(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.trc_coin_wallet_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trc_coin_wallet_summary(uuid) TO authenticated, service_role;
