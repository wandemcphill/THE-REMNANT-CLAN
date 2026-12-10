# TRC Architecture Audit & Integrated Target Design

**Branch:** `trc-gemini-handover-2026-12-10` (branched from `main` @ `8e9531ed6a2200fd1fd36c3fea59f026572a3ba1`)  
**Audit Date:** 2026-12-10  
**Scope:** Full-stack code-verified audit of `c:\Users\ayomc\Desktop\TRC` across application routing, auth/roles, Postgres/Supabase schema & RLS, financial ledger & payments, quizzes/battles/live/giveaways, advertising/sponsors/campaigns, communications/realtime, mobile/PWA/CI, and the integrated target architecture for the TRC interactive competition expansion.

> **Fact vs. Recommendation Legend:** Sections 1–4 state **Verified Facts** directly observed in source files, SQL migrations, build/test outputs, and tool logs. Sections 5–6 provide **Engineering Recommendations** and target architectural contracts backed by our foundational TypeScript modules in `src/lib/{arena,games,tournaments,monetization,ai}/`.

---

## 1. Current Verified Platform Architecture

### 1.1 Tech Stack & Build Pipeline
| Layer | Verified Implementation |
|---|---|
| **Web Framework** | Next.js `16.4.6` App Router + Turbopack (`next.config.ts`), React `19.3.1`, TypeScript `5.8.0` (`strict: true`), Tailwind CSS `4.3.5` (`@tailwindcss/postcss`) |
| **Routes & Handlers** | **63 App Router pages** + **26 API route handlers** + 4 metadata routes (`icon.png`, `manifest.webmanifest`, `robots.txt`, `sitemap.xml`) |
| **Auth / Request Proxy** | `src/proxy.ts` (Next.js 16 `proxy` convention; refreshes Supabase cookies via `supabase.auth.getUser()`, performs **zero** auth/role redirects — each RSC & API handler enforces its own gate) |
| **Database & Backend** | Supabase PostgreSQL 17 (`jjpuqygbteoqeutgvuab.supabase.co`), `@supabase/ssr@0.12.7`, `@supabase/supabase-js@2.119.2`, **`live_schema_baseline.sql` + 98 ordered SQL migrations (`20261130`–`20261269`) = 113 `public` base tables** |
| **Media Pipeline** | Primary upload via `POST /api/upload` (`sharp@^0.34.0` WebP normalization + byte-magic verification) -> Cloudinary / Cloudflare R2 (`@aws-sdk/client-s3`) / Supabase `trc-media` bucket; battle videos server-verified via `POST /api/upload/verify-battle-video` |
| **Payments** | Paystack (`src/lib/finance/providers/paystack.ts`, kobo) & Korapay (`src/lib/finance/providers/korapay.ts`, whole NGN integer) for **approved trader wholesale TRC Coin purchases only**, plus manual bank-transfer fallback |
| **Communications V2** | Multi-channel Postgres outbox (`trc_comm_messages` + `trc_notifications` + `trc_comm_preferences` + `trc_comm_phone_challenges`) dispatching via Resend (email), `web-push` (VAPID), Termii & Africa's Talking (SMS), Meta Cloud API (WhatsApp) |
| **Mobile & Distribution** | PWA (`src/app/manifest.ts` + `public/sw.js`) + Capacitor `8.6.3` (`android/`, `ios/`, `mobile-shell/` pointing at `CAPACITOR_SERVER_URL`) |
| **Testing & CI** | Vitest `3.2.7` (`environment: "node"`); GitHub Actions (`.github/workflows/trc-pr-validation.yml`) runs unit tests, `tsc --noEmit`, `next build`, fresh Postgres replay + concurrency tests, and 3 disposable Postgres integrity harnesses |

