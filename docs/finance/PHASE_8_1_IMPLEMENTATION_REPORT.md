# Phase 8.1 Implementation Report

**Branch:** `feature/trc-finance-phase8-1-corrective`  
**Base main:** `29e4ea13f57180a0f913c65652a558f8bb1ed2bf`  
**Branch HEAD:** `a56e94dfa48d7fdc67db15b023911f26ac169c6c`  
**Supabase project:** `jjpuqygbteoqeutgvuab`  
**payment_mode:** `paused` (verified live)

## Status legend

| Tag | Meaning |
|---|---|
| REPO | Implemented in repository |
| UNIT | Covered by automated unit tests |
| LIVE-APPLIED | Migration applied to intended Supabase project |
| LIVE-VERIFIED | Observed correct behaviour on live project (non-destructive probes) |
| OUTSTANDING | Not fully verified |

## Work completed

### Gate 1 — Baseline
- Defect matrix: `docs/finance/PHASE_8_1_DEFECT_MATRIX.md` (REPO)
- Live probes confirmed seed column still readable, null schedules, no raffle/p2p cron (LIVE-VERIFIED)

### Gate 2 — Raffle
| Item | Status |
|---|---|
| Stable frontend idempotency (`RaffleClient`) | REPO + UNIT (selection) |
| Private seed table `private.trc_raffle_draw_secrets` | REPO + LIVE-APPLIED + LIVE-VERIFIED (`auth_seed_cipher=false`) |
| Pre-sale seed commit on instance create | REPO + LIVE-APPLIED + LIVE-VERIFIED (14 draws with commit+private seed) |
| Selection algorithm v2 (`2^64`, domain-separated counters) | REPO + UNIT + LIVE-APPLIED |
| Freeze requires `draw_at` + complete schedule | REPO + LIVE-APPLIED |
| Legacy null-schedule draws cancelled (0 tickets) | LIVE-APPLIED + LIVE-VERIFIED |
| Concurrent DB purchase/freeze integration suite | OUTSTANDING (needs isolated staging DB harness) |

### Gate 3 — P2P / marketplace
| Item | Status |
|---|---|
| Reject insufficient capacity (no `greatest` clamp) | REPO + LIVE-APPLIED |
| Payment method must be on offer | REPO + LIVE-APPLIED |
| Trader cannot clear `admin_paused` | REPO + LIVE-APPLIED |
| Expire excludes `proof_submitted` / `disputed` | REPO + LIVE-APPLIED |
| Capacity restore once (`capacity_restored`) | REPO + LIVE-APPLIED |
| Rating via SECURITY DEFINER RPC | REPO + LIVE-APPLIED |
| Concurrent oversell integration tests | OUTSTANDING |

### Gate 4 — KYC
| Item | Status |
|---|---|
| Owner-only signed URL API `/api/finance/kyc/document-url` | REPO |
| Review UI uses signed view; strips applicant external links | REPO |
| End-to-end upload into `trc-trader-kyc` + signed open | OUTSTANDING (needs authenticated owner session + file) |

### Gate 5 — Treasury
| Item | Status |
|---|---|
| High-value queue enforces max + daily (incl. pending) | REPO + LIVE-APPLIED |
| Idempotency bound to requester + args | REPO + LIVE-APPLIED |
| Approval re-checks trader status; duplicate approve safe | REPO + LIVE-APPLIED |

### Gate 6 — Payments (mode paused)
| Item | Status |
|---|---|
| Wholesale create arg equality on replay | REPO + LIVE-APPLIED |
| Settle binds provider ref; rejects clashes | REPO + LIVE-APPLIED |
| App settle checks provider + stored ref | REPO |
| Checkout release-on-init-fail already present | REPO |
| Ambiguous timeout vs confirmed failure refinement | PARTIAL / OUTSTANDING |
| Sandbox Paystack/Korapay end-to-end | OUTSTANDING (mode paused; no sandbox run) |

### Gate 7 — Schedulers
| Item | Status |
|---|---|
| `trc-raffle-generate-weekly` cron | LIVE-APPLIED (verify script) |
| `trc-raffle-process-due` cron | LIVE-APPLIED |
| `trc-p2p-expire-due` cron | LIVE-APPLIED |
| Worker auth for postgres/cron | LIVE-APPLIED + LIVE-VERIFIED (generate works) |
| Observed successful cron tick in `cron.job_run_details` | LIVE-VERIFIED (`trc-raffle-process-due` + `trc-p2p-expire-due`: 26/26 succeeded each as of 2026-12-05 ~23:30Z; weekly generate awaits 00:15 UTC tick) |

## Migrations applied to live

1. `20261207_trc_raffle_phase81_security.sql`
2. `20261207_trc_p2p_marketplace_phase81.sql`
3. `20261207_trc_treasury_payments_phase81.sql`
4. `20261207_trc_kyc_scheduler_phase81.sql`
5. `20261207_trc_worker_auth_align.sql` (repo; apply if not yet)

## Production readiness

**Ready for staging acceptance** of raffle schedule/seed privacy, P2P expiry safety, and treasury queue limits.

**Not ready for production financial activation** while:
- payment mode remains paused (intentional),
- no payment sandbox settlement has been executed,
- concurrent DB integration harness is not yet automated,
- weekly generate cron has not yet been observed at its 00:15 UTC schedule (process/expire crons already succeeding).

## Non-negotiables preserved

- No second ledger / no minting outside opening inventory
- Wholesale gateways trader-only; payment mode paused
- No live money test transactions on production ledger
- Forward-only migrations; `20261205_*` / prior `20261206_*` untouched
