-- ============================================================================
-- PR #16 follow-up: strict TikTok replay identity and canonical media URL.
-- Forward-only. Does not alter historical support rows or payment settings.
-- ============================================================================

-- A replay must refer to the exact server-verified Cloudinary asset. The
-- submit RPC overwrites the browser URL with this stored canonical URL before
-- calling the consume helper, so transforms/substring matching are unnecessary.
create or replace function private.trc_media_urls_match(
  p_verified_url text,
  p_public_id text,
  p_submitted_url text
)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_verified_url is not null
     and p_submitted_url is not null
     and p_verified_url = p_submitted_url;
$$;

revoke all on function private.trc_media_urls_match(text, text, text)
  from public, anon, authenticated;

-- Fail safely if historical rows prevent a unique TikTok external-event
-- constraint. Never delete, rewrite, or choose among historical duplicates.
do $$
declare
  v_index_oid oid;
  v_index_def text;
  v_index_predicate text;
  v_index_predicate_compact text;
  v_is_unique boolean;
  v_is_valid boolean;
  v_is_ready boolean;
  v_is_expected_table boolean;
  v_duplicate_groups bigint;
begin
  v_index_oid := to_regclass('public.box_support_events_external_uidx');

  if v_index_oid is not null then
    select i.indisunique,
           i.indisvalid,
           i.indisready,
           i.indrelid = 'public.box_support_events'::regclass,
           pg_get_indexdef(i.indexrelid),
           pg_get_expr(i.indpred, i.indrelid)
      into v_is_unique, v_is_valid, v_is_ready, v_is_expected_table,
           v_index_def, v_index_predicate
    from pg_index i
    where i.indexrelid = v_index_oid;

    v_index_predicate_compact := regexp_replace(
      lower(coalesce(v_index_predicate, '')),
      '[[:space:]()]',
      '',
      'g'
    );

    if coalesce(v_is_unique, false) is not true
       or coalesce(v_is_valid, false) is not true
       or coalesce(v_is_ready, false) is not true
       or coalesce(v_is_expected_table, false) is not true
       or coalesce(v_index_def, '') not ilike '%(source, external_event_id)%'
       or (
         v_index_predicate is not null
         and v_index_predicate_compact not in (
           'external_event_idisnotnull',
           'source=''tiktok_external''::text',
           'source=''tiktok_external''::textandexternal_event_idisnotnull',
           'external_event_idisnotnullandsource=''tiktok_external''::text'
         )
       ) then
      raise exception
        'box_support_events_external_uidx exists but is not a unique (source, external_event_id) index with non-null external IDs: %',
        v_index_def;
    end if;
  else
    select count(*) into v_duplicate_groups
    from (
      select external_event_id
      from public.box_support_events
      where source = 'tiktok_external'
        and external_event_id is not null
      group by external_event_id
      having count(*) > 1
    ) duplicates;

    if v_duplicate_groups > 0 then
      raise exception
        'Cannot create TikTok external-event unique index: % historical duplicate groups must be reviewed without automatic deletion',
        v_duplicate_groups;
    end if;

    create unique index box_support_events_external_uidx
      on public.box_support_events (source, external_event_id)
      where source = 'tiktok_external'
        and external_event_id is not null;
  end if;
end;
$$;

-- Strictly bind one canonical gift, one contestant, one Box event, and one
-- amount to a single support event. Advisory locking and the unique partial
-- index protect concurrent deliveries; replay validation protects identity.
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

  -- Resolve the canonical event from external_event_id first. A caller-supplied
  -- gift UUID may confirm this row, but can never select a different row.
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
  if v_gift.external_event_id is distinct from v_ext then
    return jsonb_build_object(
      'ok', false, 'error', 'external_event_id does not match canonical gift event',
      'code', 'external_id_mismatch'
    );
  end if;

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

  if v_gift.recipient_handle is null
     or nullif(trim(v_app.tiktok_handle), '') is null then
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

  if lower(trim(regexp_replace(v_gift.recipient_handle, '^@', '')))
     is distinct from
     lower(trim(regexp_replace(v_app.tiktok_handle, '^@', ''))) then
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
    if v_support.application_id is distinct from v_app.id then
      return jsonb_build_object(
        'ok', false, 'error', 'external event already allocated to a different contestant',
        'code', 'replay_application_mismatch',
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
       and lower(trim(regexp_replace(v_support.metadata->>'recipient_handle', '^@', '')))
           is distinct from lower(trim(regexp_replace(v_gift.recipient_handle, '^@', ''))) then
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

  -- A non-null pointer with no matching external-event row is inconsistent;
  -- do not create another credit or silently repair the pointer.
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
    -- This is a race or an out-of-band writer. Re-read and accept only the
    -- exact same canonical gift/application/event/amount/recipient binding.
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
         and lower(trim(regexp_replace(v_support.metadata->>'recipient_handle', '^@', '')))
             is distinct from lower(trim(regexp_replace(v_gift.recipient_handle, '^@', '')))
       )
       or (
         v_gift.box_support_event_id is not null
         and v_gift.box_support_event_id is distinct from v_support.id
       ) then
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