### 1.2 Authentication, Privacy & Role Hierarchy (Verified)
- **Username-Only Auth (`src/app/auth/page.tsx`, `src/lib/clan-config.ts`)**: `usernameToInternalAuthEmail(username)` maps usernames to `<sanitized>@members.theremnantclan.local`. No email, phone, or OAuth is collected at sign-up. Password recovery uses staff-mediated 8-char codes via `password_reset_requests` (`/admin/resets`, `20261202_staff_username_reset.sql`).
- **Column-Level Public Privacy (`20261247`, `20261249`, `src/lib/public-profile.ts`)**: `anon` has zero write grants and table-level `SELECT` revoked on `public.profiles`, re-granted strictly on 27 `PUBLIC_PROFILE_FIELDS` (hiding birthday day/month, loyalty points, raffle tickets, seal serial code, residence/origin state, referral data, and TikTok follower stats from `anon`). `/verify/[serial]` uses `SECURITY DEFINER` RPC `trc_verify_clan_seal` (`20261248`).
- **Roles (`ClanRole` in `src/types/database.ts`)**: `mumcy_imisi` (Owner), `chief_moderator`, `moderator`, `gifter`, `partner`, `affiliate`, `member` (plus booleans `is_subscriber`, `is_verified`, `is_destiny_helper`). Patron & Matron do not exist.
- **Profile Tamper Guard (`20261202`, `20261261`)**: Trigger `guard_profiles_before_update` silently reverts edits to 22 privileged profile columns unless `private.is_admin()` OR transaction GUC `trc.trusted_rpc = '1'`. *(Defect Alert: 4 RPCs/triggers omit this GUC — see §3.1!)*
- **Strict DM Boundary (`20261246`)**: DB `private.can_dm_pair` restricts 1-on-1 DMs solely to `mumcy_imisi <-> (chief_moderator, moderator, gifter, partner, affiliate)`. Zero member-to-member DMs.

### 1.3 Financial Ledger & Economy Architecture (Verified)
- **Single Authoritative Double-Entry Ledger (`20261205_trc_coin_ledger_foundation.sql`, `20261209_trc_phase4`, `20261219`)**:
  - Supply is fixed by singleton `trc_coin_opening_inventory` (`platform:trc_coin:treasury` `+qty`, `platform:trc_coin:opening_contra` `-qty`). Zero arbitrary minting.
  - `public.trc_coin_post_transaction(payload jsonb)` enforces `service_role` or `trc.finance_rpc = '1'`, zero-sum `postings`, idempotency key deduplication, stable UUID row locking (`FOR UPDATE` on `trc_coin_balance_projections`), non-negative balance checks (except `opening_contra`), and append-only triggers blocking updates/deletes.
  - **Three Member Wallet Classifications (`20261209_trc_phase4_wallet_classifications.sql`)**:
    1. `user:<uid>:trc_coin` (`user`) — **Ordinary TRC** (P2P buys, conversions, raffle entries, gifts).
    2. `user:<uid>:trc_coin:promotional` (`user_promotional`) — **Promotional TRC** (daily 5 TRC claim, approved promo campaign rewards; raffle entries only, non-withdrawable, non-giftable).
    3. `user:<uid>:trc_coin:withdrawable_prize` (`user_withdrawable_prize`) — **Withdrawable Prize TRC** (raffle winnings, gift receipts; convertible 1:1 to Ordinary via `trc_coin_convert_prize_to_ordinary`, intended for trader P2P sell per `wallet-rules.ts` — *currently broken in SQL D1!*).
  - **Company Sponsor Accounts (`20261219`)**: `company:<sponsor_id>:trc_coin` (`company`), funded only by `mumcy_imisi` (`trc_company_treasury_admin_fund`), spendable today **only** on raffle sponsorships (`trc_raffle_sponsor_contribute`).

---

## 2. Verification Matrix: Non-Negotiable TRC Business Rules (Code vs. Spec)

