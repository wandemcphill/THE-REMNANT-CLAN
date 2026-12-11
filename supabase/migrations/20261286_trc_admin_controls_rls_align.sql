-- Align RLS with admin/moderator UI gates (audit follow-ups for #268).
--
-- 1. live_chat_messages: staff Pin updates had no UPDATE policy (silent RLS fail).
-- 2. broadcasts: insert was is_staff while Command Center is isClanAdmin-only.
-- 3. movie_trailers: write-all was is_staff while delete button is isClanAdmin-only.

-- ---------------------------------------------------------------------------
-- 1. Live chat pin (ModeratorDesk)
-- ---------------------------------------------------------------------------
drop policy if exists live_chat_update_staff on public.live_chat_messages;
create policy live_chat_update_staff
  on public.live_chat_messages
  for update
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

-- Staff pin path should not rewrite authorship or body via PostgREST.
create or replace function private.guard_live_chat_staff_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select private.is_admin()) then
    return new;
  end if;
  if (select private.is_staff()) then
    new.id := old.id;
    new.user_id := old.user_id;
    new.body := old.body;
    new.created_at := old.created_at;
    -- is_pinned (and any future staff-only flags) may change.
    return new;
  end if;
  return old;
end;
$$;

revoke execute on function private.guard_live_chat_staff_update() from public, anon, authenticated;

drop trigger if exists trg_guard_live_chat_staff_update on public.live_chat_messages;
create trigger trg_guard_live_chat_staff_update
  before update on public.live_chat_messages
  for each row
  execute function private.guard_live_chat_staff_update();

-- ---------------------------------------------------------------------------
-- 2. Broadcasts insert → clan admin (matches Command Center)
-- ---------------------------------------------------------------------------
drop policy if exists broadcasts_insert_staff on public.broadcasts;
drop policy if exists broadcasts_insert_admin on public.broadcasts;
create policy broadcasts_insert_admin
  on public.broadcasts
  for insert
  to authenticated
  with check ((select private.is_admin()));

-- Keep delete at staff or tighten to admin for consistency with insert.
drop policy if exists broadcasts_delete_staff on public.broadcasts;
drop policy if exists broadcasts_delete_admin on public.broadcasts;
create policy broadcasts_delete_admin
  on public.broadcasts
  for delete
  to authenticated
  using ((select private.is_admin()));

-- ---------------------------------------------------------------------------
-- 3. Movie trailers: staff may insert/update; only admin may delete
-- ---------------------------------------------------------------------------
drop policy if exists movie_trailers_write_staff on public.movie_trailers;
drop policy if exists movie_trailers_insert_staff on public.movie_trailers;
drop policy if exists movie_trailers_update_staff on public.movie_trailers;
drop policy if exists movie_trailers_delete_admin on public.movie_trailers;

create policy movie_trailers_insert_staff
  on public.movie_trailers
  for insert
  to authenticated
  with check ((select private.is_staff()));

create policy movie_trailers_update_staff
  on public.movie_trailers
  for update
  to authenticated
  using ((select private.is_staff()))
  with check ((select private.is_staff()));

create policy movie_trailers_delete_admin
  on public.movie_trailers
  for delete
  to authenticated
  using ((select private.is_admin()));
