-- Referral TRC supports paid room hosting and Boxing shop purchases.
-- It remains excluded from Ajo, raffles (except coin-entry platform-sponsored), P2P cash-out and gifts.
ALTER TABLE public.trc_game_room_rentals
  ADD COLUMN IF NOT EXISTS referral_amount_trc numeric(24,4) NOT NULL DEFAULT 0;
ALTER TABLE public.trc_game_room_rentals
  ADD COLUMN IF NOT EXISTS ordinary_amount_trc numeric(24,4) NOT NULL DEFAULT 0;
UPDATE public.trc_game_room_rentals
SET ordinary_amount_trc = amount_trc
WHERE referral_amount_trc = 0 AND ordinary_amount_trc = 0;

CREATE OR REPLACE FUNCTION public.trc_game_room_rent_hold(p_game text, p_room_id uuid, p_host_user_id uuid, p_duration_hours integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_amount numeric(24,4);
  v_expiry timestamptz;
  v_rental public.trc_game_room_rentals%rowtype;
  v_room_host uuid;
  v_visibility text;
  v_stake numeric;
  v_status text;
  v_kind text;
  v_post jsonb;
  v_referral_balance numeric(24,4) := 0;
  v_ordinary_balance numeric(24,4) := 0;
  v_referral_amount numeric(24,4) := 0;
  v_ordinary_amount numeric(24,4) := 0;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required';
  end if;
  if p_game not in ('whot', 'scrabble', 'checkers') then
    raise exception 'unsupported rental game';
  end if;
  if p_duration_hours not in (24, 48) then
    raise exception 'rental duration must be 24 or 48 hours';
  end if;
  v_amount := case when p_duration_hours = 24 then 200 else 300 end;

  perform pg_advisory_xact_lock(hashtextextended(p_game || ':' || p_room_id::text, 0));

  select * into v_rental
  from public.trc_game_room_rentals
  where game = p_game and room_id = p_room_id
  for update;
  if found then
    if v_rental.host_user_id <> p_host_user_id
       or v_rental.duration_hours <> p_duration_hours
       or v_rental.amount_trc <> v_amount then
      raise exception 'room rental already exists with different terms';
    end if;
    if v_rental.status = 'refunded' then
      raise exception 'room rental was already refunded';
    end if;
    return jsonb_build_object(
      'ok', true, 'amount_trc', v_rental.amount_trc,
      'expires_at', v_rental.expires_at, 'status', v_rental.status,
      'transaction_id', v_rental.hold_transaction_id, 'replayed', true
    );
  end if;

  if p_game = 'whot' then
    select host_user_id, visibility, stake_trc, status, kind
      into v_room_host, v_visibility, v_stake, v_status, v_kind
    from public.trc_whot_rooms where id = p_room_id for update;
    if not found then raise exception 'WHOT room not found'; end if;
    if v_kind <> 'casual' then raise exception 'scheduled WHOT competitions are not rentable private rooms'; end if;
  else
    select host_id, visibility, entry_fee, status
      into v_room_host, v_visibility, v_stake, v_status
    from public.trc_board_rooms
    where id = p_room_id and game = p_game
    for update;
    if not found then raise exception 'board game room not found'; end if;
  end if;
  if v_room_host <> p_host_user_id then raise exception 'only the room host may rent the room'; end if;
  if v_visibility <> 'private' or coalesce(v_stake, 0) <= 0 then
    raise exception 'room rent applies only to private TRC Coin wager rooms';
  end if;
  if v_status not in ('open', 'forming') then
    raise exception 'room must be open before rental can be held';
  end if;

  perform public.trc_coin_ensure_member_classifications(p_host_user_id);
  select coalesce(bp.balance, 0) into v_referral_balance
  from public.trc_coin_accounts a
  left join public.trc_coin_balance_projections bp on bp.account_id = a.id
  where a.code = 'user:' || p_host_user_id::text || ':trc_coin:referral'
  for update of a;
  select coalesce(bp.balance, 0) into v_ordinary_balance
  from public.trc_coin_accounts a
  left join public.trc_coin_balance_projections bp on bp.account_id = a.id
  where a.code = 'user:' || p_host_user_id::text || ':trc_coin'
  for update of a;
  v_referral_amount := least(coalesce(v_referral_balance, 0), v_amount);
  v_ordinary_amount := v_amount - v_referral_amount;
  if coalesce(v_ordinary_balance, 0) < v_ordinary_amount then
    raise exception 'Insufficient eligible TRC for private room rental (ordinary needed: %, Referral TRC used: %)', v_ordinary_amount, v_referral_amount;
  end if;
  v_expiry := now() + make_interval(hours => p_duration_hours);
  perform set_config('trc.finance_rpc', '1', true);
  v_post := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':hold',
    'idempotency_key', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':hold',
    'reason', 'private_room_rent_hold',
    'source_tag', 'private_room_rent',
    'actor_user_id', p_host_user_id,
    'metadata', jsonb_build_object('game', p_game, 'room_id', p_room_id, 'duration_hours', p_duration_hours, 'amount_trc', v_amount, 'referral_amount', v_referral_amount, 'ordinary_amount', v_ordinary_amount),
    'postings', (case when v_referral_amount > 0 then jsonb_build_array(jsonb_build_object('account_code', 'user:' || p_host_user_id::text || ':trc_coin:referral', 'asset_unit', 'trc_coin', 'amount', -v_referral_amount, 'reason', 'private_room_rent_referral_hold')) else '[]'::jsonb end)
      || (case when v_ordinary_amount > 0 then jsonb_build_array(jsonb_build_object('account_code', 'user:' || p_host_user_id::text || ':trc_coin', 'asset_unit', 'trc_coin', 'amount', -v_ordinary_amount, 'reason', 'private_room_rent_hold')) else '[]'::jsonb end)
      || jsonb_build_array(jsonb_build_object('account_code', 'platform:trc_coin:private_room_rent_escrow', 'asset_unit', 'trc_coin', 'amount', v_amount, 'reason', 'private_room_rent_hold'))
  ));
  insert into public.trc_game_room_rentals
    (game, room_id, host_user_id, duration_hours, amount_trc, referral_amount_trc, ordinary_amount_trc, status, hold_transaction_id, expires_at)
  values
    (p_game, p_room_id, p_host_user_id, p_duration_hours, v_amount, v_referral_amount, v_ordinary_amount, 'held',
     (v_post->>'transaction_id')::uuid, v_expiry)
  returning * into v_rental;

  if p_game = 'whot' then
    update public.trc_whot_rooms set expires_at = v_expiry where id = p_room_id;
  else
    update public.trc_board_rooms set expires_at = v_expiry where id = p_room_id and game = p_game;
  end if;

  return jsonb_build_object(
    'ok', true, 'amount_trc', v_rental.amount_trc,
    'expires_at', v_rental.expires_at, 'status', v_rental.status,
    'transaction_id', v_rental.hold_transaction_id, 'replayed', false
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.trc_game_room_rent_refund(p_game text, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_rental public.trc_game_room_rentals%rowtype;
  v_post jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'service role required'; end if;
  select * into v_rental
  from public.trc_game_room_rentals
  where game = p_game and room_id = p_room_id
  for update;
  if not found then
    return jsonb_build_object('ok', true, 'status', 'not_rented', 'replayed', true);
  end if;
  if v_rental.status = 'refunded' then
    return jsonb_build_object('ok', true, 'status', 'refunded', 'transaction_id', v_rental.refund_transaction_id, 'replayed', true);
  end if;
  if v_rental.status = 'settled' then
    return jsonb_build_object('ok', true, 'status', 'settled', 'replayed', true);
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_post := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':refund',
    'idempotency_key', 'private-room-rent:' || p_game || ':' || p_room_id::text || ':refund',
    'reason', 'private_room_rent_refund',
    'source_tag', 'private_room_rent',
    'actor_user_id', v_rental.host_user_id,
    'metadata', jsonb_build_object('game', p_game, 'room_id', p_room_id, 'amount_trc', v_rental.amount_trc, 'referral_amount', v_rental.referral_amount_trc, 'ordinary_amount', v_rental.ordinary_amount_trc),
    'postings', jsonb_build_array(jsonb_build_object('account_code', 'platform:trc_coin:private_room_rent_escrow', 'asset_unit', 'trc_coin', 'amount', -v_rental.amount_trc, 'reason', 'private_room_rent_refund'))
      || (case when coalesce(v_rental.referral_amount_trc, 0) > 0 then jsonb_build_array(jsonb_build_object('account_code', 'user:' || v_rental.host_user_id::text || ':trc_coin:referral', 'asset_unit', 'trc_coin', 'amount', v_rental.referral_amount_trc, 'reason', 'private_room_rent_referral_refund')) else '[]'::jsonb end)
      || (case when coalesce(v_rental.ordinary_amount_trc, 0) > 0 then jsonb_build_array(jsonb_build_object('account_code', 'user:' || v_rental.host_user_id::text || ':trc_coin', 'asset_unit', 'trc_coin', 'amount', v_rental.ordinary_amount_trc, 'reason', 'private_room_rent_refund')) else '[]'::jsonb end)
  ));
  update public.trc_game_room_rentals
  set status = 'refunded', refund_transaction_id = (v_post->>'transaction_id')::uuid, refunded_at = now()
  where id = v_rental.id;
  return jsonb_build_object('ok', true, 'status', 'refunded', 'transaction_id', (v_post->>'transaction_id')::uuid, 'replayed', false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.trc_bx_purchase_item(p_user_id uuid, p_item_id text, p_idempotency_key text, p_fighter_id uuid DEFAULT NULL::uuid, p_target_technique_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_settings public.trc_bx_settings%rowtype;
  v_item public.trc_bx_catalog_items%rowtype;
  v_existing public.trc_bx_paid_operations%rowtype;
  v_fighter public.trc_bx_fighters%rowtype;
  v_account_id uuid;
  v_referral_account_id uuid;
  v_platform_fee_account_id uuid;
  v_available_trc numeric(20, 4);
  v_referral_available numeric(20, 4) := 0;
  v_referral_amount numeric(20, 4) := 0;
  v_ordinary_amount numeric(20, 4) := 0;
  v_tx_result jsonb;
  v_tx_id uuid;
  v_tech_id text;
  v_sub_kind text;
  v_already_owned boolean := false;
  v_grant_summary jsonb := '{}'::jsonb;
begin
  if p_user_id is null or p_item_id is null or p_idempotency_key is null
     or char_length(btrim(p_idempotency_key)) < 8 then
    raise exception 'Invalid boxing purchase arguments' using errcode = '22023';
  end if;

  -- Serialize concurrent idempotent retries for same key and user
  perform pg_advisory_xact_lock(hashtext('trc_bx_shop:' || p_user_id::text || ':' || p_idempotency_key));

  select * into v_existing
  from public.trc_bx_paid_operations o
  where o.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.user_id <> p_user_id then
      raise exception 'TRC_BX_IDEMPOTENCY_CONFLICT: Key already used by another account' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'operation', to_jsonb(v_existing)
    );
  end if;

  select * into v_settings from public.trc_bx_settings where id = 1;
  if not found or not v_settings.enabled then
    raise exception 'TRC_BX_DISABLED: TRC Boxing is currently offline' using errcode = 'P0001';
  end if;
  if not v_settings.shop_live_purchasing_enabled or not v_settings.prices_enabled then
    raise exception 'TRC_BX_PURCHASING_GATED: Live TRC Coin purchases are feature-gated until verification completes'
      using errcode = 'P0001';
  end if;

  select * into v_item
  from public.trc_bx_catalog_items c
  where c.id = p_item_id and c.active = true;

  if not found then
    raise exception 'TRC_BX_ITEM_NOT_FOUND: Active shop item not found' using errcode = '22023';
  end if;

  -- Validate fighter ownership when fighter-scoped purchase
  if v_item.category in ('technique', 'development') then
    if p_fighter_id is null then
      raise exception 'TRC_BX_FIGHTER_REQUIRED: Fighter ID required for this purchase' using errcode = '22023';
    end if;
    select * into v_fighter
    from public.trc_bx_fighters f
    where f.id = p_fighter_id and f.user_id = p_user_id and f.is_archived = false
    for update;
    if not found then
      raise exception 'TRC_BX_FIGHTER_FORBIDDEN: Fighter not found on your account' using errcode = '22023';
    end if;
  end if;

  -- Check non-consumable duplicate purchase BEFORE wallet debit
  if v_item.category = 'technique' then
    v_tech_id := v_item.payload->>'techniqueId';
    select exists(
      select 1 from public.trc_bx_fighter_techniques ft
      where ft.fighter_id = p_fighter_id and ft.technique_id = v_tech_id
    ) into v_already_owned;
    if v_already_owned then
      raise exception 'TRC_BX_ALREADY_OWNED: Fighter already owns technique %', v_tech_id using errcode = '22023';
    end if;
  elsif v_item.category in ('cosmetic', 'animation') then
    select exists(
      select 1 from public.trc_bx_user_inventory ui
      where ui.user_id = p_user_id and ui.item_id = v_item.id and ui.quantity > 0
    ) into v_already_owned;
    if v_already_owned then
      raise exception 'TRC_BX_ALREADY_OWNED: Item % already owned on account', v_item.id using errcode = '22023';
    end if;
  elsif v_item.category = 'development' then
    v_sub_kind := coalesce(v_item.payload->>'kind', '');
    if v_sub_kind = 'unlock_third_slot' and v_fighter.max_technique_slots >= 3 then
      raise exception 'TRC_BX_ALREADY_OWNED: Third technique slot is already unlocked on this fighter' using errcode = '22023';
    elsif v_sub_kind = 'mastery_boost' then
      if p_target_technique_id is null then
        raise exception 'TRC_BX_TARGET_REQUIRED: Target technique required for mastery upgrade' using errcode = '22023';
      end if;
      if not exists(
        select 1 from public.trc_bx_fighter_techniques ft
        where ft.fighter_id = p_fighter_id
          and ft.technique_id = p_target_technique_id
          and ft.mastery_level < 5
      ) then
        raise exception 'TRC_BX_MASTERY_UNAVAILABLE: Owned technique not found or already max level 5' using errcode = '22023';
      end if;
    end if;
  end if;

  -- Authoritative ordinary spendable TRC Coin wallet lock & debit ONLY
  -- Never debits promotional or withdrawable prize balances.
  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(p_user_id);
  perform public.trc_coin_ensure_user_accounts(p_user_id, false);

  perform public.trc_coin_ensure_member_classifications(p_user_id);
  select a.id, coalesce(bp.balance, 0)
  into v_referral_account_id, v_referral_available
  from public.trc_coin_accounts a
  left join public.trc_coin_balance_projections bp on bp.account_id = a.id
  where a.code = 'user:' || p_user_id::text || ':trc_coin:referral'
    and a.asset_unit = 'trc_coin'
  for update of a;

  select a.id, coalesce(bp.balance, 0)
  into v_account_id, v_available_trc
  from public.trc_coin_accounts a
  left join public.trc_coin_balance_projections bp on bp.account_id = a.id
  where a.code = 'user:' || p_user_id::text || ':trc_coin'
    and a.asset_unit = 'trc_coin'
  for update of a;

  if v_account_id is null or v_referral_account_id is null then
    raise exception 'TRC_BX_WALLET_NOT_FOUND: Member TRC wallets are missing' using errcode = 'P0001';
  end if;

  v_referral_amount := least(coalesce(v_referral_available, 0), v_item.price_trc);
  v_ordinary_amount := v_item.price_trc - v_referral_amount;
  if coalesce(v_available_trc, 0) < v_ordinary_amount then
    raise exception 'TRC_BX_INSUFFICIENT_BALANCE: Referral TRC covers %, ordinary TRC needed %, available %',
      v_referral_amount, v_ordinary_amount, coalesce(v_available_trc, 0)
      using errcode = 'P0001';
  end if;

  select a.id into v_platform_fee_account_id
  from public.trc_coin_accounts a
  where a.code = 'platform:trc_coin:fee'
  limit 1;

  if v_platform_fee_account_id is null then
    raise exception 'TRC_BX_PLATFORM_ACCOUNT_MISSING: Fee settlement account missing' using errcode = 'P0001';
  end if;

  v_tx_result := public.trc_coin_post_transaction(
    jsonb_build_object(
      'reference', 'bx_shop:' || p_item_id || ':' || p_idempotency_key,
      'idempotency_key', 'bx_shop:' || p_user_id::text || ':' || p_idempotency_key,
      'actor_user_id', p_user_id,
      'reason', 'TRC Boxing Shop purchase: ' || v_item.name,
      'metadata', jsonb_build_object(
        'feature', 'trc_boxing_shop',
        'item_id', v_item.id,
        'category', v_item.category,
        'fighter_id', p_fighter_id,
        'pricing_version', v_settings.pricing_version,
        'referral_trc_spent', v_referral_amount,
        'ordinary_trc_spent', v_ordinary_amount
      ),
      'postings', (case when v_referral_amount > 0 then jsonb_build_array(jsonb_build_object('account_id', v_referral_account_id, 'amount', -v_referral_amount, 'reason', 'boxing_shop_referral_debit')) else '[]'::jsonb end)
        || (case when v_ordinary_amount > 0 then jsonb_build_array(jsonb_build_object('account_id', v_account_id, 'amount', -v_ordinary_amount, 'reason', 'boxing_shop_debit')) else '[]'::jsonb end)
        || jsonb_build_array(jsonb_build_object('account_id', v_platform_fee_account_id, 'amount', v_item.price_trc, 'reason', 'boxing_shop_revenue'))
    )
  );
  v_tx_id := nullif(v_tx_result->>'transaction_id', '')::uuid;

  -- Grant entitlement atomically
  if v_item.category = 'technique' then
    insert into public.trc_bx_fighter_techniques (fighter_id, user_id, technique_id, mastery_level, source)
    values (p_fighter_id, p_user_id, v_tech_id, 1, 'shop_purchase');
    v_grant_summary := jsonb_build_object('granted', 'technique', 'technique_id', v_tech_id);
  elsif v_item.category in ('cosmetic', 'animation') then
    insert into public.trc_bx_user_inventory (user_id, item_id, category, quantity, metadata)
    values (p_user_id, v_item.id, v_item.category, 1, v_item.payload)
    on conflict (user_id, item_id) do update set quantity = public.trc_bx_user_inventory.quantity + 1;
    v_grant_summary := jsonb_build_object('granted', v_item.category, 'item_id', v_item.id);
  elsif v_item.category = 'development' then
    if v_sub_kind = 'training_credits' then
      update public.trc_bx_fighters
      set training_credits = training_credits + v_item.grant_amount
      where id = p_fighter_id;
      v_grant_summary := jsonb_build_object('granted', 'training_credits', 'amount', v_item.grant_amount);
    elsif v_sub_kind = 'unlock_third_slot' then
      update public.trc_bx_fighters
      set max_technique_slots = 3
      where id = p_fighter_id;
      v_grant_summary := jsonb_build_object('granted', 'third_slot', 'max_technique_slots', 3);
    elsif v_sub_kind = 'mastery_boost' then
      update public.trc_bx_fighter_techniques
      set mastery_level = least(5, mastery_level + 1)
      where fighter_id = p_fighter_id and technique_id = p_target_technique_id;
      v_grant_summary := jsonb_build_object('granted', 'mastery_boost', 'technique_id', p_target_technique_id);
    end if;
  end if;

  v_grant_summary := v_grant_summary || jsonb_build_object('referral_trc_spent', v_referral_amount, 'ordinary_trc_spent', v_ordinary_amount);
  insert into public.trc_bx_paid_operations (
    idempotency_key, user_id, fighter_id, item_id, operation_type,
    amount_trc, pricing_version, wallet_tx_id, status, result
  ) values (
    p_idempotency_key, p_user_id, p_fighter_id, v_item.id, v_item.category,
    v_item.price_trc, v_settings.pricing_version, v_tx_id, 'settled', v_grant_summary
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'item_id', v_item.id,
    'price_trc', v_item.price_trc,
    'wallet_tx_id', v_tx_id,
    'remaining_trc', greatest(0, v_available_trc + v_referral_available - v_item.price_trc),
    'remaining_referral_trc', greatest(0, v_referral_available - v_referral_amount),
    'remaining_ordinary_trc', greatest(0, v_available_trc - v_ordinary_amount),
    'grant', v_grant_summary
  );
end;
$function$;