-- =============================================================================
-- Property Tycoon: chat channel RLS must recognise seated players (20261316 follow-up)
--
-- 20261316's trc_arena_chat_read decided "is this user a player of the match?" from
-- trc_arena_participants. Property Tycoon matches are registered through ArenaServerService.registerMatch,
-- which never writes participants (only the queue/tournament paths do), so for Tycoon matches that
-- table is empty. Effect on DIRECT client reads (the API routes use the service role and enforce the
-- split in code, so they were unaffected):
--   * a seated player could not read the 'players' channel (fails closed, no leak), and
--   * a seated player was treated as a spectator and could read the 'spectators' channel.
--
-- Fix: one SECURITY DEFINER helper that treats a user as a player if they are in trc_arena_participants
-- OR hold an active seat in the room bound to that match. Spectators still never see 'players'.
--
-- Rollback: re-run the trc_arena_chat_read policy from 20261316 and drop private.ptt_user_plays_match.
-- =============================================================================

create or replace function private.ptt_user_plays_match(p_match_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user_id is not null and (
    exists (
      select 1 from public.trc_arena_participants p
      where p.match_id = p_match_id and p.user_id = p_user_id
    )
    or exists (
      select 1
      from public.trc_property_rooms r
      join public.trc_property_room_seats s on s.room_id = r.id
      where r.match_id = p_match_id and s.user_id = p_user_id and s.left_at is null
    )
  );
$function$;

revoke all on function private.ptt_user_plays_match(uuid, uuid) from public, anon;
grant execute on function private.ptt_user_plays_match(uuid, uuid) to authenticated, service_role;

drop policy if exists trc_arena_chat_read on public.trc_arena_chat_messages;
create policy trc_arena_chat_read on public.trc_arena_chat_messages
  for select to anon, authenticated
  using (
    (is_deleted = false or (select private.is_staff()))
    and (
      channel = 'public'
      or (channel = 'spectators' and (select auth.uid()) is not null
          and not private.ptt_user_plays_match(match_id, (select auth.uid())))
      or (channel = 'players' and (
        (select private.is_staff())
        or private.ptt_user_plays_match(match_id, (select auth.uid()))
      ))
    )
  );
