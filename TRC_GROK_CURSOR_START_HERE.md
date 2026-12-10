# TRC — Grok / Cursor Engineering Start Here

**Branch to Inspect:** `trc-gemini-handover-2026-12-10`  
**Base Commit (`main` — untouched):** `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`  
**Code Commits on `trc-gemini-handover-2026-12-10`:**
- `b723b1bbfee668ce6a63130b8ab58b9d1fea6ec5` — `feat(arena): add shared live arena events, spectator projection, and question-family foundations`
- `6a8be55f2849d64fc2337fc9922d190f1e8ac6bb` — `feat(games): add deterministic Penalty Clash (PaDi Shooter 89 bridge), 2D games, and game-show engines`
- `d5c0c369a6cc39c0b5ce248765c6fa6457e97c21` — `feat(expansion): add LeagueCircuit bracket spike, reconciled prize-funding contracts, and bounded AI guardrails`

---

## 1. Read These Handover Files in Order
1. **`TRC_GROK_CURSOR_START_HERE.md`** *(this file — Day-1 orientation & immediate next steps)*
2. **`TRC_GEMINI_HANDOVER.md`** — Exact verified command/test/DB results, modified/created files, and honest Windows/Docker caveats.
3. **`TRC_ARCHITECTURE_AUDIT.md`** — Verified current architecture, 12-rule business verification matrix, verified defects (`D1`–`D12` + core/frontend defects), target integrated architecture, and function-specific frontend UI/low-data fix plan.
4. **`TRC_REUSE_AND_PERMISSION_REGISTER.md`** — Evaluation of all 12 GitHub candidates with exact SHAs & licenses, proven integration spikes, separate third-party obligations, and the **unresolved 5-of-6 owner permission alert**.
5. **`TRC_FEATURE_CAPABILITY_REGISTER.md`** — Complete status matrix of existing + planned capabilities.
6. **`TRC_IMPLEMENTATION_ROADMAP.md`** — Phase 0 (blocking P0 stabilization) through Phase 8 implementation plan.
7. **`TRC_TASK_LEDGER.md`** — Central checklist of done vs. queued tasks.

---

## 2. What Gemini Accomplished (Do NOT Repeat This Work)
1. **Verified Baseline & CI DB Replay:**
   - Audited all **63 App Router pages**, **26 API route handlers**, **113 `public` base tables** (`live_schema_baseline.sql` + 98 migrations), and `node_modules/next/dist/docs/`.
   - Ran disposable Postgres 16 full migration replay (`scripts/db/replay-migrations.mjs`: 98/98 applied, 113 tables), `raffle-concurrency.test.mjs`, `p2p-oversell.test.mjs`, `raffle-freeze-race.test.mjs`, `media-tiktok-integrity-db.mjs`, and `campaign-integrity-db.mjs` — all passed with 0 failures.
