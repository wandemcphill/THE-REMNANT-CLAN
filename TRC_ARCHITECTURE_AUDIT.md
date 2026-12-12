# TRC Architecture Audit & Integrated Target Design

**Branch:** `feat/trc-social-gaming-expansion` *(superseded historical 2026-12-10 baseline in §§1–6 from `trc-gemini-handover-2026-12-10`; see §7 for 2026-12-11/12 social expansion integration)*  
**Original Baseline Date:** 2026-12-10 · **Social Expansion Addendum:** 2026-12-12  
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
| **Database & Backend** | Supabase PostgreSQL 17 (`jjpuqygbteoqeutgvuab.supabase.co`), `@supabase/ssr@0.12.7`, `@supabase/supabase-js@2.119.2`, **`live_schema_baseline.sql` + 98 `main` migrations (`20261130`–`20261269`, applied live & verified) + local branch `20261270` & `20261271` (`100` migrations total) = 114 `public` base tables** *(plus isolated draft expansion schema in `docs/expansion/001_trc_expansion_schema_draft.sql`, outside `supabase/migrations/`)* |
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
- **Historical Pre-Expansion DM Boundary (`20261246`, superseded for member-to-member pairs by `20261298`)**: Restricted 1-on-1 DMs solely to `mumcy_imisi <-> (chief_moderator, moderator, gifter, partner, affiliate)`. **Update (§7):** Protected-role isolation remains enforced (`private.is_ordinary_member_role`), while ordinary member-to-member DMs now operate progressively via Stage 0–4 and paid passes.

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
| **3** | **Wholesale sale to traders at ₦0.80** | `trc_coin_finance_settings.wholesale_sell_rate_ngn = 0.80` (`20261205:40`; live DB observed `payment_mode = 'automatic'`, `paystack_enabled = true`, `korapay_enabled = true`); Paystack + Korapay whole-NGN mult-of-5 checks | **Verified (Live Automatic)** | `wholesale.ts` + `checkout/route.ts` updated locally (`f2e8e2b`) to read dynamic `getWholesaleSellRateNgn()`; stale 45m reservations still lack a scheduled recovery route (`recoverStaleWholesaleOrders`) |
| **4** | **Users obtain/trade via authorised traders (no invented user buyback)** | P2P Escrow on `/marketplace/{buy,sell}`; `trc_coin_buyback_orders` strictly checks `trc_trader_profiles.status = 'approved'` | **Fixed Locally (`20261270`)** | **D1** fixed in `20261270` (`user_sells` debits/refunds `user:<uid>:trc_coin:withdrawable_prize`, awaiting PR merge & live apply); trader buyback still lacks cancel RPC & admin UI (`D11`) |
| **5** | **Daily manual claim = 5 TRC (not auto)** | `trc_daily_promotional_claims` (`check (amount = 5)`); `trc_claim_daily_promotional` (`20261256:155-235`); manual CTA on `/wallet/claim` | **Verified** | **D7** owner funding RPC `trc_coin_fund_promotional_allocation` + **D4** raffle promo refund fix committed locally in `20261270` (pending PR merge & live apply) |
| **6** | **Claimed promotional balance non-withdrawable** | Credited to `user:<uid>:trc_coin:promotional`; blocked from gifting (`trc_send_gift`) & conversion; raffle-entry only | **Fixed Locally (`20261270`)** | **D4** fixed in `20261270`: `trc_raffle_cancel_refund_draw` now strictly refunds promo portions back to `:promotional` and ordinary portions to Ordinary |
| **7** | **Raffle winnings -> separate withdrawable prize balance** | `trc_raffle_settle_draw` (`20261259:197-210`) credits `user:<uid>:trc_coin:withdrawable_prize` | **Fixed Locally (`20261270`)** | **D1** fixed in `20261270` so members can sell `withdrawable_prize` directly to traders (`p0-integrity-fixes.test.mjs` PASS) |
| **8** | **Default fee 10%, configurable 5/10/15/20%, frozen on 1st ticket** | `platform_fee_bps` defaults `1000`; cumulative fee accounting in `trc_raffle_buy_tickets` | **Fixed Locally (`20261270` + `f2e8e2b`)** | **D3** fixed locally in `20261270` + `FinanceControlTowerClient.tsx` (fee stays provisional until 1st ticket, `set_fee_bps` restricted to owner + `{500,1000,1500,2000}`, generator copies `audience_scope`; pending live apply) |
| **9** | **Trader workflows & KYC** | Private `trc-trader-kyc` bucket (`20261242`–`20261243`), offer bounds/cooldowns, escrow lifecycle | **Fixed Locally (`20261270` + `f2e8e2b`)** | **D6** PII lock + `trc_list_approved_trader_cards` (`20261270`, `marketplace-offers.ts`) and **D12** KYC reviewer role + `/api/upload` block committed locally (pending live apply) |
| **10** | **Owner vs delegated admin transfers** | `private.is_platform_owner()` (`mumcy_imisi`) vs `trc_coin_treasury_permissions` (`approval_threshold`, daily exposure lock); `isClanAdmin()` excluded from treasury | **Verified (Live `20261268` Applied)** | Live `20261268` (`chief_moderator`) verified on Supabase; treasury permission grant/revoke UI still missing (`D11`), `trc_coin_confirm_buyback_payment` delegate limits unpatched |
| **11** | **Manual payment fallback** | `payment_mode = 'manual'` + `trc_coin_submit_manual_purchase_evidence` + `trc_coin_approve_manual_purchase` | **SQL Only** | **D11**: No frontend UI yet for manual wholesale order creation, evidence upload, or admin approval |
| **12** | **Paystack & Korapay intact** | Signature HMAC-SHA512 / SHA-256 + server verify + ledger settle | **Hardened Locally (`f2e8e2b`)** | **D8** Korapay case-insensitive HMAC, parameterized `.or()` replacement, and event audit committed in `f2e8e2b`; Paystack retry `.upsert()` edge case still queued |

