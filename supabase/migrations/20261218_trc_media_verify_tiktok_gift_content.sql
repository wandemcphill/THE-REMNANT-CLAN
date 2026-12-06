-- ============================================================================
-- P1: battle media upload intents + verifications (mandatory for video submit)
-- P1: TikTok support processing state + locking / idempotent recovery
-- P1: gift content attribution validation
-- Keep payment_mode paused
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Media upload intents + verifications
-- ---------------------------------------------------------------------------
create table if not exists public.trc_media_upload_intents (
  id uuid primary key default gen_random_uuid(),
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose in ('battle')),
  expected_resource_type text not null check (expected_resource_type in ('video', 'image')),
  asset_public_id text not null,
  provider text not null default 'cloudinary',
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (asset_public_id)
);

create index if not exists trc_media_upload_intents_uploader_idx
  on public.trc_media_upload_intents (uploader_user_id, created_at desc);

create table if not exists public.trc_media_verifications (
  id uuid primary key default gen_random_uuid(),
  intent_id uuid not null references public.trc_media_upload_intents(id) on delete restrict,
  uploader_user_id uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose = 'battle'),
  asset_public_id text not null,
  asset_url text,
  resource_type text not null check (resource_type = 'video'),
  duration_seconds numeric(12,3) not null,
  byte_size bigint not null default 0,
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  consumed_by_application_id uuid references public.box_applications(id) on delete set null,
  unique (asset_public_id)
);

create index if not exists trc_media_verifications_uploader_idx
  on public.trc_media_verifications (uploader_user_id, verified_at desc);

alter table public.trc_media_upload_intents enable row level security;
alter table public.trc_media_verifications enable row level security;

drop policy if exists trc_media_intents_select_own on public.trc_media_upload_intents;
create policy trc_media_intents_select_own on public.trc_media_upload_intents
  for select to authenticated
  using (uploader_user_id = auth.uid() or private.is_staff() or private.is_platform_owner());

drop policy if exists trc_media_verifications_select_own on public.trc_media_verifications;
create policy trc_media_verifications_select_own on public.trc_media_verifications
  for select to authenticated
  using (uploader_user_id = auth.uid() or private.is_staff() or private.is_platform_owner());

grant select on public.trc_media_upload_intents to authenticated;
grant select on public.trc_media_verifications to authenticated;
grant all on public.trc_media_upload_intents to service_role;
grant all on public.trc_media_verifications to service_role;

