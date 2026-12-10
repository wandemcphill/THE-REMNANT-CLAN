# TRC Implementation Roadmap (Post-Handover)

**Branch:** `trc-gemini-handover-2026-12-10`  
**Target Builder:** Grok in Cursor  
**Core Rule:** Preserve existing TRC users, auth, financial ledger, Paystack/Korapay flows, permissions, and raffle business rules throughout every phase.

---

## Phase 0 — Mandatory Pre-Expansion Stabilization & Integrity Fixes (BLOCKING)

*Do not launch new games, ad prize funding, or real-money competitions until Phase 0 is green and verified.*

### Parallel Workstream P0-A: Database & Financial Integrity (SQL Migrations)
1. **Live Apply Pending Security/Fix Migrations (`20261264`–`20261269`)**:
   - Rotate exposed live DB password (`docs/security/FINANCE_ADMIN_REVIEW_2026-12-09.md:61,74`) and apply `20261264`–`20261269` using `%TEMP%\trc-replay\apply-pending-live.mjs` (or Supabase CLI).
2. **Fix P0 Ledger & Raffle Defects (`D1`–`D4`, `D7`, `D9`) in new migrations (`20261270`+)**:
   - **D1 (`trc_p2p_create_order`, `expire`, `admin_resolve`)**: Debit/refund `user:<uid>:trc_coin:withdrawable_prize` when `direction = 'user_sells'` (matching `wallet-rules.ts:9-11`), leaving `user_buys` crediting `user:<uid>:trc_coin` (Ordinary). Confirm with user if any transition/grandfathering is needed for open orders.
   - **D2 (`trc_coin_reconcile_supply()`)**: Update supply sum to include ALL non-contra account kinds (`user_promotional`, `user_withdrawable_prize`, `promotional_allocation`, `company`, and prepare `ad_prize_reserve`).
   - **D3 (`trc_raffle_*`)**: Stop `trc_raffle_generate_weekly_instances` from immediately calling `trc_raffle_publish_seed_commit` (or separate `seed_commit` publication from `fee_frozen_at` so `fee_frozen_at` is set ONLY on first ticket purchase in `trc_raffle_buy_tickets`); constrain `trc_raffle_set_fee_bps` strictly to `IN (500, 1000, 1500, 2000)` and owner-only (`private.is_platform_owner()`). Also copy `v_tpl.audience_scope` (`20261265`) inside `trc_raffle_generate_weekly_instances`.
   - **D4 (`trc_raffle_cancel_refund_draw`)**: Refund `promotional_amount` back to `user:<uid>:trc_coin:promotional` and `ordinary` back to `user:<uid>:trc_coin`; refund `trc_raffle_sponsorships`; skip zero-amount postings; key references per `purchase_order_id` (`'RAFFLE-REFUND-' || order_id`) so multi-purchase users never hit `UNIQUE(reference)`.
   - **D7 (`platform:trc_coin:promotional_allocation`)**: Add owner-only `trc_coin_fund_promotional_allocation(p_amount, p_idempotency_key)` moving `treasury -> promotional_allocation`, and fix `allow_negative = false` if no overdraft is permitted.
   - **D6 (`trc_trader_profiles_select`)**: Restrict direct table `SELECT` on `trc_trader_profiles` to self + finance reviewers; expose a safe public view/RPC with ONLY marketplace display fields (`display_name`, `business_name`, `stats`), stripping `legal_name`, `address`, `contact_json`, `settlement_json`.
3. **Fix Non-Ledger Security & Points Bugs**:
   - Add `perform set_config('trc.trusted_rpc', '1', true);` to `enter_clan_giveaway`, `draw_giveaway_winners`, `complete_clan_mission`, `private.reward_birthday_wish`, and `private.sync_box_votes_count`.
   - Fix `submit_quiz_answer` exploit (enforce `s.status = 'live'` and `q.sort_order = s.current_question_index`) and update `quiz_scores_write_staff` RLS to include `private.is_affiliate_staff`.
   - Publish `dm_messages`, `live_chat_messages`, `birthday_wishes`, `coin_cashout_requests` (and `trc_notifications`) to `supabase_realtime`.
   - Add `trc_live_chat_mutes` table + RLS policy blocking muted users from `live_chat_messages` INSERT.

