# TRC Coin Economy — Implementation Report

**Branch:** `feature/trc-coin-economy`  
**Supabase project ref:** `jjpuqygbteoqeutgvuab`  
**Date:** 2026-12-05

## Phase status

| Phase | Status | Notes |
|---|---|---|
| 0 Architecture | Complete | `docs/finance/TRC_FINANCIAL_ARCHITECTURE.md` |
| 1 Ledger + wallet | Complete | Migration + RPC + `/wallet` + tests |
| 2 Traders + treasury | Complete | Applications, permissions, `/admin/treasury` |
| 3 Paystack/Korapay/manual | Complete | Adapters, webhooks, wholesale checkout API |
| 4 Marketplace | Complete | `/marketplace/buy`, `/marketplace/sell` |
| 5 Escrow P2P | Complete | Lock/proof/release/admin resolve RPCs |
| 6 Weekly raffle | Complete | Draws, tickets, CSPRNG engine, shortfall refund |
| 7 Finance tower | Complete | `/admin/finance` + hardening scripts/tests |

## Migrations added

- `supabase/migrations/20261205_trc_coin_ledger_foundation.sql`
- `supabase/migrations/20261205_trc_coin_traders_treasury.sql`
- `supabase/migrations/20261205_trc_coin_purchase_orders.sql`
- `supabase/migrations/20261205_trc_coin_marketplace_escrow_raffle.sql`

## Tests

- `npm test` (vitest): money, ledger invariants, provider contracts, raffle draw — **18 passed**
- `npx tsc --noEmit` — **passed**
- SQL acceptance checklist: `scripts/finance/phase1-acceptance.sql` (run against verified project after migrate)

## Security notes

- Ledger posting is service-role / `trc.finance_rpc` only; no authenticated insert policies on ledger tables.
- Opening inventory is owner-session only; quantity must be explicitly supplied.
- `isClanAdmin` is not used for treasury authority; owner + `trc_coin_treasury_permissions` are.
- Webhooks verify signatures before settlement; browser callbacks do not credit coins.
- Manual evidence upload does not settle; staff bank confirmation required.
- Gateway secrets are env-only (documented in `.env.example`), never committed.
- Legacy `/cashout` sample fallbacks removed; desk forced closed when settings exist.
- Trader KYC bucket `trc-trader-kyc` is private.

## Live database

Migrations applied to project `jjpuqygbteoqeutgvuab` on 2026-12-05:

- `trc_coin_accounts` system rows: 6
- `trc_raffle_draws`: 7
- RPCs present: `trc_coin_post_transaction`, `trc_coin_wallet_summary`, `trc_p2p_create_order`
- Wholesale sell rate: `0.80`, payment mode: `paused`
- Opening inventory rows: `0` (owner must still approve quantity)

## Work remaining before production go-live

1. Configure server secrets: `PAYSTACK_SECRET_KEY`, `KORAPAY_SECRET_KEY`, `KORAPAY_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`.
2. Owner approves opening inventory quantity in `/admin/treasury`.
3. Owner sets buyback rate, enables payment mode, configures raffle `draw_at` / sales close times.
4. Run provider sandbox webhook tests end-to-end.
5. Supabase RLS advisors on finance tables.
6. Do not merge until financial acceptance on staging.
