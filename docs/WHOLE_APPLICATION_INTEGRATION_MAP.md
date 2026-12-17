# TRC whole-application integration map

**Date:** 2026-12-11  
**Repository:** `wandemcphill/THE-REMNANT-CLAN`  
**Code inspected:** `main` at `bbdc21872f2a608cf8a193285f087ede88c7084f`, plus the uncommitted queue-release and subscriber-list changes described below  
**Live database:** Supabase project `jjpuqygbteoqeutgvuab`  
**Live migrations confirmed present:** `20261270` through `20261279`

This map is an evidence record. A row is not complete because a page or route file exists.

## How to read status

| Label | Meaning |
|---|---|
| LOCATED | The entry file and a backend or table were found in the repo. The journey was not re-run. |
| INTEGRATED | The UI, server path, and database object are connected in code. |
| TESTED | An automated check for that path passed in this session or in current CI. |
| BROWSER VERIFIED | The interface was exercised in a browser. |
| MULTI-ACCOUNT VERIFIED | Two or more independent accounts completed the journey. |
| STAGING VERIFIED | A staging host and database were used. Not claimed here. |
| PRODUCTION VERIFIED | The deployed host was used. Not claimed here, except the live schema checks named below. |
| COMPLETE | Only when the evidence above exists for the acceptance journey. Nothing in this map is COMPLETE. |

## Source of truth

These are the authorities the product already names. This session did not replace them.

| Concern | Authority |
|---|---|
| Wallet balance | `trc_coin_wallet_summary`. Architecture document: balances come from `trc_coin_entries` and projections, not from `profiles` or client state. Wallet page calls the RPC via `getWalletSummary` in `src/lib/finance/ledger.ts`. |
| Transaction history | `trc_coin_transactions`, read by `listWalletTransactions`. |
| Roles | `profiles.role`, checked on the server. Owner-only finance routes use `isPlatformOwnerRole`. |
| Arena match state | `trc_arena_matches.authoritative_state`, written by `trc_arena_commit_match`. Clients receive an opaque realtime invalidation and must refetch a role-filtered snapshot. |
| Arena queue | `trc_arena_queue_tickets` and `trc_arena_queue_assignments`. Grouping math is `groupForUser` in `src/lib/arena/queue-match.ts`. The claim is `trc_arena_claim_queue_group`. |
| Prize badge | Shown only when `canAdvertisePrizePool` is true for a reconciled reserve and settlement. Not the same as a paid prize. |
| Raffle draw | `POST /api/finance/raffle/draw` calls `executeRaffleDraw` and is limited to the platform owner. Winner selection is not a client calculation. |
| Subscriber list | Public render is picture plus TikTok handle. No per-subscriber profile link. |

## Arena queue lifecycle

This path was traced and tested in this session.

**Entry:** `/arena` → `ArenaLobbyClient` → `POST /api/arena/queue`, `GET /api/arena/queue`, `DELETE /api/arena/queue`.

**Auth:** `resolveNextRequestArenaAuth`. No user returns 401.

**Modes the queue accepts:** `duel_1v1` and `three_player`. Both build a `quiz_arena` match in `buildQueuedQuizMatch`. The other five catalog modes are not queued.

**Claim:** Service role calls `trc_arena_claim_queue_group`. The function locks the ticket rows, refuses the claim unless every `enqueued_at` still matches, refuses a second claim while a member still has a `scheduled` or `live` assignment (or a missing match younger than 30 seconds), then inserts `trc_arena_queue_assignments` and deletes the tickets.

**Match create:** `registerMatch` writes `trc_arena_matches` with status `live`. If that write fails, `trc_arena_restore_queue_group` deletes the assignments and puts the tickets back.

**Release:** Trigger `trc_arena_matches_release_queue` deletes assignments when a match row is inserted or updated with status `completed` or `cancelled`. `trc_arena_active_queue_match` does the same on read for a finished match, and for a missing match row older than 30 seconds. The queue routes call that function instead of treating every assignment row as an active match.

**Still held:** status `scheduled` or `live`, and a claim whose match row has not been written yet and is younger than 30 seconds.

