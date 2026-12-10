# TRC — Gemini Engineering Handover Summary

**Branch:** `trc-gemini-handover-2026-12-10`  
**Base Commit (`main` — untouched):** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`  
**Handover Date:** 2026-12-10  
**Head Code Commits on Branch (preceding final docs commit):**
- `b723b1bbfee668ce6a63130b8ab58b9d1fea6ec5` — `feat(arena): add shared live arena events, spectator projection, and question-family foundations`
- `6a8be55f2849d64fc2337fc9922d190f1e8ac6bb` — `feat(games): add deterministic Penalty Clash (PaDi Shooter 89 bridge), 2D games, and game-show engines`
- `d5c0c369a6cc39c0b5ce248765c6fa6457e97c21` — `feat(expansion): add LeagueCircuit bracket spike, reconciled prize-funding contracts, and bounded AI guardrails`

---

## 1. What Gemini Inspected
- **TRC Codebase (`c:\Users\ayomc\Desktop\TRC`)**:
  - `package.json`, `next.config.ts`, `src/proxy.ts`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `.github/workflows/{trc-pr-validation,android-apk-release}.yml`, `capacitor.config.ts`, `public/sw.js`, `AGENTS.md`, `PRD.md`, `PRODUCT.md`, `DESIGN.md`, `docs/**`, `node_modules/next/dist/docs/**`.
  - All **63 App Router pages** (`src/app/**/page.tsx`), **26 API route handlers** (`src/app/api/**/route.ts`), **83 client components** (`src/components/**`), **all `src/lib/**` modules**, and `src/types/database.ts`.
  - Database schema & migrations: `supabase/baseline/live_schema_baseline.sql` + all **98 migrations** (`20261130`–`20261269`) = **113 `public` base tables**.
- **12 External GitHub Candidates (`TRC_REUSE_AND_PERMISSION_REGISTER.md`)**:
  - Verified metadata, commit SHAs, licenses, and key source files via GitHub API/raw across all 12 repositories.
  - Shallow-cloned 4 top candidates into isolated scratch workspace outside TRC (`C:\Users\ayomc\.gemini\antigravity\brain\f4b297d8-f7b9-472b-898f-b77046d75250\scratch\eval-repos\`):
    - `CarlosSardo/padishooter89` @ `a059b048843311b758cff2e732ec64b9f4b53e20` (MIT, §6.D owner-authorised)
    - `Hassan01-dev/league-circuit` @ `e67570998e3edc5036367e3f47457f4fe6c801a1` (MIT)
    - `jayesheuro/snakes-and-ladders` @ `eca3f8071daf3586b688c49d5e1f26ce6c2596d0` (NO `LICENSE` file; `ISC` in `package.json`)
    - `Lawndlwd/quizz` @ `c3e013ece450e07d6e69e0fca217432fdf2fa20c` (MIT + OpenTDB CC BY-SA 4.0)

---

## 2. Key Discoveries
- **Existing TRC Rule Verification & P0 Bugs Found (`TRC_ARCHITECTURE_AUDIT.md`)**:
  - **D1 (P0)**: `trc_p2p_create_order` (`20261208:394`) debits Ordinary TRC (`user:<uid>:trc_coin`) instead of Withdrawable Prize (`user:<uid>:trc_coin:withdrawable_prize`) on `user_sells`, directly contradicting `src/lib/finance/wallet-rules.ts:9-11`.
  - **D2 (P0)**: `trc_coin_reconcile_supply()` (`20261205:660`) omits 4 newer account kinds (`user_promotional`, `user_withdrawable_prize`, `promotional_allocation`, `company`).
  - **D3 (P0)**: `trc_raffle_generate_weekly_instances` immediately invokes `trc_raffle_publish_seed_commit`, freezing `fee_frozen_at` at generation time before ticket #1 is sold; `trc_raffle_set_fee_bps` allows `0..5000` (not `{500,1000,1500,2000}`), allows `is_staff()`, and has no UI; `20261265` `audience_scope` is omitted during weekly generation.
  - **D4 (P0)**: `trc_raffle_cancel_refund_draw` refunds promo tickets as Ordinary TRC, drops sponsors, crashes on 0 fee, and collides on `UNIQUE(reference)` on repeat orders in one draw.
  - **D5 (P0)**: `src/app/admin/finance/page.tsx:52-57` queries non-existent `label` & `algorithm_version`.
  - **Silent Profile-Guard Reverts**: 4 `SECURITY DEFINER` routines (`enter_clan_giveaway`, `complete_clan_mission`, `reward_birthday_wish`, `sync_box_votes_count`) mutate `loyalty_points` / `raffle_tickets` without `set_config('trc.trusted_rpc', '1', true)`, silently losing user points/tickets.
  - **Quiz Answer-Ahead Exploit**: `submit_quiz_answer` checks `s.question_open` without locking `q.sort_order = s.current_question_index`, while `/quizzes` loads all `question_id`s to the client.
  - **Realtime Mismatch & Frontend Bugs**: 4 client-subscribed tables (`dm_messages`, `live_chat_messages`, `birthday_wishes`, `coin_cashout_requests`) are missing from `supabase_realtime` SQL; `globals.css:429-447` unlayered rule shrinks card `<p>` headings to `14px`; `/sw.js` only registers on `/download`; 3 tracking RPCs omit `.then()` and never fire; approved trader PII is exposed via `trc_trader_profiles_select` (`D6`).
- **6 Owner-Approved Projects Mapping**: `CarlosSardo/padishooter89` is confirmed in §6.D; no record identifying the other 5 exists inside the repo, git history, worktrees, or local notes — explicitly flagged in `TRC_REUSE_AND_PERMISSION_REGISTER.md` rather than guessed.

---

## 3. What Gemini Changed / Created
**Zero existing TRC files were modified** (`package.json`, `package-lock.json`, `AGENTS.md`, `src/proxy.ts`, finance/auth/raffle/UI files remain completely untouched). All additions are isolated, strictly typed, zero-dependency modules + unit tests + handover documentation:

1. **Shared Arena, Projection & Question Engine (`src/lib/arena/`)**:
   - `src/lib/arena/events.ts` + `events.test.ts`
   - `src/lib/arena/projection.ts` + `projection.test.ts`
   - `src/lib/arena/question-bank.ts` + `question-bank.test.ts`
2. **Games, Game Show & PaDi Shooter 89 Spike (`src/lib/games/`)**:
   - `src/lib/games/rng.ts`
   - `src/lib/games/penalty-clash.ts` + `penalty-clash.test.ts`
   - `src/lib/games/dice-race.ts` + `dice-race.test.ts`
   - `src/lib/games/drop-zone.ts` + `drop-zone.test.ts`
   - `src/lib/games/roll-and-drop.ts` + `roll-and-drop.test.ts`
   - `src/lib/games/game-show.ts` + `game-show.test.ts`
3. **Tournaments, Monetization & Bounded AI Contracts (`src/lib/{tournaments,monetization,ai}/`)**:
   - `src/lib/tournaments/brackets.ts` + `brackets.test.ts` *(LeagueCircuit MIT integration spike)*
   - `src/lib/monetization/prize-funding.ts` + `prize-funding.test.ts`
   - `src/lib/ai/guardrails.ts` + `guardrails.test.ts`
4. **Handover Documentation Package (Repo Root)**:
   - `TRC_GROK_CURSOR_START_HERE.md`
   - `TRC_GEMINI_HANDOVER.md` *(this file)*
   - `TRC_ARCHITECTURE_AUDIT.md`
   - `TRC_FEATURE_CAPABILITY_REGISTER.md`
   - `TRC_REUSE_AND_PERMISSION_REGISTER.md`
   - `TRC_IMPLEMENTATION_ROADMAP.md`
   - `TRC_TASK_LEDGER.md`

---

## 4. Verification Ledger (Observed Actual Commands & Results)

| Check / Command | Scope | Result | Notes |
|---|---|---|---|
| `npm run lint` (`tsc --noEmit`) | Entire TS codebase + new foundations | **PASS** (exit `0`) | Ran cleanly after all code edits |
| `npm test` (baseline on `main`) | 34 original test files | **PASS** (`34/34` files, `231/231` tests, exit `0`) | Duration 26.17s |
| `npm test` (default 5000ms timeout after adding 11 files) | All 45 test files | **44/45 passed, 1 timeout** (exit `1`) | `src/lib/media/upload-verification.test.ts > parses a benign one-page PDF` timed out at `7275ms > 5000ms` due to cold `pdfjs-dist` worker import under 45-file concurrency (`4288ms` under uncontested run) |
| `npx vitest run src/lib/media/upload-verification.test.ts` | KYC PDF & raster verification | **PASS** (`33/33` tests in `2.18s`, exit `0`) | Verified isolated run |
| `npx vitest run --testTimeout=15000` | All 45 test files (34 existing + 11 new) | **PASS** (`45/45` files, `256/256` tests, exit `0`) | `parses a benign one-page PDF` took `4288ms` |
| `npm run build` (CI placeholder public env) | Production Next.js 16.4.6 build (89 routes) | **PASS** (exit `0`) | Compiled `22.7s`, TypeScript `26.3s`, Static pages `89/89` in `5.0s` |
| `scripts/db/replay-migrations.mjs` (Postgres 16 `:54399`) | Baseline + all 98 migrations | **PASS** (`98/98 applied, 0 failed`, `113` public tables, exit `0`) | Disposable `trc-prep-pg` torn down |
| `scripts/db/raffle-concurrency.test.mjs` | Concurrent ticket cap, idempotency, balance | **PASS** (`4/4 ALL PASSED`, exit `0`) | Against fresh replay DB |
| `scripts/db/p2p-oversell.test.mjs` | Concurrent P2P inventory lock | **PASS** (`3/3 ALL PASSED`, exit `0`) | Against fresh replay DB |
| `scripts/db/raffle-freeze-race.test.mjs` | Freeze vs ticket lock determinism | **PASS** (`5/5 ALL PASSED`, exit `0`) | Against fresh replay DB |
| `scripts/finance/media-tiktok-integrity-db.mjs` (`:55432`) | Media & TikTok replay guards | **PASS** (`0` failures, exit `0`) | — |
| `scripts/finance/campaign-integrity-db.mjs` (`:55432`) | Campaign reward & concurrency guards | **PASS** (`0` failures, exit `0`) | — |
| `scripts/communications/communications-integrity-db.mjs` | Communications outbox/consent/OTP DB suite | **NOT VERIFIED ON WINDOWS** (exit `125` in `node:22` container mount) | Script requires `inet_server_addr()` = `127.*`; Windows Docker Desktop NAT exposes `172.17.0.2` on host port & hit mount conflict `mkdir /run/desktop/mnt/host/c: file exists`. Runs cleanly on Linux CI (`--network host`). |

---

## 5. What Remains & Active Blockers
- **Blockers requiring owner/user action**:
  1. Confirm the remaining **5 of 6 owner-approved projects** (`TRC_REUSE_AND_PERMISSION_REGISTER.md §1`).
  2. Supply rotated `TRC_DATABASE_URL` to apply pending `20261264`–`20261269` to live Supabase (`jjpuqygbteoqeutgvuab`).
  3. Restore live web host (`theremnantclan.com`).
- **Remaining Engineering Work (`TRC_IMPLEMENTATION_ROADMAP.md`)**:
  - **Phase 0**: Fix verified P0 bugs (`D1`–`D9`, `trc.trusted_rpc`, Quiz exploit, Realtime publication, `globals.css` cascade, global `/sw.js`, missing Finance UIs).
  - **Phases 1–8**: Connect the tested `src/lib/{arena,games,tournaments,monetization,ai}/` foundations to Postgres schemas, API routes, Supabase Broadcast/Presence Spectator Hub (`Full Broadcast` + `Low-Data`), ad/sponsor prize funding, bounded AI endpoints, and mobile signing.
