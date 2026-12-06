# Phase 8.2 Implementation Report

**Branch:** `feature/trc-finance-phase8-2-security-integrity`  
**Base main:** `946903cc07dfd9751212f242493b2f75fbffef3a`  
**Supabase:** `jjpuqygbteoqeutgvuab`  
**payment_mode:** `paused` (LIVE-VERIFIED)

## Status legend

| Tag | Meaning |
|---|---|
| REPO | Implemented in repository |
| UNIT | Vitest coverage |
| DB-TEST | Database probe / role matrix |
| LIVE-APPLIED | Migration applied to intended project |
| LIVE-VERIFIED | Observed on live project |
| OUTSTANDING | Not fully verified |

## Migrations applied (forward-only)

1. `20261208_trc_phase82_worker_auth.sql` — LIVE-APPLIED + LIVE-VERIFIED (Gate A matrix 12/12)
2. `20261208_trc_phase82_treasury_integrity.sql` — LIVE-APPLIED
3. `20261208_trc_phase82_marketplace_inventory.sql` — LIVE-APPLIED
4. `20261208_trc_phase82_kyc_wholesale_raffle.sql` — LIVE-APPLIED
5. `20261208_trc_phase82_schedulers_access.sql` — LIVE-APPLIED

Phase 8.1 files were **not** re-applied. `patch-worker-auth.mjs` is retired.

## Gate results

| Gate | Result |
|---|---|
| A Worker auth | LIVE-VERIFIED — helper uses `session_user`; authenticated EXECUTE revoked; cron process/expire smoke OK |
| B Treasury | LIVE-APPLIED — requester attribution, daily helper, transfer EXECUTE revoked |
| C Offer state | LIVE-APPLIED — `admin_closed` sticky |
| D P2P inventory | LIVE-APPLIED — advisory locks, idempotency, capacity once |
| E KYC | REPO + LIVE-APPLIED (policy) — fail-closed audit; private upload route |
| F Wholesale | REPO + LIVE-APPLIED — stamp RPC; definitive vs ambiguous init |
| G Raffle | LIVE-APPLIED + UNIT — splits remainder; seed_cipher dropped; UUID case |
| H Schedulers | LIVE-APPLIED — `trc_finance_job_runs`; cron jobs active |
| I Access audit | Documented in defect matrix / worker model |
| J UX | Treasury requester display; offer admin labels; wholesale reconcile flags; raffle column selects |
| K Verification | See PR checks |

## Safety actions on live

- Restored `payment_mode=paused`, providers disabled
- Released abandoned sandbox wholesale reservation `PO-20261206-5C196FFD`
- Did **not** alter opening inventory mint or invent balance edits

## Outstanding

- Full concurrent multi-session DB harness automation (partial: advisory locks + role matrix)
- Paystack/Korapay sandbox end-to-end with **isolated** funds while mode stays paused on production settings
- Authenticated browser e2e for KYC upload + owner signed view

## Non-negotiables preserved

- One double-entry ledger
- No new mint outside opening inventory
- Wholesale gateways remain trader-only; payment mode paused
- Forward-only migrations
