# TRC Dual-Workstream Coordination Record

Last updated: 2026-12-09 (coordinator cycle 1)

## Mission

Deliver THE REMNANT CLAN as a fully implemented, tested, secure, production-ready application with a distinctive Obsidian Gold interface and complete product logic per `PRD.md`.

## Workstreams

| ID | Name | Owner files | Status |
|----|------|-------------|--------|
| A | Frontend redesign (Obsidian Gold) | `src/app/globals.css`, `src/components/layout/**`, `src/components/theme/**`, `src/components/ui/**`, `DESIGN.md`, surface briefs | Foundation in progress |
| B | Application completion | `src/app/api/**`, `src/lib/**`, `supabase/**`, finance clients' business logic (not visual chrome) | Active — finance gates first |
| QA | Continuous quality | tests, browser journeys, security reviews | Armed after first batch |

## Shared ownership rules

1. **Design tokens / globals / ThemeProvider / PageChrome / AppShell / TrcLogo**: Workstream A only.
2. **RPC contracts, migrations, RLS, ledger, Paystack**: Workstream B only.
3. **Screen `*Client.tsx` files**: visual chrome owned by A; handlers/RPC calls owned by B. Coordinate before dual edits.
4. **Navigation IA (`AppShell`, nav config)**: A owns presentation; B may request destinations when routes are real.
5. **Fixtures**: allowed for A when APIs missing; every fixture listed under Fixture ledger must be replaced.

## Fixture ledger

| Fixture | Surface | Replacement target | Status |
|---------|---------|--------------------|--------|
| _(none yet)_ | | | |

## Open pull requests

| PR | Branch | Stream | Gate |
|----|--------|--------|------|
| _(none — all 8 mission PRs merged)_ | | | |

## Completed (recent)

- **PR #57** (`sec/finance-privilege-hardening`) merged after independent security review (APPROVE) and applied to live DB as migration 20261244: TRUNCATE revoked from anon/authenticated on all public tables; direct INSERT/UPDATE/DELETE revoked from anon/authenticated on 27 ledger, settlement, raffle, trader and gift tables.
- **PR #58** (`sec/sweep-not-anon`) merged after review (APPROVE) and applied as migration 20261245: anon EXECUTE removed from `sweep_expired_coin_subscriptions` (F1).
- **PR #60** (`sec/paystack-webhook-or-filter`) merged after review (APPROVE): Paystack webhook lookup uses parameterised `.eq()` instead of interpolated `.or()` (F3).
- **PR #59 / #61**: security review doc and remediation status (`docs/security/FINANCE_ADMIN_REVIEW_2026-12-09.md`).
- **PR #62** (`feat/ws-a-batch16-empty`) merged: EmptyState on battles, birthdays, giveaways, messages, live tools, quiz (typecheck only, not browser-verified).
- **PR #41** (`feat/ws-a-batch5-ops-empty-states`) merged: `EmptyState` across trader wholesale/offers/buyback & admin communications.
- **PR #40** (`feat/ws-a-batch4-empty-states`) merged: `EmptyState` across `/`, `/affiliates`, `/giveaways`, `/wallet`.
- **PR #39** (`feat/ws-a-batch3-empty-states`) merged: `EmptyState` across `/missions`, `/help`, `/partners`, `/subscribers`.
- **PR #38** (`feat/ws-a-batch2-member-craft`) merged: Obsidian Gold craft cleanup across 7 member & arena screens.
- **PR #37** (`feat/ws-a-batch1-core-screens`) merged & browser-verified: core screen fixes on `/battles`, `/affiliates`, `/live`, `/marketplace/buy`.
- **PR #36** (`feat/obsidian-gold-foundation`) merged: `DESIGN.md`, `PRODUCT.md`, `src/components/ui/StatePrimitives.tsx`, `docs/design/FOUNDATION.md`.
- **PR #35** (`fix/ledger-attempt-keys-repair`) merged: server-side `trc_coin_convert_prize_to_ordinary` idempotency check before balance lock + durable `sessionStorage` attempt keys + tests.
- **PR #34** (`fix/cashout-proof-submit`) security-reviewed and merged: receipt upload purpose, error surfacing, double-submit ref guard.
- PRs #25–#32 merged (gifts, marketplace orders, nav, wholesale, comms writes, box host actions, giveaways, LIVE blast).
- Visual polish PR #24 merged (partial Obsidian Gold alignment — not full redesign).

