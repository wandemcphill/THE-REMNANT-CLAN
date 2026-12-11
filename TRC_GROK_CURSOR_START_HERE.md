# TRC — Grok / Cursor Engineering Start Here

> **2026-12-11 correction.** `main` is `bbdc21872f2a608cf8a193285f087ede88c7084f`. The branch and commit named below are historical. Do not treat this file as the current build state. Read `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md` and `docs/AUTONOMOUS_SESSION_HANDOVER.md`.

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
- `bbf0395` — `chore(phase0): close wholesale recovery route, worker batching, raffle sponsor UI, clinic blast, directory counts & inbox badge`
- `3c7f406` — `feat(arena): add SupabaseArenaStore, 13-category Naija Quiz seed/normalizer & LiveArenaSpectatorShell`
- `90eaa00` — `docs(handover): update final Grok handover after 9/9 DB harnesses, 54/54 Vitest, 90/90 Next build & Arena expansion layers`
- `d0d481f` — `perf(phase0): dedupe SSR getServerAuthUser, cache Realtime profiles, block legacy listing resume & expand CI DB replay`
- `bb5e423` — `feat(arena): add matchmaking/leaderboards, ad IVT telemetry, Arena HTTP API routes & /admin/arena-preview rehearsal studio`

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
| **Already-merged `main` migrations `20261264`–`20261269`** | **APPLIED & VERIFIED** | Present on `main` & `origin/trc-gemini-handover-2026-12-10` | Done! **Rotate the Supabase DB password immediately** (connection strings were pasted in chat). |
| **Live `trc_coin_finance_settings` (verified post-migration)** | `payment_mode = 'automatic'`, `paystack_enabled = true`, `korapay_enabled = true`, `wholesale_sell_rate_ngn = 0.80` | Unchanged on live | Preserved intact across `20261270`–`20261271`. |
| **Live `supabase_realtime` & `trc_live_chat_mutes`** | All 17 tables incl. `trc_notifications` in `supabase_realtime`; `trc_live_chat_mutes` live with RLS `true` | Matches `20261270` & `20261271` | Live & in parity with repo migrations. |
| **Phase 0 migrations `20261270` & `20261271`** | **APPLIED & VERIFIED LIVE** (`schema_migrations` recorded; `circulating_plus_treasury = 100020 = -opening_contra`) | **Committed & pushed to `origin/trc-gemini-handover-2026-12-10`** | Live DB already has `20261270`–`20261271`; merge PR to deploy matching frontend/API code! |
| **P0/P1 & D10/D11 App/TypeScript/CSS/SW/Perf Fixes (`f2e8e2b`, `7a456bf`, `2a226af`, `bbf0395`, `d0d481f`)** | Not deployed (`main` untouched @ `8e9531e`) | **Committed & verified locally** (`tsc --noEmit`, `57/57` Vitest `284/284`, `next build` `95` routes / `92` pages) | Included on `trc-gemini-handover-2026-12-10` for PR review. |
| **Isolated Expansion Foundations, HTTP Routes & Admin Rehearsal Studio (`src/lib/**`, `/api/arena/matches/*`, `/admin/arena-preview`)** | Not deployed | **Committed & verified locally** (`ArenaServerService`, `SupabaseArenaStore`, `NAIJA_QUIZ_SEED_PACK`, `matchmaking-leaderboards.ts`, `ad-telemetry.ts`, `http-handlers.ts`, 4 `/api/arena/matches/*` endpoints, `LiveArenaSpectatorShell`, `/admin/arena-preview` 6-game bench) | Promote draft SQL & flip `TRC_ARENA_DB_ENABLED=1` in Phases 1–7. |
| **Draft Expansion Schema `docs/expansion/001_trc_expansion_schema_draft.sql`** | **NOT APPLIED** *(Intentionally outside `supabase/migrations/`)* | **Committed & validated locally** (`validate-expansion-draft.mjs`: `23/23` tables, `0` RLS violations) | Split/promote into numbered migrations during Phases 1–7. |

---