---

## 3. Verified Critical & High-Priority Defects (Status After Branch Fixes)

> **Status Legend (Updated 2026-12-10):** **FIXED LIVE** = applied & verified on live `jjpuqygbteoqeutgvuab`. **FIXED LOCALLY** = committed & test-verified on `trc-gemini-handover-2026-12-10` (`f2e8e2b` / `c6c7cb7`), awaiting PR merge & live apply. **REMAINING** = queued for Grok in Phase 0 tail.

### 3.1 Financial & Database Integrity Defects (`Workstream 2`)
1. **D1 — `trc_p2p_create_order` debits wrong member bucket (`20261208`) -> FIXED LOCALLY (`20261270` + `p0-integrity-fixes.test.mjs`)**: Updated `create`, `expire`, and `admin_resolve` (`user_sells`) to debit/refund `user:<uid>:trc_coin:withdrawable_prize`. *Remaining before live apply: confirm no conflicting live open orders.*
2. **D2 — Stale `trc_coin_reconcile_supply()` (`20261205`) -> FIXED LOCALLY (`20261270` + `p0-integrity-fixes.test.mjs`)**: Now sums all classification buckets (`user_promotional_wallets`, `user_withdrawable_prize_wallets`, `promotional_allocation`, `company_sponsor_wallets`, `other_non_contra`).
3. **D3 — Premature Raffle Fee Freeze + Wrong Range -> FIXED LOCALLY (`20261270` + `FinanceControlTowerClient.tsx`)**: Decoupled `trc_raffle_publish_seed_commit` & `trc_raffle_sponsor_contribute` from freezing fee; locked `trc_raffle_set_fee_bps` to owner-only + `{500,1000,1500,2000}`; copied `audience_scope` in weekly generator; added UI fee selector.
4. **D4 — `trc_raffle_cancel_refund_draw` 4-bug cluster -> FIXED LOCALLY (`20261270` + `p0-integrity-fixes.test.mjs`)**: Refunds promo->promo and ord->ord, skips 0-fee legs, uses per-order unique refs, and refunds company + personal sponsorships cleanly.
5. **D5 — `/admin/finance` Broken Raffle Query -> FIXED LOCALLY (`f2e8e2b`, `src/app/admin/finance/page.tsx`)**: Removed non-existent `label` & replaced `algorithm_version` with `selection_algorithm_version`.
6. **D6 — Approved Trader PII Exposure via RLS -> FIXED LOCALLY (`20261270`, `src/lib/finance/marketplace-offers.ts`, `marketplace/{buy,sell}/page.tsx`)**: Tightened `trc_trader_profiles_select` to self + finance reviewers and created non-PII `trc_list_approved_trader_cards(uuid[])`.
7. **D7 — No Funding Path for `platform:trc_coin:promotional_allocation` -> FIXED LOCALLY (`20261270` + `2a226af`)**: Added owner-only `trc_coin_fund_promotional_allocation(numeric, text, text)` + UI form in `TreasuryAdminClient.tsx`.
8. **D8 — Korapay & Paystack Webhook Hardening + Wholesale Rate -> FIXED LOCALLY (`f2e8e2b`, `7a456bf`)**: Hardened `korapay.ts`, `/api/webhooks/korapay`, `paystack/route.ts` (`.upsert()` on `provider,provider_event_id`), `wholesale.ts` (`getWholesaleSellRateNgn`), and `wholesale/checkout/route.ts`. *REMAINING: schedule `recoverStaleWholesaleOrders`.*
9. **D9 — Live Apply `20261264`–`20261269` -> FIXED LIVE (`jjpuqygbteoqeutgvuab`)**: All 6 migrations applied & verified read-only (`supabase_mcp`). *(Now `20261270` & `20261271` are the pending migrations awaiting PR review/apply.)*
10. **D10 & D11 — Client Nonce Idempotency Keys, Buyback Limits & Finance UIs -> MOSTLY FIXED LOCALLY (`603bb5b`, `7a456bf`, `2a226af`)**: Added nonce keys on `MarketplaceClient` & `TreasuryAdminClient`; added delegate limits on `trc_coin_confirm_buyback_payment` + `trc_coin_cancel_buyback_order` (`20261271`); added `TraderBuybackClient` cancel button, `TraderWholesaleClient` manual order/evidence UI, and `TreasuryAdminClient` promo top-up, grant/revoke permissions, buyback settle/cancel, and manual wholesale approve desks. *REMAINING: raffle sponsor contribute UI.*

