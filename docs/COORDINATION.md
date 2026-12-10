# TRC Dual-Workstream Coordination Record

Last updated: 2026-12-10 (prod health recheck; local stack still up)

## Mission

Deliver THE REMNANT CLAN as a fully implemented, tested, secure, production-ready application with a distinctive Obsidian Gold interface and complete product logic per `PRD.md`.

## Current posture (2026-12-10)

Local disposable Supabase + Next `:3200` remain up after the acceptance sweep (PRs #112–#123). Live Supabase Auth/REST healthy (anonymous `profiles` count still **20**). Production web host is failing independently of the API. Evidence: `docs/design/PRD_ACCEPTANCE_AUDIT_2026-12-09.md`.

### Done on local (not live ledger)

- Raffles enter all + settle/win; box entry/vote/builder; giveaways incl. PIN reveal after RLS fix; missions; passport verify; P2P buy/sell/proof/release/dispute/admin refund; posts (gifter/affiliate); cashout submit + admin fulfill; wholesale manual create + service-role settle; ad/affiliate click counters; SEO robots/sitemap/OG; auth username-only; Capacitor APK CI artifact.

### Critical live blocker

| Item | Status |
|------|--------|
| Migration `20261264` (recharge PIN winners can SELECT/redeem) | **Merged to main (PR #113), applied on local only.** Local policies confirm split restrictors (insert/update/delete) + winner SELECT. Live apply blocked: no `TRC_DATABASE_URL` after password rotation. Apply helper: `%TEMP%\trc-replay\apply20261264.mjs` |
| Live QA accounts | Deleted; anonymous profile count still **20** |
| Production web host | External fetch 2026-12-10: apex **502 Bad Gateway**, `www` **500**. Live Supabase project still serves Auth 200 + REST. SEO/social-card validator blocked until host recovers. |

### Still open (need secrets / production / device)

- Live apply of `20261264` (P0)
- PWA `beforeinstallprompt` in a real browser; Play-signed `.aab` / iOS `.ipa`
- Authenticated R2 upload path; `trc-media` bucket migration landed (`20261266`) — Storage API E2E still needs a stack with Storage enabled
- Wholesale Paystack/Korapay live checkout (local providers disabled; mode `manual`)
- Deployed-domain social-card validator

## Workstreams

| ID | Name | Owner files | Status |
|----|------|-------------|--------|
| A | Frontend redesign (Obsidian Gold) | design tokens, layout, theme, UI primitives | Foundation + batches landed; phone registered-count in #114 |
| B | Application completion | `src/app/api/**`, `src/lib/**`, `supabase/**` | Local acceptance advanced; raffle subscribers-only gate added (`20261265`); live PIN fix (`20261264`) pending apply |
| QA | Continuous quality | tests, browser journeys, security reviews | Local stack green; PR validation CI green on recent docs/fix PRs |

## Shared ownership rules

1. **Design tokens / globals / ThemeProvider / PageChrome / AppShell / TrcLogo**: Workstream A only.
2. **RPC contracts, migrations, RLS, ledger, Paystack**: Workstream B only. Security review before privilege/RLS/finance merges.
3. **Screen `*Client.tsx` files**: visual chrome owned by A; handlers/RPC calls owned by B.
4. **Navigation IA**: A owns presentation; B may request destinations when routes are real.

## Recent merges (acceptance cycle)

| PR | Topic |
|----|--------|
| #112 | Local disposable-stack functional sweep audit |
| #113 | **fix:** recharge PIN winner SELECT/redeem RLS |
| #114 | Registered-member compact count on phone headers |
| #115–#122 | Audit evidence: ads, auth/affiliate/PWA, SEO/upload, box builder, APK, cashout, wholesale settle |

## Release readiness

**Not signed off.** Local runtime coverage is strong for core member/finance/marketplace/box/giveaway journeys. Live production still needs:

1. Apply `20261264` with rotated DB credentials
2. Restore production web host (apex currently **502**, `www` **500**) then re-run SEO/social-card checks
3. Provider-enabled wholesale checkout if Paystack/Korapay are go-live requirements
4. Owner acceptance of remaining PWA/Capacitor signed-build gaps

Local finance settings in the disposable stack: `payment_mode=manual`, Paystack/Korapay off.

## Next actions

1. **Owner:** paste rotated `TRC_DATABASE_URL` → apply `20261264` via ready script; verify winner PIN read on live.
2. **Owner/hosting:** restore `theremnantclan.com` (502/500); then social-card validator.
3. Optional: stop local Supabase + Next `:3200` when no longer needed.
4. Optional: enable Storage/Cloudinary on a stack with cookie session to E2E upload.