| # | Established TRC Rule | Code / SQL Evidence | Status | Verified Gap / Discrepancy |
|---|---|---|---|---|
| **1** | **7 daily draws** | `trc_raffle_templates` (`weekday` 1–7, Mon–Sun, `20:00 Africa/Lagos`, sales close `T-1h`); `trc_raffle_generate_weekly_instances` (`15 0 * * *` cron) | **Verified** | 7 orphan null-schedule rows seeded in `20261205:143-152` still queried on `/raffle`; `20261265` `audience_scope` omitted by generator |
| **2** | **Entry amounts: ₦100, ₦500, ₦700, ₦1,000, ₦3,000, ₦5,000, ₦10,000** | `20261206_trc_delegation_rls_schedule.sql:166-195` (`100, 500, 700, 1000, 3000, 5000, 10000` TRC = 1:1 NGN face values across Mon–Sun) | **Verified** | None (1 draw/weekday across 7 days; max 10 tickets/user/draw) |
| **3** | **Wholesale sale to traders at ₦0.80** | `trc_coin_finance_settings.wholesale_sell_rate_ngn = 0.80` (`20261205:40`); Paystack + Korapay whole-NGN mult-of-5 checks | **Verified (Paused)** | `wholesale.ts:28` & `checkout/route.ts:61` hardcode `"0.80"`; stale 45m reservations lack a scheduled recovery route (`recoverStaleWholesaleOrders`) |
| **4** | **Users obtain/trade via authorised traders (no invented user buyback)** | P2P Escrow on `/marketplace/{buy,sell}`; `trc_coin_buyback_orders` strictly checks `trc_trader_profiles.status = 'approved'` | **Verified (Partial Bug)** | **D1 (P0)**: `trc_p2p_create_order` (`user_sells`) debits Ordinary TRC instead of `withdrawable_prize`; trader buyback lacks cancel RPC & admin UI |
| **5** | **Daily manual claim = 5 TRC (not auto)** | `trc_daily_promotional_claims` (`check (amount = 5)`); `trc_claim_daily_promotional` (`20261256:155-235`); manual CTA on `/wallet/claim` | **Verified** | `platform:trc_coin:promotional_allocation` has no funding RPC/UI (`0` initial balance fails with `exhausted`); **D4** raffle cancel launders promo->ordinary |
| **6** | **Claimed promotional balance non-withdrawable** | Credited to `user:<uid>:trc_coin:promotional`; blocked from gifting (`trc_send_gift`) & conversion; raffle-entry only | **Verified** | **D4**: `trc_raffle_cancel_refund_draw` refunds mixed/promo tickets to Ordinary TRC |
| **7** | **Raffle winnings -> separate withdrawable prize balance** | `trc_raffle_settle_draw` (`20261259:197-210`) credits `user:<uid>:trc_coin:withdrawable_prize` | **Verified** | **D1**: Members cannot sell `withdrawable_prize` directly to traders without fixing `trc_p2p_create_order` |
| **8** | **Default fee 10%, configurable 5/10/15/20%, frozen on 1st ticket** | `platform_fee_bps` defaults `1000`; cumulative fee accounting in `trc_raffle_buy_tickets` | **BROKEN (D3)** | Generator calls `publish_seed_commit` (`20261258:246-252`) which **immediately freezes fee before any ticket is sold**; allows `0..5000` (not `{500,1000,1500,2000}`); permits `is_staff()`; zero UI |
| **9** | **Trader workflows & KYC** | Private `trc-trader-kyc` bucket (`20261242`–`20261243`), offer bounds/cooldowns, escrow lifecycle | **Verified (Gaps)** | **D6**: `trc_trader_profiles_select` exposes approved trader `contact_json`/`legal_name`/`settlement_json` to all `authenticated` users; **D12**: `/api/finance/kyc/document-url` blocks staff reviewers |
| **10** | **Owner vs delegated admin transfers** | `private.is_platform_owner()` (`mumcy_imisi`) vs `trc_coin_treasury_permissions` (`approval_threshold`, daily exposure lock); `isClanAdmin()` excluded from treasury | **Verified** | Treasury permission grant/revoke has SQL RPCs (`20261205`) with no UI; `trc_coin_confirm_buyback_payment` skips delegate limits |
| **11** | **Manual payment fallback** | `payment_mode = 'manual'` + `trc_coin_submit_manual_purchase_evidence` + `trc_coin_approve_manual_purchase` | **SQL Only** | **D11**: No frontend UI for manual wholesale order creation, evidence upload, or admin approval |
| **12** | **Paystack & Korapay intact** | Signature HMAC-SHA512 / SHA-256 + server verify + ledger settle | **Verified (Gaps)** | **D8**: Korapay webhook still uses `.or(...)` interpolation, skips case-insensitive HMAC normalization, doesn't log ignored events; Paystack retry error path can hit unique violation |

---

## 3. Verified Critical & High-Priority Defects in Current Codebase

All defects below were observed directly in code during this audit:

