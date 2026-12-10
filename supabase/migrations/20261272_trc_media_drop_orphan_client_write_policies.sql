-- PRD §3 / media security: trc-media writes are server-only (service_role via
-- /api/upload and finance KYC upload). Live drift: per-owner permissive policies
-- trc_media_auth_insert/update/delete existed on storage.objects without a repo
-- migration. They were masked by the restrictive trc_media_block_client_* policies,
-- but they are unused by the app and would open owner-folder writes if the block
-- policies were ever dropped. Remove them so repo and live match the design.
-- Public read (trc_media_public_select / trc_media_public_read) is unchanged.

drop policy if exists trc_media_auth_insert on storage.objects;
drop policy if exists trc_media_auth_update on storage.objects;
drop policy if exists trc_media_auth_delete on storage.objects;
