-- ============================================================================
-- Fix idempotency replay ordering for trc_coin_convert_prize_to_ordinary.
-- Check for an already-posted transaction with the same idempotency_key BEFORE
-- locking and checking Withdrawable Prize balance so a lost-response retry
-- returns the original conversion cleanly instead of failing with insufficient
-- balance.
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
  v_idem text;
  v_idem_key text;
  v_existing public.trc_coin_transactions%rowtype;
  v_prize_bal numeric(24,4);
  v_txn jsonb;
  v_ref text;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  v_amount := round(p_amount, 4);
  if v_amount is null or v_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  v_idem := trim(coalesce(p_idempotency_key, ''));
  if length(v_idem) < 8 then
    raise exception 'idempotency key required';
  end if;

  v_idem_key := 'prize_to_ordinary:' || v_idem;

  -- Replay prior successful conversion before any balance check.
  select * into v_existing
  from public.trc_coin_transactions
  where idempotency_key = v_idem_key
  limit 1;

  if found then
    if v_existing.actor_user_id is distinct from v_uid then
      raise exception 'idempotency key conflict';
    end if;
    return jsonb_build_object(
      'converted', v_amount,
      'from', 'withdrawable_prize',
      'to', 'ordinary',
      'idempotent', true,
      'transaction', jsonb_build_object(
        'id', v_existing.id,
        'reference', v_existing.reference,
        'idempotent', true
      )
    );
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

  v_ref := 'prize-to-ordinary:' || v_uid::text || ':' || v_idem;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_idem_key,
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
    'idempotent', coalesce((v_txn->>'idempotent')::boolean, false),
    'transaction', v_txn
  );
end;
$$;
