# TRC Engineering Task Ledger

> **2026-12-11 correction.** This ledger describes `trc-gemini-handover-2026-12-10`. `main` has since moved through PRs #242–#255 to `bbdc218`. A DONE row here is not proof the journey works on current `main`. See `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`.

**Branch:** `trc-gemini-handover-2026-12-10`  
**Base Commit:** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1` (`main`)  
**Updated:** 2026-12-10

---

## 1. Completed Workstreams on `trc-gemini-handover-2026-12-10`

| ID | Workstream | Task | Status | Files / Commits | Last Verified Result | Notes / Follow-Up |
|---|---|---|---|---|---|---|
| **T-01** | Git & Baseline | Branch `trc-gemini-handover-2026-12-10` from untouched `main`, audit 63 routes / 26 APIs / 113 tables | **DONE** | Base `main` @ `8e9531e` | Latest code PASS (`tsc --noEmit` exit `0`; `57/57` Vitest `284/284`; `next build` `95` routes / `92` pages) | `main` preserved untouched |
| **T-02** | Live DB (`20261264`–`20261269`) | Apply already-merged `main` migrations `20261264`–`20261269` to live Supabase & verify read-only | **DONE** | Applied ephemerally (zero disk creds); verified via `supabase_mcp` | All 6 migrations present & verified; discovered live `payment_mode = 'automatic'` & live Realtime pub state | **User Action**: Rotate Supabase DB password immediately |
| **T-03** | DB Verification & CI Gate | Run all 9 Postgres 16 harnesses locally & wire `p0-integrity-fixes`, `phase0-tail`, and `validate-expansion-draft` into `.github/workflows/trc-pr-validation.yml` | **DONE** | `scripts/db/*.mjs`, `scripts/finance/*.mjs`, `.github/workflows/trc-pr-validation.yml` (`d0d481f`) | ALL **9/9** PASS (`100/100` replay, `13/13` P0, `3/3` tail, `23/23` draft RLS, `4/4` conc, `3/3` p2p, `5/5` freeze, media, campaign `"failed":[]`) | `communications-integrity-db.mjs` runs natively in `trc-pr-validation.yml` on Linux CI (`--network host`) |
| **T-04** | WS3 Reuse Audit | Inspect 12 GitHub candidates, verify SHAs/licenses, record confirmed owner permissions & IP carve-outs | **DONE (Resolved)** | `TRC_REUSE_AND_PERMISSION_REGISTER.md` (`d7f8ec2`) | User confirmed owner approval for all **12 candidates** on 2026-12-10; Spike 1 (`padishooter89`) & Spike 2 (`league-circuit`) proven | IP/trademark/EE exclusions documented |
| **T-05** | Phase 0 Core (`20261270` + `f2e8e2b`) | Fix `D1`–`D8`, `D12`, `trc.trusted_rpc='1'` on 4 routines, Quiz exploit, affiliate RLS, 5 Realtime tables, `search_path=''`, lazy `.then()` RPCs, `globals.css`, global `/sw.js`, multi-device Web Push, `DynamicAdStage` | **APPLIED LIVE (`20261270`) & PUSHED** | Commits `f2e8e2b`, `c6c7cb7` (`20261270`, 17 app/lib/CSS files) | **`20261270` APPLIED LIVE** on `jjpuqygbteoqeutgvuab`; `p0-integrity-fixes.test.mjs` `13/13` PASS | Merge PR to `main` so frontend uses `trc_list_approved_trader_cards` |
| **T-06** | Phase 0 Tail (`20261271`..`d0d481f`) | Harden `draw_giveaway_winners`, buyback delegate caps/cancel, `trc_live_chat_mutes`, `D10` nonces, `D11` UIs, `/api/finance/wholesale/recover`, worker `100`-msg concurrent batching, raffle sponsor UI, `/clinic` Blast Push, `/directory` member counts, `NotificationInboxBadge`, `ThemeSwitcher` flip, `EmptyState` delegation, `getServerAuthUser` RSC dedup, Realtime profile caches, block retired `coin_listings` resume | **APPLIED LIVE (`20261271`) & PUSHED** | Commits `603bb5b`, `7a456bf`, `2a226af`, `bbf0395`, `d0d481f` | **`20261271` APPLIED LIVE** on `jjpuqygbteoqeutgvuab`; `phase0-tail.test.mjs` `3/3` PASS; `57/57` Vitest PASS | Merge PR to `main` to deploy app changes |
| **T-07** | Expansion Foundations, API & Studio (`b723b1b`..`bb5e423`) | Build draft expansion SQL (`23` RLS tables), 6 game engines, `ArenaServerService`, `SupabaseArenaStore`, `NAIJA_QUIZ_SEED_PACK`/normalizer, `matchmaking-leaderboards.ts`, `ad-telemetry.ts`, `http-handlers.ts` + 4 `/api/arena/matches/*` Next.js 16 routes, `LiveArenaSpectatorShell`, 5 dual-mode stage UIs, `/admin/arena-preview` studio, `AiGatewayService` | **DONE LOCALLY** | Commits `b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`, `06a1a37`, `1c7498a`, `3c7f406`, `bb5e423` | `57/57` Vitest (`284/284` tests) PASS; `validate-expansion-draft.mjs` `23/23` tables / `0` RLS violations PASS | Promote draft SQL, flip `TRC_ARENA_DB_ENABLED=1`, & open public `/arena` pages in Phases 1–7 |
| **T-08** | Handover & Secret Hygiene | Refresh all root handover docs, verify `0` secrets in `git diff main..HEAD`, verify clean git status | **DONE** | All 7 root `TRC_*.md` files | Secret scan `0` hits; `main` untouched @ `8e9531e` | Ready for Grok in Cursor |

---

## 2. Immediate Queued Tasks for Next Engineer (Grok in Cursor)

| ID | Owner / Stream | Task | Priority | Target Files / Scope | Blocker / Prerequisite |
|---|---|---|---|---|---|
| **G-01** | Ops / Owner | **Rotate live Supabase DB password**, review & merge `origin/trc-gemini-handover-2026-12-10` into `main` (so deployed frontend matches live `20261270`–`20261271`), and confirm web host (`theremnantclan.com`) | **P0** | GitHub PR + hosting + Supabase password | Owner review & rotated DB credentials |
| **G-02** | CI Run | Open PR on GitHub so `.github/workflows/trc-pr-validation.yml` runs all 4 disposable Postgres 16 jobs (incl. Linux `--network host` `communications-integrity-db.mjs` + expanded `fresh-database-replay`) | **P0** | `.github/workflows/trc-pr-validation.yml` | GitHub PR push |
| **G-03** | Remaining Polish | Schedule `POST /api/finance/wholesale/recover` in cron, wire `/recap` DB persistence if desired, and replace raw `<img>` tags with `next/image`/lazy loading | **P2** | `src/components/recap/NightlyRecap.tsx`, `src/components/**` | None |
| **G-04** | Expansion Ph 1–7 | Promote `docs/expansion/001_trc_expansion_schema_draft.sql` tables into numbered migrations, enable `TRC_ARENA_DB_ENABLED=1` on `/api/arena/matches/*`, connect Supabase Realtime Broadcast/Presence rooms, and launch member-facing `/arena` routes using `LiveArenaSpectatorShell`, `matchmaking-leaderboards.ts`, `ad-telemetry.ts`, `prize-funding.ts`, and `AiGatewayService` | **P1–P3** | `supabase/migrations/**`, `src/app/arena/**`, `src/app/api/**` | G-01 |
| **G-05** | Mobile & E2E CI | Add Android release keystore signing + `.aab` to `.github/workflows/android-apk-release.yml`; enable ESLint + `@testing-library/react` + Playwright (`390x844`) CI checks | **P1–P2** | `.github/workflows/**`, `android/` | G-03 / G-04 |

---

## 3. Social Gaming Expansion Ledger (`feat/trc-social-gaming-expansion`, 2026-12-11)

Verified against GitHub `main` (`37e408fba383f13c7dfd8f900902cc8b38de7217`) and branch `feat/trc-social-gaming-expansion`:

| ID | Phase | Scope | Code & Local DB Verification | Live DB (`jjpuqygbteoqeutgvuab`) Status | Next Action |
|---|---|---|---|---|---|
| **S-01** | Phase 0–3 (`edeb682`) | Arena commit-before-payout fix, `20261293`–`20261295`, shared profile + cropper + `PlayerProfileDrawer`, `/feed`, `/directory`, Glicko-2 `player_level` `0–70`, `gifter_tier` `0–6`, separate `/leaderboards` | Verified in `npm test` (`121/121` files, `670/670` tests), PG16 `replay-migrations` (`128/128`), `social-expansion-rls-and-ledger.test.mjs` (`20/20`) | **PENDING LIVE APPLY** (`supabase_mcp` sign-in required) | Sign in to `supabase_mcp` & apply `20261293`–`20261295` |
| **S-02** | Phase 4 (`a67b591`, `e47401b`) | `20261296` (72 approved CHASE questions, `options_canonical`, `chase_2p/3p/4p`), `src/lib/games/chase.ts`, `/chase`, `ChaseStage` | Verified in `chase.test.ts` (`15/15` incl. 7-scenario matrix, Rules A–E, 2P/3P/4P, sudden death), `ChaseStage.test.tsx`, `replay-migrations` (`chr(...::integer)` fixed) | **PENDING LIVE APPLY** | Apply `20261296` + set `TRC_ARENA_DB_ENABLED=1` & `TRC_ARENA_RNG_SALT` on host |
| **S-03** | Phase 5 (Phase 5 commit) | `20261297`, `frimousse` + self-hosted `public/emoji-data/en/`, `57` TRC slang sticker SVGs, `12` gift SVGs, `/stickers`, `/api/stickers/*`, `/api/gifts/simple`, cross-game `ReactionBar` & `GiftPickerModal` | Verified in `catalog-seed.test.ts`, `ReactionBar.test.tsx`, `social-expansion-rls-and-ledger.test.mjs` (self-buy vs pack-gift vs simple gift idempotency vs reversal) | **PENDING LIVE APPLY** | Apply `20261297` & complete native review of `pending_native_review` slang in `/admin/stickers` |
| **S-04** | Phase 6 (`3101069`) | `20261298` (Stage 0–4 progressive DM, protected-role isolation, 1/5/10 7d/perm paid passes, `dm_escrow` -> `burned`), `/messages`, `DmUnlockModal`, `/api/messages/*` | Verified in `dm-access.test.ts` (`3/3`), `social-expansion-rls-and-ledger.test.mjs` (role wall, Stage 4 dual gate, burn, decline refund, bundle restore, `trc_coin_reconcile_supply` `balanced:true`) | **PENDING LIVE APPLY** | Apply `20261298` |
| **S-05** | Phases 7–8 (`e2f603f`) | `20261299`, `/api/challenges/**`, `/challenge/[token]` + username+password `/auth?next=...`, `/api/accomplishments/**`, `card-renderer.tsx` (`ImageResponse`), `/results/[slug]/opengraph-image` | Verified in `challenge-service.test.ts`, `accomplishment-service.test.ts`, `next build` (`128/128` routes), PG16 `trc_get_challenge_preview` | **PENDING LIVE APPLY** | Apply `20261299` |
| **S-06** | Phase 9 (`2cc15b5`, `e47401b`) | Admin desks `/admin/{chase,social,stickers,messaging,progression}` + APIs, cross-game wiring (`Quizzes`, `Battles`, `Chase`, `Arena`, `Profile`), desktop `1280×800` & `390×844` browser pass | Verified `AdminSubNav.test.tsx`, `admin-rbac.test.ts`, `tsc --noEmit` (`0`), `next build`, Playwright/browser check (`0` console errs, `0` overflow on 8 routes) | **PENDING** multi-account live E2E once `20261293`–`20261299` applied & `SUPABASE_SERVICE_ROLE_KEY` active on host | Apply migrations -> run live E2E + `get_advisors`; **rotate Supabase DB password** |
