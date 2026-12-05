# Phase 8 Completion Report — TRC Finance Hardening

**Branch:** `feature/trc-finance-hardening`  
**Commit:** `419be50518b695ceea81624c7838e3fc1f2e1a8a`  
**PR:** https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/7  
**Base:** `main` @ `03b8f67` (PR #6)  
**Supabase project:** `jjpuqygbteoqeutgvuab`  
**Payment mode:** remains `paused` until sandbox secrets verified  

## Applied forward migrations (live)

| File | Status |
|---|---|
| `20261206_trc_raffle_purchase_atomicity.sql` | Applied |
| `20261206_trc_raffle_draw_freeze_settle.sql` | Applied |
| `20261206_trc_wallet_summary_trader.sql` | Applied |
| `20261206_trc_offer_price_hardening.sql` | Applied |
| `20261206_trc_escrow_expiry_rls.sql` | Applied |
| `20261206_trc_delegation_rls_schedule.sql` | Applied |

`20261205_*` files were not edited.

## P0 remediations

| ID | Fix |
|---|---|
| Raffle purchase replay | `trc_raffle_purchases` + advisory lock + early idempotent return before money/tickets |
| Draw snapshot race | `trc_raffle_freeze_draw` locks draw, snapshots tickets, sets `closed` |
| Draw settlement | DB `settle` / `cancel_refund` RPCs; rejection sampling; ranked splits; seed commit/reveal |
| Trader wallet invisible | `trc_coin_wallet_summary` returns separate `user` / `trader` buckets |
| Treasury destination | Recipient search RPC + UI wallet type; `p_as_trader` only for approved traders |

## P1 surfaces

- KYC apply upload (`trader_kyc`) + `/admin/traders` review desk
- `/trader/*` control centre (offers, orders, wholesale, buyback, payments, history)
- Offer cooldown / spread / spendable inventory hardening
- Escrow expiry RPC + `/api/finance/p2p/expire`
- Dispute desk `/admin/disputes`
- Wholesale checkout release-on-init-fail; settle-before-event; stale recovery helper
- Treasury ACL requires `can_view_treasury`; high-value pending approvals
- RLS on `trc_trader_offer_rate_audit` / `trc_p2p_ratings`
- Weekly raffle templates + instance generator

## Verification

- `npm test` — 26 passed
- `npx tsc --noEmit` — clean
- `npx next build` — success (trader + admin routes present)

## Non-goals (unchanged)

- No new ledger / opening-inventory mint rewrite
- No Paystack/Korapay for ordinary users or P2P fiat
- No edits to applied `20261205_*` migrations

## PR

https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/7
