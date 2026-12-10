# TRC — Grok / Cursor Engineering Start Here

**Branch to Inspect:** `trc-gemini-handover-2026-12-10`  
**Base Commit (`main` — untouched):** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`  
**Commits on `trc-gemini-handover-2026-12-10` (preceding this final docs refresh):**
- `b723b1bbfee668ce6a63130b8ab58b9d1fea6ec5` — `feat(arena): add shared live arena events, spectator projection, and question-family foundations`
- `6a8be55f2849d64fc2337fc9922d190f1e8ac6bb` — `feat(games): add deterministic Penalty Clash (PaDi Shooter 89 bridge), 2D games, and game-show engines`
- `d5c0c369a6cc39c0b5ce248765c6fa6457e97c21` — `feat(expansion): add LeagueCircuit bracket spike, reconciled prize-funding contracts, and bounded AI guardrails`
- `63475e79fd6a19dc5ed796cc3b25744655f98e4d` — `docs(handover): add TRC architecture audit, reuse register, roadmap, ledger, and Grok handover`
- `d7f8ec2b1d1bbba04ba72e36a6134a457d297502` — `docs(handover): record live 20261264-20261269 apply and confirmed repo reuse permissions`
- `f2e8e2be04cab27ffda885122362515fe5d006d0` — `fix(integrity): resolve verified P0/P1 financial, security, realtime, and UI defects`
- `595ab2a895be6472ff3608e58a208413339a1307` — `feat(expansion): add draft expansion SQL schema, match orchestrator, Quiz Arena, Penalty Clash stage, and bounded AI gateway`
- `c6c7cb73da5dabf0cc847879364a337079da6f2a` — `fix(db): escape percent literals in 20261270 RAISE and isolate p0 test fixtures`

---

## 1. Read These Handover Files in Order
1. **`TRC_GROK_CURSOR_START_HERE.md`** *(this file — Day-1 orientation & immediate next steps)*
2. **`TRC_GEMINI_HANDOVER.md`** — Exact verified command/test/DB results, live-vs-local status, modified/created files, and Windows/Docker caveats.
3. **`TRC_ARCHITECTURE_AUDIT.md`** — Verified current architecture, live DB corrections, 12-rule business verification matrix, defect status (`D1`–`D12` resolved vs remaining), target integrated architecture, and UI/low-data plan.
4. **`TRC_REUSE_AND_PERMISSION_REGISTER.md`** — Evaluation of all 12 GitHub candidates with exact SHAs & licenses, proven integration spikes, separate third-party obligations, and **user-confirmed owner approvals across all 12 candidates** (`d7f8ec2`).
5. **`TRC_FEATURE_CAPABILITY_REGISTER.md`** — Complete status matrix of existing + planned capabilities.
6. **`TRC_IMPLEMENTATION_ROADMAP.md`** — Remaining Phase 0 tail items + Phases 1–8 implementation plan.
7. **`TRC_TASK_LEDGER.md`** — Central checklist of done vs. queued tasks.

---

## 2. CRITICAL: What Is Live vs. What Is Local-Branch-Only

| Artifact / State | Live Supabase (`jjpuqygbteoqeutgvuab`) | Branch `trc-gemini-handover-2026-12-10` | Status & Owner Action Needed |
|---|---|---|---|
| **Already-merged `main` migrations `20261264`–`20261269`** | **APPLIED & VERIFIED READ-ONLY** (`list_migrations` + `execute_sql`) | Present on `main` & branch | Done! Also **rotate the Supabase DB password** immediately (connection strings were pasted in chat earlier). |
| **Live `trc_coin_finance_settings` (verified read-only)** | `payment_mode = 'automatic'`, `paystack_enabled = true`, `korapay_enabled = true` | Unchanged on live | Verified live behavior (corrects static migration assumption that `payment_mode` was `'paused'`). |
| **Live `supabase_realtime` publication (verified read-only)** | Already has `birthday_wishes`, `coin_cashout_requests`, `dm_messages`, `live_chat_messages`; lacks `trc_notifications` | `20261270` idempotently ensures all 5 tables in SQL | `20261270` brings repo replay & `trc_notifications` into parity. |
| **New P0/P1 migration `supabase/migrations/20261270_trc_p0_p1_integrity_and_security_fixes.sql`** | **NOT APPLIED** *(Do not apply until reviewed & merged)* | **Committed & verified locally** (`99/99` replay, `13/13` `p0-integrity-fixes.test.mjs`) | First migration to review, merge to `main`, and apply cleanly to Supabase. |
| **P0/P1 Next.js / TypeScript / CSS fixes (`f2e8e2b`)** | Not deployed (`main` untouched @ `8e9531e`) | **Committed & verified locally** (`tsc --noEmit`, `49/49` Vitest `265/265`, `next build` `89/89` routes) | Included on `trc-gemini-handover-2026-12-10` for PR review. |
| **Isolated Expansion Foundations (`src/lib/{arena,games,tournaments,monetization,ai}/`, `src/components/games/PenaltyClashStage.tsx`)** | Not deployed | **Committed & verified locally** (zero-dep unit-tested TypeScript + UI stage component) | Wire into routes & promoted SQL tables during Phases 1–7. |
| **Draft Expansion Schema `docs/expansion/001_trc_expansion_schema_draft.sql`** | **NOT APPLIED** *(Intentionally outside `supabase/migrations/`)* | **Committed & validated locally** (`validate-expansion-draft.mjs`: `23/23` tables, `0` RLS violations) | Review, split/promote into numbered migrations during Phases 1–7. |

---

## 3. What Gemini Accomplished (Do NOT Repeat This Work)
1. **Verified Baseline & Live `20261264`–`20261269` Catch-Up:**
   - Audited all **63 App Router pages**, **26 API route handlers**, **113 `public` base tables** (`live_schema_baseline.sql` + 98 `main` migrations), and `node_modules/next/dist/docs/`.
   - Applied already-merged `main` migrations `20261264`–`20261269` on live Supabase (`jjpuqygbteoqeutgvuab`, zero credentials written to disk) and verified them read-only via `supabase_mcp`.
2. **Evaluated All 12 Candidate GitHub Repositories & Closed Permission Question:**
   - Inspected exact SHAs, code, and third-party licenses across all 12 candidates (4 cloned in external scratch dir, never inside repo).
   - User confirmed owner approval across **all 12 candidates** on 2026-12-10 (`TRC_REUSE_AND_PERMISSION_REGISTER.md §1`), while preserving IP/trademark/EE exclusions (strip football clubs from `padishooter89`, no Nintendo icons from `smash-tournaments`, no `CC BY-SA 4.0` verbatim `opentdb.json`, no EE code from `novu`/`litellm`).
3. **Fixed & Verified Major P0/P1 SQL, Backend, Realtime & UI Defects (`f2e8e2b` + `c6c7cb7`):**
   - `20261270_trc_p0_p1_integrity_and_security_fixes.sql` + `scripts/db/p0-integrity-fixes.test.mjs` (`13/13` PASS):
     - **D1**: `user_sells` debits/refunds `user:<uid>:trc_coin:withdrawable_prize` (`trc_p2p_create_order`, `expire`, `admin_resolve`).
     - **D2**: `trc_coin_reconcile_supply()` sums all classification buckets (`user_promotional_wallets`, `user_withdrawable_prize_wallets`, `promotional_allocation`, `company_sponsor_wallets`, `other_non_contra`).
     - **D3**: Removed premature fee freeze from `trc_raffle_publish_seed_commit`, kept `trc_raffle_sponsor_contribute` provisional prior to ticket #1, locked `trc_raffle_set_fee_bps` to owner-only + `{500, 1000, 1500, 2000}`, copied `audience_scope` in `trc_raffle_generate_weekly_instances`, and added owner fee selector UI in `FinanceControlTowerClient.tsx`.
     - **D4**: Fixed `trc_raffle_cancel_refund_draw` (promo->promo, ord->ord, skip 0-fee legs, unique per-order refs, refund company + personal sponsors, expanded `trc_company_treasury_events` check constraint).
     - **D5**: Fixed `/admin/finance` query (`selection_algorithm_version` instead of non-existent `label`/`algorithm_version`).
     - **D6**: Tightened `trc_trader_profiles_select` to self + finance reviewers and added non-PII `trc_list_approved_trader_cards(uuid[])` wired into `marketplace/{buy,sell}` via `src/lib/finance/marketplace-offers.ts`.
     - **D7**: Added owner-only `trc_coin_fund_promotional_allocation(numeric, text, text)`.
     - **D8**: Hardened `src/lib/finance/providers/korapay.ts` + `/api/webhooks/korapay` (case-insensitive HMAC digest compare, parameterized `.or()` filter replacement, `trc_coin_payment_events` audit) + live `wholesale_sell_rate_ngn` read (`getWholesaleSellRateNgn` in `wholesale.ts` + `wholesale/checkout/route.ts`).
     - **D12 & Security/Points**: Blocked `trader_kyc` on public `/api/upload`, allowed `chief_moderator`/`moderator` reviewers on `/api/finance/kyc/document-url`, added `trc.trusted_rpc='1'` to `enter_clan_giveaway`, `complete_clan_mission`, `private.reward_birthday_wish`, `private.sync_box_votes_count`, locked `submit_quiz_answer` to `status='live'` + active `sort_order`, expanded `quiz_scores_write_staff` for `private.is_affiliate_staff`, published all 5 Realtime tables, fixed `search_path=''` on `private.trc_raffle_fee_on_gross` & `public.trc_lagos_today`, fixed 3 lazy `.then()` RPCs, fixed `globals.css` Tailwind v4 cascade (`@layer components`) + `prefers-reduced-motion`, added global `/sw.js` registration (`AppShell.tsx`), multi-device Web Push delivery (`worker-http.ts` / `run-worker.ts`), and `visibilitychange` + reduced-motion gating (`DynamicAdStage.tsx`).
4. **Built & Tested Isolated Expansion Foundations (`b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`):**
   - **Draft Expansion Schema**: `docs/expansion/001_trc_expansion_schema_draft.sql` (23 RLS-protected tables, `platform:trc_coin:ad_prize_reserve`, `naija_quiz` seed, unreconciled `prize_funded` check constraint, safe `trc_get_arena_match_public_summary` RPC) validated by `scripts/db/validate-expansion-draft.mjs`.
   - **Arena & Quiz**: `src/lib/arena/{events,projection,question-bank,match-orchestrator}.ts` + `src/lib/games/quiz-arena.ts` (`ArenaMatchCoordinator`, `buildFairReplayBundle`, `QuizArenaState`).
   - **Games & Penalty Clash UI**: `src/lib/games/{rng,penalty-clash,penalty-clash-stage,dice-race,drop-zone,roll-and-drop,game-show}.ts` + `src/components/games/PenaltyClashStage.tsx` (`Full Broadcast` 800x600 SVG + `Low-Data` 3x3 grid).
   - **Tournaments, Monetization, Bounded AI**: `src/lib/tournaments/brackets.ts`, `src/lib/monetization/prize-funding.ts`, `src/lib/ai/{guardrails,provider}.ts` (`AiGatewayService`, `HttpAiProviderAdapter`).

---

## 4. Non-Negotiable TRC Rules to Preserve
1. **7 daily draws** (`100`, `500`, `700`, `1,000`, `3,000`, `5,000`, `10,000` TRC across Mon–Sun, `20:00 Africa/Lagos`, sales close `T-1h`, max 10 tickets, 18+ consent).
2. **Wholesale TRC Coin at ₦0.80** (`wholesale_sell_rate_ngn`) sold ONLY to `approved` traders; Paystack (kobo) + Korapay (whole NGN multiples of 5) + manual fallback must remain intact.
3. **Members trade TRC Coin via authorised traders (P2P Escrow)** — do NOT invent direct user-to-platform coin buyback/withdrawal.
4. **Daily manual claim = 5 TRC** (non-automatic), credited to `user:<uid>:trc_coin:promotional` (non-withdrawable).
5. **Raffle winnings** credited strictly to `user:<uid>:trc_coin:withdrawable_prize`.
6. **Default platform raffle deduction = 10% (`1000 bps`)**, configurable `{500, 1000, 1500, 2000}` by owner prior to first ticket and frozen on first ticket.
7. **Owner (`mumcy_imisi`) vs delegated treasury (`trc_coin_treasury_permissions`) vs `isClanAdmin()`** boundary.
8. **Username + Password only auth** (`@members.theremnantclan.local`), column-level `PUBLIC_PROFILE_FIELDS` anon privacy, and `mumcy_imisi <-> privileged roles` DM restriction (`20261246`).
9. **Next.js 16.4.6 conventions (`AGENTS.md`)**: Keep `src/proxy.ts` (`proxy` export, not `middleware.ts`) and async `params`/`searchParams`/`cookies()`.

---

## 5. Best Immediate Next Tasks for Grok

1. **Owner PR Review & Live Promotion (Before New Feature Work):**
   - Have the owner rotate the live Supabase DB password right away, inspect `trc-gemini-handover-2026-12-10` diff vs `main`, merge after review, and apply `supabase/migrations/20261270_trc_p0_p1_integrity_and_security_fixes.sql`.
   - Confirm whether live web hosting (`theremnantclan.com` / Vercel) is restored and whether any existing live open `user_sells` P2P orders exist prior to `20261270` apply.
   - Check `trc_coin_finance_settings`: live currently shows `payment_mode = 'automatic'` (`paystack_enabled = true`, `korapay_enabled = true`) — confirm with owner whether live wholesale should remain `automatic` or switch to `paused` until Phase 0 tail checks conclude.
2. **Finish Remaining Phase 0 Tail Items (`TRC_IMPLEMENTATION_ROADMAP.md` Phase 0):**
   - **D10**: Nonce-based idempotency keys on `MarketplaceTradeClient`, `RaffleDrawClient`, and treasury transfers (prevent permanent `idempotency key` lockouts on repeat actions with identical args).
   - **D11**: Frontend UI for manual wholesale order + evidence + admin approve, trader buyback confirm + cancel RPC, treasury permission grant/revoke, and raffle sponsorship contribute UI.
   - **Remaining Core/UI fixes**: `draw_giveaway_winners` `trc.trusted_rpc='1'` check, `CLOUDINARY_URL` fallback in `/api/upload/verify-battle-video`, Paystack retry `.upsert()` edge case, DM Tier 2/3 UI drift (`messages/page.tsx`, `DirectMessagesClient.tsx`, `profile/[username]/page.tsx`), `/directory` `state_of_origin` + affiliate filter, `/gifters` `tiktok_synced_at` scrape storm, `/clinic` Blast Push hook, `/recap` & `ModeratorDesk` persistence, `EmptyState` dedup, missing `CommandPaletteModal` routes, and running `scripts/communications/communications-integrity-db.mjs` natively on Linux CI (`--network host`).
3. **Execute Phases 1 -> 7 Using Already-Tested Foundations:**
   - Split and promote `docs/expansion/001_trc_expansion_schema_draft.sql` into reviewed migrations in `supabase/migrations/`, then wire `src/lib/{arena,games,tournaments,monetization,ai}/` and `src/components/games/PenaltyClashStage.tsx` into Next.js Route Handlers and Live Arena UI screens.

---

## 6. Copy-Paste Verification Commands Upon Opening Cursor

```powershell
# 1. Confirm branch and clean status
git status
git branch --show-current
git log -n 10 --oneline

# 2. Typecheck + unit tests (49 files, 265 tests)
npm run lint
npx vitest run --testTimeout=15000

# 3. Run only the new expansion foundation + stage tests
npx vitest run src/lib/arena src/lib/games src/lib/tournaments src/lib/monetization src/lib/ai

# 4. Production build check (uses safe CI placeholder public env)
$env:NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="ci-placeholder"; $env:NEXT_PUBLIC_APP_URL="http://localhost:3000"; npm run build
```
