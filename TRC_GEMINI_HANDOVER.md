# TRC — Gemini Engineering Handover Summary

**Branch:** `trc-gemini-handover-2026-12-10`  
**Base Commit (`main` — untouched):** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`  
**Handover Date:** 2026-12-10  
**Verified Branch Commits (preceding final handover docs commit):**
- `b723b1bbfee668ce6a63130b8ab58b9d1fea6ec5` — `feat(arena): add shared live arena events, spectator projection, and question-family foundations`
- `6a8be55f2849d64fc2337fc9922d190f1e8ac6bb` — `feat(games): add deterministic Penalty Clash (PaDi Shooter 89 bridge), 2D games, and game-show engines`
- `d5c0c369a6cc39c0b5ce248765c6fa6457e97c21` — `feat(expansion): add LeagueCircuit bracket spike, reconciled prize-funding contracts, and bounded AI guardrails`
- `63475e79fd6a19dc5ed796cc3b25744655f98e4d` — `docs(handover): add TRC architecture audit, reuse register, roadmap, ledger, and Grok handover`
- `d7f8ec2b1d1bbba04ba72e36a6134a457d297502` — `docs(handover): record live 20261264-20261269 apply and confirmed repo reuse permissions`
- `f2e8e2be04cab27ffda885122362515fe5d006d0` — `fix(integrity): resolve verified P0/P1 financial, security, realtime, and UI defects`
- `595ab2a895be6472ff3608e58a208413339a1307` — `feat(expansion): add draft expansion SQL schema, match orchestrator, Quiz Arena, Penalty Clash stage, and bounded AI gateway`
- `c6c7cb73da5dabf0cc847879364a337079da6f2a` — `fix(db): escape percent literals in 20261270 RAISE and isolate p0 test fixtures`

---

## 1. What Gemini Inspected
- **TRC Codebase (`c:\Users\ayomc\Desktop\TRC`)**:
  - `package.json`, `next.config.ts`, `src/proxy.ts`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `.github/workflows/{trc-pr-validation,android-apk-release}.yml`, `capacitor.config.ts`, `public/sw.js`, `AGENTS.md`, `PRD.md`, `PRODUCT.md`, `DESIGN.md`, `docs/**`, `node_modules/next/dist/docs/**`.
  - All **63 App Router pages**, **26 API route handlers**, client components (`src/components/**`), `src/lib/**`, and `src/types/database.ts`.
  - Database schema & migrations: `supabase/baseline/live_schema_baseline.sql` + all **98 `main` migrations** (`20261130`–`20261269`) = **113 `public` base tables** (plus new local `20261270` = **99 migrations** on this branch).
- **Live Supabase State (`jjpuqygbteoqeutgvuab`, via user-authorized apply of `20261264`–`20261269` + read-only `supabase_mcp` verification)**:
  - Verified live `supabase_migrations.schema_migrations` now includes `20261264` through `20261269`.
  - Verified live `recharge_pins` RLS, `audience_scope` + `trc_raffle_set_audience_scope`, `trc-media` 80 MB bucket limit + client write-block policies, `private.trg_notify_on_follow`, `public.trc_treasury_search_recipients` (`'chief_moderator'`), and `public.trc_notify` `service_role`-only `EXECUTE`.
  - Verified live `public.trc_coin_finance_settings` is currently `payment_mode = 'automatic'`, `paystack_enabled = true`, `korapay_enabled = true`.
  - Verified live `supabase_realtime` already contains `birthday_wishes`, `coin_cashout_requests`, `dm_messages`, and `live_chat_messages`; `trc_notifications` is not yet in live `supabase_realtime` (queued in local `20261270`).
- **12 External GitHub Candidates (`TRC_REUSE_AND_PERMISSION_REGISTER.md`)**:
  - Verified exact commit SHAs, licenses, dependencies, and key source files across all 12 repositories; cloned top 4 to isolated external scratch workspace (`C:\Users\ayomc\.gemini\antigravity\brain\f4b297d8-f7b9-472b-898f-b77046d75250\scratch\eval-repos\`).
  - User confirmed owner approval for **all 12 candidates** on 2026-12-10; IP/trademark/EE exclusions documented per repo.

---

## 2. Key Discoveries & Fixed vs. Remaining Scope
- **Resolved Locally on `trc-gemini-handover-2026-12-10` (Awaiting PR Review & Merge; NOT on Live/Main Yet)**:
  - **D1–D4, D6, D7** SQL fixes + `trc.trusted_rpc='1'` on 4 points/tickets routines + `submit_quiz_answer` active-question guard + affiliate staff quiz RLS + 5-table `supabase_realtime` publication + `search_path=''` advisor fixes (`supabase/migrations/20261270_trc_p0_p1_integrity_and_security_fixes.sql`).
  - **D5** `/admin/finance` column fix + **D3** owner raffle fee selector UI (`admin/finance/page.tsx`, `FinanceControlTowerClient.tsx`).
  - **D6** non-PII trader card RPC `trc_list_approved_trader_cards` (`src/lib/finance/marketplace-offers.ts`, `marketplace/{buy,sell}/page.tsx`).
  - **D8** Korapay case-insensitive HMAC, parameterized lookups, audit event insert, plus live `wholesale_sell_rate_ngn` read (`korapay.ts`, `webhooks/korapay/route.ts`, `wholesale.ts`, `wholesale/checkout/route.ts`).
  - **D12** KYC `chief_moderator`/`moderator` reviewer access + `/api/upload` `trader_kyc` block.
  - **Frontend / Comms**: 3 lazy `.then()` RPC fixes, `globals.css` `@layer components` + `prefers-reduced-motion`, global `/sw.js` registration (`AppShell.tsx`), multi-device Web Push fan-out (`worker-http.ts`, `run-worker.ts`), `DynamicAdStage` visibility & reduced-motion gating.
- **Remaining Phase 0 Items for Grok (`TRC_IMPLEMENTATION_ROADMAP.md`)**:
  - **D10** nonce idempotency keys (`MarketplaceTradeClient`, `RaffleDrawClient`, treasury transfers), **D11** manual wholesale / buyback / treasury delegation / sponsor UIs, `draw_giveaway_winners` `trc.trusted_rpc`, `verify-battle-video` `CLOUDINARY_URL`, Paystack `.upsert()`, DM Tier 2/3 UI cleanup, `/directory`, `/gifters`, `/clinic`, `/recap`, `ModeratorDesk`, `EmptyState` dedup, missing `CommandPaletteModal` routes, live web host restoration check, and Linux CI run of `communications-integrity-db.mjs`.

---

## 3. Files Changed / Added on `trc-gemini-handover-2026-12-10`
- **Database Migration & DB Test Harnesses**:
  - `supabase/migrations/20261270_trc_p0_p1_integrity_and_security_fixes.sql` *(local branch only)*
  - `scripts/db/p0-integrity-fixes.test.mjs` *(13 assertions covering D1–D7, `trc.trusted_rpc`, quiz guard, realtime)*
  - `docs/expansion/001_trc_expansion_schema_draft.sql` *(draft outside `supabase/migrations/` — 23 tables, RLS, `ad_prize_reserve`, `naija_quiz`)*
  - `scripts/db/validate-expansion-draft.mjs`
- **Modified Application Files (`f2e8e2b`)**:
  - `src/app/admin/finance/page.tsx`, `src/components/finance/FinanceControlTowerClient.tsx`
  - `src/app/marketplace/buy/page.tsx`, `src/app/marketplace/sell/page.tsx`, `src/lib/finance/marketplace-offers.ts` (new)
  - `src/lib/finance/providers/korapay.ts`, `src/lib/finance/providers/providers.test.ts`, `src/app/api/webhooks/korapay/route.ts`
  - `src/lib/finance/wholesale.ts`, `src/app/api/finance/wholesale/checkout/route.ts`
  - `src/app/api/upload/route.ts`, `src/app/api/finance/kyc/document-url/route.ts`
  - `src/components/affiliates/AffiliateDetailClient.tsx`, `src/components/trailers/HomeTrailerSpotlight.tsx`, `src/components/trailers/MovieTrailersClient.tsx`
  - `src/app/globals.css`, `src/components/layout/AppShell.tsx`, `src/components/ads/DynamicAdStage.tsx`
  - `src/lib/communications/run-worker.ts`, `src/lib/communications/worker-http.ts`, `src/lib/communications/communications.test.ts`
- **New Expansion Foundations (`b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`)**:
  - `src/lib/arena/{events,projection,question-bank,match-orchestrator}.ts` + `*.test.ts`
  - `src/lib/games/{rng,quiz-arena,penalty-clash,penalty-clash-stage,dice-race,drop-zone,roll-and-drop,game-show}.ts` + `*.test.ts`
  - `src/components/games/PenaltyClashStage.tsx`
  - `src/lib/tournaments/brackets.ts` + `brackets.test.ts`
  - `src/lib/monetization/prize-funding.ts` + `prize-funding.test.ts`
  - `src/lib/ai/{guardrails,provider}.ts` + `*.test.ts`
- **Handover Documentation Package (Repo Root)**:
  - `TRC_GROK_CURSOR_START_HERE.md`, `TRC_GEMINI_HANDOVER.md`, `TRC_ARCHITECTURE_AUDIT.md`, `TRC_FEATURE_CAPABILITY_REGISTER.md`, `TRC_REUSE_AND_PERMISSION_REGISTER.md`, `TRC_IMPLEMENTATION_ROADMAP.md`, `TRC_TASK_LEDGER.md`.

---

## 4. Verification Ledger (Observed Actual Commands & Results)

| Check / Command | Scope | Commit Tested | Result |
|---|---|---|---|
| **Live `20261264`–`20261269` + `supabase_mcp` read-only audit** | Live Supabase `jjpuqygbteoqeutgvuab` | Live `main` | **APPLIED & VERIFIED** (`list_migrations` + read-only `execute_sql` checks across all 6 migrations, finance settings, realtime pub) |
| `npm run lint` (`tsc --noEmit`) | Entire TypeScript codebase + fixes + expansion | `c6c7cb7` (current code) | **PASS** (exit `0`) |
| `npx vitest run --testTimeout=15000` | All **49 test files** (existing + communications/korapay updates + expansion modules) | `c6c7cb7` (current code) | **PASS** (`49/49` files, `265/265` tests, exit `0`, 34.67s) |
| `npm run build` (CI placeholder public env) | Production Next.js 16.4.6 build (**89 routes**) | `595ab2a` (final TS/CSS edit) | **PASS** (exit `0`, all 89 routes built; `c6c7cb7` touched only `.sql` + `.mjs`) |
| `scripts/db/replay-migrations.mjs` (Postgres 16) | Baseline + all **99 migrations** (`20261130`–`20261270`) | `c6c7cb7` | **PASS** (`99/99 applied, 0 failed`, `113` public base tables, `replay OK`) |
| `scripts/db/raffle-concurrency.test.mjs` | Concurrent ticket cap, idempotency, balance | `c6c7cb7` | **PASS** (`4/4 ALL PASSED`) |
| `scripts/db/p2p-oversell.test.mjs` | Concurrent P2P inventory lock | `c6c7cb7` | **PASS** (`3/3 ALL PASSED`) |
| `scripts/db/raffle-freeze-race.test.mjs` | Freeze vs ticket lock determinism | `c6c7cb7` | **PASS** (`5/5 ALL PASSED`) |
| `scripts/db/p0-integrity-fixes.test.mjs` | End-to-end DB verification of `20261270` fixes (D1–D7, `trc.trusted_rpc` across 4 independent TXs, quiz exploit guard, 5 Realtime tables) | `c6c7cb7` | **PASS** (`13/13 ALL PASSED`) |
| `scripts/db/validate-expansion-draft.mjs` | Draft schema `docs/expansion/001_trc_expansion_schema_draft.sql` against full replay DB | `c6c7cb7` | **PASS** (`5/5 ALL PASSED` — `23/23` tables, `0` RLS violations, `ad_prize_reserve`, `naija_quiz`, unreconciled `prize_funded` constraint) |
| `scripts/finance/media-tiktok-integrity-db.mjs` | Media & TikTok replay guards | `c6c7cb7` | **PASS** (exit `0`, 0 failures) |
| `scripts/finance/campaign-integrity-db.mjs` | Campaign reward & concurrency guards | `c6c7cb7` | **PASS** (exit `0`, `"failed": []`) |
| Secret Hygiene Audit (`git diff main..HEAD`) | Scan for DB passwords, connection strings, API keys, JWTs, private keys | `c6c7cb7` | **PASS** (`0` hits) |
| `scripts/communications/communications-integrity-db.mjs` | Communications outbox/consent/OTP DB suite | Baseline | **NOT VERIFIED ON WINDOWS** (exit `125` / loopback check `127.*` vs Windows Docker Desktop NAT `172.17.0.2` & `-v` mount error; runs on Linux CI `--network host`) |

---

## 5. Immediate Security Reminder
1. **Rotate the live Supabase database password** in Supabase Dashboard (`Project Settings -> Database`) immediately, since database connection strings were pasted into chat during this session.
2. Do **not** merge `trc-gemini-handover-2026-12-10` into `main` or apply `20261270` / draft expansion SQL until the owner/team reviews the diff (`git diff main..trc-gemini-handover-2026-12-10`).
