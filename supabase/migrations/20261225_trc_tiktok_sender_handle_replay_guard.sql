-- ============================================================================
-- PR #16 forward repair: fix TikTok ingest column mismatch and replay clobber.
-- Forward-only. Does not rewrite historical support rows or payment settings.
-- ============================================================================

-- Recreate ingest with:
-- 1) sender_tiktok_handle (actual column) mapped into metadata.sender_handle
-- 2) existing support lookup before any failed-status write so legitimate
--    replays with mismatched caller payload cannot clobber allocated gifts
-- 3) concurrent mismatch actually persists failed status when claimed
create or replace function public.trc_box_ingest_tiktok_support(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app_id uuid := nullif(p_payload->>'box_application_id', '')::uuid;
  v_coins numeric(24,4) := round(nullif(p_payload->>'tiktok_coins', '')::numeric, 4);
  v_ext text := nullif(trim(p_payload->>'external_event_id'), '');
  v_tiktok_gift_id uuid := nullif(p_payload->>'tiktok_gift_event_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_gift public.tiktok_gift_events%rowtype;
  v_support public.box_support_events%rowtype;
  v_support_id uuid;
  v_lock_key bigint;
  v_gift_count bigint;
  v_support_count bigint;
  v_meta_gift text;
  v_recipient_gift text;
  v_recipient_app text;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    return jsonb_build_object('ok', false, 'error', 'authentication required', 'code', 'auth_required');
  end if;
  if auth.role() is distinct from 'service_role' and not private.is_staff() then
    return jsonb_build_object('ok', false, 'error', 'only staff or service role may ingest TikTok support', 'code', 'forbidden');
  end if;
  if v_app_id is null then
    return jsonb_build_object('ok', false, 'error', 'box_application_id required', 'code', 'missing_application');
  end if;
  if v_ext is null then
    return jsonb_build_object('ok', false, 'error', 'external_event_id required', 'code', 'missing_external_id');
  end if;
  if v_coins is null or v_coins <= 0 then
    return jsonb_build_object('ok', false, 'error', 'positive tiktok_coins required', 'code', 'invalid_amount');
  end if;

  v_lock_key := ('x' || substr(md5('tiktok_box:' || v_ext), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select count(*) into v_gift_count
  from public.tiktok_gift_events
  where external_event_id = v_ext;

  if v_gift_count = 0 then
    return jsonb_build_object(
      'ok', false, 'error', 'canonical TikTok gift event not found',
      'code', 'canonical_missing'
    );
  end if;
  if v_gift_count <> 1 then
    return jsonb_build_object(
      'ok', false, 'error', 'external event resolves to multiple canonical gift rows',
      'code', 'canonical_ambiguous'
    );
  end if;

  select * into v_gift
  from public.tiktok_gift_events
  where external_event_id = v_ext
  for update;

  if v_tiktok_gift_id is not null and v_gift.id is distinct from v_tiktok_gift_id then
    return jsonb_build_object(
      'ok', false, 'error', 'tiktok_gift_event_id does not match canonical gift event',
      'code', 'gift_id_mismatch'
    );
  end if;

  -- Resolve any existing support row BEFORE writing failed status so a
  -- contradictory retry cannot clobber an already-allocated gift.
  select count(*) into v_support_count
  from public.box_support_events
  where source = 'tiktok_external'
    and external_event_id = v_ext;

  if v_support_count > 1 then
    return jsonb_build_object(
      'ok', false, 'error', 'multiple support events exist for this external event',
      'code', 'support_event_ambiguous',
      'tiktok_gift_event_id', v_gift.id
    );
  end if;

  if v_support_count = 1 then
    select * into v_support
    from public.box_support_events
    where source = 'tiktok_external'
      and external_event_id = v_ext
    for update;

    v_meta_gift := nullif(v_support.metadata->>'tiktok_gift_event_id', '');
    if v_meta_gift is distinct from v_gift.id::text then
      return jsonb_build_object(
        'ok', false, 'error', 'existing support event is not bound to this canonical gift',
        'code', 'replay_gift_mismatch',
        'support_event_id', v_support.id,
        'tiktok_gift_event_id', v_gift.id
      );
    end if;
    if v_support.application_id is distinct from v_app_id then
      return jsonb_build_object(
        'ok', false, 'error', 'external event already allocated to a different contestant',
        'code', 'replay_application_mismatch',
        'support_event_id', v_support.id
      );
    end if;

    select * into v_app
    from public.box_applications
    where id = v_app_id
    for update;
    if not found then
      return jsonb_build_object(
        'ok', false, 'error', 'contestant entry not found',
        'code', 'application_missing',
        'support_event_id', v_support.id
      );
    end if;

    select * into v_event
    from public.box_events
    where id = v_app.event_id;
    if not found then
      return jsonb_build_object(
        'ok', false, 'error', 'box event not found',
        'code', 'event_missing',
        'support_event_id', v_support.id
      );
    end if;

    if v_support.event_id is distinct from v_event.id then
      return jsonb_build_object(
        'ok', false, 'error', 'external event already allocated to a different Box event',
        'code', 'replay_event_mismatch',
        'support_event_id', v_support.id
      );
    end if;
    if round(v_support.coin_units::numeric, 4) is distinct from round(v_gift.coins_spent::numeric, 4)
       or round(v_support.coin_units::numeric, 4) is distinct from v_coins then
      return jsonb_build_object(
        'ok', false, 'error', 'external event already allocated with a different coin amount',
        'code', 'replay_amount_mismatch',
        'support_event_id', v_support.id
      );
    end if;
    if nullif(v_support.metadata->>'recipient_handle', '') is not null
       and lower(trim(regexp_replace(v_support.metadata->>'recipient_handle', '^@+', '')))
           is distinct from lower(trim(regexp_replace(v_gift.recipient_handle, '^@+', ''))) then
      return jsonb_build_object(
        'ok', false, 'error', 'existing support event recipient differs from canonical gift',
        'code', 'replay_recipient_mismatch',
        'support_event_id', v_support.id
      );
    end if;
    if v_gift.box_support_event_id is not null
       and v_gift.box_support_event_id is distinct from v_support.id then
      return jsonb_build_object(
        'ok', false, 'error', 'canonical gift points to a different support event',
        'code', 'support_pointer_mismatch',
        'support_event_id', v_support.id
      );
    end if;

    update public.tiktok_gift_events
    set box_allocation_status = 'allocated',
        box_support_event_id = v_support.id,
        box_allocation_error = null
    where id = v_gift.id;

    return jsonb_build_object(
      'ok', true,
      'support_event_id', v_support.id,
      'application_id', v_support.application_id,
      'event_id', v_support.event_id,
      'tiktok_coins', v_support.coin_units,
      'idempotent', true,
      'box_allocation_status', 'allocated'
    );
  end if;

  -- New allocation path: validate caller against the canonical gift.
  if v_coins is distinct from round(v_gift.coins_spent::numeric, 4) then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'tiktok_coins does not match canonical gift event'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'tiktok_coins does not match canonical gift event',
      'code', 'amount_mismatch',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  if v_gift.gift_scope is distinct from 'box_contestant' then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'gift scope is not box_contestant'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'gift scope is not box_contestant',
      'code', 'scope_mismatch',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  select * into v_app
  from public.box_applications
  where id = v_app_id
  for update;

  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'contestant entry not found'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'contestant entry not found',
      'code', 'application_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  select * into v_event
  from public.box_events
  where id = v_app.event_id;

  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'box event not found'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'box event not found',
      'code', 'event_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  v_recipient_gift := lower(trim(regexp_replace(coalesce(v_gift.recipient_handle, ''), '^@+', '')));
  v_recipient_app := lower(trim(regexp_replace(coalesce(v_app.tiktok_handle, ''), '^@+', '')));

  if v_recipient_gift = '' or v_recipient_app = '' then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'missing recipient or contestant TikTok identity'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'missing or ambiguous recipient identity',
      'code', 'recipient_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  if v_recipient_gift is distinct from v_recipient_app then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'recipient mismatch'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false, 'error', 'gift recipient does not match contestant TikTok handle',
      'code', 'recipient_mismatch',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  if v_gift.box_support_event_id is not null
     or v_gift.box_allocation_status = 'allocated' then
    return jsonb_build_object(
      'ok', false, 'error', 'canonical gift has an allocation pointer but no matching support event',
      'code', 'support_pointer_missing',
      'tiktok_gift_event_id', v_gift.id
    );
  end if;

  update public.tiktok_gift_events
  set box_allocation_status = 'pending',
      box_allocation_error = null
  where id = v_gift.id;

  begin
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, external_event_id,
      actor_user_id, metadata
    ) values (
      v_event.id,
      v_app.id,
      'tiktok_external',
      round(v_gift.coins_spent::numeric, 4),
      v_ext,
      auth.uid(),
      jsonb_build_object(
        'tiktok_gift_event_id', v_gift.id,
        'verification', 'canonical_gift_event_bound',
        'trusted_ingestion', true,
        'provider_independently_verified', false,
        'sender_handle', v_gift.sender_tiktok_handle,
        'recipient_handle', v_gift.recipient_handle,
        'gift_name', v_gift.gift_name
      )
    )
    returning id into v_support_id;
  exception when unique_violation then
    select count(*) into v_support_count
    from public.box_support_events
    where source = 'tiktok_external'
      and external_event_id = v_ext;

    if v_support_count <> 1 then
      return jsonb_build_object(
        'ok', false, 'error', 'concurrent support allocation could not be resolved safely',
        'code', 'concurrent_allocation_unresolved',
        'box_allocation_status', 'pending'
      );
    end if;

    select * into v_support
    from public.box_support_events
    where source = 'tiktok_external'
      and external_event_id = v_ext
    for update;

    v_meta_gift := nullif(v_support.metadata->>'tiktok_gift_event_id', '');
    if v_meta_gift is distinct from v_gift.id::text
       or v_support.application_id is distinct from v_app.id
       or v_support.event_id is distinct from v_event.id
       or round(v_support.coin_units::numeric, 4) is distinct from v_coins
       or (
         nullif(v_support.metadata->>'recipient_handle', '') is not null
         and lower(trim(regexp_replace(v_support.metadata->>'recipient_handle', '^@+', '')))
             is distinct from lower(trim(regexp_replace(v_gift.recipient_handle, '^@+', '')))
       )
       or (
         v_gift.box_support_event_id is not null
         and v_gift.box_support_event_id is distinct from v_support.id
       ) then
      update public.tiktok_gift_events
      set box_allocation_status = 'failed',
          box_allocation_error = 'concurrent support event identity mismatch'
      where id = v_gift.id;
      return jsonb_build_object(
        'ok', false, 'error', 'concurrent support event identity mismatch',
        'code', 'concurrent_replay_mismatch',
        'support_event_id', v_support.id,
        'box_allocation_status', 'failed'
      );
    end if;

    update public.tiktok_gift_events
    set box_allocation_status = 'allocated',
        box_support_event_id = v_support.id,
        box_allocation_error = null
    where id = v_gift.id;

    return jsonb_build_object(
      'ok', true,
      'support_event_id', v_support.id,
      'application_id', v_support.application_id,
      'event_id', v_support.event_id,
      'tiktok_coins', v_support.coin_units,
      'idempotent', true,
      'box_allocation_status', 'allocated'
    );
  end;

  update public.box_applications
  set support_tiktok_coins = coalesce(support_tiktok_coins, 0) + round(v_gift.coins_spent::numeric, 4)
  where id = v_app.id;

  if not found then
    raise exception 'contestant entry disappeared during TikTok allocation';
  end if;

  update public.tiktok_gift_events
  set box_allocation_status = 'allocated',
      box_support_event_id = v_support_id,
      box_allocation_error = null
  where id = v_gift.id;

  return jsonb_build_object(
    'ok', true,
    'support_event_id', v_support_id,
    'application_id', v_app.id,
    'event_id', v_event.id,
    'tiktok_coins', round(v_gift.coins_spent::numeric, 4),
    'idempotent', false,
    'verification', 'canonical_gift_event_bound',
    'box_allocation_status', 'allocated'
  );
end;
$$;

revoke all on function public.trc_box_ingest_tiktok_support(jsonb)
  from public, anon;
grant execute on function public.trc_box_ingest_tiktok_support(jsonb)
  to authenticated, service_role;

-- Guard against shipping a function body that still reads the nonexistent column.
do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'trc_box_ingest_tiktok_support';

  if v_def is null then
    raise exception 'trc_box_ingest_tiktok_support missing after repair';
  end if;
  if v_def ~ 'v_gift\.sender_handle' then
    raise exception 'trc_box_ingest_tiktok_support still references v_gift.sender_handle';
  end if;
  if v_def !~ 'v_gift\.sender_tiktok_handle' then
    raise exception 'trc_box_ingest_tiktok_support missing sender_tiktok_handle mapping';
  end if;
end;
$$;