### 3.2 Core App, Security & Expansion-Readiness Defects (`Workstream 1`)
11. **Silent Profile-Guard Reverts -> FIXED LOCALLY (`20261270` + `20261271`)**: All 5 routines verified (`enter_clan_giveaway`, `draw_giveaway_winners` + `service_role`, `complete_clan_mission`, `private.reward_birthday_wish`, `private.sync_box_votes_count`).
12. **Quiz Answer-Ahead Exploit & Affiliate Oral Quiz RLS -> FIXED LOCALLY (`20261270`)**: `submit_quiz_answer` locked to `status='live'`, option bounds, and active `current_question_index`; `quiz_scores_write_staff` updated for `private.is_affiliate_staff`.
13. **PostgREST Lazy-Thenable `.then()` Bugs -> FIXED LOCALLY (`f2e8e2b`)**: `MovieTrailersClient.tsx`, `HomeTrailerSpotlight.tsx`, `AffiliateDetailClient.tsx`.
14. **KYC Upload Route & Battle Video ENV -> FIXED LOCALLY (`f2e8e2b`, `7a456bf`)**: Public `/api/upload` rejects `purpose === "trader_kyc"`; `/api/finance/kyc/document-url` allows `chief_moderator`/`moderator`; `/api/upload/verify-battle-video` supports `CLOUDINARY_URL` fallback.
15. **DM Policy UI-vs-DB Drift -> FIXED LOCALLY (`7a456bf`)**: `messages/page.tsx`, `DirectMessagesClient.tsx`, and `profile/[username]/page.tsx` aligned to `20261246` (`mumcy_imisi <-> leadership/gifters/partners/affiliates`).
16. **Disconnected / Ephemeral Features -> PARTIALLY FIXED LOCALLY (`7a456bf`)**: `ModeratorDesk.tsx` now persists mute/unmute to `public.trc_live_chat_mutes` (`20261271`); `gifters/page.tsx` & `profile/[username]/page.tsx` gate TikTok SSR sync strictly to staff; `dashboard/page.tsx` skips admin count queries for non-admins; `directory/page.tsx` loads `state_of_origin` for signed-in users; `CommandPaletteModal.tsx` indexes 14 additional routes; `LiveAlertBell.tsx` routes to `/marketplace/buy`. *REMAINING: `/recap` client state, `/clinic` Blast Push, `/directory` affiliate filter after `20261262`.*