2. **Evaluated All 12 Candidate GitHub Repositories (Inspected Source, Licenses, SHAs):**
   - Shallow-cloned the 4 most lightweight candidates outside TRC (`C:\Users\ayomc\.gemini\antigravity\brain\f4b297d8-f7b9-472b-898f-b77046d75250\scratch\eval-repos\`) and inspected exact source/assets/licenses across all 12.
3. **Built & Unit-Tested Isolated Expansion Foundations (`25 new unit tests`, 0 new npm dependencies, 0 existing files modified):**
   - `src/lib/arena/{events,projection,question-bank}.ts` (`10 tests`) — Monotonic event envelopes + reconnect gap detection (`dedupeAndOrderEvents`), secret-stripping & broadcast delay spectator projection (`Full Broadcast` vs `Low-Data`), `ActionDeduplicator`, `questionFamilyId` rewrite dedup, `naija_quiz` first-class collection across 13 categories, and approval/date-validity gates.
   - `src/lib/games/{rng,penalty-clash,dice-race,drop-zone,roll-and-drop,game-show}.ts` (`9 tests`) — Shared cryptographic RNG, **Penalty Clash + PaDi Shooter 89 integration spike** (`81` zone checks, center-hold save vs move-away goal, quiz speed roles, both-wrong no-penalty, 800x600 renderer bridge), **Dice Race** (distinct 1–100 board), **Drop Zone** (distinct deterministic 2D coin-pusher), **Roll & Drop** (distinct hybrid), and **5-contestant Quiz Game Show** (turn timers, false-start buzzer locks, steals, elimination, final duel).
   - `src/lib/tournaments/brackets.ts` (`2 tests`) — **LeagueCircuit MIT integration spike** (single/double elim, 3rd place, round-robin, Swiss, ladder, automatic bye advancement, 3-player/5-player snake-seeded qualification heats).
   - `src/lib/monetization/prize-funding.ts` (`2 tests`) — Enforces `projected -> reconciled -> reserved -> prize_funded -> winners_verified -> payout_posted`, blocks projected ad revenue from guaranteeing prizes, blocks ads on active gameplay surfaces, generates zero-sum `trc_coin_post_transaction` payloads, and filters invalid traffic.
   - `src/lib/ai/guardrails.ts` (`2 tests`) — Fail-closed bounded AI policy blocking live-match assistance, auto-bans, financial edits, unapproved competitive questions, unrestricted chatbots, and flyer generation.

---

## 3. What Gemini Intentionally Did NOT Do (Open Work)
- Did **NOT** touch `main`, merge, push, deploy, or apply any migration to live Supabase (`jjpuqygbteoqeutgvuab.supabase.co`).
- Did **NOT** edit existing finance, auth, wallet, raffle, Paystack/Korapay, or UI screen code (per preparation-window guardrails).
- Did **NOT** wire `src/lib/{arena,games,tournaments,monetization,ai}/` into new SQL migrations or Next.js UI/API routes yet — that is your main build work starting after Phase 0!
- Did **NOT** run `communications-integrity-db.mjs` end-to-end on Windows (blocked by Docker Desktop NAT `172.17.0.2` failing the script's `127.*` loopback check + Docker Desktop mount error `-v`; runs on Linux CI `--network host`).

---

## 4. Non-Negotiable TRC Work & Rules to Preserve
1. **7 daily draws** (`100`, `500`, `700`, `1,000`, `3,000`, `5,000`, `10,000` TRC across Mon–Sun, `20:00 Africa/Lagos`, sales close `T-1h`, max 10 tickets, 18+ consent).
2. **Wholesale TRC Coin at ₦0.80** sold ONLY to `approved` traders; Paystack (kobo) + Korapay (whole NGN multiples of 5) + manual payment fallback must remain intact.
3. **Members trade TRC Coin via authorised traders (P2P Escrow)** — do NOT invent direct user-to-platform coin buyback/withdrawal.
4. **Daily manual claim = 5 TRC** (non-automatic), credited to `user:<uid>:trc_coin:promotional` (non-withdrawable).
5. **Raffle winnings** credited strictly to `user:<uid>:trc_coin:withdrawable_prize`.
6. **Default platform raffle deduction = 10% (`1000 bps`)**, configurable `{500, 1000, 1500, 2000}` prior to first ticket and frozen on first ticket.
7. **Owner (`mumcy_imisi`) vs delegated treasury (`trc_coin_treasury_permissions`) vs `isClanAdmin()`** boundary.
8. **Username + Password only auth** (`@members.theremnantclan.local`), column-level `PUBLIC_PROFILE_FIELDS` anon privacy, and `mumcy_imisi <-> privileged roles` DM restriction (`20261246`).
9. **Next.js 16.4.6 conventions (`AGENTS.md`)**: Keep `src/proxy.ts` (`proxy` export, not `middleware.ts`) and async `params`/`searchParams`/`cookies()`.

---

## 5. Open Decisions Requiring User Confirmation Before / During Implementation
1. **Unresolved 5-of-6 Owner-Approved Projects (`TRC_REUSE_AND_PERMISSION_REGISTER.md §1`)**: Only `CarlosSardo/padishooter89` is confirmed in the mission brief. Ask the user to confirm which 5 other repositories received owner approval (especially if `jayesheuro/snakes-and-ladders` — which has **no `LICENSE` file** — or any proprietary/non-MIT assets are intended for direct code import). *(Note: 9 of 12 candidates are already MIT-licensed upstream, and TRC's `src/lib/games/{dice-race,drop-zone,roll-and-drop,game-show}.ts` are clean native TypeScript so zero unlicensed dependency blocks you.)*
2. **Phase 0 P0 Decision — `D1` P2P `user_sells` Bucket Fix (`20261208:394`)**: Currently `trc_p2p_create_order` (`user_sells`) debits Ordinary TRC instead of `withdrawable_prize`, contradicting `src/lib/finance/wallet-rules.ts:9-11`. Confirm fixing `trc_p2p_create_order`, `expire`, and `admin_resolve` for `user_sells` to use `withdrawable_prize` (and how any existing open orders are handled).
3. **Live DB Credentials (`D9`)**: Obtain rotated `TRC_DATABASE_URL` from the user to apply pending `20261264`–`20261269` + fix web host outage (`theremnantclan.com`).
4. **Wholesale Production Activation**: Keep `payment_mode = 'paused'` until all `docs/finance/PRODUCTION_GO_LIVE_CHECKLIST.md` sandbox checks pass.

---

## 6. Best Immediate Next Task for Grok

**Start with Phase 0 Stabilization (`TRC_IMPLEMENTATION_ROADMAP.md` Phase 0) BEFORE building new feature screens:**
1. Confirm live apply of `20261264`–`20261269` (with owner) and restore `theremnantclan.com` host.
2. Author migration `20261270+` fixing the verified P0 database bugs:
   - **D1**: `trc_p2p_create_order` / `expire` / `admin_resolve` (`user_sells` -> `user:<uid>:trc_coin:withdrawable_prize`).
   - **D2**: Update `trc_coin_reconcile_supply()` to include `user_promotional`, `user_withdrawable_prize`, `promotional_allocation`, `company`, and prepare `ad_prize_reserve`.
   - **D3**: Decouple `trc_raffle_generate_weekly_instances` from immediate fee freeze (`fee_frozen_at` freezes on 1st ticket only), restrict `trc_raffle_set_fee_bps` to `{500,1000,1500,2000}` + `is_platform_owner()`, copy `audience_scope`.
   - **D4**: Fix `trc_raffle_cancel_refund_draw` (refund promo->promo, refund sponsors, skip 0-fee postings, per-order unique reference).
   - **D7**: Add `trc_coin_fund_promotional_allocation` owner RPC; **D6**: mask `trc_trader_profiles` PII from non-reviewers.
   - **Security/Points**: Add `set_config('trc.trusted_rpc', '1', true)` to `enter_clan_giveaway`, `draw_giveaway_winners`, `complete_clan_mission`, `reward_birthday_wish`, `sync_box_votes_count`; lock `submit_quiz_answer` to `q.sort_order = s.current_question_index` & `s.status = 'live'`; fix `quiz_scores_write_staff` for affiliates; add `dm_messages`, `live_chat_messages`, `birthday_wishes`, `coin_cashout_requests` to `supabase_realtime`.
3. Fix TypeScript/App P0s (`D5` `/admin/finance` columns, `D8` Korapay `.or()` + HMAC + live rate, `D12` KYC reviewer role + `/api/upload` `trader_kyc` block, 3 lazy `.then()` RPCs, `globals.css` Tailwind v4 cascade bug, global `/sw.js` registration).
4. Then execute **Phases 1 -> 6** using the ready-to-wire contracts in `src/lib/{arena,games,tournaments,monetization,ai}/`!

---

## 7. Copy-Paste Verification Commands Upon Opening Cursor

```powershell
# 1. Confirm branch and clean status
git status
git branch --show-current
git log -n 6 --oneline

# 2. Typecheck + unit tests (231 existing + 25 new = 256 tests across 45 files)
# Note: on Windows, cold pdfjs-dist import in upload-verification.test.ts can exceed 5000ms under heavy load; pass --testTimeout=15000 if needed.
npm run lint
npx vitest run --testTimeout=15000

# 3. Run only the new expansion foundation tests (~3s)
npx vitest run src/lib/arena src/lib/games src/lib/tournaments src/lib/monetization src/lib/ai

# 4. Production build check (uses safe CI placeholder public env)
$env:NEXT_PUBLIC_SUPABASE_URL="https://example.supabase.co"; $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="ci-placeholder"; $env:NEXT_PUBLIC_APP_URL="http://localhost:3000"; npm run build
```