## 3. What Was Completed on This Branch (Do NOT Repeat)
1. **Verified Baseline & Live `20261264`–`20261269` Catch-Up**: Applied already-merged `main` migrations `20261264`–`20261269` to live Supabase (`jjpuqygbteoqeutgvuab`), verified read-only via `supabase_mcp`, and confirmed owner reuse approvals for all 12 inspected GitHub candidates.
2. **Resolved Phase 0 SQL Bugs (`20261270` + `20261271`)**:
   - **D1–D4, D6, D7** (`20261270`): P2P `user_sells` -> `withdrawable_prize`, `trc_coin_reconcile_supply()` all buckets, raffle fee configurable `{500,1000,1500,2000}` owner-only & frozen only on ticket #1, weekly generator `audience_scope` copy, `trc_raffle_cancel_refund_draw` 4-bug fix, `trc_trader_profiles_select` PII lock + `trc_list_approved_trader_cards`, and `trc_coin_fund_promotional_allocation`.
   - **Security, Points, Buyback & Chat Mutes (`20261270` + `20261271`)**: `trc.trusted_rpc='1'` on `enter_clan_giveaway`, `draw_giveaway_winners` (+ `service_role` support), `complete_clan_mission`, `private.reward_birthday_wish`, and `private.sync_box_votes_count`; `submit_quiz_answer` active-question guard + affiliate staff quiz RLS; all 5 `supabase_realtime` tables; delegate `max_transaction_amount`/`approval_threshold` checks on `trc_coin_confirm_buyback_payment` + `trc_coin_cancel_buyback_order` RPC; `public.trc_live_chat_mutes` table + RLS blocking muted users in `live_chat_insert`.
3. **Closed Phase 0 Application, Payment (`D8`/`D10`/`D11`/`D12`), DM & Low-Data Defects (`f2e8e2b`, `7a456bf`, `2a226af`, `bbf0395`)**:
   - **D5, D6, D8, D10, D11, D12 & Ops**: `/admin/finance` columns + fee selector + **`RaffleSponsorContributeCard` (`trc_raffle_sponsor_contribute`)**; non-PII `marketplace/{buy,sell}` cards; Korapay case-insensitive HMAC + parameterized lookups + audit events + live `getWholesaleSellRateNgn()`; Paystack `.upsert()` duplicate-event guard; client nonce idempotency keys on `MarketplaceClient` & `TreasuryAdminClient`; **`POST /api/finance/wholesale/recover`** cron/owner endpoint (`recoverStaleWholesaleOrders`); full `D11` operational UIs in `TraderBuybackClient`, `TraderWholesaleClient`, and `TreasuryAdminClient`; KYC reviewer roles + `/api/upload` `trader_kyc` block + `verify-battle-video` `CLOUDINARY_URL` fallback.
   - **DM Alignment, Performance, Comms & UI**: `20261246` DM alignment; **`getServerAuthUser()` RSC request-memoized auth (`src/lib/supabase/server.ts`, `layout.tsx`, `page.tsx`)**; **Realtime author/profile caches in `LiveDashboardClient` & `BirthdayCelebrationSection`**; **blocked reactivating retired `coin_listings` in `RoleToolsWorkbench`**; **expanded `.github/workflows/trc-pr-validation.yml` `fresh-database-replay` to run `p0-integrity-fixes`, `phase0-tail`, and `validate-expansion-draft`**; staff-only TikTok SSR sync (`gifters`, `profile`); admin-gated `dashboard` count queries; signed-in `state_of_origin` + `affiliate_member_counts()` privacy-preserving counts in `directory`; DB-persisted mute/unmute in `ModeratorDesk.tsx`; `CreatorClinicClient` Blast Push wired to `/api/automation/go-live-blast`; concurrent chunked `run-worker.ts` + `worker-http.ts` (`limit <= 100`); Realtime `NotificationInboxBadge` + `/notifications` footer link; `ThemeSwitcher` upward/leftward placement in sidebar; unified `PageChrome` `EmptyState`; honest session-preview note in `NightlyRecap.tsx`; global `/sw.js` + `/_next/static/` cache-first + `notificationclick` navigate; multi-device Web Push fan-out; `DynamicAdStage` visibility & reduced-motion gating.
