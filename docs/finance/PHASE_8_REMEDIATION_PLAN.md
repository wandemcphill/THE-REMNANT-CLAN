# Phase 8 Remediation Plan

**Branch:** `feature/trc-finance-hardening`  
**Base:** `main` @ PR #6 (`03b8f67`)  
**Supabase project:** `jjpuqygbteoqeutgvuab`

## Issues → fixes → tests

| # | Problem | Fix | Test |
|---|---|---|---|
| P0-1 | `trc_raffle_buy_tickets` replays ledger but still inserts tickets / inflates pools | `trc_raffle_purchases` + early idempotent return before any money/ticket work | Double-submit / concurrent buy = one purchase |
| P0-2 | Draw reads tickets in app then closes later (race) | `trc_raffle_freeze_draw` locks draw, snapshots tickets atomically | Concurrent buy+freeze consistent |
| P0-3 | Seed after snapshot; modulo bias; ranked=equal; multi-RPC settle | DB settle/refund RPCs; rejection sampling; ranked splits; single txn | Settle idempotent; ranked sums 100%; shortfall refunds |
| P0-4 | Wallet summary ignores trader accounts | Split user/trader balances in `trc_coin_wallet_summary` | Wholesale credit visible on trader section |
| P0-5 | Treasury UI always `p_as_trader: false` | Destination type + approved-trader check | Owner transfer to trader wallet |
| P1-1 | Treasury ACL ignores capability flags | Require `can_view_treasury` etc. | Transfer-only cannot see settings |
| P1-2 | Offer upsert skips cooldown/spread; `old_rate` null | Hardened upsert + real audit | Rate outside bounds rejected |
| P1-3 | Missing RLS on rate audit / ratings | Enable RLS + policies | Direct client insert denied |
| P1-4 | Incomplete KYC / no trader desk | Private upload + `/admin/traders` + `/trader/*` | Unapproved cannot wholesale |
| P1-5 | Escrow expiry / dispute UI incomplete | Expire RPC + admin dispute desk | Expiry restores capacity once |
| P1-6 | Payment settle races | Order row lock; release on init fail; event after settle | Duplicate webhook no double credit |
| P1-7 | Single permanent weekday draws | Templates + instances + generator | No duplicate weekly instances |

Forward-only migrations under `supabase/migrations/20261206_*.sql`. Never edit `20261205_*`.
