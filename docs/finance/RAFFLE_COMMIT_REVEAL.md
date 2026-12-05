# Raffle commit/reveal (Phase 8.1)

## Lifecycle

1. Weekly instance created (`trc_raffle_generate_weekly_instances`)
2. `sales_close_at = draw_at - 1 hour` (Africa/Lagos)
3. Cryptographic seed generated and stored in `private.trc_raffle_draw_secrets`
4. Public `seed_commit = sha256(seed)` published on `trc_raffle_draws`
5. Ticket sales require schedule + commit; blocked at/after `sales_close_at`
6. At/after `draw_at`: freeze snapshots tickets → settle or cancel+refund
7. Seed revealed only after settled or cancelled_refunded

## Algorithm

`rejection_sha256_v2`: domain-separated SHA-256 material  
`seed|draw:{draw_id}|ctr:{global_counter}` → first 8 bytes as uint64 in `[0, 2^64)`; reject when `val >= floor(2^64/n)*n`.

## Verification

Independent reviewer needs: draw id, seed_commit, seed_reveal, snapshot_hash, algorithm version, ordered ticket snapshot, ranked_splits (if ranked).
