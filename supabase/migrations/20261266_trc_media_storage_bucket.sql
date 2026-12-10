-- PRD §3: Supabase Storage fallback bucket for feed/media uploads.
-- Writes are server-only (service_role via /api/upload). Clients may read public objects.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'trc-media',
  'trc-media',
  true,
  83886080,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/avif',
    'image/heic',
    'image/heif',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]::text[]
)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public read (CDN/public URL path used by getPublicUrl).
drop policy if exists trc_media_public_select on storage.objects;
create policy trc_media_public_select
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'trc-media');

-- Block direct client writes. service_role bypasses RLS and remains the only writer.
drop policy if exists trc_media_block_client_insert on storage.objects;
create policy trc_media_block_client_insert
  on storage.objects
  as restrictive
  for insert
  to anon, authenticated
  with check (bucket_id <> 'trc-media');

drop policy if exists trc_media_block_client_update on storage.objects;
create policy trc_media_block_client_update
  on storage.objects
  as restrictive
  for update
  to anon, authenticated
  using (bucket_id <> 'trc-media')
  with check (bucket_id <> 'trc-media');

drop policy if exists trc_media_block_client_delete on storage.objects;
create policy trc_media_block_client_delete
  on storage.objects
  as restrictive
  for delete
  to anon, authenticated
  using (bucket_id <> 'trc-media');
