# TRC Engineering Task Ledger

**Branch:** `trc-gemini-handover-2026-12-10`  
**Base Commit:** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1` (`main`)  
**Updated:** 2026-12-10

---

## 1. Completed Workstreams on `trc-gemini-handover-2026-12-10`

| ID | Workstream | Task | Status | Files / Commits | Last Verified Result | Notes / Follow-Up |
|---|---|---|---|---|---|---|
| **T-01** | Git & Baseline | Branch `trc-gemini-handover-2026-12-10` from untouched `main`, audit 63 routes / 26 APIs / 113 tables | **DONE** | Base `main` @ `8e9531e` | Latest code PASS (`tsc --noEmit` exit `0`; `51/51` Vitest `271/271`; `next build` `89/89` routes) | `main` preserved untouched |
| **T-02** | Live DB (`20261264`–`20261269`) | Apply already-merged `main` migrations `20261264`–`20261269` to live Supabase & verify read-only | **DONE** | Applied ephemerally (zero disk creds); verified via `supabase_mcp` | All 6 migrations present & verified; discovered live `payment_mode = 'automatic'` & live Realtime pub state | **User Action**: Rotate Supabase DB password immediately |
| **T-03** | DB Verification Suites | Run Postgres 16 harnesses (`replay-migrations`, `p0-integrity-fixes`, `phase0-tail`, concurrency races, `validate-expansion-draft`, `media-tiktok`, `campaign`) | **DONE (Docker VM Host Note)** | `scripts/db/*.mjs`, `scripts/finance/*.mjs` | `100/100` replay + `13/13` P0 + `3/3` tail PASS in `task-914` (`603bb5b`); 6 other harnesses PASS in `task-792` (`c6c7cb7`); combined `task-1000` hit Docker Desktop host `fdatasync` stop | Restart Docker Desktop & re-run 9 harnesses; run `communications-integrity-db.mjs` on Linux CI `--network host` |
| **T-04** | WS3 Reuse Audit | Inspect 12 GitHub candidates, verify SHAs/licenses, record confirmed owner permissions & IP carve-outs | **DONE (Resolved)** | `TRC_REUSE_AND_PERMISSION_REGISTER.md` (`d7f8ec2`) | User confirmed owner approval for all **12 candidates** on 2026-12-10; Spike 1 (`padishooter89`) & Spike 2 (`league-circuit`) proven | IP/trademark/EE exclusions documented |
| **T-05** | Phase 0 Core (`20261270` + `f2e8e2b`) | Fix `D1`–`D8`, `D12`, `trc.trusted_rpc='1'` on 4 routines, Quiz exploit, affiliate RLS, 5 Realtime tables, `search_path=''`, lazy `.then()` RPCs, `globals.css`, global `/sw.js`, multi-device Web Push, `DynamicAdStage` | **DONE LOCALLY** | Commits `f2e8e2b`, `c6c7cb7` (`20261270`, 17 app/lib/CSS files) | `tsc --noEmit` PASS; `p0-integrity-fixes.test.mjs` `13/13` PASS; Vitest & `next build` PASS | Awaiting PR review & live apply of `20261270` |
| **T-06** | Phase 0 Tail (`20261271` + `7a456bf` + `2a226af`) | Harden `draw_giveaway_winners`, buyback delegate caps + cancel RPC, `trc_live_chat_mutes` RLS, `D10` nonce keys, Paystack upsert, `CLOUDINARY_URL`, `20261246` DM alignment, perf query gating, `CommandPaletteModal`, `sw.js` static cache, and `D11` Treasury/Buyback/Wholesale UIs | **DONE LOCALLY** | Commits `603bb5b`, `7a456bf`, `2a226af` (`20261271`, `phase0-tail.test.mjs`, 22 files) | `phase0-tail.test.mjs` `3/3` PASS on `100/100` replay; `tsc --noEmit`, `51/51` Vitest, `89/89` `next build` PASS | Awaiting PR review & live apply of `20261271` |
| **T-07** | Expansion Core, Stages & Service (`b723b1b`..`1c7498a`) | Build draft expansion SQL (`23` RLS tables), domain engines, `PenaltyClashStage`, `DiceRaceStage`, `DropZoneStage`, `QuizGameShowStage`, `TournamentBracketView`, `AiGatewayService`, `ArenaServerService` | **DONE LOCALLY** | Commits `b723b1b`, `6a8be55`, `d5c0c36`, `595ab2a`, `06a1a37`, `1c7498a` | `51/51` Vitest (`271/271` tests) PASS; `validate-expansion-draft.mjs` `23/23` tables / `0` RLS violations PASS | Promote draft SQL & wire API routes/pages in Phases 1–7 |
| **T-08** | Handover & Secret Hygiene | Refresh all 7 root handover docs, verify `0` secrets in `git diff main..HEAD`, verify clean git status | **DONE** | All 7 root `TRC_*.md` files | Secret scan `0` hits; `main` untouched @ `8e9531e` | Ready for Grok in Cursor |

---

## 2. Immediate Queued Tasks for Next Engineer (Grok in Cursor)

| ID | Owner / Stream | Task | Priority | Target Files / Scope | Blocker / Prerequisite |
|---|---|---|---|---|---|
| **G-01** | Ops / Owner | **Rotate live Supabase DB password**, confirm web host (`theremnantclan.com`) & live `payment_mode`, review & merge `trc-gemini-handover-2026-12-10`, apply `20261270`–`20261271` (checking first for any open legacy `user_sells` P2P orders) | **P0** | Live Supabase + hosting + PR review | Owner review & rotated DB credentials |
| **G-02** | DB / CI Parity | Restart Docker Desktop & run full 9-harness Postgres 16 sweep on `100/100` migrations; run `communications-integrity-db.mjs` natively on Linux CI (`--network host`) | **P0** | `scripts/db/*.mjs`, `.github/workflows/trc-pr-validation.yml` | Host Docker Desktop restart / Linux runner |
| **G-03** | Remaining Phase 0 Cleanup | Add raffle sponsor contribute UI & `recoverStaleWholesaleOrders` schedule; batch `trc_comm_messages` worker (`limit > 25`); add Realtime unread `/notifications` bell; wire `/clinic` Blast Push & `/recap` DB persistence; remove duplicate `EmptyState` in `PageChrome.tsx`; replace raw `<img>` tags & triple `getUser()` SSR calls | **P1** | `src/components/finance/RaffleClient.tsx`, `src/lib/communications/*`, `src/components/*` | None |
| **G-04** | Expansion Ph 1–7 | Promote `docs/expansion/001_trc_expansion_schema_draft.sql` tables per phase and wire `ArenaServerService`, `QuizArenaState`, the 5 dual-mode UI stages (`PenaltyClashStage`, `DiceRaceStage`, `DropZoneStage`, `QuizGameShowStage`, `TournamentBracketView`), `prize-funding.ts`, and `AiGatewayService` into `/arena` & `/api/arena/*` | **P1–P3** | `supabase/migrations/**`, `src/app/arena/**`, `src/app/api/**` | G-01, G-02 |
| **G-05** | Mobile & E2E CI | Add Android release keystore signing + `.aab` to `.github/workflows/android-apk-release.yml`; enable ESLint + `@testing-library/react` + Playwright (`390x844`) CI checks | **P1–P2** | `.github/workflows/**`, `android/` | G-03 / G-04 |
