# Integrity completion checklist

**Baseline `main`:** `a45152a0383ca8f6556bacf03a4642191961f9e9` (PR #11 merge)  
**Branch:** `feature/trc-integrity-completion`  
**Baseline tests:** `npm test` → 52 passed (11 files)  
**Constraints:** no prod migration apply, no PR merge, payments stay paused

## Implementation order

1. [x] P0 Raffle combined gross + fee freeze + sponsorship state gates + unit tests
2. [x] P1 Gift full idempotency + Affiliate-only 30/30/40 + unit tests
3. [x] P1 Campaign close permission on upsert/UI (evidence desk still outstanding)
4. [x] P1 TikTok support bound to canonical gift events
5. [x] P1 Server-side battle video verify API (Cloudinary Admin)
6. [ ] Company treasury + sponsor attribution — **follow-on PR**
7. [ ] Corporate Sponsor UX completion — **follow-on PR**
8. [x] Confirmed: no Athlete category (assessment doc removed; Affiliates remain separate)
9. [x] Harness: refuse production financial mutation
10. [x] Open PR(s); do not merge; do not apply to prod

## Known defects (baseline)

- Sponsorship bumps `prize_pool` without fee on combined gross / prize_payable allocation
- Sponsor path freezes fee even in draft
- Gift retries can double-count or skip Box support side effects
- Host share can apply to gifter/sponsor/main incorrectly
- `trc_campaign_upsert` can set `closed` as staff
- TikTok ingest stamps verified without binding gift row
- Battle duration trusts client metadata
- No company treasury accounts; sponsorship debits personal wallet