### 3.1 Financial & Database Integrity Defects (`Workstream 2`)
1. **D1 (P0) — `trc_p2p_create_order` debits wrong member bucket (`20261208_trc_phase82_marketplace_inventory.sql:390-411,537-542,652-660`)**: Debits/refunds `user:<uid>:trc_coin` (Ordinary) instead of `user:<uid>:trc_coin:withdrawable_prize` (Withdrawable Prize), contradicting `src/lib/finance/wallet-rules.ts:9-11` and `WalletClient.tsx:168-169`.
2. **D2 (P0) — Stale `trc_coin_reconcile_supply()` (`20261205_trc_coin_ledger_foundation.sql:660-749`)**: Omits `user_promotional`, `user_withdrawable_prize`, `promotional_allocation`, and `company` account kinds, causing false `balanced = false` once any claim, payout, or sponsor funding executes.
3. **D3 (P0) — Premature Raffle Fee Freeze + Wrong Range (`20261256:690-705`, `20261258:246-252`, `20261213:116-155`)**: `trc_raffle_generate_weekly_instances` calls `trc_raffle_publish_seed_commit`, freezing `fee_frozen_at` before ticket #1; `trc_raffle_set_fee_bps` accepts `0..5000` instead of `{500,1000,1500,2000}`, permits `is_staff()`, and has no UI.
4. **D4 (P0) — `trc_raffle_cancel_refund_draw` 4-bug cluster (`20261258_raffle_drop_seed_cipher_writes.sql:46-67`)**: Refunds promotional tickets as Ordinary TRC; leaves `trc_raffle_sponsorships` unrefunded; crashes on zero-amount fee posting; and collides on `UNIQUE(reference)` when a user bought >=2 orders in the draw.
5. **D5 (P0) — `/admin/finance` Broken Raffle Query (`src/app/admin/finance/page.tsx:52-57`)**: Selects non-existent `label` and `algorithm_version` (actual column: `selection_algorithm_version`), silently showing `"No raffle draws on the ledger."`.
6. **D6 (P1) — Approved Trader PII Exposure via RLS (`20261205_trc_coin_traders_treasury.sql:809-815`)**: `authenticated` can select `legal_name`, `address`, `contact_json`, `settlement_json` on all approved rows.
7. **D7 (P1) — No Funding Path for `platform:trc_coin:promotional_allocation` (`20261209_trc_phase4`, `20261256:181-189`)**: Starts at 0; claims fail with `promotional allocation exhausted` until topped up via `service_role`.
8. **D8 (P1) — Korapay Webhook Hardening Parity (`src/app/api/webhooks/korapay/route.ts:38-49`, `src/lib/finance/providers/korapay.ts:197`)**: Unpatched `.or(...)` string interpolation and case-sensitive hex signature comparison.
9. **D9 (P0/P1) — Live Apply Blocked (`20261264`–`20261269`)**: Pending live DB apply (requires rotated `TRC_DATABASE_URL`). Leaves live DB without `trc_notify` lockdown (`20261269`), `22P02` enum fix (`20261268`), PIN winner SELECT fix (`20261264`), `trc-media` bucket (`20261266`), sponsor follow fix (`20261267`), and `audience_scope` (`20261265`).