4. **Built Complete Isolated Expansion Foundations, HTTP Endpoints & Staff Rehearsal Studio (`b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`, `06a1a37`, `1c7498a`, `3c7f406`, `bb5e423`)**:
   - Draft schema `docs/expansion/001_trc_expansion_schema_draft.sql` (23 RLS tables, `platform:trc_coin:ad_prize_reserve`, `naija_quiz` seed, unreconciled `prize_funded` constraint).
   - Engines + Server Orchestration + HTTP API: `src/lib/arena/{events,projection,question-bank,question-bank-naija-seed,match-orchestrator,server-service,supabase-store,spectator-shell-model,matchmaking-leaderboards,http-handlers}.ts`, **`src/app/api/arena/matches/route.ts` + `src/app/api/arena/matches/[matchId]/{actions,snapshot,replay}/route.ts`**, `src/lib/games/{rng,quiz-arena,penalty-clash,penalty-clash-stage,board-stage,dice-race,drop-zone,roll-and-drop,game-show}.ts`, `src/lib/tournaments/brackets.ts`, `src/lib/monetization/{prize-funding,ad-telemetry}.ts`, `src/lib/ai/{guardrails,provider}.ts`.
   - Dual-Mode Broadcast Shell, Rehearsal Studio & Visual Stages (`full_broadcast` + `low_data`): **`/admin/arena-preview` (`ArenaRehearsalBenchClient.tsx`)**, `LiveArenaSpectatorShell.tsx`, `PenaltyClashStage.tsx`, `DiceRaceStage.tsx`, `DropZoneStage.tsx`, `QuizGameShowStage.tsx`, and `TournamentBracketView.tsx`.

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

1. **Owner PR Merge & Password Rotation (First Priority):**
   - Have the owner **rotate the live Supabase DB password** right away.
   - Review and merge PR `trc-gemini-handover-2026-12-10` (`https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/new/trc-gemini-handover-2026-12-10`) into `main` so the deployed web app matches live migrations `20261270` + `20261271` (which are **already applied** on `jjpuqygbteoqeutgvuab`! Note: because `20261270` revoked direct PII access on `trc_trader_profiles`, merge the PR promptly so `/marketplace/{buy,sell}` uses the new `trc_list_approved_trader_cards` RPC).
   - Optionally inspect whether the owner wants `trc_coin_opening_inventory.quantity` (`100000`) aligned with live `opening_contra` (`-100020`, `circulating_plus_treasury = 100020`, zero-sum balanced).
   - Restore / verify live web hosting (`theremnantclan.com`).
2. **Schedule Ops Cron & Finish Optional Polish (`TRC_IMPLEMENTATION_ROADMAP.md` Phase 0):**
   - Wire cron schedule to call `POST /api/finance/wholesale/recover` (protected by `TRC_FINANCE_WORKER_SECRET`), optionally persist `/recap` likes/comments if promoted to a DB table, and replace raw `<img>` tags with `next/image`/lazy loading.
3. **Execute Phases 1 -> 7 Using Already-Tested Foundations & `/admin/arena-preview`:**
   - Open `/admin/arena-preview` locally as an admin to inspect all 6 games + 8-player bracket running inside `LiveArenaSpectatorShell` in both `Full Broadcast` and `Low-Data View`.
   - Promote `docs/expansion/001_trc_expansion_schema_draft.sql` section-by-section into reviewed migrations in `supabase/migrations/`, flip `TRC_ARENA_DB_ENABLED=1` so `/api/arena/matches/*` switches from `InMemoryArenaStore` to `SupabaseArenaStore`, connect Supabase Realtime Broadcast/Presence rooms, and launch public member-facing `/arena` routes.

---

## 6. Copy-Paste Verification Commands Upon Opening Cursor

