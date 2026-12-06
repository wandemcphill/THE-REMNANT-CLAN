-- ============================================================================
-- PR A integrity repair: server-only media verification + durable TikTok allocation
-- Do not change payment_mode / providers here beyond reaffirming paused
-- ============================================================================

-- ---------------------------------------------------------------------------
-- A1: Media verification record — service_role only
-- ---------------------------------------------------------------------------
create or replace function public.trc_media_record_verification(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_intent_id uuid := nullif(p_payload->>'intent_id', '')::uuid;
  v_public_id text := nullif(trim(p_payload->>'asset_public_id'), '');
  v_url text := nullif(trim(p_payload->>'asset_url'), '');
  v_duration numeric(12,3) := round((p_payload->>'duration_seconds')::numeric, 3);
  v_bytes bigint := coalesce((p_payload->>'byte_size')::bigint, 0);
  v_resource text := coalesce(nullif(p_payload->>'resource_type', ''), 'video');
  v_intent public.trc_media_upload_intents%rowtype;
  v_id uuid;
  v_expires timestamptz;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'service role required to record media verification';
  end if;

  v_uid := nullif(p_payload->>'uploader_user_id', '')::uuid;
  if v_uid is null then raise exception 'uploader_user_id required'; end if;
  if v_intent_id is null then raise exception 'intent_id required'; end if;
  if v_public_id is null then raise exception 'asset_public_id required'; end if;
  if v_url is null then raise exception 'canonical asset_url required'; end if;
  if v_resource is distinct from 'video' then raise exception 'only video verification supported'; end if;
  if v_duration is null or v_duration < 30 or v_duration > 60 then
    raise exception 'intro video must be between 30 and 60 seconds';
  end if;
  if v_bytes <= 0 or v_bytes > 80 * 1024 * 1024 then
    raise exception 'video byte size invalid or exceeds 80 MB';
  end if;

  select * into v_intent from public.trc_media_upload_intents
  where id = v_intent_id for update;
  if not found then raise exception 'upload intent not found'; end if;
  if v_intent.uploader_user_id is distinct from v_uid then
    raise exception 'upload intent belongs to another user';
  end if;
  if v_intent.expires_at < now() then raise exception 'upload intent expired'; end if;
  if v_intent.purpose is distinct from 'battle' then raise exception 'intent purpose mismatch'; end if;
  if v_intent.asset_public_id is distinct from v_public_id then
    raise exception 'asset_public_id does not match intent';
  end if;
  if v_intent.expected_resource_type is distinct from 'video' then
    raise exception 'intent expected resource type is not video';
  end if;

  if exists (
    select 1 from public.trc_media_verifications v
    where v.asset_public_id = v_public_id and v.consumed_at is not null
  ) then
    raise exception 'verification already consumed for this asset';
  end if;

  v_expires := now() + interval '2 hours';

  insert into public.trc_media_verifications (
    intent_id, uploader_user_id, purpose, asset_public_id, asset_url,
    resource_type, duration_seconds, byte_size, expires_at
  ) values (
    v_intent_id, v_uid, 'battle', v_public_id, v_url,
    'video', v_duration, v_bytes, v_expires
  )
  on conflict (asset_public_id) do update
    set duration_seconds = excluded.duration_seconds,
        byte_size = excluded.byte_size,
        asset_url = excluded.asset_url,
        verified_at = now(),
        expires_at = excluded.expires_at,
        consumed_at = null,
        consumed_by_application_id = null
  where public.trc_media_verifications.uploader_user_id = v_uid
    and public.trc_media_verifications.consumed_at is null
  returning id into v_id;

  if v_id is null then
    raise exception 'cannot replace verification for this asset';
  end if;

  return jsonb_build_object(
    'verification_id', v_id,
    'asset_public_id', v_public_id,
    'asset_url', v_url,
    'duration_seconds', v_duration,
    'expires_at', v_expires
  );
end;
$$;

revoke all on function public.trc_media_record_verification(jsonb)
  from public, anon, authenticated;
grant execute on function public.trc_media_record_verification(jsonb) to service_role;

revoke insert, update, delete on table public.trc_media_verifications from authenticated, anon;
revoke insert, update, delete on table public.trc_media_upload_intents from authenticated, anon;

-- Strict URL match: exact canonical URL, or Cloudinary delivery path containing /{public_id}
create or replace function private.trc_media_urls_match(
  p_verified_url text,
  p_public_id text,
  p_submitted_url text
)
returns boolean
language plpgsql
immutable
as $$
declare
  v_esc text;
begin
  if p_verified_url is null or p_submitted_url is null or p_public_id is null then
    return false;
  end if;
  if p_verified_url = p_submitted_url then
    return true;
  end if;
  -- Require Cloudinary-style path: .../upload/.../{public_id}(...optional extension/query)
  v_esc := regexp_replace(p_public_id, '([\\.^$|?*+(){}\[\]\\\\])', '\\\1', 'g');
  if p_submitted_url ~* ('/upload/')
     and p_submitted_url ~* ('/' || v_esc || '(\\.|/|\\?|$)') then
    -- Reject if public_id only appears in query string without path segment
    if position('/' || p_public_id in p_submitted_url) > 0
       or p_submitted_url ~* ('/' || v_esc || '\\.') then
      return true;
    end if;
  end if;
  return false;
end;
$$;

create or replace function private.trc_media_consume_verification(
  p_verification_id uuid,
  p_uploader uuid,
  p_asset_url text,
  p_application_id uuid
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.trc_media_verifications%rowtype;
begin
  if p_verification_id is null then
    raise exception 'media verification required for video introduction';
  end if;
  if p_application_id is null then
    raise exception 'application id required to consume media verification';
  end if;
  if p_asset_url is null then
    raise exception 'verified asset url required';
  end if;

  select * into v_row from public.trc_media_verifications
  where id = p_verification_id for update;
  if not found then raise exception 'media verification not found'; end if;
  if v_row.uploader_user_id is distinct from p_uploader then
    raise exception 'media verification belongs to another user';
  end if;
  if v_row.purpose is distinct from 'battle' then
    raise exception 'media verification purpose mismatch';
  end if;
  if v_row.resource_type is distinct from 'video' then
    raise exception 'media verification is not a video';
  end if;
  if v_row.asset_url is null then
    raise exception 'verification missing canonical asset url';
  end if;
  if v_row.expires_at < now() then raise exception 'media verification expired'; end if;
  if v_row.consumed_at is not null then
    raise exception 'media verification already consumed';
  end if;
  if v_row.duration_seconds < 30 or v_row.duration_seconds > 60 then
    raise exception 'intro video must be between 30 and 60 seconds';
  end if;

  -- Exact canonical URL, or Cloudinary path containing the public_id segment
  if not private.trc_media_urls_match(v_row.asset_url, v_row.asset_public_id, p_asset_url) then
    raise exception 'verified asset does not match intro video url';
  end if;

  update public.trc_media_verifications
  set consumed_at = now(),
      consumed_by_application_id = p_application_id
  where id = p_verification_id;

  return v_row.duration_seconds;
end;
$$;

revoke all on function private.trc_media_consume_verification(uuid, uuid, text, uuid)
  from public, anon, authenticated;

-- Submit: upsert first, then consume; use canonical verified URL for video
create or replace function public.trc_box_submit_entry(
  p_event_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.box_events%rowtype;
  v_mode text := coalesce(p_payload->>'intro_mode', 'photo_text');
  v_text text := nullif(trim(coalesce(p_payload->>'intro_text', p_payload->>'pitch_note', '')), '');
  v_photo text := nullif(p_payload->>'intro_photo_url', '');
  v_video text := nullif(p_payload->>'intro_video_url', '');
  v_thumb text := nullif(p_payload->>'intro_thumbnail_url', '');
  v_duration numeric := nullif(p_payload->>'intro_video_duration_seconds', '')::numeric;
  v_verification_id uuid := nullif(p_payload->>'media_verification_id', '')::uuid;
  v_id uuid;
  v_authoritative_duration numeric;
  v_ver public.trc_media_verifications%rowtype;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'event not found'; end if;
  if v_event.status not in ('open', 'live') then
    raise exception 'entries are closed';
  end if;

  if v_mode = 'video' then
    if v_verification_id is null then
      raise exception 'media verification required for video introduction';
    end if;
    select * into v_ver from public.trc_media_verifications
    where id = v_verification_id for update;
    if not found then raise exception 'media verification not found'; end if;
    if v_ver.uploader_user_id is distinct from v_uid then
      raise exception 'media verification belongs to another user';
    end if;
    if v_ver.purpose is distinct from 'battle' then
      raise exception 'media verification purpose mismatch';
    end if;
    if v_ver.resource_type is distinct from 'video' then
      raise exception 'media verification is not a video';
    end if;
    if v_ver.asset_url is null then raise exception 'verification missing canonical asset url'; end if;
    if v_ver.expires_at < now() then raise exception 'media verification expired'; end if;
    if v_ver.consumed_at is not null then
      raise exception 'media verification already consumed';
    end if;
    if v_ver.duration_seconds < 30 or v_ver.duration_seconds > 60 then
      raise exception 'intro video must be between 30 and 60 seconds';
    end if;
    -- Force canonical verified URL; ignore arbitrary browser URL
    v_video := v_ver.asset_url;
    v_duration := v_ver.duration_seconds;
  elsif v_mode = 'photo_text' then
    if v_photo is null and v_text is null then
      raise exception 'photograph or written introduction required';
    end if;
    v_video := null;
    v_duration := null;
    v_verification_id := null;
  else
    raise exception 'invalid intro mode';
  end if;

  insert into public.box_applications (
    event_id, user_id, full_name, tiktok_handle, representing_group,
    pitch_note, media_url, intro_mode, intro_text, intro_photo_url,
    intro_video_url, intro_video_duration_seconds, intro_thumbnail_url,
    qa_responses, status, beneficiary_profile_id, support_target_coins
  )
  values (
    p_event_id,
    v_uid,
    coalesce(nullif(p_payload->>'full_name', ''), (select display_name from public.profiles where id = v_uid)),
    coalesce(nullif(p_payload->>'tiktok_handle', ''), ''),
    nullif(p_payload->>'representing_group', ''),
    v_text,
    coalesce(v_video, v_photo),
    v_mode,
    v_text,
    v_photo,
    v_video,
    v_duration,
    v_thumb,
    coalesce(p_payload->'qa_responses', '[]'::jsonb),
    'pending',
    v_uid,
    nullif(p_payload->>'support_target_coins', '')::numeric
  )
  on conflict (event_id, user_id) do update set
    full_name = excluded.full_name,
    tiktok_handle = excluded.tiktok_handle,
    representing_group = excluded.representing_group,
    pitch_note = excluded.pitch_note,
    media_url = excluded.media_url,
    intro_mode = excluded.intro_mode,
    intro_text = excluded.intro_text,
    intro_photo_url = excluded.intro_photo_url,
    intro_video_url = excluded.intro_video_url,
    intro_video_duration_seconds = excluded.intro_video_duration_seconds,
    intro_thumbnail_url = excluded.intro_thumbnail_url,
    qa_responses = excluded.qa_responses,
    support_target_coins = excluded.support_target_coins
  where public.box_applications.status = 'pending'
  returning id into v_id;

  if v_id is null then
    raise exception 'entry not updatable (not pending) or conflict';
  end if;

  if v_mode = 'video' then
    v_authoritative_duration := private.trc_media_consume_verification(
      v_verification_id, v_uid, v_video, v_id
    );
    update public.box_applications
    set intro_video_duration_seconds = v_authoritative_duration,
        intro_video_url = v_video,
        media_url = v_video
    where id = v_id;
    v_duration := v_authoritative_duration;
  end if;

  return jsonb_build_object(
    'application_id', v_id,
    'event_id', p_event_id,
    'intro_mode', v_mode,
    'intro_video_duration_seconds', v_duration,
    'media_verification_id', v_verification_id
  );
end;
$$;

revoke all on function public.trc_box_submit_entry(uuid, jsonb) from public, anon;
grant execute on function public.trc_box_submit_entry(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- A2: Durable TikTok allocation — return structured failure (no raise after status)
-- ---------------------------------------------------------------------------
create or replace function public.trc_box_ingest_tiktok_support(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_app_id uuid := (p_payload->>'box_application_id')::uuid;
  v_coins numeric(24,4) := round((p_payload->>'tiktok_coins')::numeric, 4);
  v_ext text := nullif(trim(p_payload->>'external_event_id'), '');
  v_tiktok_gift_id uuid := nullif(p_payload->>'tiktok_gift_event_id', '')::uuid;
  v_app public.box_applications%rowtype;
  v_event public.box_events%rowtype;
  v_gift public.tiktok_gift_events%rowtype;
  v_support public.box_support_events%rowtype;
  v_support_id uuid;
  v_lock_key bigint;
  v_meta_gift uuid;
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

  v_lock_key := ('x' || substr(md5('tiktok_box:' || v_ext), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  -- Replay: lock existing support and validate identity
  select * into v_support
  from public.box_support_events
  where source = 'tiktok_external' and external_event_id = v_ext
  for update;
  if found then
    if v_support.application_id is distinct from v_app_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'external event already allocated to a different contestant',
        'code', 'replay_application_mismatch',
        'support_event_id', v_support.id
      );
    end if;
    if v_coins is not null and round(v_support.coin_units::numeric, 4) is distinct from v_coins then
      return jsonb_build_object(
        'ok', false,
        'error', 'external event already allocated with a different coin amount',
        'code', 'replay_amount_mismatch',
        'support_event_id', v_support.id
      );
    end if;
    v_meta_gift := nullif(v_support.metadata->>'tiktok_gift_event_id', '')::uuid;
    if v_tiktok_gift_id is not null and v_meta_gift is not null
       and v_meta_gift is distinct from v_tiktok_gift_id then
      return jsonb_build_object(
        'ok', false,
        'error', 'external event already bound to a different canonical gift',
        'code', 'replay_gift_mismatch',
        'support_event_id', v_support.id
      );
    end if;

    if v_tiktok_gift_id is not null then
      update public.tiktok_gift_events
      set box_allocation_status = 'allocated',
          box_support_event_id = v_support.id,
          box_allocation_error = null
      where id = v_tiktok_gift_id;
    else
      update public.tiktok_gift_events
      set box_allocation_status = 'allocated',
          box_support_event_id = v_support.id,
          box_allocation_error = null
      where external_event_id = v_ext;
    end if;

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

  if v_tiktok_gift_id is not null then
    select * into v_gift from public.tiktok_gift_events where id = v_tiktok_gift_id for update;
  else
    select * into v_gift from public.tiktok_gift_events where external_event_id = v_ext for update;
  end if;
  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', 'canonical TikTok gift event not found',
      'code', 'canonical_missing'
    );
  end if;
  if v_gift.external_event_id is distinct from v_ext then
    return jsonb_build_object(
      'ok', false,
      'error', 'external_event_id does not match canonical gift event',
      'code', 'external_id_mismatch',
      'tiktok_gift_event_id', v_gift.id
    );
  end if;
  if v_tiktok_gift_id is not null and v_gift.id is distinct from v_tiktok_gift_id then
    return jsonb_build_object(
      'ok', false,
      'error', 'tiktok_gift_event_id does not match canonical gift event',
      'code', 'gift_id_mismatch'
    );
  end if;
  if v_coins is not null and round(v_gift.coins_spent::numeric, 4) is distinct from v_coins then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'tiktok_coins does not match canonical gift event'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'tiktok_coins does not match canonical gift event',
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
      'ok', false,
      'error', 'gift scope is not box_contestant',
      'code', 'scope_mismatch',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  if v_gift.box_allocation_status = 'allocated' and v_gift.box_support_event_id is not null then
    select * into v_support from public.box_support_events where id = v_gift.box_support_event_id;
    if found then
      if v_support.application_id is distinct from v_app_id then
        return jsonb_build_object(
          'ok', false,
          'error', 'gift already allocated to a different contestant',
          'code', 'replay_application_mismatch',
          'support_event_id', v_support.id
        );
      end if;
      return jsonb_build_object(
        'ok', true,
        'support_event_id', v_support.id,
        'idempotent', true,
        'box_allocation_status', 'allocated'
      );
    end if;
  end if;

  update public.tiktok_gift_events
  set box_allocation_status = 'pending',
      box_allocation_error = null
  where id = v_gift.id;

  select * into v_app from public.box_applications where id = v_app_id for update;
  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'contestant entry not found'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'contestant entry not found',
      'code', 'application_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'box event not found'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'box event not found',
      'code', 'event_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  if v_gift.recipient_handle is null or nullif(trim(v_app.tiktok_handle), '') is null then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'missing recipient or contestant TikTok identity'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'missing or ambiguous recipient identity',
      'code', 'recipient_missing',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;
  if lower(regexp_replace(v_gift.recipient_handle, '^@', ''))
     is distinct from lower(regexp_replace(v_app.tiktok_handle, '^@', '')) then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'recipient mismatch'
    where id = v_gift.id;
    return jsonb_build_object(
      'ok', false,
      'error', 'gift recipient does not match contestant TikTok handle',
      'code', 'recipient_mismatch',
      'tiktok_gift_event_id', v_gift.id,
      'box_allocation_status', 'failed'
    );
  end if;

  begin
    insert into public.box_support_events (
      event_id, application_id, source, coin_units, external_event_id,
      actor_user_id, metadata
    ) values (
      v_event.id, v_app.id, 'tiktok_external', round(v_gift.coins_spent::numeric, 4), v_ext,
      auth.uid(),
      jsonb_build_object(
        'tiktok_gift_event_id', v_gift.id,
        'verification', 'canonical_gift_event_bound',
        'trusted_ingestion', true,
        'provider_independently_verified', false,
        'sender_handle', v_gift.sender_tiktok_handle,
        'gift_name', v_gift.gift_name
      )
    )
    returning id into v_support_id;
  exception when unique_violation then
    select * into v_support
    from public.box_support_events
    where source = 'tiktok_external' and external_event_id = v_ext;
    if v_support.application_id is distinct from v_app_id then
      update public.tiktok_gift_events
      set box_allocation_status = 'failed',
          box_allocation_error = 'concurrent allocation contestant mismatch'
      where id = v_gift.id;
      return jsonb_build_object(
        'ok', false,
        'error', 'external event already allocated to a different contestant',
        'code', 'replay_application_mismatch',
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
      'idempotent', true,
      'box_allocation_status', 'allocated'
    );
  end;

  update public.box_applications
  set support_tiktok_coins = coalesce(support_tiktok_coins, 0) + round(v_gift.coins_spent::numeric, 4)
  where id = v_app.id;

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

revoke all on function public.trc_box_ingest_tiktok_support(jsonb) from public, anon;
grant execute on function public.trc_box_ingest_tiktok_support(jsonb) to authenticated, service_role;

-- Reaffirm paused (no enablement)
update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
