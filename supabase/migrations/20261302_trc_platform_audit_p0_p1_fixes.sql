-- =============================================================================
-- 20261302: Platform Forensic Audit P0/P1 Remediation
--   1. Fix P0 sticker pack self-purchase ownership bug (FOUND clobbered by PERFORM)
--   2. Wire atomic DM gift & sticker-pack gift notice messages into dm_messages
--   3. Fix classic trc_send_gift counterparty_user_id for recipient /wallet history
--   4. Refresh trc_gifts_public view with 20261297 gift columns
--   5. Fix raffle anon SELECT policies, authenticated sponsorship_pool grant,
--      early subscribers_only check, ranked_splits reset on winner_count update,
--      and cancelled_refunded in-app notification fanout
--   6. Wire Box Games crowning (trc_box_crown_winner) into box_battle leaderboard
-- =============================================================================

-- 1. Fix P0 coin-loss bug in public.trc_purchase_sticker_pack:
--    Check `v_existing.id is not null` instead of `FOUND` (which is overwritten to
--    true by `PERFORM` and `SELECT INTO` before the insert/update branch).
create or replace function public.trc_purchase_sticker_pack(
  p_pack_id uuid,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_pack public.trc_sticker_packs%rowtype;
  v_existing public.trc_user_sticker_packs%rowtype;
  v_bal numeric(24, 4);
  v_txn jsonb;
  v_txn_id uuid := null;
  v_own_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_pack_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'pack_id and valid idempotency_key are required' using errcode = '22023';
  end if;

  select * into v_pack
  from public.trc_sticker_packs
  where id = p_pack_id
    and status = 'published';
  if not found then
    raise exception 'Sticker pack not available for purchase' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.trc_user_sticker_packs
  where user_id = v_uid and pack_id = p_pack_id
  for update;

  if v_existing.id is not null and v_existing.revoked_at is null then
    return jsonb_build_object(
      'ownership_id', v_existing.id,
      'pack_id', p_pack_id,
      'already_owned', true,
      'price_trc', v_pack.price_trc
    );
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  if not v_pack.is_free and v_pack.price_trc > 0 then
    select coalesce(p.balance, 0) into v_bal
    from public.trc_coin_accounts a
    join public.trc_coin_balance_projections p on p.account_id = a.id
    where a.code = 'user:' || v_uid::text || ':trc_coin'
    for update of a;

    if coalesce(v_bal, 0) < v_pack.price_trc then
      raise exception 'Insufficient Ordinary TRC Coin for sticker pack' using errcode = 'P0001';
    end if;

    v_txn := public.trc_coin_post_transaction(jsonb_build_object(
      'reference', 'stk_buy:' || v_uid::text || ':' || v_idem,
      'idempotency_key', 'stk_buy:' || v_uid::text || ':' || v_idem,
      'actor_user_id', v_uid,
      'reason', 'sticker_pack_purchase',
      'metadata', jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug),
      'postings', jsonb_build_array(
        jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_pack.price_trc, 'reason', 'sticker_pack_buy'),
        jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_pack.price_trc, 'reason', 'sticker_pack_revenue')
      )
    ));
    v_txn_id := (v_txn->>'transaction_id')::uuid;
  end if;

  if v_existing.id is not null then
    update public.trc_user_sticker_packs
      set acquired_via = case when v_pack.is_free or v_pack.price_trc = 0 then 'free_claim' else 'self_purchase' end,
          gifted_by_user_id = null,
          gift_id = null,
          ledger_transaction_id = v_txn_id,
          revoked_at = null,
          created_at = now()
      where id = v_existing.id
      returning id into v_own_id;
  else
    insert into public.trc_user_sticker_packs (
      user_id, pack_id, acquired_via, ledger_transaction_id
    ) values (
      v_uid,
      p_pack_id,
      case when v_pack.is_free or v_pack.price_trc = 0 then 'free_claim' else 'self_purchase' end,
      v_txn_id
    )
    returning id into v_own_id;
  end if;

  return jsonb_build_object(
    'ownership_id', v_own_id,
    'pack_id', p_pack_id,
    'already_owned', false,
    'price_trc', v_pack.price_trc,
    'ledger_transaction_id', v_txn_id
  );
end;
$$;

revoke all on function public.trc_purchase_sticker_pack(uuid, text) from public, anon;
grant execute on function public.trc_purchase_sticker_pack(uuid, text) to authenticated, service_role;

