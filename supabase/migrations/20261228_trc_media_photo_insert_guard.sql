-- ============================================================================
-- Forward repair: close photo_text video URL variations and guard INSERT too.
-- Only trusted trc_box_submit_entry may write Box media fields.
-- ============================================================================

create or replace function private.trc_box_photo_url_is_video(p_url text)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select coalesce(
    p_url ~* '\.(mp4|m4v|mov|qt|mkv|webm|avi|wmv|flv|mpeg|mpg|3gp|ts|m3u8|mpd)([./?#]|$)',
    false
  )
  or coalesce(p_url ~* '/(video|raw)/(upload|fetch)/', false)
  or coalesce(p_url ~* '/(videos?|streams?|hls|dash|manifest)(/|[?#]|$)', false)
  or coalesce(p_url ~* '[?&](format|fm|type|resource_type)=(mp4|m4v|mov|qt|mkv|webm|avi|video|hls|dash|mpeg|mpg)([&#]|$)', false)
  or coalesce(p_url ~* '^data:video/', false)
  or coalesce(p_url ~* '%2e(mp4|m4v|mov|qt|mkv|webm|avi|wmv|flv|mpeg|mpg|3gp|ts|m3u8|mpd)', false)
  or coalesce(p_url ~* '%2f(video|raw)%2f(upload|fetch)', false);
$$;

revoke all on function private.trc_box_photo_url_is_video(text) from public, anon, authenticated;
grant execute on function private.trc_box_photo_url_is_video(text) to service_role;

-- Require an image delivery path or a recognised image-file extension for
-- photo_text URLs. Arbitrary extensionless stream/media URLs are not photos.
create or replace function private.trc_box_photo_url_is_image(p_url text)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog
as $$
  select coalesce(
    p_url ~* '^https://res\.cloudinary\.com/[^/]+/image/upload/'
    or p_url ~* '\.(jpg|jpeg|png|webp|gif|avif|heic|heif|bmp|tif|tiff)([?#].*)?$'
    , false
  );
$$;

revoke all on function private.trc_box_photo_url_is_image(text) from public, anon, authenticated;
grant execute on function private.trc_box_photo_url_is_image(text) to service_role;

-- Authorisation is the owner of trc_box_submit_entry, observed via current_user.
-- The function is SECURITY DEFINER, so statements inside it run as that owner.
-- A session GUC such as trc.trusted_rpc is not an authorisation boundary:
-- any role that can run SQL can set_config() the same marker.
-- This trigger is SECURITY INVOKER so current_user is the statement user,
-- not the trigger owner.
create or replace function private.trc_box_applications_guard_media_columns()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
  v_owner name;
  v_media_write boolean;
begin
  if tg_op = 'INSERT' then
    v_media_write :=
      new.intro_mode = 'video'
      or new.intro_photo_url is not null
      or new.intro_video_url is not null
      or new.intro_video_duration_seconds is not null
      or new.intro_thumbnail_url is not null
      or new.media_url is not null;
  else
    v_media_write :=
      new.intro_mode is distinct from old.intro_mode
      or new.intro_photo_url is distinct from old.intro_photo_url
      or new.intro_video_url is distinct from old.intro_video_url
      or new.intro_video_duration_seconds is distinct from old.intro_video_duration_seconds
      or new.intro_thumbnail_url is distinct from old.intro_thumbnail_url
      or new.media_url is distinct from old.media_url;
  end if;

  if v_media_write is not true then
    return new;
  end if;

  select r.rolname into v_owner
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  join pg_catalog.pg_roles r on r.oid = p.proowner
  where n.nspname = 'public'
    and p.proname = 'trc_box_submit_entry'
    and p.pronargs = 2
    and p.prosecdef
  order by p.oid
  limit 1;

  if v_owner is null or current_user is distinct from v_owner then
    if tg_op = 'INSERT' then
      raise exception 'direct insert of battle media fields is not permitted; use trc_box_submit_entry';
    end if;
    raise exception 'direct update of battle media columns is not permitted';
  end if;

  return new;
end;
$$;

revoke all on function private.trc_box_applications_guard_media_columns() from public, anon, authenticated;

drop trigger if exists trc_box_applications_guard_media_columns on public.box_applications;
create trigger trc_box_applications_guard_media_columns
  before insert or update on public.box_applications
  for each row
  execute function private.trc_box_applications_guard_media_columns();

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
    v_video := v_ver.asset_url;
    v_duration := v_ver.duration_seconds;
    v_photo := null;
  elsif v_mode = 'photo_text' then
    if v_photo is null and v_text is null then
      raise exception 'photograph or written introduction required';
    end if;
    -- Defence in depth for direct RPC calls: reject video delivery paths,
    -- stream manifests, media extensions and video MIME/format query values.
    if v_photo is not null and (
         v_photo !~* '^https://'
         or private.trc_box_photo_url_is_video(v_photo)
         or not private.trc_box_photo_url_is_image(v_photo)
       ) then
      raise exception 'photo_text requires an HTTPS image URL; video URLs require verified video mode';
    end if;
    if v_video is not null and private.trc_box_photo_url_is_video(v_video) then
      raise exception 'video URLs cannot be submitted via photo_text; use verified video mode';
    end if;
    if v_thumb is not null and (
         private.trc_box_photo_url_is_video(v_thumb)
         or not private.trc_box_photo_url_is_image(v_thumb)
       ) then
      raise exception 'photo_text thumbnail must be a recognised image URL';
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

-- Isolate media writes from every other SECURITY DEFINER function that shares
-- the migration role. Only this NOLOGIN role owns trc_box_submit_entry.
-- Authenticated users are not members of the role and cannot SET ROLE to it.
do $trc_box_media_writer$
declare
  rel record;
begin
  if not exists (select 1 from pg_roles where rolname = 'trc_box_media_writer') then
    create role trc_box_media_writer
      nologin nosuperuser nobypassrls nocreatedb nocreaterole noinherit;
  end if;

  revoke trc_box_media_writer from anon, authenticated, service_role;
  grant usage on schema public, auth, private to trc_box_media_writer;
  grant select on public.box_events, public.profiles to trc_box_media_writer;
  grant select, update on public.trc_media_verifications to trc_box_media_writer;
  grant select, insert, update on public.box_applications to trc_box_media_writer;
  grant execute on function private.trc_box_photo_url_is_video(text) to trc_box_media_writer;
  grant execute on function private.trc_box_photo_url_is_image(text) to trc_box_media_writer;
  grant execute on function private.trc_media_consume_verification(uuid, uuid, text, uuid)
    to trc_box_media_writer;
  alter function public.trc_box_submit_entry(uuid, jsonb) owner to trc_box_media_writer;

  -- Policies apply only where RLS is already enabled. This migration does not
  -- enable RLS on tables that do not already have it.
  for rel in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('box_applications', 'box_events', 'profiles', 'trc_media_verifications')
      and c.relrowsecurity
  loop
    execute format('drop policy if exists trc_box_media_writer_access on public.%I', rel.relname);
    execute format(
      'create policy trc_box_media_writer_access on public.%I for all to trc_box_media_writer using (true) with check (true)',
      rel.relname
    );
  end loop;
end
$trc_box_media_writer$;
