# Security & integrity pass — 2026-12-06

**Project:** `jjpuqygbteoqeutgvuab`  
**Branch:** `feature/trc-security-integrity-pass`  
**payment_mode:** `paused` (Paystack/Korapay disabled)

## Migrations applied

| File | Result |
|---|---|
| `20261210_trc_security_gift_sponsor_campaign.sql` | Applied |
| `20261211_trc_sponsors_campaigns_mixed_raffle_tiktok_box.sql` | Applied |
| `20261212_trc_campaign_list_sponsor_ops.sql` | Applied |

## Live harness reconciliation

See [LIVE_HARNESS_RECONCILIATION_20261206.md](./LIVE_HARNESS_RECONCILIATION_20261206.md).

- Confirmed harness mutated staff seeds (`chiefmod_ade`, `chiefmod_blessing`, `mod_tunde`).
- No further ledger deletes. Compensating entries only if owner-approved.
- Harness now requires `TRC_ALLOW_LIVE_HARNESS=1` + isolated profile IDs.

## Fixes shipped

1. **Gift attribution** — host/programme/beneficiary derived from Box entry + event; client `host_user_id` ignored; company sponsor host share resolves to owner-operator wallet.
2. **Anonymous gifts** — notifications omit actor; raw `trc_gifts` SELECT blocks beneficiaries of anonymous gifts from seeing sender; `trc_gifts_public` redacts.
3. **Sponsorship** — intermediary requires explicit permission; pool increments only on new sponsorship insert; `funded_by_user_id` cannot spoof.
4. **Campaigns** — raw public SELECT removed; staff admin UI at `/admin/campaigns`.
5. **Company sponsors** — upsert/operator RPCs + `/admin/sponsors`; Box feature/create auth includes `trc_sponsor_operators`.
6. **Mixed raffle** — `trc_raffle_buy_tickets` accepts `p_promotional_amount`; Ordinary+Promotional split posted; UI funding picker on `/raffle`.
7. **TikTok → Box support** — `trc_box_ingest_tiktok_support`; live-gift bridge writes `box_support_events`/`support_tiktok_coins` when `boxApplicationId` + `eventId` provided for `box_contestant`.
8. **Box UI** — submit RPC, hosted create RPC, spotlight video + combined support progress.
9. **Member campaigns** — `/wallet/campaigns` via `trc_campaign_list_active` + `trc_campaign_record_action` (no budget leakage).
10. **Sponsor ops UX** — company pages `/sponsors/[slug]`, partners list includes companies, operators can host Box Games + feature entries.
11. **Campaign grant** — `trc_campaign_grant_reward` now sets `trc.finance_rpc` before ledger post.

## Explicitly not done without owner approval

- Compensating ledger reversals for harness-contaminated staff wallets.