### 3.3 Realtime, Communications & Frontend Defects (`Workstream 5 & 6`)
17. **Realtime Publication Mismatch -> FIXED LIVE (4 tables) + FIXED LOCALLY (`20261270` 5 tables)**: Live DB already had `dm_messages`, `live_chat_messages`, `birthday_wishes`, `coin_cashout_requests`; local `20261270` idempotently ensures all 4 + adds `trc_notifications` for both repo replay and live promotion.
18. **Tailwind v4 CSS Cascade Bug & Motion -> FIXED LOCALLY (`f2e8e2b`, `src/app/globals.css`)**: Wrapped `.trc-card p/li/.text-xs` in `@layer components` and added `@media (prefers-reduced-motion: reduce)`.
19. **PWA / Multi-Device Web Push -> FIXED LOCALLY (`f2e8e2b`, `7a456bf`)**: Global `/sw.js` registration in `AppShell.tsx`, `/_next/static/` cache-first + `notificationclick` navigation in `public/sw.js`, and multi-device push token fan-out in `worker-http.ts` / `run-worker.ts`. *REMAINING: `pg_cron` worker batching (`>25/min`), Realtime unread `/notifications` bell.*
20. **Low-Data & Ad Rotation Gating -> PARTIALLY FIXED LOCALLY (`f2e8e2b`)**: `DynamicAdStage.tsx` gates rotation & impressions on `document.visibilityState` and `prefers-reduced-motion`. *REMAINING: raw `<img>` tags -> `next/image`/lazy loading, N+1 chat/birthday `profiles` lookups, triple `auth.getUser()` on `/`, and live host restoration (`theremnantclan.com`).*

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

1. **Fix Tailwind v4 Typography Override (`src/app/globals.css`) -> FIXED LOCALLY (`f2e8e2b`)**: Wrapped `.trc-card p`, `.trc-card li`, `.trc-card .text-xs` in `@layer components { ... }` and added `@media (prefers-reduced-motion: reduce)`.
2. **Unify `EmptyState` & Design Tokens (`DESIGN.md` vs `PageChrome.tsx` / `StatePrimitives.tsx`) -> FIXED LOCALLY (`bbf0395`)**: `PageChrome.tsx` `EmptyState` now delegates directly to `StatePrimitives.tsx` (`EmptyState`) preserving caller compatibility.
3. **Fix Navigation IA & Command Palette -> FIXED LOCALLY (`7a456bf`, `bbf0395`)**: Indexed `/messages`, `/marketplace/sell`, `/wallet/campaigns`, `/trader/*`, `/admin/*` in `CommandPaletteModal.tsx`, pointed `LiveAlertBell` to `/marketplace/buy`, added footer `/notifications` link, added Realtime **`NotificationInboxBadge`** in `TopAdvertiserBar.tsx`, and added upward/leftward popover orientation in `ThemeSwitcher` (`AppShell.tsx`).
4. **Fix Low-Data / Mobile Performance Bottlenecks -> FIXED EXCEPT `next/image` MIGRATION (`f2e8e2b`, `7a456bf`, `bbf0395`, `d0d481f`)**:
   - **DONE LOCALLY**: Global `/sw.js` registration + `/_next/static/*` cache-first + `notificationclick` navigation, multi-device Web Push fan-out + `limit <= 100` & 10-wide concurrent worker chunking, `document.visibilityState === "visible"` & `prefers-reduced-motion` gating on ad rotation & impression RPCs, skipping admin count queries for regular users on `/dashboard`, **`getServerAuthUser()` RSC request-memoized auth across `layout.tsx` & `page.tsx`**, and **Realtime profile/author caches in `LiveDashboardClient.tsx` & `BirthdayCelebrationSection.tsx`**.
   - **REMAINING**: Replacing raw `<img>` tags with `next/image`/lazy loading across legacy cards.