## Outstanding (priority order)

### P0 — financial / security
1. Repair PR #33: server-side prize conversion must check prior success before balance lock; durable attempt keys; tests for lost-response retry.
2. Security-review + merge PR #34 cashout proof purpose + double-submit guard.
3. Defect matrix live-DB scenarios still Not run / Blocked (concurrency, gift double-submit on DB, raffle promo mixture, sandbox settlement).

### P1 — Workstream A foundation
1. Document Obsidian Gold in `DESIGN.md` from shipped tokens (established world — deepen, do not invent a second brand).
2. Harden shared primitives: PageFrame, PageHeader, empty/error/success/loading states, form fields, primary/quiet buttons, responsive shell.
3. Redesign screen batches after foundation lands (home/discovery → member → finance → battles/raffles → admin).

### P1 — Workstream B product gaps
1. Re-audit after sync with `origin/main` for journeys still incomplete vs PRD.
2. Wire remaining admin/moderator/owner capabilities.
3. Production go-live checklist open items (sandbox settles, weekly cron observation, KYC signed URL, reconciliation).

### P2
- Capacitor/PWA polish, communications ops, affiliate schedule depth.

## Active workers

| Worker | Stream | Task | Branch / env |
|--------|--------|------|--------------|
| [WS-A design foundation](f4db4a1f-c967-49fe-82cb-587fa99f05b1) | A | DESIGN.md + shared states/primitives | `TRC-ws-a-design` / `feat/obsidian-gold-foundation` |
| [WS-B ledger repair](82e93e2d-dbf9-4577-9865-84846be7acf2) | B | Prize-convert idempotency HIGH fix | `TRC-ws-b-ledger` / `fix/ledger-attempt-keys-repair` |
| [Security Review](f869581b-79b4-49a6-979a-ee1f5dadcba9) | QA | PR #34 cashout proof gate | `TRC-ws-b-cashout` / `fix/cashout-proof-submit` |
| [WS-B gap audit](f6ab8f9e-2683-4ae9-ae14-514c169e2c66) | B | Next 12 implementable gaps | read-only on main |

## Git posture

- Local `main` was ahead 1 / behind 92 vs `origin/main` (local: unique same-day migration versions).
- Coordinator syncs local main onto origin before new branches.
- Protect ledger-attempt-keys and cashout-proof branches; never discard unknown changes.

## Release readiness

Not ready. Payment mode stays paused. Critical finance PRs gated. Design system incomplete for app-wide redesign claim. PRD acceptance incomplete.

### Baseline checks on `main`
- `npx vitest run`: **27 files, 197 tests passed** (2026-12-09).
- `npx tsc --noEmit`: **passed** (0 errors, 2026-12-09).

## Scheduling

- Local continuation loop armed every 15 minutes (`AGENT_LOOP_TICK_trc_coord`).
- Cloud `cursor-subscriptions` MCP not available in this session — local monitored shell used instead.

## Next coordinator actions

1. ~~Sync main.~~ Done (rebase onto origin/main; local ahead 1 migration rename).
2. ~~Start A foundation + B ledger repair in parallel.~~ Workers active.
3. ~~Security-review #34.~~ Worker active.
4. ~~Arm continuation loop.~~ Armed.
5. On worker completion: integrate PRs, assign first A screen batch + next B P0/P1 from gap audit.
6. Keep payment_mode paused; no merge of finance PRs without security clearance.
