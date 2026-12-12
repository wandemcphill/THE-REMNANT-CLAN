# TRC Implementation Roadmap (Post-Handover)

> **2026-12-12 update.** Historical Phases 0–8 below document the 2026-12-10 stabilization baseline on `trc-gemini-handover-2026-12-10`; active work now lives on **`feat/trc-social-gaming-expansion`** (`20261293`–`20261300`). See **Social Gaming Expansion Phases** at the bottom and [docs/WHOLE_APPLICATION_INTEGRATION_MAP.md](docs/WHOLE_APPLICATION_INTEGRATION_MAP.md).

**Baseline Handover Branch (Superseded):** `trc-gemini-handover-2026-12-10` -> **Current Expansion Branch:** `feat/trc-social-gaming-expansion`  
**Target Builder:** Grok in Cursor  
**Core Rule:** Preserve existing TRC users, auth, financial ledger, Paystack/Korapay flows, permissions, and raffle business rules throughout every phase.

---

## Phase 0 — Mandatory Pre-Expansion Stabilization & Integrity Fixes (CORE & TAIL COMPLETE LOCALLY)

*Live catch-up `20261264`–`20261269` is ALREADY applied & verified on live Supabase (`jjpuqygbteoqeutgvuab`). Core SQL & app P0/P1 fixes (`20261270` + `f2e8e2b`) AND Phase 0 tail hardening (`20261271` + `7a456bf` + `2a226af`) are now committed and test-verified locally on `trc-gemini-handover-2026-12-10`, awaiting PR review & live promotion.*

### Parallel Workstream P0-A: Database & Financial Integrity (SQL Migrations)
1. **Completed Live (`jjpuqygbteoqeutgvuab`)**: `20261264`–`20261269` applied & verified read-only. **Owner action required: rotate the exposed live DB password in Supabase Dashboard immediately.**
2. **Completed Locally on Branch (`20261270` + `20261271`, verified `100/100` replay, `13/13` P0 + `3/3` tail PASS) — Promote via PR Review**:
   - **D1 (`trc_p2p_create_order`, `expire`, `admin_resolve`)**: Debits/refunds `user:<uid>:trc_coin:withdrawable_prize` when `direction = 'user_sells'`. *(Confirm no conflicting live open `user_sells` orders before applying live.)*
   - **D2 (`trc_coin_reconcile_supply()`)**: Sums all non-contra buckets (`user_promotional_wallets`, `user_withdrawable_prize_wallets`, `promotional_allocation`, `company_sponsor_wallets`, `other_non_contra`).
   - **D3 (`trc_raffle_*`)**: Decouples `publish_seed_commit` & `sponsor_contribute` from freezing fee; freezes `fee_frozen_at` ONLY on ticket #1; locks `trc_raffle_set_fee_bps` to owner-only + `(500, 1000, 1500, 2000)`; copies `audience_scope` in weekly generator.
   - **D4 (`trc_raffle_cancel_refund_draw`)**: Refunds promo->promo and ord->ord, skips 0-fee legs, uses per-order unique refs, refunds company + personal sponsors (`raffle_sponsorship_refund` event).
   - **D6 (`trc_trader_profiles_select` + `trc_list_approved_trader_cards`)** & **D7 (`trc_coin_fund_promotional_allocation`)**.
   - **Security, Points & Realtime (`20261270` + `20261271`)**: `trc.trusted_rpc='1'` added to `enter_clan_giveaway`, `draw_giveaway_winners` (+ `service_role`), `complete_clan_mission`, `private.reward_birthday_wish`, `private.sync_box_votes_count`; `submit_quiz_answer` locked to `status='live'` + active `sort_order`; `quiz_scores_write_staff` updated for affiliate staff; all 5 Realtime tables ensured; `search_path=''` fixed on 2 functions.
   - **Buyback & Live Chat Mutes (`20261271`)**: Delegate `max_transaction_amount` / `approval_threshold` checks added to `trc_coin_confirm_buyback_payment`; idempotent `trc_coin_cancel_buyback_order` RPC added; `public.trc_live_chat_mutes` table + `live_chat_insert` RLS mute check added.
