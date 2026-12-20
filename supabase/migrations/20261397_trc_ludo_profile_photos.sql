-- Preserve the canonical TRC profile photo on Ludo seats so the trusted game iframe
-- can display real player identities. Photo URLs are populated from public.profiles by
-- the server only; AI seats and flagged/missing photos remain NULL.
alter table public.trc_ludo_match_players
  add column if not exists profile_photo_url text;
