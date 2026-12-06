# Campaign integrity repair — PR #17

**Branch:** `fix/trc-campaign-integrity`  
**Base:** `main` @ `1932619` (merged PR #16)  
**Migrations:**
- `20261222_trc_campaign_terminal_lifecycle_reward_idempotency.sql`
- `20261224_trc_campaign_reward_window_owner_conversion.sql`
- `20261226_trc_campaign_grant_owner_lock_repair.sql` (forward repair)
**Date:** 2026-12-06

## Constraints

- No Athlete features; Affiliates remain separate and unchanged
- No production migration apply / no PR merge by this workstream
- No payment enablement
- No historical ledger compensation or campaign schedule rewriting

## Implemented corrections

### Terminal closure and reopening

- Standard upsert/status paths block `closed → draft|active`.
- Append-only campaign status history preserves closure and reopening events.
- Reopening is a dedicated platform-owner-only RPC requiring a non-empty reason.

### Campaign schedule

- Database CHECK: `starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at`.
- Invalid historical rows cause migration failure; they are never rewritten.
- Final reward issuance enforces start/end. Already-rewarded receipts remain readable after expiry.

### Reward idempotency, owner grant, lock order

- Grant locks campaign → receipt → submission.
- Idempotent rewarded short-circuit precedes window/cap/budget gates.
- Platform owner is authorized to grant (aligned with review authorization).
- Ledger-present / receipt-not-rewarded heals without consuming another cap slot.
- Review requires a locked receipt before taking the submission lock (deadlock avoidance with evidence submit).
- Evidence submit locks campaign `FOR UPDATE` before receipt/submission.
- Conversion is platform-owner-only with mandatory instructions, evidence requirements and reason.

## Execution evidence (local disposable Postgres)

Historical PR #17 execution context: Docker Postgres 16 on `127.0.0.1:55432` (`trc_campaign_test`). Those earlier PR #17 results document the campaign lifecycle/locking repair at that point in time; the current PR #20 validation evidence is recorded under the December 29 forward repair below. Remote Supabase / production was not touched.

Harness safety gates: `TRC_HARNESS_ENV=local`, loopback URL, DB name allowlist `{trc_test,trc_campaign_test}`, production ref rejected. After connect, the server address must be loopback, or the URL must be user `trc` on port `55432` with both addresses on the Docker bridge `172.17.` (`trc-integrity-pg`). Other private addresses are refused. The local apply helper installs the exact `trc_coin_post_transaction` function body extracted from production migration `20261205_trc_coin_ledger_foundation.sql` into the disposable test schema. Classification and notification helpers remain test-only. A tunnel that presents the remote server as `127.0.0.1` is not distinguishable from host-local Postgres.

```
PASS schema_schedule_order_constraint
PASS schema_grant_rewarded_before_cap
PASS schema_reward_window_enforced
PASS schema_grant_allows_owner
PASS schema_owner_only_legacy_conversion
PASS schema_review_lock_order
PASS schema_submit_locks_campaign
PASS schedule_both_null_ok
PASS schedule_equal_rejected
PASS schedule_invalid_rejected
PASS reward_before_start_denied
PASS reward_after_end_denied
PASS reward_legitimate_inside_window
PASS reward_idempotent_after_expiry
PASS reject_after_reward_denied
PASS staff_conversion_denied
PASS owner_conversion_ok
PASS terminal_reopen_staff_denied
PASS terminal_reopen_owner_only
PASS concurrent_double_grant
PASS concurrent_budget_race
PASS concurrent_close_reward
PASS concurrent_reject_reward
PASS unauthenticated_conversion_denied
PASS closed_set_status_reopen_denied
PASS migration_20261226_idempotent
failed: []
```

## Defects repaired in this execution pass

1. Grant authorization now includes platform owner.
2. Review no longer treats `reward_granted` alone as payment success when the receipt is unrewarded.
3. Review raises if receipt is missing before locking the submission.
4. Evidence submit acquires campaign lock first.
5. Ledger replay heals receipt without double-counting cap/budget.
6. Harness executes live mutation cases on disposable local Postgres.

## Remaining known gaps

- Open-ended schedules (null `ends_at`) remain payable indefinitely by design of the CHECK.
- Legacy `trc_campaign_close(uuid)` still exists from earlier migrations and is not the admin UI path.
- Closed campaigns can still be economically edited via owner upsert while remaining closed.

## Non-actions

- No production migration apply
- No PR merge or deployment
- No Paystack/Korapay enablement
- No historical reward, receipt, ledger or schedule rewrite

## Additional forward repair — December 29, 2026

Migration: `20261229_trc_campaign_reward_ledger_pointer_guard.sql` (unique migration version; do not reuse the media branch's `20261228` version).

- A newly posted reward is accepted only when the persisted ledger row is `committed` and its two entries are the promotional allocation debit and the recipient promotional credit for the exact reward amount. A matching reference or status alone is not proof of payment. Pending, failed, and financially inconsistent rows fail closed and are not replaced. Missing `submission_id` is permitted for two verified legacy shapes only: (1) the original 20261209 metadata format, with only `campaign_id`, where the transaction, campaign and receipt all predate 2026-12-20 00:00:00 UTC; and (2) click-receipt-only rewards issued by the 20261220 function before the 20261229 guard cutover, where the recorded method is `click_receipt_only` and the campaign and receipt existed by the transaction creation time. Modern manual-evidence rewards and click-only transactions created on or after 2026-12-29 fail closed without a submission ID.
- A receipt marked rewarded is no longer treated as successful solely because its boolean flag is true.
- The reward RPC verifies that the receipt has a valid positive reward amount and that its ledger transaction exists under the canonical `campaign-reward:<campaign_id>:<user_id>` reference with `status='committed'`.
- Pointer repair also restores `submission.reward_granted`; missing, failed or pending transactions are rejected for manual reconciliation.
- If the receipt's ledger pointer is null, it is healed only when that stable reference resolves to a real ledger transaction. A missing transaction or mismatched pointer fails closed for manual reconciliation; no balance is rewritten.
- The campaign harness now tests pointer healing, missing ledger transaction rejection, wrong ledger pointer rejection, malformed canonical transactions, modern and pre-cutover manual rewards missing submission IDs, the exact pre-cutover 20261209 metadata exception, concurrent double approval, evidence submission versus review, and schedule expiry update versus reward issuance.
- Concurrent tests release both operations from a shared JS barrier. The harness uses per-run campaign codes and validates the connected local PostgreSQL server address and allowlisted database.

**Latest CI execution — run #38:** Commit `09a2737e64ab36b48a9fb9d5dea61ae1abbc25bf` passed clean `npm ci`, Vitest (17 files / 84 tests), `tsc --noEmit`, and the Next.js production build. The disposable PostgreSQL 16 campaign harness completed with 62 PASS, 0 FAIL and 0 SKIP. The harness installed the exact production `trc_coin_post_transaction` body extracted from `20261205_trc_coin_ledger_foundation.sql`; only classification and notification helpers remain test-only. The successful reward test verified the committed transaction header, exact allocation debit and recipient credit, zero-sum entries, and actual before/after balance projections. Historical 20261209 and 20261220 click-only cases, malformed canonical transactions, idempotent pointer repair, and concurrency tests passed. The job removed its disposable database container. No remote database or deployment was used.

## Additional ledger transaction-header invariants

The reward verifier also requires the production campaign-posting header to match its actual contract:

- `counterparty_user_id` is null (the original and current campaign poster do not set a counterparty).
- `source_tag` and `external_reference` are null (neither is supplied by the campaign reward poster).
- `committed_at` is present for committed transactions and cannot precede `created_at`.

Regression cases cover a non-null counterparty, missing commit timestamp and a commit timestamp earlier than creation. The disposable bootstrap now includes `source_tag` and `external_reference` so these checks are exercised against the same header shape.

## Local harness safety hardening

- The campaign integrity harness accepts only `TRC_LOCAL_DATABASE_URL` with `TRC_HARNESS_ENV=local`; the optional staging URL path has been removed.
- Missing local database configuration exits non-zero instead of reporting skipped database checks as a successful run.
- The apply helper checks URL protocol, loopback host, allowlisted disposable database, and the actual connected PostgreSQL endpoint before applying the test bootstrap and migrations.
- The local apply helper replaces the bootstrap placeholder with the exact production `trc_coin_post_transaction` function body extracted from `20261205_trc_coin_ledger_foundation.sql`. The campaign success test asserts the persisted committed header, exact two ledger entries, zero-sum postings and actual before/after allocation and recipient balance projections. Only classification and notification helpers remain test-only.

## Reproducible harness dependency resolution

- Added `pg@8.23.1` as a pinned root development dependency.
- Added the matching npm lockfile package records, resolved tarball URLs, and integrity hashes for the driver and its dependency closure.
- Added `.github/workflows/trc-pr-validation.yml` to require clean `npm ci`, unit tests, TypeScript validation and a production build on PR updates.
- The workflow does not deploy or access Supabase. PostgreSQL integration harnesses remain restricted to explicit disposable local databases.