3. **Remaining Phase 0 DB / Ops Tail**:
   - Confirm `trc_coin_finance_settings` (`payment_mode` is currently `'automatic'` live) with owner and schedule `recoverStaleWholesaleOrders`.

### Parallel Workstream P0-B: Backend Routes, Tracking & Finance UI Fixes
1. **Completed Locally on Branch (`f2e8e2b`, `7a456bf`, `2a226af`, `bbf0395`)**:
   - **Finance, Payments & Idempotency**: Fixed **D5** `/admin/finance` columns + **D3** owner 5/10/15/20% fee selector + **`RaffleSponsorContributeCard` (`trc_raffle_sponsor_contribute`)**, **`POST /api/finance/wholesale/recover`** (`recoverStaleWholesaleOrders`), **D6** safe trader card RPC (`marketplace-offers.ts`), **D8** Korapay case-insensitive HMAC + parameterized queries + event audit + Paystack `.upsert()` + live `getWholesaleSellRateNgn()`, **D10** nonce idempotency keys on `MarketplaceClient` & `TreasuryAdminClient`, **D11** UIs on `TraderBuybackClient` (cancel order), `TraderWholesaleClient` (manual order creation + evidence submission), and `TreasuryAdminClient` (promo top-up, treasury delegation grant/revoke, trader buyback desk, manual wholesale approve), **D12** KYC reviewer role + `/api/upload` `trader_kyc` block + `verify-battle-video` `CLOUDINARY_URL` parsing.
   - **DM Parity, Comms, Perf & PWA**: `20261246` DM alignment (`messages/page.tsx`, `DirectMessagesClient.tsx`, `profile/[username]/page.tsx`); staff-only TikTok SSR sync (`gifters`, `profile`); admin-gated `dashboard` count queries; signed-in `state_of_origin` + `affiliate_member_counts()` in `directory`; DB-persisted mute/unmute (`ModeratorDesk`); `/clinic` Blast Push via `/api/automation/go-live-blast`; concurrent batched comms worker (`<= 100` claims / 10-wide concurrency); **`NotificationInboxBadge`** + `/notifications` footer link; **`ThemeSwitcher`** sidebar flip; `PageChrome` `EmptyState` delegation; `NightlyRecap` session note; fixed `/marketplace/buy` alert link; full `CommandPaletteModal` route indexing; 3 lazy `.then()` RPCs; `globals.css` `@layer components` + `prefers-reduced-motion`; global `/sw.js` reg + `/_next/static/` cache-first + `notificationclick` navigate; multi-device Web Push fan-out; `DynamicAdStage` visibility & reduced-motion gating.
2. **Remaining Minor Optional Polish (Queued for Grok)**:
   - Schedule cron calling `POST /api/finance/wholesale/recover`, persist `/recap` likes/comments if desired, and replace raw `<img>` tags with `next/image`/lazy loading.
   - Restore live production web host (`theremnantclan.com`) & open GitHub PR so `.github/workflows/trc-pr-validation.yml` runs all 4 disposable Postgres 16 jobs (incl. Linux `--network host` `communications-integrity-db.mjs` + expanded `fresh-database-replay`).

### Phase 0 Acceptance Criteria & Tests
- Passing on latest branch code (`bb5e423`): `npm run lint` (`tsc --noEmit` exit `0`), `npx vitest run --testTimeout=15000` (`57/57` files, `284/284` tests PASS), `npm run build` (`95` routes / `92` generated pages PASS).
- Passing across **ALL 9 disposable Postgres 16 harnesses** (`task-1380` on `100/100` migrations): `replay-migrations`, `p0-integrity-fixes` (`13/13`), `phase0-tail` (`3/3`), `validate-expansion-draft` (`23/23` tables / `0` RLS violations), `raffle-concurrency` (`4/4`), `p2p-oversell` (`3/3`), `raffle-freeze-race` (`5/5`), `media-tiktok-integrity-db`, and `campaign-integrity-db` (`"failed": []`).

---

## Phase 1 — Shared Question Library, Naija Quiz & Exposure Engine (Week 1–2)