**Abandon / cancel:** `POST /api/arena/matches/[matchId]/cancel` (staff or participant) calls `ArenaServerService.cancelMatch`, which moves `scheduled`/`live` → `cancelled`, voids unsettled prize funding to `cancelled_refunded`, and is idempotent on terminal matches. The existing `20261279` trigger releases queue assignments on that status flip. There is still no automatic age-based sweeper; stuck matches must be cancelled through this path (or an operator calling the same service).

**Complete path (multi-question Quiz Arena):** After both contestants submit, the orchestrator reveals the round and auto-advances to the next question when one remains. `force_timeout` closes an open round past `roundClosesAtMs`; snapshot polls and subsequent actions apply that timeout once via a deterministic `clientActionId`. Reaching engine `phase: completed` derives match status `completed`, which fires the release trigger. Commands are refused on already-completed matches so terminal flips are not re-applied.

**Tests:** `scripts/db/arena-queue-claim.test.mjs` covers claim all-or-nothing, live-hold, complete-release (including double-complete no-op), cancel-release, requeue, stale missing-match release, and in-flight keep. Vitest covers multi-question duel → `completed`, timeout-on-snapshot finish, and cancel/complete idempotency. Rehearsal multi-account Vitest (`src/lib/arena/rehearsal-multi-account.test.ts` + in-memory `RehearsalArenaQueue`) stitches queue → match → complete/cancel/timeout → requeue for Quiz Arena 1v1 and 3-player without flipping production env. **Live Render** multi-account play still needs owner-set `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` (Blueprint keeps DB flag at `0`).

**Browser, 2026-12-11, local dev on port 3200, signed in as one member:** the lobby shows "Quiz Arena 1v1", "Quiz Arena 3-player", and "Not in the member queue" on the other five modes. At a 390px width the page did not scroll horizontally. Pressing Quiz Arena 1v1 returned the storage error and did not show a queued or matched state, because this dev server does not have `TRC_ARENA_DB_ENABLED=1`. Two accounts were not played through a match.

## Member routes located

66 `page.tsx` files under `src/app`. Journey status for all of these, except the Arena notes above and the subscriber render rule, is LOCATED.

| Route | Role of the screen |
|---|---|
| `/` | Home HQ |
| `/auth` | Username and password sign-in |
| `/dashboard` | Member home |
| `/profile/[username]` | Profile |
| `/directory` | Member directory |
| `/albums` | Photos and clips |
| `/live`, `/live/stage` | TikTok LIVE companion and stage |
| `/arena`, `/arena/[matchId]` | Arena lobby and match room |
| `/battles`, `/battles/contestant/[id]` | Box Games |
| `/giveaways` | Giveaways and recharge PINs |
| `/raffle` | Raffles |
| `/missions` | Missions |
| `/passport` | Clan Passport |
| `/verify/[serial]` | Seal verification |
| `/wallet`, `/wallet/claim`, `/wallet/campaigns` | Wallet, daily claim, campaigns |
| `/coins` | Coin information |
| `/cashout` | Cash-out requests |
| `/marketplace/buy`, `/marketplace/sell`, `/marketplace/orders` | P2P marketplace |
| `/trader`, `/trader/dashboard`, `/trader/offers`, `/trader/orders`, `/trader/payments`, `/trader/history`, `/trader/wholesale`, `/trader/buyback` | Trader desk |
| `/traders/apply` | Trader application |
| `/subscribers` | Public subscriber roll |
| `/affiliates`, `/affiliates/[slug]` | Affiliate hubs |
| `/gifters` | Gifters |
| `/partners` | Partners |
| `/sponsors/[slug]` | Sponsor page |
| `/advertise` | Advertiser entry |
| `/campaigns` | Campaigns |
| `/messages` | Messages, under the PRD direct-message boundary |
| `/notifications`, `/alerts` | Notification surfaces |
| `/help` | Help requests |
| `/referrals` | Referrals |
| `/quizzes` | Community quizzes, separate from Arena Quiz |
| `/birthdays` | Birthdays |
| `/clinic` | Clinic bookings |
| `/tutorials` | Tutorials |
| `/trailers` | Trailers |
| `/recap` | Recap |
| `/download` | App download |
| `/admin` | Admin home |
| `/admin/arena-preview` | Staff Arena rehearsal |
| `/admin/audience` | Audience |
| `/admin/campaigns` | Campaign desk |
| `/admin/cashouts` | Cash-out desk |
| `/admin/communications` | Communications desk |
| `/admin/disputes` | Disputes |
| `/admin/finance` | Finance review |
| `/admin/resets` | Staff password reset |
| `/admin/sponsors` | Sponsors |
| `/admin/traders` | Trader review |
| `/admin/treasury` | Treasury |

