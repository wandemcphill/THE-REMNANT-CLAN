# Campaign integrity repair — PR #17

**Branch:** `fix/trc-campaign-integrity`  
**Base:** `main` @ `3d20bb3ce472e5e6a79637eed0ced833eed7b95f`  
**Migrations:**
- `20261222_trc_campaign_terminal_lifecycle_reward_idempotency.sql`
- `20261224_trc_campaign_reward_window_owner_conversion.sql`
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
- Direct authenticated/anon table mutation on campaign rows is revoked.

### Campaign schedule

- Admin create/edit schedule controls validate local date/time inputs and pass ISO timestamps.
- Explicit null values clear existing schedule values; omitted values preserve existing schedules.
- A forward-only migration preflights historical invalid ranges and adds a database CHECK constraint requiring `starts_at < ends_at` whenever both are present. If any existing invalid rows exist, migration stops without rewriting them.
- Member action recording and evidence submission enforce the campaign window.
- Final reward issuance independently enforces start/end timestamps. An already-rewarded receipt returns its original idempotent result before expiry/status/cap/budget checks; an unrewarded receipt cannot receive a reward before start or at/after end.

### Reward idempotency and concurrency

- Reward issuance locks campaign then receipt, returns an already-rewarded receipt before other gates, then checks campaign status/window, evidence method, cap, budget and allocation before posting.
- The ledger transaction must exist before the receipt/campaign counters/submission are marked rewarded.
- The reward post, receipt, campaign counters, submission and notification execute in the same transaction.
- Review now uses the same lock order as the reward RPC: campaign → receipt → submission. It rechecks submission identity after locking and rejects after a reward has been posted.
- Review events preserve rejection/resubmission/approval history.

### Legacy click-only campaigns

- New campaigns cannot select `click_receipt_only`.
- Existing legacy click-only campaigns remain visible and are not silently modified.
- New rewards are blocked for legacy click-only campaigns.
- Conversion to manual evidence is now platform-owner-only, requires reason + instructions + evidence requirements, and records the conversion actor/reason in status history.
- The obsolete three-argument conversion RPC is dropped; the admin owner UI calls the new four-argument RPC and hides conversion controls from non-owners.

### Sponsor gift transparency

- Sponsor gift CTAs disclose the actual owner-operator individual beneficiary; existing routing/ledger destinations are unchanged.

## Tests and verification status

- The campaign staging harness now checks reward-window enforcement, idempotent short-circuit ordering, click-only blocking, terminal closure through both status RPCs, owner-only reopening/reason, schedule checks on action recording and evidence submission, the schedule CHECK constraint, the four-argument owner-only conversion signature/no old overload, and review lock ordering.
- Campaign lifecycle, reward issuance, concurrent reward, post-expiry approval, owner/staff conversion and schedule mutation cases remain **SKIPPED** until dedicated staging fixtures are configured.
- No staging database has been accessed or modified in this work session.
- Do not interpret skipped fixture tests as passing acceptance tests.

## Non-actions

- No production migration apply
- No PR merge or deployment
- No Paystack/Korapay enablement
- No historical reward, receipt, ledger or schedule rewrite
