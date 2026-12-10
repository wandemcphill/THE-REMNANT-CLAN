-- Moderators must not read authoritative Arena match state or question answer keys.
-- The Arena HTTP API reads these tables with the service role, which bypasses RLS.
-- private.is_admin() is mumcy_imisi and chief_moderator, the same boundary as isClanAdmin().

revoke select on public.trc_arena_matches from anon, authenticated;

drop policy if exists trc_arena_matches_staff on public.trc_arena_matches;

drop policy if exists trc_q_staff on public.trc_questions;
create policy trc_q_staff on public.trc_questions
  for select to authenticated
  using ((select private.is_admin()));