## API routes located

| Route | Located handler |
|---|---|
| `/api/arena/queue` | Matchmaking tickets and claims |
| `/api/arena/matches` | List and staff create |
| `/api/arena/matches/[matchId]/snapshot` | Role-filtered snapshot |
| `/api/arena/matches/[matchId]/actions` | Contestant and host actions |
| `/api/arena/matches/[matchId]/replay` | Fair replay |
| `/api/arena/ads/telemetry` | Classified ad signals; prize eligibility stays false |
| `/api/follows` | Follow relationship |
| `/api/gifts/send` | Gifts |
| `/api/upload` | Uploads |
| `/api/upload/verify-battle-video` | Battle video check |
| `/api/finance/raffle/draw` | Owner draw |
| `/api/finance/raffle/generate` | Draw generation |
| `/api/finance/p2p/expire` | P2P expiry |
| `/api/finance/opening-inventory` | Opening inventory |
| `/api/finance/wholesale/checkout` | Wholesale checkout |
| `/api/finance/wholesale/recover` | Wholesale recovery |
| `/api/finance/kyc/upload` | KYC file |
| `/api/finance/kyc/document-url` | KYC document URL |
| `/api/webhooks/paystack` | Paystack callback |
| `/api/webhooks/korapay` | Korapay callback |
| `/api/communications/dispatch` | Dispatch |
| `/api/communications/worker` | Worker |
| `/api/communications/push/subscribe` | Push subscription |
| `/api/communications/phone` | Phone |
| `/api/communications/webhooks/resend` | Email webhook |
| `/api/communications/webhooks/termii` | SMS webhook |
| `/api/communications/webhooks/meta` | WhatsApp webhook |
| `/api/communications/webhooks/africastalking/[secret]` | SMS webhook |
| `/api/automation/go-live-blast` | Go-live blast |
| `/api/automation/live-gift` | Live gift bridge |
| `/api/automation/sync-tiktok` | TikTok sync |
| `/api/automation/tiktok-publish` | TikTok publish |
| `/api/quizzes/create-pack` | Quiz pack create |

Server actions, RLS policies, cron jobs, and column grants are not fully re-listed here. Finance and community behaviour is documented in `docs/finance/**` and `docs/community/**`. Those documents are older than `main` at `bbdc218` where they still say weekly raffles or name a pre-merge branch. The PRD's seven daily raffle amounts and the live raffle generator remain the business rule until a fresh schema read says otherwise. This session did not re-audit that generator.

## Verticals

### 1. Identity and permissions — LOCATED

`/auth` is the username-and-password entry. Staff resets are `/admin/resets`. Role checks for the raffle draw and Arena staff create are server-side. This session did not sign in as member, moderator, chief moderator, owner, gifter, partner, affiliate, subscriber, or trader and did not call forbidden APIs with those accounts.

### 2. Core engagement — LOCATED

Home, albums, follows (`/api/follows`), subscribers, affiliates, gifters, partners, and `/live` exist. The subscriber page selects `id`, `tiktok_handle`, and `avatar_url` for the public roll and does not link to a subscriber profile. If `tiktok_handle` is empty, the row says "TikTok handle not listed" and does not show the TRC username. Logged in on the local dev server, `/subscribers` showed one row, `@qa_trader_local`, with no link from that row to a profile. The empty-handle sentence was not exercised because that row has a handle.

### 3. Member value — LOCATED

`/missions`, `/wallet/claim`, `/passport`, `/help`, and `/notifications` exist. Daily claim authority in the migrations is `trc_claim_daily_promotional`. This session did not submit a claim or a mission.

### 4. Competitions — PARTLY TESTED

Box Games live at `/battles`. Arena engines exist for `quiz_arena`, `quiz_game_show`, `penalty_clash`, `dice_race`, `drop_zone`, and `roll_and_drop`. Staff can register a match from `/api/arena/matches` and rehearse in `/admin/arena-preview`. The member queue is Quiz Arena only, and the lobby says so. Queue assignment release is TESTED, as above. No mode is MULTI-ACCOUNT VERIFIED.

