# Phases 2–8 implementation report (stacked on Phase 1 branch)

**Branch:** `feature/trc-phase1-follows-identity`  
**Base main:** `af22f6a7f88d8efbbe5f7cc4a7e76698ecf8d24a`  
**payment_mode:** paused (unchanged)

## Phase 2 — Box Games
- Inspected: `box_*` tables, client vote inserts, upload caps
- Implemented: host_page_type/id, intro modes, support totals, `box_entry_features`, `box_support_events`, `trc_box_cast_vote` unique (event, voter), `trc_box_feature_entry`, `trc_box_submit_entry`, battle upload 30–60s, clients use vote RPC
- Migrations: `20261209_trc_phase2_box_games_entries.sql`
- Tests: `src/lib/box-games/rules.test.ts`

## Phase 3 — Interactions & notifications
- Implemented: `trc_notifications` + idempotent `trc_notify`, share events, follow/feature/vote notify triggers, `InteractionBar`, `ShareButton`, `/notifications`
- Migration: `20261209_trc_phase3_interactions_notifications.sql`
- Tests: `src/lib/interactions/types.test.ts`

## Phase 8.2 gate
- Documented in `docs/finance/PHASE_8_2_ACCEPTANCE_GATE.md`
- ACC-1/2 Blocked; ACC-3 Not run — never marked Passed

## Phase 4 — Wallet classifications
- Ordinary = existing `user` account; Promotional + Withdrawable Prize added
- Conversion RPC 1:1 prize→ordinary; wallet UI classifications; raffle settle credits withdrawable
- Migrations: `20261209_trc_phase4_wallet_classifications.sql`, `20261209_trc_phase4b_raffle_prize_withdrawable.sql`
- Tests: `src/lib/finance/wallet-rules.test.ts`

## Phase 5 — Gifting
- `trc_send_gift` with 30/70 and authorised 30/30/40; Ordinary debit only; beneficiary/host → withdrawable; idempotent; `/api/gifts/send` + `GiftButton`
- Migration: `20261209_trc_phase5_gifting_splits.sql`

## Phase 6 — Sponsors & raffle fee
- `trc_sponsors`, operators, sponsorship contributions, lead sponsors, intermediary permissions, affiliate gifter cap 5, `platform_fee_bps` + freeze
- Migration: `20261209_trc_phase6_sponsors_raffle_fee.sql`

## Phase 7 — Daily claims & campaigns
- Manual 5 promo claim / Africa/Lagos day; campaigns with budget/caps; public view strips scarcity; admin-only close
- Migration: `20261209_trc_phase7_daily_claims_campaigns.sql`
- UI: `/wallet/claim`
- Tests: `src/lib/campaigns/privacy.test.ts`

## Phase 8 — Verification status
See `docs/community/MASTER_EXPANSION_DEFECT_MATRIX.md`

## Known blockers
- Live apply of all `20261209_*` migrations on `jjpuqygbteoqeutgvuab`
- Browser KYC e2e + payment sandbox still Blocked (Phase 8.2)
- Raffle ticket purchase mixture Ordinary+Promotional still uses Ordinary wallet path until buy RPC is extended (tracked in defect matrix)
- Concurrent DB vote/gift harness requires live DB

## Non-negotiables preserved
- No Athlete category
- No live Paystack/Korapay activation
- No opening inventory rewrite
- No PR merge without owner instruction