```powershell
# 1. Confirm branch and clean status
git status
git branch --show-current
git log -n 15 --oneline

# 2. Typecheck + unit tests (57 files, 284 tests)
npm run lint
npx vitest run --testTimeout=15000

# 3. Production build check (uses safe CI placeholder public env)
$env:NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_ANON_KEY="ci-placeholder"; $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="ci-placeholder"; $env:NEXT_PUBLIC_APP_URL="http://localhost:3000"; npm run build

# 4. Run all 9 local Postgres 16 harnesses on 100/100 migrations (verified passing in task-1380):
#    replay-migrations.mjs (trc_replay), p0-integrity-fixes, phase0-tail, validate-expansion-draft,
#    raffle-concurrency, p2p-oversell, raffle-freeze-race,
#    _local-apply-media-tiktok + media-tiktok-integrity-db, _local-apply-campaign + campaign-integrity-db
```

---

## 7. Current-State Reconciliation Addendum (2026-12-10 — supersedes stale branch notes above)

GitHub was independently inspected after the Gemini handover.

1. **The Gemini work is already present on `main`.** Current `main` is `3faa6b886039e74b23c6148c77ba2b7b21a677e2`. The branch `trc-gemini-handover-2026-12-10` points to the same SHA. Comparing the two shows no outstanding Gemini commits to merge. The earlier statements that `main` was untouched and that a Gemini handover PR still needs merging are stale. Do not waste time attempting to merge the old `/pull/new` link. Start from the actual current `main` and verify its status.

