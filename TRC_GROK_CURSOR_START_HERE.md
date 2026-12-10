# TRC — Grok / Cursor Engineering Start Here

**Branch to Inspect:** `trc-gemini-handover-2026-12-10`  
**Base Commit (`main` — untouched):** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`  
**Code Commits on `trc-gemini-handover-2026-12-10` (preceding this final docs commit):**
- `b723b1bbfee668ce6a63130b8ab58b9d1fea6ec5` — `feat(arena): add shared live arena events, spectator projection, and question-family foundations`
- `6a8be55f2849d64fc2337fc9922d190f1e8ac6bb` — `feat(games): add deterministic Penalty Clash (PaDi Shooter 89 bridge), 2D games, and game-show engines`
- `d5c0c369a6cc39c0b5ce248765c6fa6457e97c21` — `feat(expansion): add LeagueCircuit bracket spike, reconciled prize-funding contracts, and bounded AI guardrails`
- `63475e79fd6a19dc5ed796cc3b25744655f98e4d` — `docs(handover): add TRC architecture audit, reuse register, roadmap, ledger, and Grok handover`
- `d7f8ec2b1d1bbba04ba72e36a6134a457d297502` — `docs(handover): record live 20261264-20261269 apply and confirmed repo reuse permissions`
- `f2e8e2be04cab27ffda885122362515fe5d006d0` — `fix(integrity): resolve verified P0/P1 financial, security, realtime, and UI defects`
- `595ab2a895be6472ff3608e58a208413339a1307` — `feat(expansion): add draft expansion SQL schema, match orchestrator, Quiz Arena, Penalty Clash stage, and bounded AI gateway`
- `c6c7cb73da5dabf0cc847879364a337079da6f2a` — `fix(db): escape percent literals in 20261270 RAISE and isolate p0 test fixtures`
- `696c71a14b4bc4add74714e4f401774b0ec386ac` — `docs(handover): refresh Grok/Cursor handover after live apply, P0 fixes, and expansion foundations`
- `603bb5b356defc859da82a08b13b50ee2848fdf5` — `fix(db): harden giveaway winner trust GUC, buyback limits/cancel, and live chat mutes (20261271)`
- `7a456bfcc77255cc32f587465a1988d4306b8cb8` — `fix(phase0): harden idempotency nonces, Paystack/Cloudinary, DM parity, perf, and SW caching`
- `06a1a37242fb647e834340d9f33676c2378037b6` — `feat(expansion): add dual-mode Dice Race, Drop Zone, Game Show, and Tournament Bracket stages`
- `2a226afbc2fd54e94c8647787adef043ab7e6a20` — `feat(finance): add D11 UIs for promo top-up, treasury delegation, buyback cancel/review, and manual wholesale`
- `1c7498a7e786a6192da17fedb4616061cda75cd6` — `feat(arena): add server-side ArenaServerService with prize-funding gate and low-data snapshot sync`

---

## 1. Read These Handover Files in Order
1. **`TRC_GROK_CURSOR_START_HERE.md`** *(this file — Day-1 orientation & immediate next steps)*
2. **`TRC_GEMINI_HANDOVER.md`** — Exact verified command/test/DB results, live-vs-local status, modified/created files, and Windows/Docker caveats.
3. **`TRC_ARCHITECTURE_AUDIT.md`** — Verified current architecture, live DB corrections, 12-rule business verification matrix, defect status (`D1`–`D12` resolved vs remaining), target integrated architecture, and UI/low-data plan.
4. **`TRC_REUSE_AND_PERMISSION_REGISTER.md`** — Evaluation of all 12 GitHub candidates with exact SHAs & licenses, proven integration spikes, separate third-party obligations, and **user-confirmed owner approvals across all 12 candidates** (`d7f8ec2`).
5. **`TRC_FEATURE_CAPABILITY_REGISTER.md`** — Complete status matrix of existing + planned capabilities.
6. **`TRC_IMPLEMENTATION_ROADMAP.md`** — Remaining Phase 0 cleanup tail + Phases 1–8 implementation plan.
7. **`TRC_TASK_LEDGER.md`** — Central checklist of done vs. queued tasks.

---

## 2. CRITICAL: What Is Live vs. What Is Local-Branch-Only

| Artifact / State | Live Supabase (`jjpuqygbteoqeutgvuab`) | Branch `trc-gemini-handover-2026-12-10` | Status & Owner Action Needed |
|---|---|---|---|
| **Already-merged `main` migrations `20261264`–`20261269`** | **APPLIED & VERIFIED READ-ONLY** (`list_migrations` + `execute_sql`) | Present on `main` & branch | Done! **Rotate the Supabase DB password immediately** (connection strings were pasted in chat earlier). |
| **Live `trc_coin_finance_settings` (verified read-only)** | `payment_mode = 'automatic'`, `paystack_enabled = true`, `korapay_enabled = true` | Unchanged on live | Verified live state (confirms whether live wholesale should remain `automatic` or pause). |
| **Live `supabase_realtime` publication (verified read-only)** | Already has `birthday_wishes`, `coin_cashout_requests`, `dm_messages`, `live_chat_messages`; lacks `trc_notifications` | `20261270` idempotently ensures all 5 tables in SQL | `20261270` brings repo replay & `trc_notifications` into parity. |
| **New Phase 0 migrations `20261270` & `20261271`** | **NOT APPLIED** *(Do not apply until reviewed & merged)* | **Committed & verified locally** (`100/100` replay, `13/13` P0 + `3/3` Phase 0 tail PASS in Postgres 16) | First two migrations to review, merge to `main`, and apply to Supabase. |
| **P0/P1 & D10/D11 App/TypeScript/CSS/SW Fixes (`f2e8e2b`, `7a456bf`, `2a226af`)** | Not deployed (`main` untouched @ `8e9531e`) | **Committed & verified locally** (`tsc --noEmit`, `51/51` Vitest `271/271`, `next build` `89/89` routes) | Included on `trc-gemini-handover-2026-12-10` for PR review. |
| **Isolated Expansion Foundations (`src/lib/{arena,games,tournaments,monetization,ai}/` + 5 dual-mode stage UIs)** | Not deployed | **Committed & verified locally** (`ArenaServerService`, Quiz Arena, Penalty Clash, Dice Race, Drop Zone, Roll & Drop, Game Show, Tournament Bracket UIs) | Wire into Supabase tables & routes during Phases 1–7. |
| **Draft Expansion Schema `docs/expansion/001_trc_expansion_schema_draft.sql`** | **NOT APPLIED** *(Intentionally outside `supabase/migrations/`)* | **Committed & validated locally** (`validate-expansion-draft.mjs`: `23/23` tables, `0` RLS violations) | Split/promote into numbered migrations during Phases 1–7. |

---

## 3. What Was Completed on This Branch (Do NOT Repeat)
1. **Verified Baseline & Live `20261264`–`20261269` Catch-Up**: Applied already-merged `main` migrations `20261264`–`20261269` to live Supabase (`jjpuqygbteoqeutgvuab`), verified read-only via `supabase_mcp`, and confirmed owner reuse approvals for all 12 inspected GitHub candidates.
2. **Resolved Phase 0 SQL Bugs (`20261270` + `20261271`)**:
   - **D1–D4, D6, D7** (`20261270`): P2P `user_sells` -> `withdrawable_prize`, `trc_coin_reconcile_supply()` all buckets, raffle fee configurable `{500,1000,1500,2000}` owner-only & frozen only on ticket #1, weekly generator `audience_scope` copy, `trc_raffle_cancel_refund_draw` 4-bug fix, `trc_trader_profiles_select` PII lock + `trc_list_approved_trader_cards`, and `trc_coin_fund_promotional_allocation`.
   - **Security, Points, Buyback & Chat Mutes (`20261270` + `20261271`)**: `trc.trusted_rpc='1'` on `enter_clan_giveaway`, `draw_giveaway_winners` (+ `service_role` support), `complete_clan_mission`, `private.reward_birthday_wish`, and `private.sync_box_votes_count`; `submit_quiz_answer` active-question guard + affiliate staff quiz RLS; all 5 `supabase_realtime` tables; delegate `max_transaction_amount`/`approval_threshold` checks on `trc_coin_confirm_buyback_payment` + `trc_coin_cancel_buyback_order` RPC; `public.trc_live_chat_mutes` table + RLS blocking muted users in `live_chat_insert`.
3. **Closed Phase 0 Application, Payment (`D8`/`D10`/`D11`/`D12`), DM & Low-Data Defects (`f2e8e2b`, `7a456bf`, `2a226af`)**:
   - **D5, D6, D8, D10, D11, D12**: `/admin/finance` columns + fee selector; non-PII `marketplace/{buy,sell}` cards; Korapay case-insensitive HMAC + parameterized lookups + audit events + live `getWholesaleSellRateNgn()`; Paystack `.upsert()` duplicate-event guard; client nonce idempotency keys on `MarketplaceClient` & `TreasuryAdminClient`; full `D11` operational UIs in `TraderBuybackClient` (cancel order), `TraderWholesaleClient` (manual order creation + evidence submission), and `TreasuryAdminClient` (promo top-up, treasury grant/revoke permissions, buyback settle/cancel, manual wholesale approve); KYC reviewer roles + `/api/upload` `trader_kyc` block + `verify-battle-video` `CLOUDINARY_URL` fallback.
   - **DM Alignment, Performance & PWA**: `20261246` DM alignment (`messages/page.tsx`, `DirectMessagesClient.tsx`, `profile/[username]/page.tsx`); staff-only TikTok SSR sync (`gifters`, `profile`); admin-gated `dashboard` count queries; signed-in `state_of_origin` query in `directory`; DB-persisted mute/unmute in `ModeratorDesk.tsx`; fixed `/marketplace/buy` alert link; complete `CommandPaletteModal` route indexing; `globals.css` Tailwind v4 `@layer components` + `prefers-reduced-motion`; global `/sw.js` registration (`AppShell.tsx`) + `/_next/static/` cache-first + `notificationclick` navigate; multi-device Web Push fan-out (`worker-http.ts`, `run-worker.ts`); `DynamicAdStage` visibility & reduced-motion gating.
4. **Built Complete Isolated Expansion Foundations (`b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`, `06a1a37`, `1c7498a`)**:
   - Draft schema `docs/expansion/001_trc_expansion_schema_draft.sql` (23 RLS tables, `platform:trc_coin:ad_prize_reserve`, `naija_quiz` seed, unreconciled `prize_funded` constraint).
   - Engines + Server Orchestration: `src/lib/arena/{events,projection,question-bank,match-orchestrator,server-service}.ts`, `src/lib/games/{rng,quiz-arena,penalty-clash,penalty-clash-stage,board-stage,dice-race,drop-zone,roll-and-drop,game-show}.ts`, `src/lib/tournaments/brackets.ts`, `src/lib/monetization/prize-funding.ts`, `src/lib/ai/{guardrails,provider}.ts`.
   - Dual-Mode Visual Stage Components (`full_broadcast` + `low_data`): `PenaltyClashStage.tsx`, `DiceRaceStage.tsx`, `DropZoneStage.tsx`, `QuizGameShowStage.tsx`, and `TournamentBracketView.tsx`.

---

## 4. Non-Negotiable TRC Rules to Preserve
1. **7 daily draws** (`100`, `500`, `700`, `1,000`, `3,000`, `5,000`, `10,000` TRC across Mon–Sun, `20:00 Africa/Lagos`, sales close `T-1h`, max 10 tickets, 18+ consent).
2. **Wholesale TRC Coin at ₦0.80** (`wholesale_sell_rate_ngn`) sold ONLY to `approved` traders; Paystack + Korapay + manual fallback must remain intact.
3. **Members trade TRC Coin via authorised traders (P2P Escrow)** — do NOT invent direct user-to-platform coin buyback/withdrawal.
4. **Daily manual claim = 5 TRC** (non-automatic), credited to `user:<uid>:trc_coin:promotional` (non-withdrawable).
5. **Raffle winnings** credited strictly to `user:<uid>:trc_coin:withdrawable_prize`.
6. **Default platform raffle deduction = 10% (`1000 bps`)**, configurable `{500, 1000, 1500, 2000}` by owner prior to first ticket and frozen on first ticket.
7. **Owner (`mumcy_imisi`) vs delegated treasury (`trc_coin_treasury_permissions`) vs `isClanAdmin()`** boundary.
8. **Username + Password only auth** (`@members.theremnantclan.local`), column-level `PUBLIC_PROFILE_FIELDS` anon privacy (`20261249`), and `mumcy_imisi <-> privileged roles` DM restriction (`20261246`).
9. **Next.js 16.4.6 conventions (`AGENTS.md`)**: Keep `src/proxy.ts` (`proxy` export, not `middleware.ts`) and async `params`/`searchParams`/`cookies()`.

---

## 5. Best Immediate Next Tasks for Grok

1. **Owner PR Review & Live Promotion (First Priority):**
   - Have the owner **rotate the live Supabase DB password** right away, review `git diff main..trc-gemini-handover-2026-12-10`, merge via PR, and apply `20261270` + `20261271` to Supabase (first checking for any conflicting open `user_sells` P2P orders).
   - Restart Docker Desktop and re-run the full Postgres harness sweep (below) so the 6 earlier Postgres harnesses (`raffle-concurrency`, `p2p-oversell`, `raffle-freeze-race`, `validate-expansion-draft`, `media-tiktok`, `campaign`) + `communications-integrity-db.mjs` (on Linux/WSL2 `--network host`) are confirmed fresh alongside `20261271`.
   - Restore / verify live web hosting (`theremnantclan.com`) and confirm with the owner whether live `trc_coin_finance_settings.payment_mode` should stay `'automatic'` or switch to `'paused'`.
2. **Finish Minor Remaining Phase 0 Cleanup Items (`TRC_IMPLEMENTATION_ROADMAP.md` Phase 0):**
   - Add UI for raffle sponsorship contribution & raffle promo-vs-ordinary breakdown if desired (`RaffleClient` / `SponsorsAdminClient`), schedule `recoverStaleWholesaleOrders`, batch `trc_comm_messages` worker (`limit > 25`), add Realtime unread inbox bell subscription, wire `/clinic` Blast Push, persist `/recap` likes/comments, fix `EmptyState` duplicate in `PageChrome.tsx`, replace raw `<img>` tags with `next/image`/lazy loading, and reduce triple `getUser()` & N+1 chat `profiles` queries.
3. **Execute Phases 1 -> 7 Using Already-Tested Foundations:**
   - Promote `docs/expansion/001_trc_expansion_schema_draft.sql` section-by-section into reviewed migrations in `supabase/migrations/`.
   - Wire `ArenaServerService` (`src/lib/arena/server-service.ts`), `QuizArenaState`, the 5 dual-mode UI stages (`PenaltyClashStage`, `DiceRaceStage`, `DropZoneStage`, `QuizGameShowStage`, `TournamentBracketView`), and `AiGatewayService` into Next.js API Route Handlers and Live Arena pages.

---

## 6. Copy-Paste Verification Commands Upon Opening Cursor

```powershell
# 1. Confirm branch and clean status
git status
git branch --show-current
git log -n 15 --oneline

# 2. Typecheck + unit tests (51 files, 271 tests)
npm run lint
npx vitest run --testTimeout=15000

# 3. Production build check (uses safe CI placeholder public env)
$env:NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="ci-placeholder"; $env:NEXT_PUBLIC_APP_URL="http://localhost:3000"; npm run build

# 4. After restarting Docker Desktop, run all 9 local Postgres 16 harnesses on 100/100 migrations:
#    replay-migrations.mjs (trc_replay/trc_p0/trc_exp), raffle-concurrency, p2p-oversell,
#    raffle-freeze-race, p0-integrity-fixes, phase0-tail, validate-expansion-draft,
#    _local-apply-media-tiktok + media-tiktok-integrity-db, _local-apply-campaign + campaign-integrity-db
```
