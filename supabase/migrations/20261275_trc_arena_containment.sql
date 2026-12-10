-- Containment for Arena expansion (20261273/20261274), from security review 2026-12-10.
-- Client code does not read these tables or this RPC directly; the Arena server path uses the
-- service-role client (src/lib/arena/supabase-store.ts) and Realtime uses Broadcast.
-- Removes anon/authenticated access that exposed unrevealed answers, reserve/finance metadata,
-- and undelayed match outcomes, and blocks client-side chat spoofing.

-- Undelayed event payloads (answers, answer keys, spoilers) must not be readable via PostgREST.
revoke select on public.trc_arena_events from anon, authenticated;

-- Finance-adjacent reserve ledger metadata is staff/owner-only; no client reads it.
revoke select on public.trc_prize_funding_reserves from anon, authenticated;

-- Public summary leaked winner/status during the broadcast delay window.
revoke execute on function public.trc_get_arena_match_public_summary(uuid) from anon, authenticated;

-- Side tables with no client use: remove anon access and any UPDATE/DELETE/TRUNCATE.
revoke all on public.trc_arena_chat_messages, public.trc_arena_follows, public.trc_question_collections from anon;
revoke update, delete, truncate on public.trc_arena_chat_messages, public.trc_arena_follows, public.trc_question_collections from authenticated;

-- Chat: members may post plain messages only; commentary and moderation fields are server-only.
drop policy if exists trc_arena_chat_insert on public.trc_arena_chat_messages;
create policy trc_arena_chat_insert on public.trc_arena_chat_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and is_commentary = false
    and is_deleted = false
    and deleted_by is null
    and not exists (
      select 1 from public.trc_arena_chat_bans b
      where b.match_id = trc_arena_chat_messages.match_id
        and b.user_id = (select auth.uid())
        and (b.expires_at is null or b.expires_at > now())
    )
  );
