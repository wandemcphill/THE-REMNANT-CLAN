-- Remove write-type table privileges that anonymous clients never need on profiles.
--
-- Background (docs/security/PRIVACY_AND_DM_REVIEW_2026-12-09.md, P1 supporting step):
--   profiles grants include INSERT, UPDATE, DELETE, REFERENCES and TRIGGER to anon.
--   RLS currently blocks anonymous writes, because every write policy on profiles is
--   for authenticated (profiles_insert_own, profiles_update_own_or_admin) or for the
--   trc_box_media_writer role. The grants are not needed, and RLS would be the only
--   barrier if a policy were ever added by mistake.
--
-- Safety checks (2026-12-09):
--   * No anonymous write to profiles is possible today. Verified in the live policy list.
--   * Client code writes profiles only after sign-in (profile edit, onboarding), as the
--     authenticated role. Authenticated grants are unchanged.
--   * SELECT is not changed. Public reads are handled by the separate P1 work.

revoke insert, update, delete, references, trigger on table public.profiles from anon;
