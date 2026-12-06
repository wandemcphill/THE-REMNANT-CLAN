# PR C — Campaign evidence and review workflow

**Branch:** `feature/trc-campaign-evidence-review`  
**Base:** `main` (independent of PR B)

## Implemented
- Campaign config fields: instructions, target_url, starts/ends, evidence_requirements, verification_method
- `trc_campaign_submissions` with pending/approved/rejected
- Member evidence submit + participation status RPCs
- Admin review desk: list, approve (grants once), reject with notes
- `trc_campaign_grant_reward` requires approved submission when `verification_method = manual_evidence`
- `trc_campaign_set_status('closed')` stamps `closed_by` / `closed_at`
- Public list remains budget-private and includes instructions/target/evidence hints

## Explicit rules
- A website click is **not** verified completion of a social follow or external task
- Rewards post through the existing promotional ledger once
- Owner-only campaign closure retained on upsert, set_status, and close
- No Athlete features; payments remain paused

## Migration
- `20261220_trc_campaign_evidence_review.sql`