*Builds on verified foundations: `src/lib/arena/question-bank.ts` + draft SQL (`trc_question_families`, `trc_questions`, `trc_question_collections`, `trc_question_collection_items`, `trc_user_question_family_exposures`) in `docs/expansion/001_trc_expansion_schema_draft.sql`.*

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

*Builds on verified foundations: `src/lib/arena/{events,projection,match-orchestrator,server-service}.ts` (`ArenaMatchCoordinator`, `ArenaServerService`), `src/lib/games/quiz-arena.ts`, `src/lib/tournaments/brackets.ts`, and draft `trc_arena_*` tables in `docs/expansion/001_trc_expansion_schema_draft.sql`.*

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

*Builds on verified foundations: `src/lib/tournaments/brackets.ts`, `src/components/tournaments/TournamentBracketView.tsx`, `src/lib/games/{game-show,board-stage}.ts`, `src/components/games/QuizGameShowStage.tsx`, `ArenaServerService` (`src/lib/arena/server-service.ts`), and draft `trc_tournament*` tables in `docs/expansion/001_trc_expansion_schema_draft.sql`.*

- **DB & Backend**:
  - `trc_tournaments`, `trc_tournament_stages` (qualification heats, single/double elim, Swiss, round-robin, monthly championship), `trc_tournament_entries`, `trc_tournament_fixtures` (bracket node keys matching `brackets.ts`: `U1-0`, `L1-0`, `GF`, `3P`).
  - Game Show match controller wiring `startTurnQuestion`, `submitTurnAnswer`, `pressShowBuzzer`, `submitBuzzAnswer`, `eliminateLowestContestants` into Supabase Broadcast + Presence with configurable contestants (default 5), timers, and final duel.
- **Frontend**:
  - Live Interactive Bracket Viewer (`TournamentBracketView.tsx`, adapted from MIT `LeagueCircuit` pattern in Obsidian Gold styling).
  - Quiz Game Show Stage UI (`QuizGameShowStage.tsx` — 5-podium layout, turn countdown, armed/locked false-start buzzer CTA, elimination & final duel transitions).
- **Acceptance & Tests**:
  - End-to-end 16-player qualification heats -> quarterfinals -> semifinals -> finals progression; buzzer false-start lock & steal scoring verified via Vitest + multi-client Postgres harness.

---

## Phase 4 — Three Distinct 2D Games + Penalty Clash (Week 6–8)

*Builds on verified foundations: `src/lib/games/{penalty-clash,penalty-clash-stage,board-stage,dice-race,drop-zone,roll-and-drop}.ts`, `ArenaServerService` (`src/lib/arena/server-service.ts`), and dual-mode UI components `src/components/games/{PenaltyClashStage,DiceRaceStage,DropZoneStage}.tsx`.*

- **Deliver 4 Completely Separate Selectable Game Modes** (never collapsed into one):
  1. **Penalty Clash** (`/arena/penalty-clash`): Quiz role assignment (`assignPenaltyRolesFromQuiz`), hidden 9-zone simultaneous selection UI, and dual-mode stage (`PenaltyClashStage.tsx` + `penalty-clash-stage.ts`) adapting `CarlosSardo/padishooter89`'s 800x600 perspective pitch & goal (`PADI_SHOOTER_89_STAGE`, TRC clan kits only — zero third-party football club names). Strict on-target rules (0 misses, center-hold save vs center-move goal).
  2. **Dice Race** (`/arena/dice-race`): Quiz-unlocked rolls (`unlockDiceRollFromQuiz`), 1–100 SVG numbered board with snakes & ladders (`DiceRaceStage.tsx`), synchronized token movement.
  3. **Drop Zone** (`/arena/drop-zone`): Quiz-earned tokens (`awardDropZoneTokens`), 5-lane deterministic 2D coin-pusher deck (`DropZoneStage.tsx`), multiplier pockets.
  4. **Roll & Drop** (`/arena/roll-and-drop`): Two-phase hybrid (dice roll sets drop count & golden multiplier -> player chooses lanes on deterministic coin-pusher deck using `DropZoneStage` `hybridBanner`).
- **Acceptance & Tests**:
  - Identical state replay between server snapshot and spectator streams across all 4 games; Penalty Clash 81-case rule verification + quiz speed tiebreak + both-wrong no-penalty flow.