### 5. Money and rewards — LOCATED

Wallet, raffle, and giveaway routes exist and point at the finance library and owner-gated draw route. Prize funding for Arena is a separate reconciled-reserve check. This session did not enter a raffle, claim 5 TRC, or reconcile a draw.

### 6. Trading and treasury — LOCATED

Trader, wholesale, P2P, dispute, buyback, and treasury pages exist. Webhooks exist for Paystack and Korapay. This session did not submit KYC or settle an order.

### 7. Commercial engine — LOCATED

`/advertise`, `/campaigns`, `/admin/sponsors`, and `/api/arena/ads/telemetry` exist. Telemetry is not prize cash. This session did not approve a campaign or record a billable impression.

### 8. Operations — LOCATED

Communication worker, push subscribe, and provider webhooks exist. Media upload routes exist. This session did not send a message, upload a file, or confirm Cloudflare R2 credentials.

## Defect register

| ID | Severity | Users | Finding | State |
|---|---|---|---|---|
| D-QUEUE-01 | High | Every member who finishes a queued Arena match | `user_id` primary key on `trc_arena_queue_assignments` kept the row after the match ended, so the next queue call returned the old match forever. | Fixed in `20261279` and the queue route. Database applied live. Disposable + rehearsal multi-account queue→complete→requeue covered. Live Render env still owner-gated. |
| D-QUEUE-02 | Medium | Members in a match that never ends | No process moved a stuck `live` match to `cancelled`. The assignment correctly stayed until a terminal status. | App path added: `cancelMatch` + `POST .../cancel` (idempotent). Queue release still via `20261279` trigger. No automatic sweeper yet. |
| D-QUEUE-03 | High | Queued Quiz Arena 1v1 / 3P after question 1 | Orchestrator only accepted `submit_answer`. After both answered, phase stayed `round_revealed` with no advance, so status never became `completed` and assignments stayed held. | Fixed: auto-advance after reveal; `force_timeout` + snapshot/action lazy timeout; refuse commands on `completed`. Rehearsal multi-account 1v1/3P complete→requeue covered. Live Render host still needs Arena env. |
| D-ARENA-MODES | Medium | Members reading the lobby | Five catalog modes are not member queues. The lobby now says which mode is queued. | Copy checked in the local browser at desktop width and at 390px. Engines remain staff-created matches, not proven competitive queues. |
| D-SUB-USERNAME | Medium | Public visitors | The subscriber roll used the TRC username when `tiktok_handle` was empty. | Page no longer does that. The live list row that was open had a handle and no profile link. The empty-handle sentence was not on screen. |
| D-ARENA-ENV | High | Members pressing Quiz Arena queue in a deployed environment | Match creation returns 503 without `TRC_ARENA_RNG_SALT` and Arena database storage. | Owner deployment setting. Not confirmed on the production host. |
| D-DOCS-DRIFT | Low | Builders | Handover and ledgers still described PR #239 or `trc-gemini-handover-2026-12-10` as current, and marked later phases VERIFIED. | Banners and the 2026-12-11 handover correction point here. The old tables were kept as history. |
| D-PRODUCT-JOURNEYS | High | All roles | The PRD journeys for feed, missions, raffles, trading, ads, and notifications were not re-executed end to end in this session. | Open. Do not read LOCATED as working. |

## Dependency order from here

1. Deploy the queue route that calls `trc_arena_active_queue_match`. The live trigger already releases assignments when a match reaches `completed` or `cancelled`, including for the previously deployed route that only reads the assignment table.
2. Set `TRC_ARENA_DB_ENABLED` and `TRC_ARENA_RNG_SALT` on the **live Render** host that serves `/arena`, then play one Quiz Arena match with two real accounts through to completion and a second queue (rehearsal/in-memory multi-account + disposable claim harness already cover the path; do not flip env from agents).
3. ~~Add an explicit, server-side way to cancel or abandon a match that will not finish, and test that the assignment is released.~~ App cancel/abandon path landed; optional sweeper can call the same method for aged `live` rows.
4. Re-test identity and the wallet claim before changing raffle or trader money paths.

---

## Social Gaming Expansion Map (`feat/trc-social-gaming-expansion`, 2026-12-11 — updated 2026-12-12)

