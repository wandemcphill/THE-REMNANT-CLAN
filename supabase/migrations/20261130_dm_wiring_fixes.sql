-- ============================================================================
-- TRC Leadership DM wiring fixes
-- 1. Recipient-only read receipts (new UPDATE policy + column guard)
-- 2. Realtime for dm_threads (live thread list / previews / ordering)
-- 3. Message length constraint
-- 4. Least-privilege grants on DM tables (no anon access, no TRUNCATE etc.)
-- 5. Lock thread identity columns against tampering
-- ============================================================================

-- 1. Read receipts: only the NON-sender participant may update, and only is_read
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'dm_messages' and policyname = 'dm_messages_mark_read'
  ) then
    create policy dm_messages_mark_read
      on public.dm_messages
      for update
      to authenticated
      using (
        sender_id <> (select auth.uid())
        and exists (
          select 1 from public.dm_threads t
          where t.id = dm_messages.thread_id
            and ((select auth.uid()) = t.founder_id or (select auth.uid()) = t.counterpart_id)
        )
      )
      with check (
        sender_id <> (select auth.uid())
        and exists (
          select 1 from public.dm_threads t
          where t.id = dm_messages.thread_id
            and ((select auth.uid()) = t.founder_id or (select auth.uid()) = t.counterpart_id)
        )
      );
  end if;
end $$;

create or replace function private.guard_dm_message_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id <> old.id
     or new.thread_id <> old.thread_id
     or new.sender_id <> old.sender_id
     or new.body <> old.body
     or new.created_at <> old.created_at then
    raise exception 'Only the read status of a direct message can be changed';
  end if;
  return new;
end;
$$;

revoke execute on function private.guard_dm_message_update() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_guard_dm_message_update') then
    create trigger trg_guard_dm_message_update
      before update on public.dm_messages
      for each row execute function private.guard_dm_message_update();
  end if;
end $$;

-- 2. Realtime on threads so previews / new threads / ordering update live
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dm_threads'
  ) then
    alter publication supabase_realtime add table public.dm_threads;
  end if;
end $$;

-- 3. Message length bounds (1..2000 chars)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'dm_messages_body_length_chk'
  ) then
    alter table public.dm_messages
      add constraint dm_messages_body_length_chk
      check (char_length(btrim(body)) between 1 and 2000);
  end if;
end $$;

-- 4. Least privilege: DMs are never anonymous, and nobody needs TRUNCATE/TRIGGER/REFERENCES via the API
revoke all on public.dm_threads, public.dm_messages from anon;
revoke truncate, references, trigger on public.dm_threads, public.dm_messages from authenticated;
revoke delete on public.dm_threads, public.dm_messages from authenticated;
-- Threads are created by participants and never edited by clients (preview is maintained by trigger)
revoke update on public.dm_threads from authenticated;
grant select, insert on public.dm_threads to authenticated;
grant select, insert on public.dm_messages to authenticated;
revoke update on public.dm_messages from authenticated;
grant update (is_read) on public.dm_messages to authenticated;

notify pgrst, 'reload schema';