---

## Phase 5 — Universal Live Arena, Broadcast Spectator Engine & Low-Data Mode (Week 8–10)

*First-release requirement; builds on `src/lib/arena/{events,projection,match-orchestrator,server-service,supabase-store,spectator-shell-model}.ts` (`ArenaServerService`, `SupabaseArenaStore`, `buildFairReplayBundle`, `<5 KB` Low-Data snapshots), `LiveArenaSpectatorShell.tsx`, all 5 dual-mode UI stage components, draft `trc_arena_*` + `trc_get_arena_match_public_summary` RPC, `20261271` persisted mutes, and `TRC_ARCHITECTURE_AUDIT.md §6`.*

- **Backend & Realtime**:
  - Dedicated Live Arena Hub (`/arena` + `/live` unification): Currently Live, Upcoming, Featured, Tournament Stages, Finals, Replays, Completed Results.
  - Supabase Realtime **Broadcast + Presence** room engine (`arena:match:{id}`): audience counts, authorised commentators, live commentary stream, moderated spectator chat (persisted mutes/slow-mode), reactions, configurable `broadcast_delay_ms` gating, and active-tournament replay spoiler suppression.
  - Communications upgrade: Global `/sw.js` registration + `/_next/static/` chunk caching + `notificationclick` navigate (already completed locally), multi-device Web Push fan-out (already fixed in `worker-http.ts`), batched worker (`limit: 100` concurrent chunking), and Realtime `trc_notifications` inbox badge.
- **Frontend Dual Modes**:
  - **Full Broadcast View**: 2D animated canvas/SVG stages, Web Audio chiptune cues (muted toggle), sponsor break banners, commentary & chat drawer.
  - **Low-Data View**: Toggleable (and auto-suggested on `Save-Data` / slow connection); consumes same `ProjectedMatchState` with `mode: "low_data"`, drops particles/animations/confetti/sound/images, <5 KB deltas, `loading="lazy"` / `next/image` everywhere, CSS Tailwind v4 cascade & `prefers-reduced-motion` fixes (`globals.css`), reconnect resync banner (`dedupeAndOrderEvents`).
- **Acceptance & Tests**:
  - Reconnect + missed-sequence gap recovery test; hidden-data audit proving zero leaked answers/zones under delayed & live spectating; mobile viewport (`390x844`) Playwright smoke suite across all routes.

---

## Phase 6 — Advertising, Sponsorship & Reconciled Prize-Funding Ledger (Week 10–11)

*Builds on `src/lib/monetization/prize-funding.ts`, draft `ad_prize_reserve` + `trc_{sponsorship_entitlements,ad_revenue_settlements,prize_funding_reserves,ad_invalid_traffic_events}` in `docs/expansion/001_trc_expansion_schema_draft.sql`, and existing `trc_sponsors` + `trc_coin_post_transaction`.*

- **DB Migration**:
  - Add `'ad_prize_reserve'` to `trc_coin_accounts.account_kind` CHECK constraint and seed `platform:trc_coin:ad_prize_reserve`.
  - Add `trc_sponsorship_entitlements` (principal/supporting tiers, category exclusivity, flight dates, admin approval, placement allowlist) + `trc_ad_revenue_settlements` + `trc_prize_funding_reserves` (`projected -> earned_unreconciled -> reconciled -> reserved -> prize_funded -> winners_verified -> payout_posted`, enforced by DB CHECK constraint).
  - Add invalid-traffic deduplication (`trc_ad_invalid_traffic_events`) enforcing `tabVisible === true` and per-viewer cooldowns.
- **Integration**:
  - Unify `ad_campaigns` + `trc_sponsors` + `trc_promotional_campaigns` sponsorship funding into all competition types (Raffles, Quizzes, Game Shows, 2D Games, Penalty Clash, Box Battles).
  - Hard enforce UI placement policy: zero ads inside `FORBIDDEN_GAMEPLAY_SURFACES`; render sponsor breaks only on dashboards, lobby/waiting rooms, round breaks, results, podiums, and leaderboards.
  - Payout winners via `trc_coin_post_transaction` into `user:<uid>:trc_coin:withdrawable_prize`.
