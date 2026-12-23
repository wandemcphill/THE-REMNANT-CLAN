-- TRC raffle participation floor and P2P withdrawable-prize sell guard.
-- A raffle must have at least two distinct entrants before any winner is selected.
-- If the draw has fewer than two entrants, the existing settlement path cancels and
-- refunds purchases instead of awarding the prize.
-- P2P user_sells orders must not exceed the seller's withdrawable-prize balance.

do $migration$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.trc_raffle_settle_draw(uuid)'::regprocedure);
  if position('minimum_two_distinct_participants_required' in v_def) = 0 then
    v_old := 'if v_distinct < v_draw.winner_count then';
    v_new := 'if v_distinct < 2 then return public.trc_raffle_cancel_refund_draw(p_draw_id) || jsonb_build_object(''reason'', ''minimum_two_distinct_participants_required''); end if;' || chr(10) ||
      '  if v_distinct < v_draw.winner_count then';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate raffle settlement participant guard';
    end if;
    execute replace(v_def, v_old, v_new);
  end if;

  v_def := pg_get_functiondef('public.trc_p2p_create_order(uuid,numeric,numeric,text,text,jsonb)'::regprocedure);
  if position('v_withdrawable_balance' in v_def) = 0 then
    v_old := '  v_wallet_code text;' || chr(10);
    v_new := '  v_wallet_code text;' || chr(10) ||
      '  v_withdrawable_balance numeric(24,4) := 0;' || chr(10);
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate P2P wallet variable';
    end if;
    v_def := replace(v_def, v_old, v_new);

    v_old := '      v_wallet_code := ''user:'' || v_uid::text || '':trc_coin:withdrawable_prize'';' || chr(10) ||
      '      v_escrow_code := v_accounts->>''escrow_code'';';
    v_new := '      v_wallet_code := ''user:'' || v_uid::text || '':trc_coin:withdrawable_prize'';' || chr(10) ||
      '      select coalesce(bp.balance, 0) into v_withdrawable_balance' || chr(10) ||
      '        from public.trc_coin_accounts a' || chr(10) ||
      '        left join public.trc_coin_balance_projections bp on bp.account_id = a.id' || chr(10) ||
      '       where a.code = v_wallet_code;' || chr(10) ||
      '      if p_coin_qty > coalesce(v_withdrawable_balance, 0) then' || chr(10) ||
      '        raise exception ''Requested quantity exceeds your withdrawable prize balance (available: % TRC)'', coalesce(v_withdrawable_balance, 0);' || chr(10) ||
      '      end if;' || chr(10) ||
      '      v_escrow_code := v_accounts->>''escrow_code'';';
    if position(v_old in v_def) = 0 then
      raise exception 'Could not locate P2P withdrawable wallet reservation point';
    end if;
    execute replace(v_def, v_old, v_new);
  end if;
end
$migration$;