-- Server (service role) creates intents; also allow authenticated via RPC
create or replace function public.trc_media_create_upload_intent(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_purpose text := coalesce(nullif(p_payload->>'purpose', ''), 'battle');
  v_resource text := coalesce(nullif(p_payload->>'expected_resource_type', ''), 'video');
  v_public_id text := nullif(trim(p_payload->>'asset_public_id'), '');
  v_provider text := coalesce(nullif(p_payload->>'provider', ''), 'cloudinary');
  v_ttl int := coalesce((p_payload->>'ttl_seconds')::int, 3600);
  v_id uuid;
  v_expires timestamptz;
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  if v_purpose is distinct from 'battle' then raise exception 'unsupported upload purpose'; end if;
  if v_resource not in ('video', 'image') then raise exception 'invalid resource type'; end if;
  if v_public_id is null then raise exception 'asset_public_id required'; end if;
  if v_ttl < 60 or v_ttl > 86400 then raise exception 'ttl out of range'; end if;

  -- Intent must be for the authenticated user only
  if nullif(p_payload->>'uploader_user_id', '') is not null
     and (p_payload->>'uploader_user_id')::uuid is distinct from v_uid then
    raise exception 'cannot create upload intent for another user';
  end if;

  v_expires := now() + make_interval(secs => v_ttl);

  insert into public.trc_media_upload_intents (
    uploader_user_id, purpose, expected_resource_type, asset_public_id, provider, expires_at
  ) values (
    v_uid, v_purpose, v_resource, v_public_id, v_provider, v_expires
  )
  on conflict (asset_public_id) do update
    set expires_at = excluded.expires_at,
        uploader_user_id = excluded.uploader_user_id,
        purpose = excluded.purpose,
        expected_resource_type = excluded.expected_resource_type,
        provider = excluded.provider
  where public.trc_media_upload_intents.uploader_user_id = v_uid
  returning id, expires_at into v_id, v_expires;

  if v_id is null then
    raise exception 'asset_public_id already reserved by another uploader';
  end if;

  return jsonb_build_object(
    'intent_id', v_id,
    'asset_public_id', v_public_id,
    'expires_at', v_expires
  );
end;
$$;

revoke all on function public.trc_media_create_upload_intent(jsonb) from public, anon;
grant execute on function public.trc_media_create_upload_intent(jsonb) to authenticated, service_role;

create or replace function public.trc_media_record_verification(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_intent_id uuid := nullif(p_payload->>'intent_id', '')::uuid;
  v_public_id text := nullif(trim(p_payload->>'asset_public_id'), '');
  v_url text := nullif(p_payload->>'asset_url', '');
  v_duration numeric(12,3) := round((p_payload->>'duration_seconds')::numeric, 3);
  v_bytes bigint := coalesce((p_payload->>'byte_size')::bigint, 0);
  v_resource text := coalesce(nullif(p_payload->>'resource_type', ''), 'video');
  v_intent public.trc_media_upload_intents%rowtype;
  v_id uuid;
  v_expires timestamptz;
begin
  -- Prefer service_role from API route; also allow same user when called with user JWT after server checks
  if auth.role() is distinct from 'service_role' then
    if v_uid is null then raise exception 'authentication required'; end if;
  else
    v_uid := coalesce(v_uid, nullif(p_payload->>'uploader_user_id', '')::uuid);
  end if;
  if v_uid is null then raise exception 'uploader required'; end if;
  if v_intent_id is null then raise exception 'intent_id required'; end if;
  if v_public_id is null then raise exception 'asset_public_id required'; end if;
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

  -- Reject if already verified and consumed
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
    'duration_seconds', v_duration,
    'expires_at', v_expires
  );
end;
$$;

revoke all on function public.trc_media_record_verification(jsonb) from public, anon;
grant execute on function public.trc_media_record_verification(jsonb) to authenticated, service_role;

-- Consume verification inside box submit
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
  if v_row.expires_at < now() then raise exception 'media verification expired'; end if;
  if v_row.consumed_at is not null then
    raise exception 'media verification already consumed';
  end if;
  if v_row.duration_seconds < 30 or v_row.duration_seconds > 60 then
    raise exception 'intro video must be between 30 and 60 seconds';
  end if;
  if p_asset_url is not null and v_row.asset_url is not null
     and v_row.asset_url is distinct from p_asset_url then
    -- Allow public_id substring match when full URL differs by CDN transforms
    if position(v_row.asset_public_id in p_asset_url) = 0 then
      raise exception 'verified asset does not match intro video url';
    end if;
  elsif p_asset_url is not null and position(v_row.asset_public_id in p_asset_url) = 0 then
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
begin
  if v_uid is null then raise exception 'authentication required'; end if;
  select * into v_event from public.box_events where id = p_event_id;
  if not found then raise exception 'event not found'; end if;
  if v_event.status not in ('open', 'live') then
    raise exception 'entries are closed';
  end if;

  if v_mode = 'video' then
    if v_video is null then raise exception 'video introduction required for video mode'; end if;
    -- Authoritative duration comes from consumed verification, not client claim
    v_authoritative_duration := private.trc_media_consume_verification(
      v_verification_id, v_uid, v_video, null
    );
    v_duration := v_authoritative_duration;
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

  if v_mode = 'video' and v_verification_id is not null then
    update public.trc_media_verifications
    set consumed_by_application_id = v_id
    where id = v_verification_id and uploader_user_id = v_uid;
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
-- 2. TikTok gift processing state + locked ingest
-- ---------------------------------------------------------------------------
alter table public.tiktok_gift_events
  add column if not exists box_allocation_status text
    check (box_allocation_status is null or box_allocation_status in (
      'pending', 'allocated', 'failed', 'not_applicable'
    ));
alter table public.tiktok_gift_events
  add column if not exists box_allocation_error text;
alter table public.tiktok_gift_events
  add column if not exists box_support_event_id uuid;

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
  v_support_id uuid;
  v_existing uuid;
  v_lock_key bigint;
begin
  if auth.uid() is null and auth.role() is distinct from 'service_role' then
    raise exception 'authentication required';
  end if;
  if auth.role() is distinct from 'service_role' and not private.is_staff() then
    raise exception 'only staff or service role may ingest TikTok support';
  end if;
  if v_app_id is null then raise exception 'box_application_id required'; end if;
  if v_ext is null then raise exception 'external_event_id required'; end if;

  v_lock_key := ('x' || substr(md5('tiktok_box:' || v_ext), 1, 16))::bit(64)::bigint;
  perform pg_advisory_xact_lock(v_lock_key);

  select id into v_existing
  from public.box_support_events
  where source = 'tiktok_external' and external_event_id = v_ext;
  if found then
    if v_tiktok_gift_id is not null then
      update public.tiktok_gift_events
      set box_allocation_status = 'allocated',
          box_support_event_id = v_existing,
          box_allocation_error = null
      where id = v_tiktok_gift_id;
    else
      update public.tiktok_gift_events
      set box_allocation_status = 'allocated',
          box_support_event_id = v_existing,
          box_allocation_error = null
      where external_event_id = v_ext;
    end if;
    return jsonb_build_object('support_event_id', v_existing, 'idempotent', true);
  end if;

  if v_tiktok_gift_id is not null then
    select * into v_gift from public.tiktok_gift_events where id = v_tiktok_gift_id for update;
  else
    select * into v_gift from public.tiktok_gift_events where external_event_id = v_ext for update;
  end if;
  if not found then
    raise exception 'canonical TikTok gift event not found';
  end if;
  if v_gift.external_event_id is distinct from v_ext then
    raise exception 'external_event_id does not match canonical gift event';
  end if;
  if v_tiktok_gift_id is not null and v_gift.id is distinct from v_tiktok_gift_id then
    raise exception 'tiktok_gift_event_id does not match canonical gift event';
  end if;
  if v_coins is not null and round(v_gift.coins_spent::numeric, 4) is distinct from v_coins then
    raise exception 'tiktok_coins does not match canonical gift event';
  end if;
  if v_gift.gift_scope is distinct from 'box_contestant' then
    raise exception 'gift scope is not box_contestant';
  end if;

  if v_gift.box_allocation_status = 'allocated' and v_gift.box_support_event_id is not null then
    return jsonb_build_object(
      'support_event_id', v_gift.box_support_event_id,
      'idempotent', true
    );
  end if;

  update public.tiktok_gift_events
  set box_allocation_status = 'pending',
      box_allocation_error = null
  where id = v_gift.id;

  select * into v_app from public.box_applications where id = v_app_id for update;
  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed', box_allocation_error = 'contestant entry not found'
    where id = v_gift.id;
    raise exception 'contestant entry not found';
  end if;
  select * into v_event from public.box_events where id = v_app.event_id;
  if not found then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed', box_allocation_error = 'box event not found'
    where id = v_gift.id;
    raise exception 'box event not found';
  end if;

  if v_gift.recipient_handle is null or nullif(trim(v_app.tiktok_handle), '') is null then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'missing recipient or contestant TikTok identity'
    where id = v_gift.id;
    raise exception 'missing or ambiguous recipient identity';
  end if;
  if lower(regexp_replace(v_gift.recipient_handle, '^@', ''))
     is distinct from lower(regexp_replace(v_app.tiktok_handle, '^@', '')) then
    update public.tiktok_gift_events
    set box_allocation_status = 'failed',
        box_allocation_error = 'recipient mismatch'
    where id = v_gift.id;
    raise exception 'gift recipient does not match contestant TikTok handle';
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
        'sender_handle', v_gift.sender_handle,
        'gift_name', v_gift.gift_name
      )
    )
    returning id into v_support_id;
  exception when unique_violation then
    select id into v_support_id
    from public.box_support_events
    where source = 'tiktok_external' and external_event_id = v_ext;
    update public.tiktok_gift_events
    set box_allocation_status = 'allocated',
        box_support_event_id = v_support_id,
        box_allocation_error = null
    where id = v_gift.id;
    return jsonb_build_object('support_event_id', v_support_id, 'idempotent', true);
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
    'support_event_id', v_support_id,
    'application_id', v_app.id,
    'tiktok_coins', round(v_gift.coins_spent::numeric, 4),
    'idempotent', false,
    'verification', 'canonical_gift_event_bound',
    'box_allocation_status', 'allocated'
  );