- **Acceptance & Tests**:
  - Ledger concurrency & invariant suite verifying: projected revenue cannot set `prize_funded = true`; zero net coin minting; reconciled->reserved->funded->payout sums to 0 across all accounts; `trc_coin_reconcile_supply()` stays `balanced = true`.

---

## Phase 7 — Bounded AI Services (Week 11–12)

*Builds on `src/lib/ai/{guardrails,provider}.ts` (`evaluateAiPolicy`, `AiGatewayService`, `HttpAiProviderAdapter`) and draft `trc_ai_{daily_budgets,usage_ledger,cache}` tables in `docs/expansion/001_trc_expansion_schema_draft.sql`.*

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

---

## Social Gaming Expansion Phases (Implemented on `feat/trc-social-gaming-expansion`, 2026-12-11)

- **Phases 0–3 (`20261293`–`20261295`, commit `edeb682`)**: Architectural reconciliation, canonical `profiles` social/privacy extension + image cropper + `PlayerProfileDrawer`, `/feed`, `/directory`, `trc_glicko2_v1` separate per-game `/leaderboards`, cross-game Player Level `0–70`, and Gifter Tier `0–6` foundation. **Local verification complete (`128/128` PG16 replay + `20/20` harness); live DB apply pending `supabase_mcp` sign-in.**
- **Phase 4 (`20261296`, commit `a67b591`, fix `e47401b`)**: Server-authoritative 2P/3P/4P CHASE engine (`Rules A–E`, 7 hot-seat Qs/stage, `options_canonical`, sudden death, disconnect/timeout/forfeit), 72 approved curated questions, `/chase` hub + `ChaseStage` inside `/arena/[matchId]`.
- **Phase 5 (`20261297`)**: `frimousse` + self-hosted English emoji dataset (`public/emoji-data/en/`), 57 original TRC Nigerian slang stickers (`pending_native_review` flagged for native verification), 12 static appreciation gifts, `/stickers` marketplace, gift-a-sticker-pack, cross-game `ReactionBar`, and `GiftPickerModal`.
- **Phase 6 (`20261298`, commit `3101069`)**: Reconciled `/messages` shared inbox, protected-role DM walls (`private.is_ordinary_member_role`), Stage `0–4` quotas & dual Stage 4 gate, 1/5/10-recipient 7d/permanent paid unlock passes, real `dm_escrow` -> `burned` Coin accounting (`trc_coin_reconcile_supply` balanced).
- **Phases 7–8 (`20261299`, commit `e2f603f`)**: `/challenge/[token]` opaque invites preserved across username+password `/auth`, server-verified `/api/accomplishments/from-match`, `next/og` PNG cards, `/results/[slug]` OG pages, and WhatsApp/X/Telegram/Facebook/Web Share/TikTok export fallback.
- **Phase 9 (`2cc15b5`, `e47401b`, `8904608`, `f3d7362`, `fbba46f`, `20261300`–`20261301`)**: 5 `clan_admin` operations desks (with full column-verified queries & inline pricing/moderation controls), live `trc_chase_config` + `trc_questions` DB runtime loading (`src/lib/games/chase-runtime.ts`), cross-game social/challenge/reaction wiring across Chase/Arena/Quizzes/Battles/Stickers, CORS-safe `/api/media/[provider]/[...key]` proxy, closest-skill Glicko-2 matchmaking + `useMatchmakingPulse`, responsive zero-overflow DMs + `trc_dm_expire_stale_requests()` cron/route (`20261300`), `20261301` security advisor hardening, Sovereign Tri-World UI polish, PR #311 green CI checks, and desktop & `390px` mobile browser verification. **Live DB `jjpuqygbteoqeutgvuab` applied & verified through `20261301`.** **Remaining post-merge ops items:** multi-account staging E2E on deployed host, native review in `/admin/stickers`, verify host env vars (`SUPABASE_SERVICE_ROLE_KEY`, `TRC_ARENA_DB_ENABLED=1`, `TRC_ARENA_RNG_SALT`), and **rotate live Supabase DB password**.