-- 2. Wire DM gift notices + actionable notification URLs in trc_gift_sticker_pack & trc_send_simple_gift
create or replace function public.trc_gift_sticker_pack(
  p_pack_id uuid,
  p_recipient_user_id uuid,
  p_context_type text default null,
  p_context_id text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_pack public.trc_sticker_packs%rowtype;
  v_existing_gift public.trc_gifts%rowtype;
  v_recipient_own public.trc_user_sticker_packs%rowtype;
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_tier_res jsonb;
  v_thread_id uuid := null;
  v_dm_msg_id uuid := null;
  v_dm_body text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_pack_id is null or p_recipient_user_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'pack_id, recipient_user_id and valid idempotency_key are required' using errcode = '22023';
  end if;
  if p_recipient_user_id = v_uid then
    raise exception 'Cannot gift a sticker pack to yourself' using errcode = '22023';
  end if;

  v_ref := 'stk_gift:' || v_uid::text || ':' || v_idem;

  select * into v_existing_gift
  from public.trc_gifts
  where idempotency_key = v_ref;
  if found then
    return jsonb_build_object(
      'gift_id', v_existing_gift.id,
      'idempotent', true,
      'reference', v_existing_gift.reference
    );
  end if;

  select * into v_pack
  from public.trc_sticker_packs
  where id = p_pack_id
    and status = 'published';
  if not found or not v_pack.is_giftable or v_pack.price_trc <= 0 then
    raise exception 'This sticker pack is not available as a paid gift' using errcode = 'P0002';
  end if;

  select * into v_recipient_own
  from public.trc_user_sticker_packs
  where user_id = p_recipient_user_id and pack_id = p_pack_id
  for update;

  if v_recipient_own.id is not null and v_recipient_own.revoked_at is null then
    raise exception 'Recipient already permanently owns this sticker pack' using errcode = 'P0001';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(p_recipient_user_id);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_pack.price_trc then
    raise exception 'Insufficient Ordinary TRC Coin to gift this sticker pack' using errcode = 'P0001';
  end if;

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'counterparty_user_id', p_recipient_user_id,
    'reason', 'sticker_pack_gift',
    'metadata', jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug, 'context_type', p_context_type, 'context_id', p_context_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_pack.price_trc, 'reason', 'sticker_pack_gift_debit'),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_pack.price_trc, 'reason', 'sticker_pack_gift_revenue')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous,
    ledger_transaction_id, gift_kind, sticker_pack_id, context_type, context_id, status
  ) values (
    v_ref, v_ref, v_uid, p_recipient_user_id,
    v_pack.price_trc, v_pack.price_trc, 0, 0,
    10000, 0, 0, false,
    v_txn_id, 'sticker_pack_gift', p_pack_id, p_context_type, p_context_id, 'delivered'
  )
  returning id into v_gift_id;

  if v_recipient_own.id is not null then
    update public.trc_user_sticker_packs
      set acquired_via = 'gift_received',
          gifted_by_user_id = v_uid,
          gift_id = v_gift_id,
          ledger_transaction_id = v_txn_id,
          revoked_at = null,
          created_at = now()
      where id = v_recipient_own.id;
  else
    insert into public.trc_user_sticker_packs (
      user_id, pack_id, acquired_via, gifted_by_user_id, gift_id, ledger_transaction_id
    ) values (
      p_recipient_user_id, p_pack_id, 'gift_received', v_uid, v_gift_id, v_txn_id
    );
  end if;

  insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
  values (v_uid, v_gift_id, 'gift_completed', v_pack.price_trc)
  on conflict (gift_id, event_kind) do nothing;

  v_tier_res := public.trc_recompute_gifter_tier(v_uid);

  -- Post inline DM gift notice bubble when sent inside an accepted DM conversation
  if p_context_type = 'dm'
     and p_context_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select t.id into v_thread_id
    from public.dm_threads t
    where t.id = p_context_id::uuid
      and (
        (t.founder_id = v_uid and t.counterpart_id = p_recipient_user_id)
        or (t.founder_id = p_recipient_user_id and t.counterpart_id = v_uid)
      )
      and coalesce(t.request_status, 'accepted') = 'accepted';

    if v_thread_id is not null then
      v_dm_body := 'Gifted sticker pack "' || v_pack.title || '" (' || v_pack.price_trc::integer::text || ' TRC)';
      insert into public.dm_messages (
        thread_id, sender_id, body, message_kind, gift_id, metadata
      ) values (
        v_thread_id,
        v_uid,
        v_dm_body,
        'sticker_pack_gift_notice',
        v_gift_id,
        jsonb_build_object(
          'gift_id', v_gift_id,
          'pack_id', p_pack_id,
          'pack_slug', v_pack.slug,
          'pack_title', v_pack.title,
          'cover_asset_url', v_pack.cover_asset_url,
          'price_trc', v_pack.price_trc
        )
      )
      returning id into v_dm_msg_id;

      update public.dm_threads
      set last_message_preview = v_dm_body,
          last_message_at = now()
      where id = v_thread_id;
    end if;
  end if;

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'sticker_pack_gift',
    'You Received a Sticker Pack!',
    'A member gifted you permanent access to "' || v_pack.title || '".',
    'trc_sticker_packs',
    p_pack_id,
    jsonb_build_object(
      'pack_id', p_pack_id,
      'pack_slug', v_pack.slug,
      'gift_id', v_gift_id,
      'url', case when v_thread_id is not null then '/messages' else '/stickers' end
    ),
    'stk_gift:' || v_gift_id::text
  );

  perform public.trc_record_public_activity(
    v_uid,
    'public_gift',
    'Gifted sticker pack "' || v_pack.title || '"',
    'Sent a permanent Nigerian slang sticker pack across TRC games and chats.',
    p_context_type,
    jsonb_build_object('gift_id', v_gift_id, 'pack_slug', v_pack.slug, 'recipient_user_id', p_recipient_user_id),
    'gift:' || v_gift_id::text,
    'public'
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'idempotent', false,
    'reference', v_ref,
    'pack_id', p_pack_id,
    'pack_title', v_pack.title,
    'cover_asset_url', v_pack.cover_asset_url,
    'price_trc', v_pack.price_trc,
    'dm_message_id', v_dm_msg_id,
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_gift_sticker_pack(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.trc_gift_sticker_pack(uuid, uuid, text, text, text) to authenticated, service_role;

create or replace function public.trc_send_simple_gift(
  p_gift_item_id uuid,
  p_recipient_user_id uuid,
  p_context_type text default null,
  p_context_id text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_idem text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_item public.trc_simple_gift_catalog%rowtype;
  v_existing public.trc_gifts%rowtype;
  v_bal numeric(24, 4);
  v_ref text;
  v_txn jsonb;
  v_txn_id uuid;
  v_gift_id uuid;
  v_tier_res jsonb;
  v_thread_id uuid := null;
  v_dm_msg_id uuid := null;
  v_dm_body text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_gift_item_id is null or p_recipient_user_id is null or v_idem is null or length(v_idem) < 8 then
    raise exception 'gift_item_id, recipient_user_id and valid idempotency_key are required' using errcode = '22023';
  end if;
  if p_recipient_user_id = v_uid then
    raise exception 'Cannot send a gift to yourself' using errcode = '22023';
  end if;

  v_ref := 'simple_gift:' || v_uid::text || ':' || v_idem;

  select * into v_existing
  from public.trc_gifts
  where idempotency_key = v_ref;
  if found then
    return jsonb_build_object(
      'gift_id', v_existing.id,
      'idempotent', true,
      'reference', v_existing.reference
    );
  end if;

  select * into v_item
  from public.trc_simple_gift_catalog
  where id = p_gift_item_id and is_active = true;
  if not found then
    raise exception 'Gift item not available' using errcode = 'P0002';
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  perform public.trc_coin_ensure_member_classifications(v_uid);
  perform public.trc_coin_ensure_member_classifications(p_recipient_user_id);

  select coalesce(p.balance, 0) into v_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  if coalesce(v_bal, 0) < v_item.price_trc then
    raise exception 'Insufficient Ordinary TRC Coin to send gift' using errcode = 'P0001';
  end if;

  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', v_ref,
    'actor_user_id', v_uid,
    'counterparty_user_id', p_recipient_user_id,
    'reason', 'simple_player_gift',
    'metadata', jsonb_build_object('gift_item_id', p_gift_item_id, 'slug', v_item.slug, 'context_type', p_context_type, 'context_id', p_context_id),
    'postings', jsonb_build_array(
      jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_item.price_trc, 'reason', 'simple_gift_debit'),
      jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_item.price_trc, 'reason', 'simple_gift_revenue')
    )
  ));
  v_txn_id := (v_txn->>'transaction_id')::uuid;

  insert into public.trc_gifts (
    reference, idempotency_key, sender_user_id, beneficiary_profile_id,
    gross_amount, platform_fee_amount, host_amount, beneficiary_amount,
    platform_bps, host_bps, beneficiary_bps, public_anonymous,
    ledger_transaction_id, gift_kind, simple_gift_item_id, context_type, context_id, status
  ) values (
    v_ref, v_ref, v_uid, p_recipient_user_id,
    v_item.price_trc, v_item.price_trc, 0, 0,
    10000, 0, 0, false,
    v_txn_id, 'simple_appreciation', p_gift_item_id, p_context_type, p_context_id, 'delivered'
  )
  returning id into v_gift_id;

  insert into public.trc_gifter_spend_events (user_id, gift_id, event_kind, amount_trc)
  values (v_uid, v_gift_id, 'gift_completed', v_item.price_trc)
  on conflict (gift_id, event_kind) do nothing;

  v_tier_res := public.trc_recompute_gifter_tier(v_uid);

  -- Post inline DM gift notice bubble when sent inside an accepted DM conversation
  if p_context_type = 'dm'
     and p_context_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select t.id into v_thread_id
    from public.dm_threads t
    where t.id = p_context_id::uuid
      and (
        (t.founder_id = v_uid and t.counterpart_id = p_recipient_user_id)
        or (t.founder_id = p_recipient_user_id and t.counterpart_id = v_uid)
      )
      and coalesce(t.request_status, 'accepted') = 'accepted';

    if v_thread_id is not null then
      v_dm_body := 'Sent "' || v_item.title || '" appreciation gift (' || v_item.price_trc::integer::text || ' TRC)';
      insert into public.dm_messages (
        thread_id, sender_id, body, message_kind, gift_id, metadata
      ) values (
        v_thread_id,
        v_uid,
        v_dm_body,
        'gift_notice',
        v_gift_id,
        jsonb_build_object(
          'gift_id', v_gift_id,
          'item_id', p_gift_item_id,
          'item_slug', v_item.slug,
          'item_title', v_item.title,
          'asset_url', v_item.asset_url,
          'price_trc', v_item.price_trc
        )
      )
      returning id into v_dm_msg_id;

      update public.dm_threads
      set last_message_preview = v_dm_body,
          last_message_at = now()
      where id = v_thread_id;
    end if;
  end if;

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'gift_received',
    'You Received "' || v_item.title || '"',
    'A community member sent you a ' || v_item.title || ' appreciation gift.',
    'trc_gifts',
    v_gift_id,
    jsonb_build_object(
      'gift_id', v_gift_id,
      'item_slug', v_item.slug,
      'context_type', p_context_type,
      'url', case when v_thread_id is not null then '/messages' else '/wallet' end
    ),
    'simple_gift:' || v_gift_id::text
  );

  perform public.trc_record_public_activity(
    v_uid,
    'public_gift',
    'Sent "' || v_item.title || '" appreciation gift',
    null,
    p_context_type,
    jsonb_build_object('gift_id', v_gift_id, 'item_slug', v_item.slug, 'recipient_user_id', p_recipient_user_id),
    'gift:' || v_gift_id::text,
    'public'
  );

  return jsonb_build_object(
    'gift_id', v_gift_id,
    'idempotent', false,
    'reference', v_ref,
    'item_slug', v_item.slug,
    'item_title', v_item.title,
    'asset_url', v_item.asset_url,
    'price_trc', v_item.price_trc,
    'dm_message_id', v_dm_msg_id,
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_send_simple_gift(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.trc_send_simple_gift(uuid, uuid, text, text, text) to authenticated, service_role;

-- 3. Fix classic trc_send_gift: add counterparty_user_id so recipients see incoming gifts in /wallet
--    and include notification url '/wallet' + locked search_path = ''.
create or replace function public.trc_send_gift(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_amount numeric(24,4) := round((p_payload->>'amount')::numeric, 4);
  v_idem text := nullif(trim(p_payload->>'idempotency_key'), '');
  v_anon boolean := coalesce((p_payload->>'public_anonymous')::boolean, false);
  v_app_id uuid := nullif(p_payload->>'box_application_id', '')::uuid;
  v_content_type text := nullif(p_payload->>'content_type', '');
  v_content_id uuid := nullif(p_payload->>'content_id', '')::uuid;
  v_programme_id uuid := nullif(p_payload->>'programme_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_prog public.trc_gift_programmes%rowtype;
  v_beneficiary uuid;
  v_posted_by uuid := v_uid;
  v_host uuid := null;
  v_host_page_type text := null;
  v_host_page_id uuid := null;
  v_box_event_id uuid := null;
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
  v_payload_ben uuid := nullif(p_payload->>'beneficiary_profile_id', '')::uuid;
  v_lock_key bigint;
  v_host_share_ok boolean := false;
  v_support_id uuid;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_idem is null or length(v_idem) < 8 then raise exception 'idempotency key required'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'gift amount must be positive'; end if;

  v_lock_key := ('x' || substr(md5('gift:' || v_uid::text || ':' || v_idem), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
  if found then
    if v_existing.sender_user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another sender';
    end if;
    return jsonb_build_object(
      'gift_id', v_existing.id,
      'idempotent', true,
      'reference', v_existing.reference,
      'platform_fee_amount', v_existing.platform_fee_amount,
      'host_amount', v_existing.host_amount,
      'beneficiary_amount', v_existing.beneficiary_amount,
      'ledger_transaction_id', v_existing.ledger_transaction_id
    );
  end if;

  if v_app_id is not null then
    select * into v_app from public.box_applications where id = v_app_id;
    if not found then raise exception 'contestant entry not found'; end if;
    select * into v_event from public.box_events where id = v_app.event_id;
    if not found then raise exception 'box event not found'; end if;

    v_beneficiary := coalesce(v_app.beneficiary_profile_id, v_app.user_id);
    v_box_event_id := v_event.id;
    v_host_page_type := v_event.host_page_type;
    v_host_page_id := v_event.host_page_id;
    v_content_type := 'box_application';
    v_content_id := v_app.id;

    if v_payload_ben is not null and v_payload_ben is distinct from v_beneficiary then
      raise exception 'beneficiary does not match contestant entry';
    end if;

    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active and box_event_id = v_event.id;
      if not found then raise exception 'programme not authorised for this Box Game'; end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where is_active and box_event_id = v_event.id
      order by created_at desc limit 1;
      if not found then
        select * into v_prog from public.trc_gift_programmes
        where code = 'standard_member_gift' and is_active limit 1;
      end if;
    end if;

    v_host_share_ok := coalesce(v_prog.host_share_authorised, false)
      and v_event.host_page_type = 'affiliate';

    if v_host_share_ok then
      select owner_id into v_host
      from public.affiliate_communities
      where id = v_event.host_page_id;
      if v_host is null then
        raise exception 'affiliate host could not be derived';
      end if;
    else
      v_host := null;
    end if;
  else
    v_beneficiary := v_payload_ben;
    if v_beneficiary is null then raise exception 'beneficiary required'; end if;
    perform private.trc_gift_assert_content_attribution(v_content_type, v_content_id, v_beneficiary);
    if v_programme_id is not null then
      select * into v_prog from public.trc_gift_programmes
      where id = v_programme_id and is_active;
      if not found then raise exception 'gift programme not found'; end if;
      if v_prog.host_share_authorised then
        raise exception 'hosted programme gifts require box_application_id';
      end if;
    else
      select * into v_prog from public.trc_gift_programmes
      where code = 'standard_member_gift' and is_active limit 1;
    end if;
    v_host := null;
  end if;

  if v_prog.id is null then raise exception 'gift programme not found'; end if;
  if v_beneficiary is null then raise exception 'beneficiary required'; end if;
  if v_beneficiary = v_uid then raise exception 'cannot gift yourself'; end if;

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
  if v_host_share_ok and v_host is not null then
    v_host_amt := round(v_amount * v_prog.host_bps / 10000.0, 4);
  else
    v_host_amt := 0;
  end if;
  v_ben_amt := v_amount - v_platform_amt - v_host_amt;
  if v_ben_amt < 0 then raise exception 'invalid gift split'; end if;

  v_ref := 'gift:' || v_uid::text || ':' || v_idem;
  v_postings := jsonb_build_array(
    jsonb_build_object('account_code', 'user:' || v_uid::text || ':trc_coin', 'amount', -v_amount, 'reason', 'gift_debit'),
    jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_platform_amt, 'reason', 'gift_platform_fee'),
    jsonb_build_object(
      'account_code', 'user:' || v_beneficiary::text || ':trc_coin:withdrawable_prize',
      'amount', v_ben_amt, 'reason', 'gift_beneficiary'
    )
  );
  if v_host is not null and v_host_amt > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_host::text || ':trc_coin:withdrawable_prize',
      'amount', v_host_amt, 'reason', 'gift_host'
    ));
  end if;

  perform set_config('trc.finance_rpc', '1', true);
  v_txn := public.trc_coin_post_transaction(jsonb_build_object(
    'reference', v_ref,
    'idempotency_key', 'gift:' || v_idem,
    'actor_user_id', v_uid,
    'counterparty_user_id', v_beneficiary,
    'reason', 'trc_gift',
    'metadata', jsonb_build_object(
      'beneficiary_profile_id', v_beneficiary,
      'posted_by_user_id', v_posted_by,
      'host_user_id', v_host,
      'programme_id', v_prog.id,
      'programme_code', v_prog.code,
      'public_anonymous', v_anon,
      'box_event_id', v_box_event_id,
      'box_application_id', v_app_id,
      'host_page_type', v_host_page_type,
      'host_page_id', v_host_page_id,
      'host_share_applied', v_host_share_ok,
      'content_type', v_content_type,
      'content_id', v_content_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_txn->>'replayed')::boolean, false) then
    select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference,
        'platform_fee_amount', v_existing.platform_fee_amount,
        'host_amount', v_existing.host_amount,
        'beneficiary_amount', v_existing.beneficiary_amount,
        'ledger_transaction_id', v_existing.ledger_transaction_id
      );
    end if;
    raise exception 'ledger gift replay without gift record — manual recovery required';
  end if;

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
    v_content_type, v_content_id,
    v_box_event_id, v_app_id, v_host_page_type, v_host_page_id,
    v_amount, v_platform_amt, v_host_amt, v_ben_amt,
    v_prog.platform_bps,
    case when v_host_amt > 0 then v_prog.host_bps else 0 end,
    v_prog.beneficiary_bps,
    v_anon, v_txn_id
  )
  on conflict (idempotency_key) do nothing
  returning id into v_gift_id;

  if v_gift_id is null then
    select * into v_existing from public.trc_gifts where idempotency_key = v_idem;
    return jsonb_build_object(
      'gift_id', v_existing.id, 'idempotent', true, 'reference', v_existing.reference,
      'platform_fee_amount', v_existing.platform_fee_amount,
      'host_amount', v_existing.host_amount,
      'beneficiary_amount', v_existing.beneficiary_amount,
      'ledger_transaction_id', v_existing.ledger_transaction_id
    );
  end if;

  if v_app_id is not null then
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, ledger_transaction_id,
      actor_user_id, gift_id, metadata
    ) values (
      v_box_event_id, v_app_id, 'trc_gift', v_amount, v_txn_id,
      v_uid, v_gift_id,
      jsonb_build_object('gift_id', v_gift_id, 'beneficiary_amount', v_ben_amt)
    )
    on conflict (gift_id) where (gift_id is not null) do nothing
    returning id into v_support_id;

    if v_support_id is not null then
      update public.box_applications
      set support_trc_coins = coalesce(support_trc_coins, 0) + v_amount
      where id = v_app_id;
    end if;
  end if;

  perform public.trc_notify(
    v_beneficiary,
    case when v_anon then null else v_uid end,
    'gift_received',
    'You received a TRC gift',
    case when v_anon then 'An anonymous member sent you a gift' else 'You received a TRC Coin gift' end,
    'trc_gifts', v_gift_id,
    jsonb_build_object(
      'gross_amount', v_amount,
      'beneficiary_amount', v_ben_amt,
      'public_anonymous', v_anon,
      'url', '/wallet'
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
    'ledger_transaction_id', v_txn_id,
    'host_share_applied', v_host_share_ok
  );
end;
$$;

revoke all on function public.trc_send_gift(jsonb) from public, anon;
grant execute on function public.trc_send_gift(jsonb) to authenticated;

-- 4. Update public.trc_gifts_public view to expose 20261297 columns while preserving anonymous sender redaction
create or replace view public.trc_gifts_public
with (security_barrier = true, security_invoker = false)
as
select
  g.id,
  g.reference,
  case
    when g.public_anonymous and g.sender_user_id is distinct from (select auth.uid()) and not private.is_staff()
      then null::uuid
    else g.sender_user_id
  end as sender_user_id,
  g.beneficiary_profile_id,
  case
    when g.public_anonymous and g.sender_user_id is distinct from (select auth.uid()) and not private.is_staff()
      then null::uuid
    else g.posted_by_user_id
  end as posted_by_user_id,
  g.host_user_id,
  g.programme_id,
  g.content_type,
  g.content_id,
  g.box_event_id,
  g.box_application_id,
  g.host_page_type,
  g.host_page_id,
  g.gross_amount,
  g.platform_fee_amount,
  g.host_amount,
  g.beneficiary_amount,
  g.platform_bps,
  g.host_bps,
  g.beneficiary_bps,
  g.public_anonymous,
  case
    when g.public_anonymous and g.sender_user_id is distinct from (select auth.uid()) and not private.is_staff()
      then null::uuid
    else g.ledger_transaction_id
  end as ledger_transaction_id,
  g.created_at,
  g.gift_kind,
  g.simple_gift_item_id,
  g.sticker_pack_id,
  g.context_type,
  g.context_id,
  g.status,
  g.refunded_at,
  g.refund_reason
from public.trc_gifts g
where g.sender_user_id = (select auth.uid())
   or g.beneficiary_profile_id = (select auth.uid())
   or g.host_user_id = (select auth.uid())
   or private.is_staff();

revoke all on public.trc_gifts_public from public, anon;
grant select on public.trc_gifts_public to authenticated, service_role;

-- 5. Raffle Fixes: guest anon read policies, authenticated sponsorship_pool grant,
--    ranked_splits reset on winner_count change, early audience check, and cancel notifications
grant select (sponsorship_pool) on public.trc_raffle_draws to authenticated;

drop policy if exists trc_raffle_draws_select_anon on public.trc_raffle_draws;
create policy trc_raffle_draws_select_anon on public.trc_raffle_draws
  for select to anon
  using (
    status in ('open', 'scheduled', 'closed', 'settled')
    and draw_at is not null
    and sales_close_at is not null
  );

drop policy if exists trc_raffle_results_select_anon on public.trc_raffle_results;
create policy trc_raffle_results_select_anon on public.trc_raffle_results
  for select to anon
  using (true);

create or replace function public.trc_raffle_set_winner_count(
  p_draw_id uuid,
  p_winner_count integer
)
returns public.trc_raffle_draws
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draw public.trc_raffle_draws;
begin
  if not private.is_platform_owner() then
    raise exception 'only owner can set winner_count';
  end if;
  if p_winner_count is null or p_winner_count < 1 then
    raise exception 'winner_count must be >= 1';
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then
    raise exception 'draw not found';
  end if;
  if v_draw.config_frozen then
    raise exception 'winner_count frozen after first ticket purchase';
  end if;

  update public.trc_raffle_draws
  set winner_count = p_winner_count,
      ranked_splits = case
        when distribution = 'ranked'
             and ranked_splits is not null
             and jsonb_typeof(ranked_splits) = 'array'
             and jsonb_array_length(ranked_splits) <> p_winner_count
          then null
        else ranked_splits
      end
  where id = p_draw_id
  returning * into v_draw;

  return v_draw;
end;
$$;

revoke all on function public.trc_raffle_set_winner_count(uuid, integer) from public, anon;
grant execute on function public.trc_raffle_set_winner_count(uuid, integer) to authenticated, service_role;

create or replace function public.trc_raffle_buy_tickets(
  p_draw_id uuid,
  p_ticket_count integer,
  p_consent boolean,
  p_age_attested_18 boolean,
  p_idempotency_key text,
  p_promotional_amount numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_draw public.trc_raffle_draws%rowtype;
  v_existing int;
  v_is_sub boolean;
  v_role text;
  v_total numeric(24, 4);
  v_promo numeric(24, 4) := round(coalesce(p_promotional_amount, 0), 4);
  v_ordinary numeric(24, 4);
  v_entry jsonb;
  v_alloc jsonb;
  v_purchase public.trc_raffle_purchases%rowtype;
  v_ticket_id uuid;
  i int;
  v_next int;
  v_ticket_ids uuid[] := '{}';
  v_key text := nullif(trim(p_idempotency_key), '');
  v_lock_key bigint;
  v_ord_bal numeric(24,4);
  v_promo_bal numeric(24,4);
  v_postings jsonb := '[]'::jsonb;
  v_new_gross numeric(24,4);
  v_target_fee numeric(24,4);
  v_fee_delta numeric(24,4);
  v_prize_delta numeric(24,4);
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if not coalesce(p_consent, false) or not coalesce(p_age_attested_18, false) then
    raise exception 'raffle consent and 18+ attestation required';
  end if;
  if p_ticket_count is null or p_ticket_count < 1 or p_ticket_count > 10 then
    raise exception 'ticket count must be 1..10';
  end if;
  if v_key is null then raise exception 'idempotency_key required'; end if;
  if v_promo < 0 then raise exception 'promotional amount cannot be negative'; end if;

  v_lock_key := ('x' || substr(md5(v_key), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select * into v_purchase from public.trc_raffle_purchases where idempotency_key = v_key;
  if found then
    if v_purchase.user_id is distinct from v_uid then
      raise exception 'idempotency key belongs to another account';
    end if;
    if v_purchase.draw_id is distinct from p_draw_id
       or v_purchase.ticket_count is distinct from p_ticket_count
       or coalesce(v_purchase.promotional_amount, 0) is distinct from v_promo then
      raise exception 'idempotency key already used with different arguments';
    end if;
    return jsonb_build_object(
      'ok', true, 'replayed', true, 'purchase_id', v_purchase.id,
      'tickets', v_purchase.ticket_count, 'debited', v_purchase.total_amount,
      'ordinary_amount', v_purchase.ordinary_amount,
      'promotional_amount', v_purchase.promotional_amount
    );
  end if;

  select * into v_draw from public.trc_raffle_draws where id = p_draw_id for update;
  if not found then raise exception 'draw not found'; end if;
  perform private.trc_raffle_require_schedule(v_draw);
  if v_draw.seed_commit is null then
    raise exception 'seed commitment required before ticket sales';
  end if;
  if v_draw.status not in ('scheduled', 'open') then
    raise exception 'draw not open for sales';
  end if;
  if now() >= v_draw.sales_close_at then
    raise exception 'sales closed for this draw';
  end if;

  -- Check subscriber-only audience scope BEFORE freezing config or touching ledger accounts
  if coalesce(v_draw.audience_scope, 'all') = 'subscribers_only' then
    select p.is_subscriber, p.role::text
      into v_is_sub, v_role
    from public.profiles p
    where p.id = v_uid;

    if not coalesce(v_is_sub, false)
       and coalesce(v_role, '') not in ('mumcy_imisi', 'chief_moderator') then
      raise exception 'This raffle is exclusively for Mumcy Imisi Subscribers'
        using errcode = 'P0001';
    end if;
  end if;

  select count(*)::int into v_existing
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = v_uid;
  if v_existing + p_ticket_count > 10 then
    raise exception 'maximum 10 tickets per user per draw';
  end if;

  if not v_draw.config_frozen then
    update public.trc_raffle_draws set config_frozen = true, status = 'open' where id = p_draw_id;
  elsif v_draw.status = 'scheduled' then
    update public.trc_raffle_draws set status = 'open' where id = p_draw_id;
  end if;

  perform private.trc_raffle_freeze_fee_internal(p_draw_id);
  select * into v_draw from public.trc_raffle_draws where id = p_draw_id;

  v_total := p_ticket_count * v_draw.ticket_price;
  if v_promo > v_total then raise exception 'promotional amount exceeds ticket total'; end if;
  v_ordinary := v_total - v_promo;

  perform public.trc_coin_ensure_user_accounts(v_uid, false);
  perform public.trc_coin_ensure_member_classifications(v_uid);

  select coalesce(p.balance, 0) into v_ord_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin'
  for update of a;

  select coalesce(p.balance, 0) into v_promo_bal
  from public.trc_coin_accounts a
  join public.trc_coin_balance_projections p on p.account_id = a.id
  where a.code = 'user:' || v_uid::text || ':trc_coin:promotional'
  for update of a;

  if v_ordinary > 0 and v_ord_bal < v_ordinary then
    raise exception 'insufficient Ordinary TRC for raffle entry';
  end if;
  if v_promo > 0 and v_promo_bal < v_promo then
    raise exception 'insufficient Promotional TRC for raffle entry';
  end if;

  if v_ordinary > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin',
      'amount', -v_ordinary, 'reason', 'raffle_entry_ordinary'
    ));
  end if;
  if v_promo > 0 then
    v_postings := v_postings || jsonb_build_array(jsonb_build_object(
      'account_code', 'user:' || v_uid::text || ':trc_coin:promotional',
      'amount', -v_promo, 'reason', 'raffle_entry_promotional'
    ));
  end if;
  v_postings := v_postings || jsonb_build_array(jsonb_build_object(
    'account_code', 'platform:trc_coin:raffle_pool',
    'amount', v_total, 'reason', 'raffle_entry_credit'
  ));

  perform set_config('trc.finance_rpc', '1', true);
  v_entry := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key,
    'reference', 'RAFFLE-' || substr(md5(v_key), 1, 16),
    'reason', case
      when v_promo > 0 and v_ordinary > 0 then 'raffle_entry_mixed'
      when v_promo > 0 then 'raffle_entry_promotional'
      else 'raffle_entry_ordinary'
    end,
    'source_tag', 'raffle_entry',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'ordinary_amount', v_ordinary,
      'promotional_amount', v_promo,
      'draw_id', p_draw_id
    ),
    'postings', v_postings
  ));

  if coalesce((v_entry->>'replayed')::boolean, false) then
    raise exception 'ledger idempotency replay without purchase record — manual recovery required';
  end if;

  v_new_gross := coalesce(v_draw.gross_pool, 0) + v_total;
  v_target_fee := private.trc_raffle_fee_on_gross(v_new_gross, v_draw.platform_fee_bps);
  v_fee_delta := v_target_fee - coalesce(v_draw.fee_posted_amount, 0);
  v_prize_delta := v_total - v_fee_delta;

  if v_fee_delta < 0 or v_prize_delta < 0 then
    raise exception 'raffle allocation deltas invalid — manual reconciliation required';
  end if;

  v_alloc := public.trc_coin_post_transaction(jsonb_build_object(
    'idempotency_key', v_key || ':alloc',
    'reference', 'RAFFLE-ALLOC-' || substr(md5(v_key), 1, 12),
    'reason', 'raffle_allocation',
    'source_tag', 'raffle_entry',
    'actor_user_id', v_uid,
    'metadata', jsonb_build_object(
      'draw_id', p_draw_id,
      'target_fee', v_target_fee,
      'fee_posted_before', coalesce(v_draw.fee_posted_amount, 0),
      'fee_delta', v_fee_delta
    ),
    'postings', (
      select jsonb_agg(x)
      from (
        select jsonb_build_object('account_code', 'platform:trc_coin:raffle_pool', 'amount', -v_total) as x
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:fee', 'amount', v_fee_delta)
        where v_fee_delta > 0
        union all
        select jsonb_build_object('account_code', 'platform:trc_coin:prize_payable', 'amount', v_prize_delta)
        where v_prize_delta > 0
      ) s
    )
  ));

  select coalesce(max(ticket_number), 0) into v_next
  from public.trc_raffle_tickets
  where draw_id = p_draw_id and user_id = v_uid;

  for i in 1..p_ticket_count loop
    insert into public.trc_raffle_tickets (
      draw_id, user_id, ticket_number, purchase_txn_id, consent_accepted_at, age_attested_18
    ) values (
      p_draw_id, v_uid, v_next + i, (v_entry->>'transaction_id')::uuid, now(), true
    ) returning id into v_ticket_id;
    v_ticket_ids := array_append(v_ticket_ids, v_ticket_id);
  end loop;

  insert into public.trc_raffle_purchases (
    draw_id, user_id, idempotency_key, ticket_count, ticket_price,
    total_amount, fee_amount, prize_amount, entry_txn_id, alloc_txn_id,
    ordinary_amount, promotional_amount
  ) values (
    p_draw_id, v_uid, v_key, p_ticket_count, v_draw.ticket_price,
    v_total, v_fee_delta, v_prize_delta,
    (v_entry->>'transaction_id')::uuid,
    (v_alloc->>'transaction_id')::uuid,
    v_ordinary, v_promo
  ) returning * into v_purchase;

  update public.trc_raffle_draws
  set gross_pool = v_new_gross,
      fee_amount = v_target_fee,
      fee_posted_amount = v_target_fee,
      prize_pool = v_new_gross - v_target_fee,
      ledger_allocated_gross = coalesce(ledger_allocated_gross, 0) + v_total
  where id = p_draw_id;

  return jsonb_build_object(
    'ok', true,
    'replayed', false,
    'purchase_id', v_purchase.id,
    'tickets', p_ticket_count,
    'debited', v_total,
    'ordinary_amount', v_ordinary,
    'promotional_amount', v_promo,
    'fee_delta', v_fee_delta,
    'prize_delta', v_prize_delta,
    'gross_pool', v_new_gross,
    'fee_amount', v_target_fee,
    'fee_posted_amount', v_target_fee,
    'prize_pool', v_new_gross - v_target_fee,
    'ticket_ids', to_jsonb(v_ticket_ids)
  );