### 3.2 Core App, Security & Expansion-Readiness Defects (`Workstream 1`)
10. **Silent Profile-Guard Reverts Across 4 Points/Tickets Functions**: `enter_clan_giveaway` (`20261241:74-86`), `complete_clan_mission` (`live_schema_baseline.sql:1874-1909`), `private.reward_birthday_wish` (`live_schema_baseline.sql:1731-1745`), and `private.sync_box_votes_count` (`live_schema_baseline.sql:1747-1764`) mutate `loyalty_points` / `raffle_tickets` without setting `trc.trusted_rpc = '1'`, so `guard_profiles_before_update` silently reverts them for all non-admins (granting infinite free giveaway ticket entries once balance >= cost!).
11. **Quiz Answer-Ahead Exploit (`20261130_full_tiktok...sql:614-642`)**: `submit_quiz_answer` checks `s.question_open` only, not `q.sort_order = s.current_question_index` or `s.status = 'live'`. Since `/quizzes` ships all `quiz_questions` IDs to the client upfront (`src/app/quizzes/page.tsx:30-33`), any user can harvest points on future questions.
12. **Affiliate Oral Quiz Scoring Blocked by RLS (`20261130_full_tiktok...sql:571`)**: `quiz_scores_write_staff` checks `private.is_staff()` only, missing `private.is_affiliate_staff(...)`.
13. **PostgREST Lazy-Thenable Bug**: `MovieTrailersClient.tsx:220`, `HomeTrailerSpotlight.tsx:55`, and `AffiliateDetailClient.tsx:285` call `void supabase.rpc(...)` without `.then()` / `await` — HTTP calls never execute.
14. **KYC Upload Route Leak (`src/lib/upload-policy.ts:10`, `src/app/api/upload/route.ts:148-355`)**: Accepts `purpose = "trader_kyc"` on the public media upload endpoint instead of forcing `/api/finance/kyc/upload`; `verify-battle-video/route.ts:9-15` ignores `CLOUDINARY_URL`.
15. **DM Policy UI-vs-DB Drift**: `messages/page.tsx:212-316`, `DirectMessagesClient.tsx:779-785`, and `profile/[username]/page.tsx:156-204` still render Tier 2/3 affiliate DM contacts blocked by `20261246`.
16. **Disconnected / Ephemeral Features**: `/recap` (`NightlyRecap.tsx`) likes/comments are pure client `useState`; `ModeratorDesk.tsx` mute is client-only `useState`; `/clinic` "Blast Push" never triggers `trc_comm_fanout`; `/directory` omits `state_of_origin` and breaks affiliate filter for non-staff after `20261262`; `/gifters` triggers 5 failing SSR TikTok scrapes/RPCs on every signed-in page load because `tiktok_synced_at` is omitted from `PUBLIC_PROFILE_COLUMNS`.

### 3.3 Realtime, Communications & Frontend Defects (`Workstream 5 & 6`)
17. **Realtime Publication Mismatch**: 4 client-subscribed tables (`dm_messages`, `live_chat_messages`, `birthday_wishes`, `coin_cashout_requests`) are **missing** from `supabase_realtime` in repo SQL migrations; `trc_notifications` is unsubscribed.
18. **Tailwind v4 CSS Cascade Bug (`src/app/globals.css:429-447`)**: Unlayered `.trc-card p { font-size: 0.875rem; }` overrides `@layer utilities` (`text-2xl`, `text-3xl`, `text-xs`), crushing metric numbers inside cards to `14px`.
19. **PWA / Push Registration Gap (`src/components/pwa/InstallAppModal.tsx:28` vs `CommunicationPreferences.tsx:127`)**: `/sw.js` is only registered on `/download`, causing Web Push subscription on `/notifications` to hang if `/download` was never visited; `worker-http.ts:75-85` `.limit(1)` breaks multi-device Web Push; `pg_cron` sequential loop caps outbox at 25 msgs/min (`1,500/hr`).
20. **Low-Data & Motion Gaps**: 43/44 `<img>` elements are raw unoptimized non-lazy `<img>`; zero `prefers-reduced-motion` support; `DynamicAdStage` fires an RPC every 9.2s even in background tabs; `LiveDashboardClient` and `BirthdayCelebrationSection` do N+1 `profiles` REST lookups per incoming Realtime row; `RootLayout` + `proxy.ts` + `page.tsx` execute 3 sequential `auth.getUser()` calls per `/` visit; production web host (`theremnantclan.com`) currently returning 502/500/DNS errors per `docs/COORDINATION.md`.

---

## 4. Verified Connections Across Frontend, Backend, Database & External Services

```
Browser / Capacitor WebView
  ├─► src/proxy.ts (cookie refresh via supabase.auth.getUser)
  ├─► App Router RSC Pages (63 routes) ──► @supabase/ssr server client ──► Postgres 17 (RLS + SECURITY DEFINER RPCs)
  ├─► Client Components (83 files)
  │     ├─► Direct PostgREST / RPCs (e.g. trc_box_cast_vote, trc_raffle_buy_tickets, trc_p2p_*, submit_quiz_answer)
  │     └─► Supabase Realtime (12 postgres_changes channels; 0 Broadcast/Presence today)
  └─► Next.js API Route Handlers (26 routes)
        ├─► /api/upload + /api/upload/verify-battle-video ──► Cloudinary / R2 S3 / Supabase `trc-media`
        ├─► /api/finance/wholesale/checkout + /api/webhooks/{paystack,korapay} ──► Paystack & Korapay APIs ──► service_role `trc_coin_settle_purchase_order`
        ├─► /api/finance/kyc/{upload,document-url} ──► Private `trc-trader-kyc` bucket (120s signed URLs + audit event)
        ├─► /api/automation/{sync-tiktok,live-gift,go-live-blast,tiktok-publish} ──► TikTok scrape/API + `trc_comm_fanout`
        └─► /api/communications/{worker,dispatch,phone,push/subscribe,webhooks/*} ──► Resend / VAPID / Termii / Africa's Talking / Meta WhatsApp
```