- **Branch, CI & Migrations (`20261293`–`20261301`):** Built, CI-verified (PR #311 all 5 jobs passed including Clean install/test/lint/build + Fresh database replay + all 3 disposable PG16 harnesses), and **LIVE APPLIED** on `jjpuqygbteoqeutgvuab` (`123/123` Vitest files / `679/679` tests, `tsc --noEmit` `0`, `next build` `129/129` static/dynamic workers).
- **New/Extended Member Routes:** `/chase`, `/arena/[matchId]`, `/stickers`, `/feed`, `/directory`, `/leaderboards`, `/messages`, `/profile/[username]`, `/challenge/[token]`, `/results/[slug]`, `/results/[slug]/opengraph-image`, `/api/media/[provider]/[...key]`, and `/api/messages/requests/expire`.
- **New Staff Desks:** `/admin/chase`, `/admin/social`, `/admin/stickers`, `/admin/messaging`, `/admin/progression` + `/api/admin/{chase,social,stickers,messaging,progression}`.
- **Post-Review Platform Upgrades (2026-12-12):**
  - **Cross-User Picture Visibility:** Added public CORS-safe `/api/media/[provider]/[...key]` proxy (R2/Supabase `trc-media`, rejecting path traversal and KYC prefixes), removed lossy Cloudinary image URL rewrite, preserved client compression + up to 8-item batch uploads (`MediaComposer`), added immediate `/api/profile/me` avatar persistence from `AvatarCropModal` + `DashboardWorkspaceClient`/`ClanPassportClient`, and added `withPublicProfileColumns()` + `resolvePublicMediaUrl()` fallback across 19+ profile/feed/card/directory readers.
  - **Skill Matchmaking & Live Chase Runtime:** Upgraded `MatchmakingQueue` with widening rating spread & closest-skill pairing, real Glicko-2 lookup from `trc_game_player_ratings`, `quick_match`/`quick_quiz`/`quick_chase` smart bucket routing, `useMatchmakingPulse` Lobby Slot Radar, and `loadChaseRuntimeConfigAndBank` wiring `trc_chase_config` + approved `trc_questions` DB bank.
  - **Modern Zero-Overflow DMs & Hardening:** Upgraded `DirectMessagesClient` + `/api/messages/threads/[threadId]/send` with DM photo attachments + lightbox, reply quotes, copy, in-chat message search, `trc:dm:presence` typing indicator, `100dvh` overflow-proof layout, mobile `MoreVertical` safety menu, request-state composer lock, `?partner=` unlock modal guard, and `/api/messages/requests/expire` + `pg_cron` (`*/15`); fixed `/profile/[username]` mobile cover/name overlap & privacy redactions; resolved `20261301` security advisors.
- **Local Production Browser Check (`1280×800` & `390×844` on `http://localhost:3200`):** Zero SSR crashes, zero console errors, zero failed/broken images, zero horizontal page overflow across `/`, `/arena`, `/chase`, `/messages`, `/directory`, `/profile/mumcyimisi` (plus prior pass across `/stickers`, `/leaderboards`, `/feed`, `/auth`, `/admin/chase`).
- **Live Supabase Post-Apply Verification (`jjpuqygbteoqeutgvuab` through `20261301`):** `list_migrations` confirms `20261293`–`20261301` applied; live seed checks confirmed (`trc_chase_config: 1`, `trc_questions` approved: `72`, `trc_follower_milestones: 4`, `trc_progression_config: 1`, `trc_gifter_tier_config: 7`, `trc_sticker_categories: 15`, `trc_sticker_packs: 8`, `trc_stickers: 57`, `trc_simple_gift_catalog: 12`, `trc_dm_access_config: 1`, `trc_dm_products: 6`, `trc-dm-expire-stale-requests` `pg_cron` active); `trc_coin_reconcile_supply()` confirms `dm_escrow: 0`, `burned_supply: 0`, `other_non_contra: 0`; post-`20261301` `get_advisors` (`security`) confirms zero new `function_search_path_mutable` or `rls_enabled_no_policy` findings.
- **Explicit Remaining Operational Items:**
  1. Confirm host env vars (`SUPABASE_SERVICE_ROLE_KEY`, `TRC_ARENA_DB_ENABLED=1`, `TRC_ARENA_RNG_SALT`) and run a multi-account live E2E pass on the deployed host (two real authenticated accounts through Chase, profile drawer, follow, DM pass purchase -> accept coin burn, sticker gifting, challenge registration return, and share card).
  2. Complete native-speaker review of `pending_native_review` starter slang entries in `/admin/stickers`.
  3. Owner action: **rotate the Supabase DB password** previously pasted in session.

---

## Studio zips wiring (`feat/trc-ludo-3d` working tree, 2026-12-16)

Full detail: `docs/design/studio-asset-manifest.md`. All presentation-only; no raffle/wallet/coin/Paystack/scoring changes.

- **Gift animations:** shared `GiftStageOverlayHost` mounted in `LiveArenaSpectatorShell` (gift bus + Realtime `match_gift`); Chase and Quiz Show reuse it. Tier-4 apex gifts (panda, dolphin, komodo-dragon, polar-bear, black-jaguar) are a migration `20261330` (applied live on the owner's instruction; prices accepted).
- **Stickers:** 20 3D studio stickers / 3 packs via migration `20261331` (applied live; adds `animated_asset_url`); `StickerArt` animates on hover / reaction feed with low-data and reduced-motion fallback; catalogue reads tolerate the missing column.
- **Quiz show:** Eko Prime Arena chosen over `trc-quiz-arena`; `QuizShowStudioHost` + `quiz-show-studio-adapter` on `/arena/[matchId]` for 4-option quiz shows. Spectators get no question/options/answer until server `round_reveal` (tested). Falls back to the legacy `QuizGameShowStage`.
- **Broadcast wheel:** `BroadcastWheel` (`spinToSliceIndex` only, no RNG). Raffle ceremony spins to the server winner (24-slice index mod 12 = v1 DTO `winnerIndex`); Live Stage warm-up spin is entertainment only.
- **Operational items:** native review of `pending_native_review` stickers; two-account live Realtime pass.

## Universal gift engine and sticker system (`feat/trc-ludo-3d` working tree, 2026-12-17)

Contract and surface table: `docs/design/gift-sticker-integration.md`. One presentation engine (`src/lib/gift-engine`, replaces the old `src/lib/gift-stage`), one money path (`/api/gifts/simple` -> `trc_send_simple_gift`, unchanged ledger rules).

- **Events:** `match_gift` is broadcast only after the RPC succeeds, with a server-built combo; `/api/gifts/events` replays persisted `trc_gifts` for reconnect; DM gifts animate from the persisted `gift_notice`. All three share the id `room-gift-<gift id>`.
- **Realtime:** all browser subscribers of `arena:<id>:public` go through `src/lib/realtime/arena-public-hub.ts` (one reference-counted channel per topic).
- **Surfaces:** DMs, `/live` lounge (Box Game card), arena spectator shell, Property Tycoon (host overlay + extended `GIFT_CUE` + `OPEN_GIFT_PICKER` bridge request; Godot `bridge_protocol.gd` kept in parity). Group chat is **not built** (documented future interface).
- **Admin:** `/admin/stickers` gift catalogue now supports add/edit/price/activate/reorder with audit rows and price history (`create_gift_item`, `update_gift_item`, `reorder_gift_items`).
- **Stickers:** Recent and Favourites in the picker (`/api/stickers/favourites|recents`); stickers in live chat, Tycoon chat, recap comments and post comments (`sticker_id` + `trc_guard_chat_sticker`); 10 imported Pidgin packs (161 stickers) seeded `in_review` by `20261333` and published by `20261335` once the owner confirmed the art licences.
- **Migrations applied to production (2026-12-17) and recorded in `schema_migrations`:** `20261332_trc_gift_engine_catalogue` (raster-only asset rule is a trigger that fires on insert or asset change, so legacy `.svg` launch icons stay editable), `20261333_trc_pidgin_sticker_packs`, `20261334_trc_sticker_favourites_recents_and_chat_stickers`, `20261335_trc_pidgin_packs_publish`.
- **Known gaps:** group chat; Tycoon `OPEN_GIFT_PICKER` needs a Godot re-export to be emitted by the game; gift availability (`availability`) is enforced at route/picker level, not inside the RPC; in-memory rate limiters are per instance; unrelated in-flight Whot Arena TypeScript errors currently fail `next build` type-check (compile itself succeeds).