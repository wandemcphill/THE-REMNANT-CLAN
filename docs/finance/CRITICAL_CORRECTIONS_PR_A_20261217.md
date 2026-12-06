# Critical financial & security corrections — PR A

**Branch:** `feature/trc-critical-finance-security`  
**Base:** `main` @ `5f4b830bf1cc344c33f9778bf445a13b1252e901` (PR #12)  
**Date:** 2026-12-06

## Production payment-settings notice

An earlier owner-requested enablement set live `payment_mode=automatic` with Paystack/Korapay enabled on project `jjpuqygbteoqeutgvuab` via `_enable-payments.mjs`.

This PR:
- **Removes** `_enable-payments.mjs` and the “payments enabled” verifier.
- Adds read-only `_verify-payments-paused.mjs`.
- Reaffirms paused settings in forward migrations `20261217` / `20261218`.

**This PR does not automatically reverse live production settings.** Applying these migrations (or an owner-authorised pause) is required to change live state. Do not casually re-enable providers.

## What was implemented

### P0 — Raffle fee posted vs provisional
- Added `trc_raffle_draws.fee_posted_amount`.
- Freeze / buy / sponsor deltas use `fee_posted_amount`, never provisional `fee_amount`.
- Draft sponsorship still refreshes display pools only.
- Backfill posted fee from ledger fee credits tied to the draw.

### P0 — Secure freeze RPC
- Core logic moved to `private.trc_raffle_freeze_fee_internal`.
- Public `trc_raffle_freeze_fee` requires platform owner or `service_role`, rejects `draft`.
- Publish / buy / sponsor call the private internal function.

### P0 — Payment enablement path removed
- Deleted `scripts/finance/_enable-payments.mjs`.
- Deleted `scripts/finance/_verify-payments-enabled.mjs`.
- Added `scripts/finance/_verify-payments-paused.mjs` (read-only).

### P1 — Mandatory battle video verification
- Tables: `trc_media_upload_intents`, `trc_media_verifications`.
- Upload prepare creates intent for battle videos.
- Verify route uses Admin API + intent ownership (no `trc/` prefix trust; no API-key token secret).
- `trc_box_submit_entry` consumes verification for video intros.
- Client wires verification id into submit.

### P1 — TikTok support recovery
- `box_allocation_status` / error / support id on `tiktok_gift_events`.
- Advisory lock + unique-violation idempotent return.
- Live-gift uses `event_id` from `record_tiktok_gift_event`.
- Recipient identity required and matched.

### P1 — Gift content attribution
- `private.trc_gift_assert_content_attribution` for non-box gifts.
- Allowlist: profile, post, box_application, gifter, sponsor.

### Harness
- Fail-closed: schema mode defaults away from production unless `TRC_ALLOW_PROD_SCHEMA_READ=1`.
- Live mutation still forever blocked on production ref.

### Product cleanup
- Removed `docs/finance/ATHLETE_AFFILIATE_SEPARATION.md` and Athlete roadmap language from completion docs.
- **No Athlete category exists or is planned.**

## Deferred (not in PR A)

- **PR B:** Company treasury + full Sponsor UX.
- **PR C:** Campaign evidence / review desk.

Company sponsorship that previously fell back to owner personal wallet now **rejects** until company treasury exists.

## Migrations

- `20261217_trc_raffle_fee_posted_freeze_auth.sql`
- `20261218_trc_media_verify_tiktok_gift_content.sql`

## Test expectations

Unit/JS: raffle provisional-vs-posted regression, gift attribution helper, battle duration/ownership rules.  
Staging DB RPC / concurrency / browser E2E: run only with isolated staging credentials (not production).