---

## 5. Recommended Integrated Expansion Architecture

**Architectural Principle:** One unified TRC Next.js + Supabase platform. Zero duplicate user accounts, zero duplicate wallets, zero separate microservices or extra databases. Every new game, show, tournament, ad campaign, and AI module plugs into existing `profiles`, `trc_coin_post_transaction`, `trc_sponsors`, `trc_notifications`, and `trc_comm_messages` through shared interfaces.

### 5.1 Subsystem Boundaries & Responsibilities

| Responsibility | Canonical Layer & Tables / Contracts |
|---|---|
| **Identity & Access** | Existing `auth.users` + `profiles` + `guard_profiles_before_update` + `trc_coin_treasury_permissions` |
| **Financial Ledger & Prizes** | Existing `trc_coin_post_transaction` + new `platform:trc_coin:ad_prize_reserve` account kind (`src/lib/monetization/prize-funding.ts`) -> `prize_payable` -> `user:<uid>:trc_coin:withdrawable_prize` |
| **Question Library & Exposure** | New normalized `trc_questions` (with `question_family_id`, `review_status`, `valid_from/until`, `source`, `provenance`, `language`), `trc_question_collections` (`naija_quiz` tagged onto global categories), `trc_user_question_family_exposures` (`UNIQUE (user_id, question_family_id)`), verified by `src/lib/arena/question-bank.ts` |
| **Match Orchestration & Rules** | Shared `trc_arena_matches` + `trc_arena_participants` + `trc_arena_events` (append-only `seq`-ordered event log) dispatching by `game_type` to deterministic server engines (`quiz_arena`, `quiz_game_show`, `dice_race`, `drop_zone`, `roll_and_drop`, `penalty_clash`, `box_battle`) in `src/lib/games/*` |
| **Tournament Progression** | Shared `trc_tournaments`, `trc_tournament_stages`, `trc_tournament_entries`, `trc_tournament_fixtures` driven by `src/lib/tournaments/brackets.ts` (adapted from MIT `LeagueCircuit`) |
| **Universal Live Arena & Spectator** | One Supabase Realtime **Broadcast + Presence** room (`arena:match:{id}`) fed ONLY by sanitized `projectMatchStateForViewer` & `filterEventsForSpectator` (`src/lib/arena/projection.ts`), supporting `full_broadcast` and `low_data` modes, configurable `delay_ms`, commentators, moderated chat (`trc_arena_chat_bans`), and fair replays |
| **Advertising, Sponsors & Prize Funding** | Unified `trc_sponsors` + `trc_ad_campaigns` + `trc_ad_revenue_settlements` + `trc_prize_funding_reserves` (`src/lib/monetization/prize-funding.ts`); invalid-traffic dedup; placement policy blocking active gameplay |
| **Notifications** | Existing V2 Communications Hub (`trc_comm_fanout`, `trc_notifications`) upgraded with Realtime inbox updates, multi-device Web Push, global `/sw.js`, and batched worker dispatch |
| **Bounded AI Services** | Server-only Route Handlers gated by `evaluateAiPolicy` (`src/lib/ai/guardrails.ts`) -> provider-agnostic `AiProviderAdapter` (HTTP to Gemini/OpenAI/Anthropic/LiteLLM), hard daily budgets, response caching, strict `"draft"` enforcement on questions |

