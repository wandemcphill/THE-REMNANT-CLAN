-- =============================================================================
-- Property Tycoon: fix infinite RLS recursion between rooms and seats (20261316 follow-up)
--
-- 20261316 defined trc_property_rooms_read (which queries trc_property_room_seats) and
-- trc_property_seats_read (which queries trc_property_rooms). Postgres rejects that cycle
-- ("infinite recursion detected in policy for relation ...") for any direct authenticated read.
-- The app's API routes use the service role (RLS bypassed), so server paths were unaffected,
-- but direct signed-in client reads of either table failed.
--
-- Fix: break the cycle with two SECURITY DEFINER helpers (same pattern as private.is_staff()).
-- Visibility semantics are unchanged.
--
-- Rollback (restores the broken, recursive policies - not recommended):
--   re-run the two `create policy` statements from 20261316 and drop the helper functions.
-- =============================================================================

create or replace function private.ptt_room_is_public(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.trc_property_rooms r
    where r.id = p_room_id and r.visibility = 'public'
  );
$function$;

create or replace function private.ptt_user_seated_in_room(p_room_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select p_user_id is not null and exists (
    select 1 from public.trc_property_room_seats s
    where s.room_id = p_room_id and s.user_id = p_user_id and s.left_at is null
  );
$function$;

revoke all on function private.ptt_room_is_public(uuid) from public, anon;
revoke all on function private.ptt_user_seated_in_room(uuid, uuid) from public, anon;
grant execute on function private.ptt_room_is_public(uuid) to authenticated, service_role;
grant execute on function private.ptt_user_seated_in_room(uuid, uuid) to authenticated, service_role;

drop policy if exists trc_property_rooms_read on public.trc_property_rooms;
create policy trc_property_rooms_read on public.trc_property_rooms
  for select to authenticated
  using (
    visibility = 'public'
    or host_user_id = (select auth.uid())
    or (select auth.uid()) = any (invited_user_ids)
    or private.ptt_user_seated_in_room(id, (select auth.uid()))
    or (select private.is_staff())
  );

drop policy if exists trc_property_seats_read on public.trc_property_room_seats;
create policy trc_property_seats_read on public.trc_property_room_seats
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.ptt_room_is_public(room_id)
    or (select private.is_staff())
  );