end;
$$;

revoke all on function public.trc_box_ingest_tiktok_support(jsonb) from public, anon;
grant execute on function public.trc_box_ingest_tiktok_support(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Gift content attribution
-- ---------------------------------------------------------------------------
create or replace function private.trc_gift_assert_content_attribution(
  p_content_type text,
  p_content_id uuid,
  p_beneficiary uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if p_content_type is null and p_content_id is null then
    return; -- direct profile gift
  end if;
  if p_content_type is null or p_content_id is null then
    raise exception 'content_type and content_id must both be provided';
  end if;

  if p_content_type = 'profile' then
    if p_content_id is distinct from p_beneficiary then
      raise exception 'profile content_id must equal beneficiary';
    end if;
    if not exists (select 1 from public.profiles where id = p_content_id) then
      raise exception 'profile content not found';
    end if;
    return;
  end if;

  if p_content_type = 'post' then
    select author_id into v_owner from public.posts where id = p_content_id;
    if v_owner is null then raise exception 'post content not found'; end if;
    if v_owner is distinct from p_beneficiary then
      raise exception 'post does not belong to beneficiary';
    end if;
    return;
  end if;

  if p_content_type = 'box_application' then
    select coalesce(beneficiary_profile_id, user_id) into v_owner
    from public.box_applications where id = p_content_id;
    if v_owner is null then raise exception 'box application content not found'; end if;
    if v_owner is distinct from p_beneficiary then
      raise exception 'box application does not belong to beneficiary';
    end if;
    return;
  end if;

  if p_content_type = 'gifter' then
    if p_content_id is distinct from p_beneficiary then
      raise exception 'gifter content_id must equal beneficiary';
    end if;
    if not exists (
      select 1 from public.profiles where id = p_content_id and role = 'gifter'
    ) then
      raise exception 'gifter profile not found';
    end if;
    return;
  end if;

  if p_content_type = 'sponsor' then
    -- Sponsor company pages: beneficiary must be an operator of the company
    if not exists (select 1 from public.trc_sponsors where id = p_content_id and is_active) then
      raise exception 'sponsor content not found';
    end if;
    if not exists (
      select 1 from public.trc_sponsor_operators o
      where o.sponsor_id = p_content_id and o.user_id = p_beneficiary
    ) then
      raise exception 'beneficiary is not an authorised operator of sponsor content';
    end if;
    return;
  end if;

  raise exception 'unsupported gift content_type';
end;
$$;

revoke all on function private.trc_gift_assert_content_attribution(text, uuid, uuid)
  from public, anon, authenticated;

create or replace function public.trc_send_gift(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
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
      'public_anonymous', v_anon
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

update public.trc_coin_finance_settings
set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
where true;