### 5.2 Realtime & Low-Data Architecture (Recommended)
1. **Move Live Arena rooms off raw table `postgres_changes` N+1 triggers onto Server-Broadcasted Sanitized Projections**:
   - Game-mutation Route Handlers / Edge Functions advance state in Postgres inside a single transaction, persist the `ArenaEventEnvelope` to `trc_arena_events` (including pre-computed `visible_at`), and publish the sanitized public diff over Supabase Realtime **Broadcast** (`arena:match:{id}`).
   - When `broadcast_delay_ms > 0`, delayed spectators read `trc_arena_events WHERE visible_at <= now()` or subscribe to a delayed broadcast channel — guaranteeing zero secret leakage (`correctIndex`, `shooterZone`, `keeperZone`, unrevealed answers).
   - **Reconnect & Duplicate Guard**: Clients track `lastAckSeq`; on `online`/`visibilitychange`/channel `SUBSCRIBED`, `dedupeAndOrderEvents()` detects `missingSeqRanges` and fetches a compact snapshot via `/api/arena/matches/[id]/snapshot` while `ActionDeduplicator` keys every player action by `clientActionId`.
   - **Full Broadcast vs. Low-Data View**: Both renderers consume the exact same authoritative `ProjectedMatchState` & `ArenaEventEnvelope`. `low_data` strips `visualHints` (confetti, camera shake, audio cues, 60fps canvas particle bursts), suppresses non-essential images, and renders crisp text/SVG boards under 5 KB per match update.

---

## 6. Function-Specific Frontend UI/UX & Low-Data Redesign Plan (For Grok)

*Do not do superficial reskinning — execute these targeted functional UI fixes alongside expansion screens:*

1. **Fix Tailwind v4 Typography Override (`src/app/globals.css:429-447`)**: Wrap `.trc-card p`, `.trc-card li`, `.trc-card .text-xs` inside `@layer components { ... }` so utility sizes (`text-2xl`, `text-3xl`, `text-xs`) work cleanly on metric cards.
2. **Unify `EmptyState` & Design Tokens (`DESIGN.md` vs `PageChrome.tsx` / `StatePrimitives.tsx`)**: Remove the duplicate `EmptyState` in `src/components/layout/PageChrome.tsx:51`, migrate its 5 callers to `src/components/ui/StatePrimitives.tsx`, and reconcile `.trc-btn-primary` / `.trc-list-row` vs `.trc-gold-btn` / `.trc-row` in `DESIGN.md`.
3. **Fix Navigation IA & Missing 28 Routes**: Add a persistent role-aware navigation drawer / hub index + unread `trc_notifications` badge in `AppShell.tsx` / `TopAdvertiserBar.tsx` (fixing DM pill -> `/messages` and footer `/alerts` -> `/notifications`); index `/messages`, `/trader/*`, `/wallet/campaigns`, `/admin/*` in `CommandPaletteModal.tsx`; flip `ThemeSwitcher` popover upward inside sticky sidebar.
4. **Fix Low-Data / Mobile Performance Bottlenecks**:
   - Move `sw.js` registration & `beforeinstallprompt` listener from `/download` into global `AppShell` (or root provider), and update `sw.js` to cache static `/_next/static/*` chunks + fix `notificationclick` focus/navigation.
   - Replace `<img>` across feeds/avatars/galleries with `next/image` (or explicit `loading="lazy"` + width/height + Cloudinary/R2 thumbnail transforms).
   - Add `@media (prefers-reduced-motion: reduce)` CSS rules + `prefersReducedMotion` gate in `DynamicAdStage` and `GiftersSponsorsSwiper`, plus `document.visibilityState === "visible"` gating on ad rotation & impression RPCs.
   - Stop `RootLayout` + `proxy.ts` + `page.tsx` triple `auth.getUser()` calls and eliminate N+1 `profiles` queries in `LiveDashboardClient` and `BirthdayCelebrationSection`.
5. **Close Existing Screen Functional Gaps**:
   - Remove Tier 2/3 DM tabs in `DirectMessagesClient.tsx`, `messages/page.tsx`, and `profile/[username]/page.tsx`.
   - Fix `/admin/finance` raffle column names (`D5`); add UI for raffle fee selector (`5%/10%/15%/20%`), manual wholesale checkout + admin review, buyback review, treasury permission delegation, and raffle sponsorship (`D11`).
   - Replace fake client-side mute in `ModeratorDesk.tsx` with DB-persisted mute/ban table + RLS.
   - Add ESLint + `@testing-library/react` + Playwright smoke checks for all 63+ routes across desktop & mobile (`390x844`) viewports.