### Parallel Workstream P0-B: Backend Routes, Tracking & Finance UI Fixes
1. Fix **D5** (`src/app/admin/finance/page.tsx:52-57` `selection_algorithm_version`, remove nonexistent `label`).
2. Fix **D8** (`src/app/api/webhooks/korapay/route.ts` parameterized queries + case-insensitive hex compare in `korapay.ts:197` + `.upsert()` on `trc_coin_payment_events` in `paystack/route.ts`; read live `wholesale_sell_rate_ngn` instead of `"0.80"`).
3. Fix **D12** & Upload Leaks (allow finance reviewers on `/api/finance/kyc/document-url`; remove `trader_kyc` from `/api/upload`; parse `CLOUDINARY_URL` in `/api/upload/verify-battle-video`).
4. Fix 3 dead PostgREST RPC calls missing `.then()` (`MovieTrailersClient.tsx:220`, `HomeTrailerSpotlight.tsx:55`, `AffiliateDetailClient.tsx:285`).
5. Align DM UI with `20261246` (`messages/page.tsx`, `DirectMessagesClient.tsx`, `profile/[username]/page.tsx`); fix `/directory` `state_of_origin` + `affiliate_member_counts`; fix `/gifters` `PUBLIC_PROFILE_COLUMNS` SSR scrape; wire `/clinic` Blast Push -> `go-live-blast` / `trc_comm_fanout`; replace `/recap` fake state.
6. Build missing Finance UI (`D11`): Raffle fee selector (`5%/10%/15%/20%`), Manual wholesale order + evidence + admin approve, Buyback confirm + cancel RPC/UI, Treasury permission grant/revoke UI, Raffle sponsorship contribute UI, and fix non-nonce idempotency keys (`D10`).
7. Restore production web host (`theremnantclan.com`).

### Phase 0 Acceptance Criteria & Tests
- All 98+ migrations replay cleanly (`replay-migrations.mjs`); `trc_coin_reconcile_supply()` returns `balanced = true` after promo claim, raffle settlement, raffle cancel, P2P `user_sells`, and sponsor funding.
- Unit + DB integration tests verify: `user_sells` escrows `withdrawable_prize`; raffle fee changes work `{500,1000,1500,2000}` only prior to first ticket and freeze upon ticket #1; `submit_quiz_answer` rejects future `sort_order`; non-admin points/tickets persist on giveaways, missions, birthdays, and votes.

---

## Phase 1 — Shared Question Library, Naija Quiz & Exposure Engine (Week 1–2)

*Builds on verified TypeScript foundation: `src/lib/arena/question-bank.ts`.*

- **DB Migration**:
  - `trc_questions` (`id`, `question_family_id`, `prompt`, `options`, `correct_index`, `explanation`, `category`, `subcategory`, `difficulty`, `source`, `provenance`, `review_status`, `valid_from`, `valid_until`, `review_due_at`, `language`) — table-level `SELECT` revoked from `anon, authenticated`; column-level public view / RPC for live rounds only after reveal.
  - `trc_question_collections` & `trc_question_collection_items` (`naija_quiz` seeded across all 13 categories: `history`, `governance`, `sports`, `music`, `entertainment`, `nollywood`, `culture`, `languages`, `geography`, `business`, `literature`, `science`, `current_affairs`).
  - `trc_user_question_family_exposures` (`UNIQUE (user_id, question_family_id)`) — enforces non-repetition across rewrites.
- **Backend & UI**:
  - Staff Question CMS (`/admin/questions`): bulk CSV/JSON import, family clustering (`computeFactFingerprint`), review/approve workflow (`draft -> in_review -> approved`), expiration/validity audit view.
  - Seed initial verified Naija Quiz + General + Bible collections (NEVER unverified AI auto-publish).
- **Acceptance & Tests**:
  - Server match generator selects ONLY `review_status = 'approved'` within `[valid_from, valid_until]` and excludes any `question_family_id` already seen by any match participant.

---

## Phase 2 — Universal Match Orchestrator, Solo/1v1/3P/Private Quiz Arena & Leaderboards (Week 2–4)

*Builds on verified TypeScript foundations: `src/lib/arena/events.ts`, `src/lib/arena/projection.ts`, `src/lib/tournaments/brackets.ts`.*

- **DB Migration**:
  - `trc_arena_matches` (`game_type`, `mode`: `solo | matchmaking_1v1 | matchmaking_3p | private_room | game_show | tournament_heat | championship`, `status`, `seed_commit`, `broadcast_delay_ms`, `prize_funding_id`, `seq`), `trc_arena_participants`, `trc_arena_submissions` (`client_action_id` unique per match/user for reconnect idempotency), `trc_arena_events` (`seq` monotonic log), `trc_friendships` / private room invites, `trc_leaderboards` (materialized/rollup by global, country/Nigeria, friends, category, daily/weekly/monthly).
