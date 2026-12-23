-- Publicly expose only the fields needed by the active raffle board.
-- Keep funding transaction IDs and creator account IDs out of the public API.
revoke select on public.trc_platform_sponsored_raffles from anon,authenticated;
grant select (
 id,slug,title,description,prize_pool,winner_count,prize_per_winner,entry_fee,
 status,draw_at,entries_count,seed_commit,seed_reveal,snapshot_hash,
 created_at,draw_completed_at,draw_result_note
) on public.trc_platform_sponsored_raffles to anon,authenticated;

-- A signed-in member only needs the raffle ID to show whether they have entered.
revoke select on public.trc_platform_sponsored_raffle_entries from authenticated;
grant select (raffle_id) on public.trc_platform_sponsored_raffle_entries to authenticated;

-- Winner records do not expose their ledger transaction references to clients.
revoke select on public.trc_platform_sponsored_raffle_winners from authenticated;
grant select (raffle_id,user_id,winner_number,prize_amount,selected_at)
 on public.trc_platform_sponsored_raffle_winners to authenticated;

