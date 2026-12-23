-- The member entry-status lookup filters by user_id; RLS still limits rows to the
-- signed-in member (or admins), while ledger transaction references stay private.
grant select (raffle_id,user_id) on public.trc_platform_sponsored_raffle_entries to authenticated;