end;
$$;

revoke all on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric) from public, anon;
grant execute on function public.trc_raffle_buy_tickets(uuid, integer, boolean, boolean, text, numeric) to authenticated;

-- In-app refund notifications when a raffle draw transitions to cancelled_refunded
create or replace function private.trc_comm_notify_raffle_cancelled(p_draw_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select user_id, sum(total_amount) as refunded_total
    from public.trc_raffle_purchases
    where draw_id = p_draw_id
    group by user_id
  loop
    perform public.trc_notify(
      r.user_id,
      null,
      'raffle_result',
      'Raffle Draw Cancelled & Refunded',
      'Your raffle entry (' || round(coalesce(r.refunded_total, 0), 2)::text || ' TRC) has been refunded to your wallet.',
      'raffle_draw',
      p_draw_id,
      jsonb_build_object(
        'draw_id', p_draw_id,
        'outcome', 'refunded',
        'refunded_total', r.refunded_total,
        'url', '/wallet'
      ),
      'raffle_cancel:' || p_draw_id::text || ':' || r.user_id::text
    );
  end loop;
end;
$$;

create or replace function private.trc_comm_fanout_from_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'box_events' and tg_op = 'INSERT' then
    perform public.trc_comm_fanout('competition_published', new.id, coalesce(new.title, 'New competition'), '/battles');
    if new.previous_event_id is not null then
      perform public.trc_comm_fanout('next_round', new.id, coalesce(new.title, 'Next round'), '/battles');
    end if;
  elsif tg_table_name = 'box_events' and tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'voting' then
      perform public.trc_comm_fanout('voting_open', new.id, coalesce(new.title, 'Voting is open'), '/battles');
    elsif new.status = 'completed' then
      perform public.trc_comm_fanout('results_published', new.id, coalesce(new.title, 'Results are published'), '/battles');
    end if;
  elsif tg_table_name = 'trc_raffle_draws' and tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'open' then
      perform public.trc_comm_fanout('raffle_open', new.id, 'Raffle is open', '/raffle');
    elsif new.status = 'closed' then
      perform public.trc_comm_fanout('raffle_closed', new.id, 'Raffle sales are closed', '/raffle');
    elsif new.status = 'settled' then
      perform private.trc_comm_enqueue_raffle_results(new.id);
    elsif new.status = 'cancelled_refunded' then
      perform private.trc_comm_notify_raffle_cancelled(new.id);
    end if;
  end if;
  return new;
exception when others then
  raise warning 'trc communications fanout skipped: %', sqlerrm;
  return new;
end;
$$;

-- 6. Feed verified Box Games crowns into /leaderboards?game=box_battle
create or replace function public.trc_box_crown_winner(p_application_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_name text;
  v_winner_uid uuid;
  v_was_winner boolean;
  v_week_key text;
  v_season_slug text;
  v_perf numeric(10, 2);
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  select * into v_app from public.box_applications where id = p_application_id for update;
  if not found then raise exception 'contestant entry not found'; end if;
  if not private.trc_box_event_manager_can_manage(v_app.event_id) then
    raise exception 'not authorised to crown a winner for this Box Game';
  end if;

  select * into v_event from public.box_events where id = v_app.event_id;
  v_was_winner := (v_app.status = 'winner');

  v_name := case
    when nullif(trim(v_app.representing_group), '') is not null
      then v_app.tiktok_handle || ' (' || v_app.representing_group || ')'
    else v_app.tiktok_handle
  end;

  update public.box_applications
  set status = 'winner', is_published = true, published_at = now()
  where id = p_application_id;

  update public.box_events
  set status = 'completed', winner_name = v_name, winner_tiktok = v_app.tiktok_handle
  where id = v_app.event_id;

  v_winner_uid := coalesce(v_app.beneficiary_profile_id, v_app.user_id);

  -- Record verified Box Games win into box_battle leaderboard (idempotent if already winner)
  if v_winner_uid is not null and not v_was_winner then
    v_week_key := to_char(now() at time zone 'UTC', 'IYYY-"W"IW');
    select slug into v_season_slug
    from public.trc_seasons
    where is_active = true
    order by starts_at desc
    limit 1;
    v_perf := greatest(100, coalesce(v_app.vote_count, 0) + coalesce(v_app.support_trc_coins, 0));

    insert into public.trc_game_player_ratings (
      user_id, game_type, rating, rd, volatility,
      matches_completed, wins, losses, draws,
      current_streak, best_streak, total_performance, distinct_opponents,
      algorithm_version, last_match_at, updated_at
    ) values (
      v_winner_uid, 'box_battle', 1550, 280, 0.06,
      1, 1, 0, 0,
      1, 1, v_perf, 1,
      'box_crown_v1', now(), now()
    )
    on conflict (user_id, game_type) do update set
      rating = least(3000, public.trc_game_player_ratings.rating + 35),
      rd = greatest(80, public.trc_game_player_ratings.rd - 15),
      matches_completed = public.trc_game_player_ratings.matches_completed + 1,
      wins = public.trc_game_player_ratings.wins + 1,
      current_streak = public.trc_game_player_ratings.current_streak + 1,
      best_streak = greatest(public.trc_game_player_ratings.best_streak, public.trc_game_player_ratings.current_streak + 1),
      total_performance = public.trc_game_player_ratings.total_performance + v_perf,
      distinct_opponents = public.trc_game_player_ratings.distinct_opponents + 1,
      last_match_at = now(),
      updated_at = now();

    -- Upsert all_time, weekly, and seasonal box_battle leaderboard periods
    insert into public.trc_game_leaderboard_periods (
      game_type, period_type, period_key, user_id,
      rating, season_points, matches_completed, wins,
      current_streak, best_streak, total_performance, updated_at
    )
    select
      'box_battle', p.period_type, p.period_key, v_winner_uid,
      r.rating, 100, 1, 1,
      1, 1, v_perf, now()
    from public.trc_game_player_ratings r
    cross join (
      values
        ('all_time'::text, 'all_time'::text),
        ('weekly'::text, v_week_key),
        ('seasonal'::text, coalesce(v_season_slug, 'season-1'))
    ) as p(period_type, period_key)
    where r.user_id = v_winner_uid and r.game_type = 'box_battle'
    on conflict (game_type, period_type, period_key, user_id) do update set
      rating = excluded.rating,
      season_points = public.trc_game_leaderboard_periods.season_points + 100,
      matches_completed = public.trc_game_leaderboard_periods.matches_completed + 1,
      wins = public.trc_game_leaderboard_periods.wins + 1,
      current_streak = public.trc_game_leaderboard_periods.current_streak + 1,
      best_streak = greatest(public.trc_game_leaderboard_periods.best_streak, public.trc_game_leaderboard_periods.current_streak + 1),
      total_performance = public.trc_game_leaderboard_periods.total_performance + v_perf,
      updated_at = now();

    perform public.trc_record_public_activity(
      v_winner_uid,
      'box_game_win',
      'Crowned Box Game Winner — ' || coalesce(v_event.title, 'TRC Box Battle'),
      'Verified Box Game victory recorded on the Box Battle leaderboard.',
      'box_battle',
      jsonb_build_object('event_id', v_app.event_id, 'application_id', v_app.id),
      'box_crown:' || v_app.id::text,
      'public'
    );

    perform public.trc_notify(
      v_winner_uid,
      (select auth.uid()),
      'box_game_winner',
      'You Were Crowned Box Game Winner!',
      'Congratulations on winning "' || coalesce(v_event.title, 'TRC Box Battle') || '"!',
      'box_event',
      v_app.event_id,
      jsonb_build_object('event_id', v_app.event_id, 'application_id', v_app.id, 'url', '/battles'),
      'box_crown_notify:' || v_app.id::text
    );
  end if;

  return jsonb_build_object(
    'application_id', v_app.id,
    'event_id', v_app.event_id,
    'winner_name', v_name,
    'leaderboard_recorded', (v_winner_uid is not null and not v_was_winner)
  );
end;
$$;

revoke all on function public.trc_box_crown_winner(uuid) from public, anon;
grant execute on function public.trc_box_crown_winner(uuid) to authenticated, service_role;
