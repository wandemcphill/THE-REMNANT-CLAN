# Integrity completion report (PR open — not merged, not applied to prod)

**Base `main`:** `a45152a0383ca8f6556bacf03a4642191961f9e9`  
**Branch:** `feature/trc-integrity-completion`  
**Constraint honored:** no production migration apply; payments remain paused in SQL; PR left open.

## A. Implementation completed

| Area | Change |
|---|---|
| Raffle P0 | Combined gross fee math (`private.trc_raffle_fee_on_gross`, cumulative fee delta). Draft sponsorship does **not** freeze fee. Publish/sales open freezes and allocates held raffle_pool. Sponsorship rejected after sales close / settled / cancelled. |
| Gift P1 | Advisory lock + full idempotent replay; Box support tied to `gift_id` unique; support total increments only when support row inserts; Affiliate-only host share (30/30/40); gifter/sponsor/main forced 30/70. |
| Campaign P1 | `trc_campaign_upsert` cannot close unless platform owner; UI hides Close unless owner. |
| TikTok P1 | Ingest requires canonical `tiktok_gift_events` row; coin/external id/scope/handle checks; honest `trusted_ingestion` metadata (not provider-verified). |
| Video P1 | `/api/upload/verify-battle-video` uses Cloudinary Admin API duration (ignores client duration as authority). |
| Harness | Live mutation requires staging URL + `TRC_HARNESS_ENV=staging` + refuses production ref + requires `trc_finance_test_accounts` markers. |
| Athlete | **Not a product category.** Doc removed; do not plan or implement Athlete features. |

### Migrations (forward-only, not applied to prod by this task)

- `20261213_trc_integrity_raffle_gift_campaign_tiktok.sql` — fee helpers, freeze allocate, provisional pools
- `20261214_trc_integrity_raffle_buy_sponsor.sql` — buy + sponsor + publish freeze
- `20261215_trc_integrity_gift_campaign_tiktok.sql` — gift rewrite
- `20261216_trc_integrity_campaign_tiktok_harness.sql` — campaign close, tiktok bind, test accounts

## B. Financial integrity

- `combined_gross = ticket_proceeds + sponsorship`
- `fee = round(gross × frozen_bps / 10000, 4)`
- Incremental `fee_delta = fee(new_gross) − fee_posted` so 100k+100k @10% ⇒ **20k fee / 180k net**
- Draft sponsorship holds in `raffle_pool` until freeze
- Gift Ordinary debit only; beneficiary withdrawable prize; Affiliate host share only when authorised

## C. Security

- Campaign close owner-only in upsert + set_status + UI
- Gift ignores client host; TikTok ingest does not trust caller coins without gift row
- Video verify uses server Admin API credentials (not exposed to browser)
- Harness cannot run live against production project ref

## D. Tests run (local)

See PR body / final message for exact command output.

## E. Outstanding (honest)

1. **Company treasury ledger accounts** — still TODO; company sponsorship may debit owner operator personal Ordinary wallet (called out in SQL comments). Dedicated follow-on PR required.
2. **Full corporate Sponsor UX** (catalogue editing, searchable operator picker, treasury desk) — scaffold exists; not completed in this PR.
3. **Campaign evidence/review workflow** — close security fixed; rich evidence/approve desk not fully built.
4. **Browser E2E** — not executed in this environment (no authenticated staging browser session).
5. **Staging DB SQL acceptance** — migrations written; not applied here (task forbids unapproved prod apply; staging URL may be absent).
6. **Battle submit wiring** to require `verificationToken` from verify route — API added; client submit path still needs mandatory verify call before RPC (follow-up).

## F. PR

Filled when opened.
