-- =============================================================================
-- 20261300: Social Expansion Security, Idempotency & DM Expiry Cron Hardening
-- =============================================================================

-- 1. Scope sticker-pack & simple-gift idempotency keys by sender UUID (prevents cross-user key collisions)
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

  if found and v_recipient_own.revoked_at is null then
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

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'sticker_pack_gift',
    'You Received a Sticker Pack!',
    'A member gifted you permanent access to "' || v_pack.title || '".',
    'trc_sticker_packs',
    p_pack_id,
    jsonb_build_object('pack_id', p_pack_id, 'pack_slug', v_pack.slug, 'gift_id', v_gift_id),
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

  perform public.trc_notify(
    p_recipient_user_id,
    v_uid,
    'gift_received',
    'You Received "' || v_item.title || '"',
    'A community member sent you a ' || v_item.title || ' appreciation gift.',
    'trc_gifts',
    v_gift_id,
    jsonb_build_object('gift_id', v_gift_id, 'item_slug', v_item.slug, 'context_type', p_context_type),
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
    'gifter_tier', (v_tier_res->>'gifter_tier')::smallint
  );
end;
$$;

revoke all on function public.trc_send_simple_gift(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.trc_send_simple_gift(uuid, uuid, text, text, text) to authenticated, service_role;

-- 2. Schedule automatic DM stale-request escrow expiry / slot-restore sweep every 15 minutes
do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null
     and to_regclass('cron.job') is not null then
    if not exists (select 1 from cron.job where jobname = 'trc-dm-expire-stale-requests') then
      perform cron.schedule(
        'trc-dm-expire-stale-requests',
        '*/15 * * * *',
        $cmd$select set_config('request.jwt.claim.role', 'service_role', true); select public.trc_dm_expire_stale_requests();$cmd$
      );
    end if;
  end if;
end $$;
