-- Persist the funding classification on each paid game entry and permit
-- restricted reward sources only in these games' hold/refund/prize postings.
ALTER TABLE public.trc_board_entries
  ADD COLUMN IF NOT EXISTS daily_bonus_stake integer NOT NULL DEFAULT 0;
ALTER TABLE public.trc_board_entries
  DROP CONSTRAINT IF EXISTS trc_board_entries_daily_bonus_stake_check;
ALTER TABLE public.trc_board_entries
  ADD CONSTRAINT trc_board_entries_daily_bonus_stake_check
  CHECK (daily_bonus_stake >= 0 AND daily_bonus_stake <= stake);
ALTER TABLE public.trc_board_entries
  ADD COLUMN IF NOT EXISTS referral_stake integer NOT NULL DEFAULT 0;
ALTER TABLE public.trc_board_entries
  DROP CONSTRAINT IF EXISTS trc_board_entries_restricted_stake_check;
ALTER TABLE public.trc_board_entries
  ADD CONSTRAINT trc_board_entries_restricted_stake_check
  CHECK (daily_bonus_stake >= 0 AND referral_stake >= 0
    AND daily_bonus_stake + referral_stake <= stake);

ALTER TABLE public.trc_whot_entries
  ADD COLUMN IF NOT EXISTS daily_bonus_stake_trc numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_whot_entries
  DROP CONSTRAINT IF EXISTS trc_whot_entries_daily_bonus_stake_trc_check;
ALTER TABLE public.trc_whot_entries
  ADD CONSTRAINT trc_whot_entries_daily_bonus_stake_trc_check
  CHECK (daily_bonus_stake_trc >= 0 AND daily_bonus_stake_trc <= stake_trc);
ALTER TABLE public.trc_whot_entries
  ADD COLUMN IF NOT EXISTS referral_stake_trc numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_whot_entries
  DROP CONSTRAINT IF EXISTS trc_whot_entries_restricted_stake_check;
ALTER TABLE public.trc_whot_entries
  ADD CONSTRAINT trc_whot_entries_restricted_stake_check
  CHECK (daily_bonus_stake_trc >= 0 AND referral_stake_trc >= 0
    AND daily_bonus_stake_trc + referral_stake_trc <= stake_trc);

ALTER TABLE public.trc_quiz_arena_entries
  ADD COLUMN IF NOT EXISTS daily_bonus_entry_fee_coins numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_quiz_arena_entries
  DROP CONSTRAINT IF EXISTS trc_quiz_arena_entries_daily_bonus_entry_fee_check;
ALTER TABLE public.trc_quiz_arena_entries
  ADD CONSTRAINT trc_quiz_arena_entries_daily_bonus_entry_fee_check
  CHECK (daily_bonus_entry_fee_coins >= 0 AND daily_bonus_entry_fee_coins <= entry_fee_coins);
ALTER TABLE public.trc_quiz_arena_entries
  ADD COLUMN IF NOT EXISTS referral_entry_fee_coins numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_quiz_arena_entries
  ADD COLUMN IF NOT EXISTS wallet_split_locked boolean NOT NULL DEFAULT false;
ALTER TABLE public.trc_quiz_arena_entries
  DROP CONSTRAINT IF EXISTS trc_quiz_arena_entries_restricted_fee_split_check;
ALTER TABLE public.trc_quiz_arena_entries
  ADD CONSTRAINT trc_quiz_arena_entries_restricted_fee_split_check
  CHECK (daily_bonus_entry_fee_coins >= 0 AND referral_entry_fee_coins >= 0
    AND daily_bonus_entry_fee_coins + referral_entry_fee_coins <= entry_fee_coins);