2. **New independent hardening PR:** [PR #238 — Arena RNG and replay fairness](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/238). It is intentionally separate and not merged. It:
   - removes the public fallback RNG salt and fails competitive dice rolls closed with HTTP 503 until `TRC_ARENA_RNG_SALT` is configured;
   - prevents a spectator from disabling tournament replay spoiler protection through the `tournamentActive=0` query parameter;
   - adds regression tests and documents the server-only variable in `.env.example`.
   Review this PR and its latest Actions run before deciding whether to merge. Do not assume the deployment secret is configured.

3. **Latest full validation at the code checkpoint:** GitHub Actions run [48615490880](https://github.com/wandemcphill/THE-REMNANT-CLAN/actions/runs/48615490880) passed all five jobs: unit tests, TypeScript, production build, fresh database replay, and the disposable PostgreSQL media, campaign and communications harnesses. The later documentation-only change and subsequent replay-fairness changes have their own newer validation runs; inspect the latest head run for the final status.

4. **Dependency audit warning:** `npm ci` reported 6 dependency vulnerabilities (1 low, 1 moderate, 2 high, 2 critical). Run `npm audit --json`, identify affected packages and whether they are production or development dependencies, then fix deliberately. Do not run `npm audit fix --force` blindly.

5. **Owner permissions:** The user has confirmed permission from six project owners. Do not infer that every one of the 12 evaluated candidate repositories is approved. Reconcile the exact six repositories and the scope of each permission against the user's actual confirmation. Third-party dependencies, assets, data, fonts, music and trademarks remain separate unless explicitly included in the permission.

6. **Security and deployment:** The Arena remains rehearsal-only while its expansion schema and persistent storage are not promoted. Do not enable `TRC_ARENA_DB_ENABLED=1` until the reviewed migrations are deployed and the persistent store is verified. Do not apply draft expansion SQL to production as a single unreviewed operation. The live Supabase password rotation remains an owner action.

This addendum is the current source of truth where older statements elsewhere in this document conflict with it.


---

## 8. Persistent Arena + Realtime Handover Addendum (2026-12-10)

This addendum supersedes older instructions in this file that describe Arena persistence and Realtime as untouched work.

1. **Current proposed implementation: [PR #239](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/239).** It targets `main`, is open and unmerged, and includes the Arena security changes from PR #238 plus the persistent/realtime work. PR #239 is the complete proposed code path; do not merge both PRs independently. Review PR #239 as the superset.

2. **Persistent transaction model implemented in code:**
   - `SupabaseArenaStore.commitMatch()` calls `trc_arena_commit_match`.
   - Match state, processed action IDs and the corresponding event batch are committed atomically.
   - Optimistic `current_seq` comparison rejects stale concurrent writes.
   - Match-row and event-stream reads are checked for sequence consistency; mixed-version snapshots fail with a conflict instead of being used.
   - Penalty Clash choice locks now create sequenced events, so simultaneous choices cannot silently overwrite one another.
   - Initial match events are persisted with the initial match record.
   - Production never silently falls back to process-local memory. Local rehearsal requires `TRC_ARENA_REHEARSAL_MODE=1` and is forbidden when `NODE_ENV=production`.

3. **Realtime model implemented in code:**
   - `src/lib/arena/use-arena-realtime.ts` subscribes to the public `arena:<matchId>:public` Broadcast channel.
   - The database sends only an opaque `arena_state_changed` invalidation containing the match ID; it never broadcasts engine state, answers, selected zones or scores.
   - The client must refetch the role-filtered snapshot. A 15-second reconciliation poll covers missed broadcasts, Realtime outages and delayed spectator release.
   - `LiveArenaSpectatorShell` accepts `matchId` and `onRequestResync`; the future member-facing Arena page must supply both.

4. **Fairness hardening discovered during integration:**
   - A delayed event stream previously could coexist with a snapshot projected from the latest engine state. Spectators/commentators now receive a neutral held snapshot while any public event remains inside its release window.
   - The spectator game renderer, bracket and sponsor slot are withheld until public release.
   - Penalty Clash choice-lock events do not include the selected zone.
   - Do not remove this protection or return raw `authoritative_state` to a spectator client.

5. **SQL draft and verification:**
   - `docs/expansion/002_arena_atomic_realtime_draft.sql` contains the atomic RPC and opaque Broadcast signal. It is deliberately a draft, not a production migration.
   - `scripts/db/arena-atomic-realtime.test.mjs` tests create/update atomicity, stale-write rejection, opaque Broadcast payloads and non-fatal Realtime delivery failure against a disposable PostgreSQL database.
   - Latest code validation: [GitHub Actions run 48619959587](https://github.com/wandemcphill/THE-REMNANT-CLAN/actions/runs/48619959587) passed all five jobs: unit tests, TypeScript, production build, fresh migration replay (including the Arena atomic/Realtime harness), campaign integrity, communications integrity and media integrity.

6. **Production database access is still blocked.** The existing TRC repository harness identifies project ref `jjpuqygbteoqeutgvuab`. The current Supabase connector does not have permission to inspect that project; the other connected projects are unrelated. No production DB changes were attempted. Do not point migrations at either unrelated project. The owner must connect/grant access to the correct TRC Supabase project before staging or production schema work.

7. **Do not enable production persistence yet.** Keep `TRC_ARENA_DB_ENABLED=0` until the full `001_trc_expansion_schema_draft.sql` and `002_arena_atomic_realtime_draft.sql` have been reviewed, promoted into versioned migrations, applied to the correct TRC staging database, and verified there. Keep `TRC_ARENA_REHEARSAL_MODE=0` in production. Configure `TRC_ARENA_RNG_SALT` as a deployment secret before enabling competitive dice rolls. Never paste secrets into chat or source control.

8. **Member-facing product work remains.** The repo currently has `/admin/arena-preview` and Arena APIs, but no public member-facing `/arena` experience wired to the new persistent service. The shared spectator shell's Realtime hook is an integration point, not proof that public live matches are already running. After the correct DB is connected and migrations are promoted, build the actual member Arena journey, pass match IDs and snapshot-resync callbacks into the shell, then verify multiple server instances, player reconnects, spectator delay, hidden answers/choices, and tournament replay release.

9. **Next engineering tasks:** review/promote schema 001 and RPC 002; configure deployment secrets; implement the member-facing Arena routes and match lifecycle; add authorized Presence for audience/contestant counts; run end-to-end multi-client game tests; complete the pending dependency audit. Do not change raffle, wallet, coin, Paystack/Korapay or existing account logic as part of this Arena work.