- **Backend Route Handlers**:
  - Matchmaking queue, Private Room invite codes, Solo practice runner, server-authoritative answer grading (`question_opened_at` + server timer expiry), monotonic `ArenaEventEnvelope` emission, `projectMatchStateForViewer()` snapshot endpoint.
- **Frontend**:
  - Upgrade `/quizzes` into full Quiz Arena Hub (Solo, 1v1, 3P, Friends Rooms, Daily/Weekly Challenges, Naija Quiz selector, Multi-scope Leaderboards).
- **Acceptance & Tests**:
  - Concurrent submission race tests (`trc_arena_submissions` idempotency); zero answer-key leak before timer/all-answered; speed + accuracy scoring verified server-side.

---

## Phase 3 — Tournament Brackets & Quiz Game Show Mode (Week 4–6)

*Builds on verified foundations: `src/lib/tournaments/brackets.ts`, `src/lib/games/game-show.ts`.*

- **DB & Backend**:
  - `trc_tournaments`, `trc_tournament_stages` (qualification heats, single/double elim, Swiss, round-robin, monthly championship), `trc_tournament_entries`, `trc_tournament_fixtures` (bracket node keys matching `brackets.ts`: `U1-0`, `L1-0`, `GF`, `3P`).
  - Game Show match controller wiring `startTurnQuestion`, `submitTurnAnswer`, `pressShowBuzzer`, `submitBuzzAnswer`, `eliminateLowestContestants` into Supabase Broadcast + Presence with configurable contestants (default 5), timers, and final duel.
- **Frontend**:
  - Live Interactive Bracket Viewer (adapted from MIT `LeagueCircuit` `BracketView.tsx` in Obsidian Gold styling).
  - Quiz Game Show Stage UI (5-podium layout, turn countdown, armed/locked false-start buzzer indicator, elimination & final duel transitions).
- **Acceptance & Tests**:
  - End-to-end 16-player qualification heats -> quarterfinals -> semifinals -> finals progression; buzzer false-start lock & steal scoring verified via Vitest + multi-client Postgres harness.

---

## Phase 4 — Three Distinct 2D Games + Penalty Clash (Week 6–8)

*Builds on verified foundations: `src/lib/games/{penalty-clash,dice-race,drop-zone,roll-and-drop}.ts`.*

- **Deliver 4 Completely Separate Selectable Game Modes** (never collapsed into one):
  1. **Penalty Clash** (`/arena/penalty-clash`): Quiz role assignment (`assignPenaltyRolesFromQuiz`), hidden 9-zone simultaneous selection UI, and lightweight HTML5 Canvas renderer reusing `CarlosSardo/padishooter89`'s 800x600 perspective pitch & goal (`PADI_SHOOTER_89_STAGE`, TRC clan kits only — zero third-party football club names). Strict on-target rules (0 misses, center-hold save vs center-move goal).
  2. **Dice Race** (`/arena/dice-race`): Quiz-unlocked rolls (`unlockDiceRollFromQuiz`), 1–100 SVG numbered board with snakes & ladders, synchronized token movement.
  3. **Drop Zone** (`/arena/drop-zone`): Quiz-earned tokens (`awardDropZoneTokens`), 5-lane deterministic 2D coin-pusher shelf canvas/SVG visualization, multiplier pockets.
  4. **Roll & Drop** (`/arena/roll-and-drop`): Two-phase hybrid (dice roll sets drop count & golden multiplier -> player chooses lanes on deterministic coin-pusher deck).
- **Acceptance & Tests**:
  - Identical state replay between server snapshot and spectator streams across all 4 games; Penalty Clash 81-case rule verification + quiz speed tiebreak + both-wrong no-penalty flow.

---

## Phase 5 — Universal Live Arena, Broadcast Spectator Engine & Low-Data Mode (Week 8–10)

*First-release requirement; builds on `src/lib/arena/{events,projection}.ts` and frontend fixes from `TRC_ARCHITECTURE_AUDIT.md §6`.*

- **Backend & Realtime**:
  - Dedicated Live Arena Hub (`/arena` + `/live` unification): Currently Live, Upcoming, Featured, Tournament Stages, Finals, Replays, Completed Results.
  - Supabase Realtime **Broadcast + Presence** room engine (`arena:match:{id}`): audience counts, authorised commentators, live commentary stream, moderated spectator chat (persisted mutes/slow-mode), reactions, configurable `broadcast_delay_ms` gating, and active-tournament replay spoiler suppression.
  - Communications upgrade: Global `/sw.js` registration + chunk caching, multi-device Web Push loop (`worker-http.ts`), batched worker (`limit: 100` concurrent chunking), and Realtime `trc_notifications` inbox badge.