CREATE OR REPLACE FUNCTION public.trc_board_post(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_amount numeric(24,4);
  v_has_escrow boolean := false;
  v_has_user boolean := false;
  v_has_prize boolean := false;
  v_has_daily_bonus boolean := false;
  v_has_referral boolean := false;
  v_has_fee boolean := false;
  v_escrow_amount numeric(24,4) := 0;
  v_user_amount numeric(24,4) := 0;
  v_prize_amount numeric(24,4) := 0;
  v_daily_bonus_amount numeric(24,4) := 0;
  v_referral_amount numeric(24,4) := 0;
  v_fee_amount numeric(24,4) := 0;
  v_uid uuid;
  v_wallet_user uuid;
BEGIN
  IF private.trc_finance_worker_authorized() IS NOT TRUE THEN
    RAISE EXCEPTION 'owner or service role required';
  END IF;
  IF v_reason IS NULL OR v_reason NOT IN (
    'board_entry_hold','board_entry_refund','board_prize_payout','board_commission'
  ) THEN
    RAISE EXCEPTION 'reason not permitted for board posting';
  END IF;
  IF jsonb_typeof(p_payload->'postings') <> 'array'
     OR jsonb_array_length(p_payload->'postings') < 2
     OR jsonb_array_length(p_payload->'postings') > 4 THEN
    RAISE EXCEPTION 'two to four postings required';
  END IF;

  FOR v_posting IN SELECT * FROM jsonb_array_elements(p_payload->'postings') LOOP
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24,4);
    IF v_code IS NULL OR v_amount IS NULL OR v_amount = 0 THEN
      RAISE EXCEPTION 'non-zero account_code and amount required';
    END IF;

    IF v_code = 'platform:trc_coin:board_escrow' THEN
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    ELSIF v_code = 'platform:trc_coin:fee' THEN
      v_has_fee := true;
      v_fee_amount := v_fee_amount + v_amount;
      IF v_reason <> 'board_commission' OR v_amount <= 0 THEN
        RAISE EXCEPTION 'platform fee only permitted as a positive commission credit';
      END IF;
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:withdrawable_prize$' THEN
      v_has_prize := true;
      v_prize_amount := v_prize_amount + v_amount;
      IF v_reason <> 'board_prize_payout' OR v_amount <= 0 THEN
        RAISE EXCEPTION 'withdrawable prize wallet only permitted as a positive game settlement credit';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split payout accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:referral$' THEN
      v_has_referral := true;
      v_referral_amount := v_referral_amount + v_amount;
      IF (v_reason = 'board_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('board_entry_refund','board_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('board_entry_hold','board_entry_refund','board_prize_payout') THEN
        RAISE EXCEPTION 'Referral TRC is only permitted for game wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:daily_bonus$' THEN
      v_has_daily_bonus := true;
      v_daily_bonus_amount := v_daily_bonus_amount + v_amount;
      IF (v_reason = 'board_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('board_entry_refund','board_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('board_entry_hold','board_entry_refund','board_prize_payout') THEN
        RAISE EXCEPTION 'Daily Bonus TRC is only permitted for board game wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM private.trc_coin_ensure_daily_bonus_account(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' THEN
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      IF v_reason NOT IN ('board_entry_hold','board_entry_refund') THEN
        RAISE EXCEPTION 'ordinary wallet is only used for board entry holds and refunds';
      END IF;
      IF (v_reason = 'board_entry_hold' AND v_amount >= 0)
         OR (v_reason = 'board_entry_refund' AND v_amount <= 0) THEN
        RAISE EXCEPTION 'ordinary entry account direction is invalid';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSE
      RAISE EXCEPTION 'account % not permitted for board posting', v_code;
    END IF;
  END LOOP;

  IF NOT v_has_escrow THEN
    RAISE EXCEPTION 'posting must involve the board escrow account';
  END IF;
  IF v_reason = 'board_entry_hold'
     AND NOT ((v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount <= 0 AND v_daily_bonus_amount <= 0 AND v_referral_amount <= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount < 0 AND v_escrow_amount > 0) THEN
    RAISE EXCEPTION 'entry hold must debit ordinary, Daily Bonus and/or Referral TRC and credit board escrow';
  ELSIF v_reason = 'board_entry_refund'
     AND NOT ((v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount >= 0 AND v_daily_bonus_amount >= 0 AND v_referral_amount >= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount > 0 AND v_escrow_amount < 0) THEN
    RAISE EXCEPTION 'refund must restore the original wallet classifications';
  ELSIF v_reason = 'board_prize_payout'
     AND NOT ((v_has_prize OR v_has_daily_bonus OR v_has_referral)
              AND v_prize_amount >= 0 AND v_daily_bonus_amount >= 0 AND v_referral_amount >= 0
              AND v_prize_amount + v_daily_bonus_amount + v_referral_amount > 0 AND v_escrow_amount < 0) THEN
    RAISE EXCEPTION 'payout must credit withdrawable prize and/or restricted reward TRC';
  ELSIF v_reason = 'board_commission'
     AND NOT (v_has_fee AND NOT v_has_user AND NOT v_has_prize AND NOT v_has_daily_bonus AND NOT v_has_referral
              AND v_fee_amount > 0 AND v_escrow_amount < 0) THEN
    RAISE EXCEPTION 'commission must debit board escrow and credit the platform fee account only';
  END IF;
  IF v_escrow_amount + v_user_amount + v_prize_amount + v_daily_bonus_amount + v_referral_amount + v_fee_amount <> 0 THEN
    RAISE EXCEPTION 'postings must balance to zero';
  END IF;

  PERFORM set_config('trc.finance_rpc','1',true);
  RETURN public.trc_coin_post_transaction(p_payload);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trc_whot_post(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_amount numeric(24,4);
  v_has_escrow boolean := false;
  v_has_user boolean := false;
  v_has_daily_bonus boolean := false;
  v_has_referral boolean := false;
  v_has_fee boolean := false;
  v_escrow_amount numeric(24,4) := 0;
  v_user_amount numeric(24,4) := 0;
  v_daily_bonus_amount numeric(24,4) := 0;
  v_referral_amount numeric(24,4) := 0;
  v_fee_amount numeric(24,4) := 0;
  v_uid uuid;
  v_wallet_user uuid;
BEGIN
  IF private.trc_finance_worker_authorized() IS NOT TRUE THEN
    RAISE EXCEPTION 'owner or service role required';
  END IF;
  IF v_reason IS NULL OR v_reason NOT IN (
    'whot_entry_hold','whot_entry_refund','whot_prize_payout','whot_commission'
  ) THEN
    RAISE EXCEPTION 'reason not permitted for whot posting';
  END IF;
  IF jsonb_typeof(p_payload->'postings') <> 'array'
     OR jsonb_array_length(p_payload->'postings') < 2
     OR jsonb_array_length(p_payload->'postings') > 4 THEN
    RAISE EXCEPTION 'two to four postings required';
  END IF;

  FOR v_posting IN SELECT * FROM jsonb_array_elements(p_payload->'postings') LOOP
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24,4);
    IF v_code IS NULL OR v_amount IS NULL OR v_amount = 0 THEN
      RAISE EXCEPTION 'non-zero account_code and amount required';
    END IF;

    IF v_code = 'platform:trc_coin:whot_escrow' THEN
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    ELSIF v_code = 'platform:trc_coin:fee' THEN
      v_has_fee := true;
      v_fee_amount := v_fee_amount + v_amount;
      IF v_amount <= 0 OR v_reason <> 'whot_commission' THEN
        RAISE EXCEPTION 'platform fee only permitted as a positive commission credit';
      END IF;
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:referral$' THEN
      v_has_referral := true;
      v_referral_amount := v_referral_amount + v_amount;
      IF (v_reason = 'whot_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('whot_entry_refund','whot_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('whot_entry_hold','whot_entry_refund','whot_prize_payout') THEN
        RAISE EXCEPTION 'Referral TRC is only permitted for game wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:daily_bonus$' THEN
      v_has_daily_bonus := true;
      v_daily_bonus_amount := v_daily_bonus_amount + v_amount;
      IF (v_reason = 'whot_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('whot_entry_refund','whot_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('whot_entry_hold','whot_entry_refund','whot_prize_payout') THEN
        RAISE EXCEPTION 'Daily Bonus TRC is only permitted for WHOT wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM private.trc_coin_ensure_daily_bonus_account(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' THEN
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      IF v_reason NOT IN ('whot_entry_hold','whot_entry_refund','whot_prize_payout') THEN
        RAISE EXCEPTION 'ordinary TRC only permitted for WHOT holds, refunds and prizes';
      END IF;
      IF (v_reason = 'whot_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('whot_entry_refund','whot_prize_payout') AND v_amount <= 0) THEN
        RAISE EXCEPTION 'ordinary wallet account direction is invalid';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSE
      RAISE EXCEPTION 'account % not permitted for whot posting', v_code;
    END IF;
  END LOOP;

  IF v_reason = 'whot_entry_hold'
     AND NOT (v_has_escrow AND (v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount <= 0 AND v_daily_bonus_amount <= 0 AND v_referral_amount <= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount < 0 AND v_escrow_amount > 0) THEN
    RAISE EXCEPTION 'entry hold must debit ordinary, Daily Bonus and/or Referral TRC and credit escrow';
  ELSIF v_reason IN ('whot_entry_refund','whot_prize_payout')
     AND NOT (v_has_escrow AND (v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount >= 0 AND v_daily_bonus_amount >= 0 AND v_referral_amount >= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount > 0 AND v_escrow_amount < 0) THEN
    RAISE EXCEPTION 'refund/prize must credit original reward and ordinary wallet classifications from escrow';
  ELSIF v_reason = 'whot_commission'
     AND NOT (v_has_escrow AND v_has_fee AND NOT v_has_user AND NOT v_has_daily_bonus AND NOT v_has_referral
              AND v_escrow_amount < 0 AND v_fee_amount > 0) THEN
    RAISE EXCEPTION 'commission must debit escrow and credit platform fee only';
  END IF;
  IF v_escrow_amount + v_user_amount + v_daily_bonus_amount + v_referral_amount + v_fee_amount <> 0 THEN
    RAISE EXCEPTION 'postings must balance';
  END IF;

  PERFORM set_config('trc.finance_rpc','1',true);
  RETURN public.trc_coin_post_transaction(p_payload);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trc_quiz_arena_post(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reason text := p_payload->>'reason';
  v_posting jsonb;
  v_code text;
  v_amount numeric(24,4);
  v_has_escrow boolean := false;
  v_has_user boolean := false;
  v_has_daily_bonus boolean := false;
  v_has_referral boolean := false;
  v_has_fee boolean := false;
  v_escrow_amount numeric(24,4) := 0;
  v_user_amount numeric(24,4) := 0;
  v_daily_bonus_amount numeric(24,4) := 0;
  v_referral_amount numeric(24,4) := 0;
  v_fee_amount numeric(24,4) := 0;
  v_uid uuid;
  v_wallet_user uuid;
BEGIN
  IF private.trc_finance_worker_authorized() IS NOT TRUE THEN
    RAISE EXCEPTION 'owner or service role required';
  END IF;
  IF v_reason IS NULL OR v_reason NOT IN (
    'quiz_arena_entry_hold','quiz_arena_entry_refund','quiz_arena_prize_payout','quiz_arena_commission'
  ) THEN
    RAISE EXCEPTION 'reason not permitted for quiz_arena posting';
  END IF;
  IF jsonb_typeof(p_payload->'postings') <> 'array'
     OR jsonb_array_length(p_payload->'postings') < 2
     OR jsonb_array_length(p_payload->'postings') > 4 THEN
    RAISE EXCEPTION 'two to four postings required';
  END IF;

  FOR v_posting IN SELECT * FROM jsonb_array_elements(p_payload->'postings') LOOP
    v_code := v_posting->>'account_code';
    v_amount := (v_posting->>'amount')::numeric(24,4);
    IF v_code IS NULL OR v_amount IS NULL OR v_amount = 0 THEN
      RAISE EXCEPTION 'non-zero account_code and amount required';
    END IF;
    IF v_code = 'platform:trc_coin:quiz_arena_escrow' THEN
      v_has_escrow := true;
      v_escrow_amount := v_escrow_amount + v_amount;
    ELSIF v_code = 'platform:trc_coin:fee' THEN
      v_has_fee := true;
      v_fee_amount := v_fee_amount + v_amount;
      IF v_amount <= 0 OR v_reason <> 'quiz_arena_commission' THEN
        RAISE EXCEPTION 'platform fee only permitted as a positive commission credit';
      END IF;
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:referral$' THEN
      v_has_referral := true;
      v_referral_amount := v_referral_amount + v_amount;
      IF (v_reason = 'quiz_arena_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('quiz_arena_entry_refund','quiz_arena_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('quiz_arena_entry_hold','quiz_arena_entry_refund','quiz_arena_prize_payout') THEN
        RAISE EXCEPTION 'Referral TRC is only permitted for game wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin:daily_bonus$' THEN
      v_has_daily_bonus := true;
      v_daily_bonus_amount := v_daily_bonus_amount + v_amount;
      IF (v_reason = 'quiz_arena_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('quiz_arena_entry_refund','quiz_arena_prize_payout') AND v_amount <= 0)
         OR v_reason NOT IN ('quiz_arena_entry_hold','quiz_arena_entry_refund','quiz_arena_prize_payout') THEN
        RAISE EXCEPTION 'Daily Bonus TRC is only permitted for Quiz Arena wagers, refunds and restricted game-prize credits';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM private.trc_coin_ensure_daily_bonus_account(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSIF v_code ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:trc_coin$' THEN
      v_has_user := true;
      v_user_amount := v_user_amount + v_amount;
      IF v_reason NOT IN ('quiz_arena_entry_hold','quiz_arena_entry_refund','quiz_arena_prize_payout') THEN
        RAISE EXCEPTION 'ordinary TRC only permitted for Quiz Arena holds, refunds and prizes';
      END IF;
      IF (v_reason = 'quiz_arena_entry_hold' AND v_amount >= 0)
         OR (v_reason IN ('quiz_arena_entry_refund','quiz_arena_prize_payout') AND v_amount <= 0) THEN
        RAISE EXCEPTION 'ordinary wallet account direction is invalid';
      END IF;
      v_uid := substring(v_code FROM 6 FOR 36)::uuid;
      IF v_wallet_user IS NULL THEN v_wallet_user := v_uid;
      ELSIF v_wallet_user IS DISTINCT FROM v_uid THEN RAISE EXCEPTION 'split wallet accounts must belong to one user'; END IF;
      PERFORM public.trc_coin_ensure_member_classifications(v_uid);
      PERFORM public.trc_coin_ensure_user_accounts(v_uid, false);
    ELSE
      RAISE EXCEPTION 'account % not permitted for Quiz Arena posting', v_code;
    END IF;
  END LOOP;

  IF v_reason = 'quiz_arena_entry_hold'
     AND NOT (v_has_escrow AND (v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount <= 0 AND v_daily_bonus_amount <= 0 AND v_referral_amount <= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount < 0 AND v_escrow_amount > 0) THEN
    RAISE EXCEPTION 'entry hold must debit ordinary, Daily Bonus and/or Referral TRC and credit escrow';
  ELSIF v_reason IN ('quiz_arena_entry_refund','quiz_arena_prize_payout')
     AND NOT (v_has_escrow AND (v_has_user OR v_has_daily_bonus OR v_has_referral)
              AND v_user_amount >= 0 AND v_daily_bonus_amount >= 0 AND v_referral_amount >= 0
              AND v_user_amount + v_daily_bonus_amount + v_referral_amount > 0 AND v_escrow_amount < 0) THEN
    RAISE EXCEPTION 'refund/prize must credit original reward and ordinary wallet classifications from escrow';
  ELSIF v_reason = 'quiz_arena_commission'
     AND NOT (v_has_escrow AND v_has_fee AND NOT v_has_user AND NOT v_has_daily_bonus AND NOT v_has_referral
              AND v_escrow_amount < 0 AND v_fee_amount > 0) THEN
    RAISE EXCEPTION 'commission must debit escrow and credit platform fee only';
  END IF;
  IF v_escrow_amount + v_user_amount + v_daily_bonus_amount + v_referral_amount + v_fee_amount <> 0 THEN
    RAISE EXCEPTION 'postings must balance';
  END IF;

  PERFORM set_config('trc.finance_rpc','1',true);
  RETURN public.trc_coin_post_transaction(p_payload);
END;
$function$;