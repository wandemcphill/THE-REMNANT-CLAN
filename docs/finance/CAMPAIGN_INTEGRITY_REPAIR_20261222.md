# Campaign integrity repair — PR B

**Branch:** `fix/trc-campaign-integrity`  
**Base:** `main` @ `3d20bb3ce472e5e6a79637eed0ced833eed7b95f` (independent of PR A media changes)  
**Migration:** `20261222_trc_campaign_terminal_lifecycle_reward_idempotency.sql`  
**Date:** 2026-12-06

## Constraints

- No Athlete features; no production migration apply / no merge by this workstream
- Payments remain paused (reaffirmed in migration)
- No historical ledger compensation

## Defects fixed

### Terminal closure
- `trc_campaign_set_status` / `trc_campaign_upsert` block `closed → draft|active`
- Append-only `trc_campaign_status_history`
- Owner-only `trc_campaign_reopen(p_campaign_id, p_reason)` with non-empty reason + history row
- Direct `INSERT/UPDATE/DELETE` on `trc_promotional_campaigns` revoked from `authenticated`/`anon`

### Reward idempotency
- `trc_campaign_grant_reward`: lock campaign → lock receipt → **if already rewarded return success** → then status / cap / budget / evidence / allocation → single ledger post → atomic counters
- Retries after cap exhaustion succeed when receipt already rewarded
- `trc_campaign_review_submission`: cannot reject after rewarded; duplicate approve idempotent; reject requires reason; `trc_campaign_review_events` preserves history on resubmit

### Manual evidence only for new campaigns
- Create/upsert rejects new `click_receipt_only` rows
- Existing click-only rows retained with admin **Legacy click-only** badge
- New grants blocked on click-only method until `trc_campaign_convert_to_manual_evidence` (instructions + evidence_requirements required)
- Admin create UI removes click-only option

### Scheduling
- Admin start/end datetime inputs, validation, ISO conversion, clear schedule
- Upsert distinguishes omitted vs explicit null clear (`jsonb ? 'starts_at'`)
- DB rejects `starts_at >= ends_at`; `record_action` + submit enforce window
- Member UI shows schedule, instructions, status, rejection reason

### Sponsor gift transparency (no ledger change)
- Sponsor page resolves first owner operator profile (`display_name` / `@username`)
- Gift CTA / copy disclose that gifts credit that **person**, not company treasury
- Existing credit behaviour unchanged — documentation only for UX honesty

## App changes

- `CampaignsAdminClient` — schedule, reopen, convert legacy, reject reason required
- `CampaignsMemberClient` — schedule + rejection display
- `sponsors/[slug]/page.tsx`, `GiftButton`, `InteractionBar` — beneficiary label

## Tests

- Unit: `src/lib/campaigns/evidence-review.test.ts`
- DB: `scripts/finance/campaign-integrity-db.mjs` (fail-closed; skips without staging)

## Non-actions

- No production apply / merge
- No payment enablement
- Independent of PR A media/TikTok migration