- **Frontend Dual Modes**:
  - **Full Broadcast View**: 2D animated canvas/SVG stages, Web Audio chiptune cues (muted toggle), sponsor break banners, commentary & chat drawer.
  - **Low-Data View**: Toggleable (and auto-suggested on `Save-Data` / slow connection); consumes same `ProjectedMatchState` with `mode: "low_data"`, drops particles/animations/confetti/sound/images, <5 KB deltas, `loading="lazy"` / `next/image` everywhere, CSS Tailwind v4 cascade fix (`globals.css`), `prefers-reduced-motion` support, reconnect resync banner (`dedupeAndOrderEvents`).
- **Acceptance & Tests**:
  - Reconnect + missed-sequence gap recovery test; hidden-data audit proving zero leaked answers/zones under delayed & live spectating; mobile viewport (`390x844`) Playwright smoke suite across all routes.

---

## Phase 6 — Advertising, Sponsorship & Reconciled Prize-Funding Ledger (Week 10–11)

*Builds on `src/lib/monetization/prize-funding.ts` & existing `trc_sponsors` + `trc_coin_post_transaction`.*

- **DB Migration**:
  - Add `'ad_prize_reserve'` to `trc_coin_accounts.account_kind` CHECK constraint and seed `platform:trc_coin:ad_prize_reserve`.
  - Add `trc_sponsor_campaigns` (principal/supporting tiers, category exclusivity, flight dates, admin approval, placement allowlist) + `trc_ad_revenue_settlements` + `trc_prize_funding_reserves` (`projected -> earned_unreconciled -> reconciled -> reserved -> prize_funded -> winners_verified -> payout_posted`).
  - Add invalid-traffic deduplication (`trc_ad_traffic_dedup` or Redis/Postgres sliding window) enforcing `tabVisible === true` and per-viewer cooldowns.
- **Integration**:
  - Unify `ad_campaigns` + `trc_sponsors` + `trc_promotional_campaigns` sponsorship funding into all competition types (Raffles, Quizzes, Game Shows, 2D Games, Penalty Clash, Box Battles).
  - Hard enforce UI placement policy: zero ads inside `FORBIDDEN_GAMEPLAY_SURFACES`; render sponsor breaks only on dashboards, lobby/waiting rooms, round breaks, results, podiums, and leaderboards.
  - Payout winners via `trc_coin_post_transaction` into `user:<uid>:trc_coin:withdrawable_prize`.
- **Acceptance & Tests**:
  - Ledger concurrency & invariant suite verifying: projected revenue cannot set `prize_funded = true`; zero net coin minting; reconciled->reserved->funded->payout sums to 0 across all accounts; `trc_coin_reconcile_supply()` stays `balanced = true`.

---

## Phase 7 — Bounded AI Services (Week 11–12)

*Builds on `src/lib/ai/guardrails.ts`.*

- **DB & Backend**:
  - `trc_ai_usage_logs` & `trc_ai_response_cache` tables; server-only `POST /api/ai/*` routes gated by `evaluateAiPolicy()` (`DEFAULT_AI_QUOTA_CONFIG` enabled via server env only).
  - Implement server `AiProviderAdapter` (HTTP to Gemini / OpenAI / Anthropic) for:
    1. Post-match player explanations & study recommendations (strictly `matchStatus === "completed"`).
    2. Staff editorial assistant: question drafting (`review_status = 'draft'` mandatory!), duplicate family clustering, source/fact-check prompts, event announcement copy, moderation flagging (no auto-bans).
- **Acceptance & Tests**:
  - Policy & security tests proving live-match queries return 403, AI-drafted questions cannot enter `trc_questions` as `approved`, daily user & global caps fail closed with graceful fallback, and zero unrestricted chatbot or flyer generation exists.

---

## Phase 8 — Mobile Release Hardening & Production Go-Live (Week 12+)

- Close all items in `docs/finance/PRODUCTION_GO_LIVE_CHECKLIST.md` (Paystack & Korapay sandbox E2E, manual wholesale rehearsal, weekly cron verification, staging concurrency run).
- Add Android release keystore signing (`signingConfigs`) + `.aab` build + release artifact publishing in `.github/workflows/android-apk-release.yml`; evaluate iOS Capacitor native push/offline polish before App Store submission.
- Enable ESLint + `@testing-library/react` + Playwright CI gates.