5. **Close Existing Screen Functional Gaps -> FIXED EXCEPT OPTIONAL POLISH (`f2e8e2b`, `7a456bf`, `2a226af`, `bbf0395`)**:
   - **DONE LOCALLY**: Fixed `/admin/finance` raffle columns (`D5`), owner 5/10/15/20% fee selector (`D3`), **`RaffleSponsorContributeCard` (`trc_raffle_sponsor_contribute`)**, **`POST /api/finance/wholesale/recover`**, `marketplace/{buy,sell}` safe trader card RPC (`D6`), `/api/finance/kyc/document-url` + `/api/upload` guard (`D12`), Korapay & Paystack webhook hardening & dynamic wholesale rate (`D8`), `D10` nonce idempotency keys, `D11` UIs, persisted `ModeratorDesk` mute/unmute (`20261271`), Tier 2/3 DM UI cleanup, `/directory` `state_of_origin` & privacy-preserving `affiliate_member_counts()`, `/clinic` Blast Push via `/api/automation/go-live-blast`, `/gifters` & `/profile` staff-only TikTok SSR sync, honest `NightlyRecap` session note, and 3 lazy `.then()` RPCs.
   - **REMAINING**: Optional `/recap` DB persistence, cron trigger for `/api/finance/wholesale/recover`, and ESLint + `@testing-library/react` + Playwright (`390x844`) CI checks.


---

## 7. Social Gaming Expansion Architecture Addendum (`2026-12-11` — updated `2026-12-12`, `feat/trc-social-gaming-expansion`)

Verified against `main` (`37e408fba383f13c7dfd8f900902cc8b38de7217`), PR #311 green CI checks, Next.js `16.4.6` / React `19.3.1` / TypeScript `5.8.0` (`131` migrations up to `20261301`, `129/129` static/dynamic build workers), and live Supabase (`jjpuqygbteoqeutgvuab` applied & verified through `20261301`):

1. **Shared Identity, Media Proxy & Discovery (`20261293`–`20261294`, `20261300`)**: Extends canonical `public.profiles`, adds CORS-safe `/api/media/[provider]/[...key]` proxy + `withPublicProfileColumns()` pre-`20261293` fallback + server-side privacy redactions in `/profile/[username]`, `/api/discovery`, and `/directory` (`discoverable`, `age_display`, `education_level`, `profession`, `profile_photo_flagged`).
2. **Skill Progression vs. Generosity Separation (`20261295`)**: Separate per-game Glicko-2 ratings (`trc_glicko2_v1`, configurable `repeat_opponent_full_weight_cap`) + qualified-first weekly/seasonal/all-time `/leaderboards`, cross-game Player Level `0–70`, isolated from Gifter Tier `0–6`.
3. **CHASE Engine & Canonical Bank (`20261296`)**: Server-authoritative 2P/3P/4P elimination + unranked solo practice (`src/lib/games/chase.ts`), live `trc_chase_config` + approved `trc_questions` DB runtime loader (`src/lib/games/chase-runtime.ts`), `force_timeout` participant/staff parity, and `/chase` + `/arena/[matchId]`.
4. **Nigerian Slang Stickers & Simple Gifts (`20261297`, `20261300`)**: Self-hosted `frimousse@^0.4.0` + `emojibase-data`, 57 sticker SVGs, 12 gift SVGs, sender-scoped gift idempotency keys (`20261300`), cross-game `ReactionBar` (DB-persisted `mute_reactions`) + `GiftPickerModal` across Chase, Arena stages, Quizzes, Box Battles, and Stickers Marketplace.
5. **Reconciled DM Boundaries, Stages & Coin Burn (`20261298`, `20261300`)**: Protected-role walls preserved (`private.is_ordinary_member_role`), Stage `0–4` + paid bundles, real `dm_escrow` -> `burned` ledger transitions, responsive zero-overflow DM image attachments + search + reply quotes + `trc:dm:presence` typing, plus scheduled `trc_dm_expire_stale_requests()` (`*/15` pg_cron + `/api/messages/requests/expire`).
6. **Challenge Deep-Links, OG Share Cards & Admin Desks (`20261299`–`20261301`)**: 144-bit `/challenge/[token]` URLs (`chase`, `quiz_arena`, `box_battle`) preserved across `/auth`, verified OG share cards (`rating`/`ratingAfter`), 5 `clan_admin` operation desks, plus `20261301` security advisor remediation (`private.is_ordinary_member_role` `search_path = ''`, explicit deny-all RLS policies on `trc_dm_initiation_events` and `trc_rating_pair_history`). Live Supabase migrations `20261293`–`20261301` are **APPLIED & VERIFIED LIVE**.
