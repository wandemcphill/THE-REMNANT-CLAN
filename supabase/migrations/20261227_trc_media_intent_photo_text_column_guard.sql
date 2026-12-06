-- ============================================================================
-- PR follow-up: media intent public-id binding, photo_text video bypass,
-- and media-column update guard. Forward-only. No payment changes.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- B1: Upload intent — service-role path with explicit uploader; require
-- full Cloudinary public id under trc/battle/; revoke authenticated execute.
-- ---------------------------------------------------------------------------
create or replace function public.trc_media_create_upload_intent(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := auth.role();
  v_uid uuid := auth.uid();
  v_purpose text := coalesce(nullif(p_payload->>'purpose', ''), 'battle');
  v_resource text := coalesce(nullif(p_payload->>'expected_resource_type', ''), 'video');
  v_public_id text := nullif(trim(p_payload->>'asset_public_id'), '');
  v_provider text := coalesce(nullif(p_payload->>'provider', ''), 'cloudinary');
  v_ttl int := coalesce((p_payload->>'ttl_seconds')::int, 3600);
  v_id uuid;
  v_expires timestamptz;
begin
  if v_role = 'service_role' then
    v_uid := nullif(p_payload->>'uploader_user_id', '')::uuid;
    if v_uid is null then
      raise exception 'uploader_user_id required for service-role intent create';
    end if;
  elsif v_uid is null then
    raise exception 'authentication required';
  elsif nullif(p_payload->>'uploader_user_id', '') is not null
     and (p_payload->>'uploader_user_id')::uuid is distinct from v_uid then
    raise exception 'cannot create upload intent for another user';
  end if;

  if v_purpose is distinct from 'battle' then raise exception 'unsupported upload purpose'; end if;
  if v_resource is distinct from 'video' then
    raise exception 'battle upload intents must expect video';
  end if;
  if v_public_id is null then raise exception 'asset_public_id required'; end if;
  -- Exact folder binding: full Cloudinary public id must live under trc/battle/
  if v_public_id !~ '^trc/battle/[^/]+$' then
    raise exception 'asset_public_id must be exactly trc/battle/{basename}';
  end if;
  if v_ttl < 60 or v_ttl > 86400 then raise exception 'ttl out of range'; end if;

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

revoke all on function public.trc_media_create_upload_intent(jsonb)
  from public, anon, authenticated;
grant execute on function public.trc_media_create_upload_intent(jsonb)
  to service_role;

-- Record verification: require full trc/battle/ public id and https Cloudinary URL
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
  if v_public_id !~ '^trc/battle/[^/]+$' then
    raise exception 'asset_public_id must be exactly trc/battle/{basename}';
  end if;
  if v_url is null then raise exception 'canonical asset_url required'; end if;
  if v_url !~* '^https://res\.cloudinary\.com/[^/]+/video/upload/' then
    raise exception 'canonical asset_url must be a Cloudinary video delivery URL';
  end if;
  -- Exact public-id path segment (no query-only / substring forge)
  if position('/' || v_public_id || '.' in v_url) = 0
     and position('/' || v_public_id || '/' in v_url) = 0
     and position('/' || v_public_id || '?' in v_url) = 0
     and right(v_url, length(v_public_id)) is distinct from v_public_id then
    raise exception 'canonical asset_url does not contain exact public_id path segment';
  end if;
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

-- ---------------------------------------------------------------------------
-- B3: Guard media columns on box_applications unless trusted RPC sets flag.
-- ---------------------------------------------------------------------------
create or replace function private.trc_box_applications_guard_media_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('trc.trusted_rpc', true) is distinct from '1' then
    if new.intro_mode is distinct from old.intro_mode
       or new.intro_photo_url is distinct from old.intro_photo_url
       or new.intro_video_url is distinct from old.intro_video_url
       or new.intro_video_duration_seconds is distinct from old.intro_video_duration_seconds
       or new.intro_thumbnail_url is distinct from old.intro_thumbnail_url
       or new.media_url is distinct from old.media_url then
      raise exception 'direct update of battle media columns is not permitted';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trc_box_applications_guard_media_columns on public.box_applications;
create trigger trc_box_applications_guard_media_columns
  before update on public.box_applications
  for each row
  execute function private.trc_box_applications_guard_media_columns();

-- ---------------------------------------------------------------------------
-- B2: Submit entry — reject video-like URLs on photo_text; set trusted_rpc.
-- ---------------------------------------------------------------------------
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
  perform set_config('trc.trusted_rpc', '1', true);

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
    v_video := v_ver.asset_url;
    v_duration := v_ver.duration_seconds;
    v_photo := null;
  elsif v_mode = 'photo_text' then
    if v_photo is null and v_text is null then
      raise exception 'photograph or written introduction required';
    end if;
    -- Reject video-like URLs on the photo/text path (direct RPC bypass).
    if v_photo is not null and (
         v_photo ~* '\.(mp4|webm|mov|m4v|mkv)(\?|$)'
         or v_photo ~* '/video/upload/'
       ) then
      raise exception 'video URLs cannot be submitted via photo_text; use verified video mode';
    end if;
    if v_video is not null and (
         v_video ~* '\.(mp4|webm|mov|m4v|mkv)(\?|$)'
         or v_video ~* '/video/upload/'
       ) then
      raise exception 'video URLs cannot be submitted via photo_text; use verified video mode';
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
