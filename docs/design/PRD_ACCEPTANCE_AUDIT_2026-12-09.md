# PRD acceptance audit (in progress)

Date: 2026-12-09
Source: `PRD.md` v2.0. The PRD has no separate acceptance-criteria section. This audit uses its concrete requirements in sections 2 to 6.

Status key:
- **DB**: verified against the live database (privileges or function behaviour).
- **Code**: the implementing code exists and was read. Not yet exercised at runtime.
- **Runtime**: exercised in a browser or over HTTP.
- **Open**: not verified, or known gap.

This document is not a sign-off. The goal stays active until every row is Runtime-verified or explicitly accepted by the owner.

## 2. Multi-platform distribution

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| Web access with SEO and OpenGraph previews | Code + local runtime (PR #103; rechecked 2026-12-10) | `src/app/robots.ts`, `src/app/sitemap.ts`, `src/lib/seo.ts`. Local Next `:3200`: `/robots.txt` 200; `/sitemap.xml` 200 with **15** `<loc>` entries; home emits OG/Twitter tags. `pageMetadata()` now includes absolute `/brand/trc-hero.jpg` on OpenGraph and Twitter for every registered public route (unit-tested). External fetch 2026-12-10: apex **502**, `www` **500**. Live Supabase Auth/REST healthy (profiles **20**). Deployed social-card validator still blocked on host recovery. |
| PWA one-tap install (`beforeinstallprompt`), iOS guide, `.apk` | Code + local HTTP + unit + CI APK | `InstallAppModal` listens for `beforeinstallprompt` and falls back to the manual guide. Helpers in `src/lib/pwa/install.ts` unit-tested for platform detection, native-vs-guide action, and standalone display-mode. Local Next: `/manifest.webmanifest` + `/sw.js` **200**; `/download` **200**. CI Android `assembleRelease` artifact verified. Real Chromium `beforeinstallprompt` fire still environment-dependent; Play-signed `.aab` not verified. |
| Capacitor Android and iOS wrapper | Code + repo inventory + CI | `capacitor.config.ts` (`appId: com.theremnantclan.app`, `webDir: mobile-shell`). Native trees present: `android/app/build.gradle`, `AndroidManifest.xml`, `ios/App/App.xcodeproj/project.pbxproj`. Android release APK builds successfully in GitHub Actions (`assembleRelease`). Signed Play Store `.aab` and iOS `.ipa` not produced in this cycle. |

## 3. Core principles

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| Cloudflare R2 media uploads with Supabase fallback | Code + local runtime (auth + Cloudinary) + DB | `src/app/api/upload/route.ts`: Cloudinary → R2 → Supabase `trc-media` (service role). Auth/role gates + Cloudinary feed upload **200** verified 2026-12-10. Migration `20261266` creates public `trc-media` bucket (80 MB, image/video MIME allowlist), public SELECT for anon/authenticated, restrictive client INSERT/UPDATE/DELETE (service_role writes only). Local disposable stack has Storage schema + bucket row; Storage API container was not running on that stack, so end-to-end supabase-provider upload remains pending a stack with Storage enabled. R2 still not exercised (no `R2_*`). |

## 4. Registration and authentication

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| Username and password only; no email, phone, or OAuth | Code + local HTTP | `src/app/auth/page.tsx` states "Username and password only. No email or phone number." Local `/auth?mode=signup` HTML includes that copy plus username/password fields; no Google / OAuth / phone-OTP UI. `/auth` and `/auth?mode=login` returned 200. |

## 5. Roles and permissions

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| DM pairs: Mumcy ↔ Chief Moderator, Moderator, Gifter, Partner, Affiliate Owner only | DB + local runtime | `private.can_dm_pair`, migration `20261246` (PR #66). Community members and subscribers have no DM pair. Local Auth+REST (2026-12-10): member↔trader `dm_threads` INSERT → **400** (`P0001` restricted message); Mumcy↔gifter INSERT → **201**. |
| RLS enforces DM pairs | DB + local runtime (2026-12-10) | `dm_threads_insert` and `dm_messages_insert` both check `private.can_dm_pair`. Trigger `trg_enforce_dm_roles` is BEFORE INSERT OR UPDATE on `dm_threads`. Local proof: member/trader denied; Mumcy↔gifter allowed. |
| Subscribers page shows picture and `@username` only | Runtime (logged-out browser, 2026-12-09) | `src/app/subscribers/page.tsx` selects `id, username, tiktok_handle, avatar_url`. The rendered page with live data (13 subscribers) shows, per row, an avatar, the TikTok handle and a "Subscriber" tag, and no names or other fields. |
| Affiliate owners show community member count as a number only | Live (migration `20261262` applied, ledger row recorded) | PR #92 (merged, `0b69f8e`) restricts `affiliate_community_members` reads to the member and affiliate staff, adds the count-only RPC `affiliate_member_counts`, and removes member DM buttons. Security review approved. Live check (rolled back): anon sees 0 membership rows; the count RPC returns counts; an owner sees their own community; a member sees their own row. Profile, directory, and messages lists of other users' communities will be empty for non-staff viewers as a result. |

## 6. Feature modules

| Module | Requirement | Status | Evidence / gap |
| --- | --- | --- | --- |
| 6.1 Home HQ | Live registered-member counter in the top header | Code + browser (desktop) + live REST | `src/components/layout/TopAdvertiserBar.tsx` shows the count from a head-only `profiles` query in the root layout. Live value returned to **20** after disposable QA accounts were deleted (anonymous REST `Content-Range 0-19/20`, 2026-12-09). Desktop (sm+): full "N registered" pill. Phones: compact numeral pill in the same header slot (aria-label still announces the full total) so Sign in and the menu stay visible. |
| 6.1 Home HQ | Movie trailer spotlight on home | Code + local runtime (SSR) | `HomeTrailerSpotlight` was unused; home now fetches up to 4 `movie_trailers` and mounts the stage after the ad rotator. Local `:3200` `/` SSR includes **Official Movie Trailer Spotlight** and seeded **Local QA Trailer Spotlight** / Watch Full Movie on YouTube. Empty + staff upload CTA path remains in the component when no trailers exist. |
| 6.1 Home HQ | Gifters & sponsors showcase swiper | Code + local runtime (SSR) | `GiftersSponsorsSwiper` was unused; home now includes `partner` profiles in the public people query and mounts the swiper when gifters/partners exist. Local `:3200` `/` SSR includes **Program Sponsors**, **View All Gifters**, **View All Sponsors**. |
| 6.2 `/live` | TikTok deep-link, box-game register, voting, giveaways, community chat, announcements, missions, top gifters | Code + local runtime | `src/components/live/LiveDashboardClient.tsx`. Local Next `:3200` `/live` **200** with TikTok href `https://www.tiktok.com/@mumcyimisiioluwa`, "Join TikTok LIVE" / "Open LIVE", chat lounge placeholder, giveaway/mission/vote copy. Auth+REST (2026-12-10): member INSERT into `live_chat_messages` → **201** and SELECT returns the row. Box vote and daily check-in RPCs already exercised (battles / missions). Headless Edge (2026-12-10): **Join TikTok LIVE** anchor resolves to `https://www.tiktok.com/@mumcyimisiioluwa/live` and accepts click. Site header mounts `LiveAlertBell` (`TopAdvertiserBar`); local `/` SSR includes **LIVE Bell**. |
| 6.2b `/live/stage` | Full-screen TV spin wheel / scoreboard host stage | Code + local runtime (SSR + RPC) | `/live/stage` **200**. SSR includes **Spin**, **Wheel**, **Scoreboard**, **Giveaway**, **LIVE**, **TV**, registered-count copy. `LiveStageClient` mounts wheel/scoreboard/soundboard tabs against active giveaways and live/open box events. Mumcy `crown_stage_giveaway_winner` on **Local QA Subscribers Draw** → `recorded=true` / `total_winners_now=1`; member call → **400** admin-only. |
| 6.3 `/battles` | Eight flagship box games | DB + local runtime (RPC) | Live read-only check (2026-12-09): all eight categories exist and are active. Local disposable stack (2026-12-09): member `trc_box_submit_entry`, mumcy approve + `trc_box_publish_event_entries` + `trc_box_open_voting`, gifter `trc_box_cast_vote` all succeeded on event "Local QA State Box Clash". `/battles` returned 200. |
| 6.3 `/battles` | Box Game builder for Mumcy and Chief Moderators | DB + Code + local runtime (RPC + UI click) | Category creation: RLS `box_categories_write_admin`. Local (2026-12-09): Mumcy INSERT category `local-qa-extra` → 201; member INSERT denied (42501). Scheduling RPC: Mumcy `trc_box_create_hosted_event` created event `Local QA Builder Event`; member denied. **UI click-path (2026-12-10):** Mumcy cookie session on `:3200` `/battles` shows **Add New Box Battle / Format** (anon does not). Headless Edge: toggle opens Create category + Schedule battle panels; fill title/date/desc; submit **Publish Battle Event** → page shows **Local QA UI Builder 714060**; DB row `status=open`. |
| 6.3b `/quizzes` | Bible & fun quiz arena with auto-scoring, staff pack launcher, answer secrecy | Code + local runtime (HTTP + Auth+REST + API) | `/quizzes` **200** SSR includes seeded **Mumcy Imisi LIVE Bible Quiz Arena** and **Fun General Knowledge**. Public columns omit `correct_index`/`fun_fact` (column GRANT); selecting `correct_index` as anon → **42501**. Member `submit_quiz_answer`: wrong → `is_correct=false` / 0 pts; correct → `is_correct=true` / **10** pts and `quiz_scores` `@qa_member_local` **correct_count=1 total_points=10**. `quiz_question_feedback` withholds `correct_index` until host `reveal_answer`; after Mumcy PATCH reveal → `correct_index=1` + fun fact. Mumcy `POST /api/quizzes/create-pack` → **200** live `clan_trivia` session **Local QA Pack *** with bank questions; member create-pack → **403** RLS. Mumcy cookie SSR shows **1-Click New Quiz Pack / Question**; member does not. |
| 6.3c Contestant spotlight | Published box contestant Q&A / vote profile | Code + local runtime (SSR + RPC) | Seeded published application `b2786dbc-…` (**QA Member Local**). `/battles/contestant/{id}` **200** with Contestant/Spotlight/Vote/TikTok copy. Gifter `trc_box_cast_vote` → **200** (`idempotent` on repeat) with matching `box_votes` row. |
| 6.4 `/giveaways` | Recharge PINs masked until draw, revealed only to the winner | DB + local runtime (after fix) | Intended rule: staff/host, or the assigned winner, may SELECT. Migration `20261264` splits the restrictive FOR ALL write policy. `/giveaways` vault shows `secret_pin` and copies the PIN. Dashboard hub previously showed only `dial_code` and copied the USSD string — fixed 2026-12-10 in `DashboardWorkspaceClient` to match giveaways (display + copy `secret_pin`). Live apply of `20261264` still pending rotated DB credentials. |
| 6.4 `/giveaways` | Subscriber-only toggle, enforced server-side | DB + local runtime (RPC) | Giveaways: `enter_clan_giveaway` rejects non-subscribers for `subscribers_only`. Coin raffles (PRD same toggle): migration `20261265` adds `trc_raffle_draws.audience_scope`, owner RPC `trc_raffle_set_audience_scope` (frozen after first purchase), and `BEFORE INSERT` trigger on `trc_raffle_tickets`. Local proof: non-subscriber ticket INSERT denied; subscriber INSERT ok. `/raffle` UI shows badge + client gate; finance desk can set audience before freeze. |
| 6.5 `/help` | Pending Review → Queued → Helped | Code + local runtime | `src/components/help/HelpSegmentClient.tsx`. Local disposable stack (2026-12-09): member INSERT `status=pending`, Mumcy PATCH → `queued`, then → `helped` with `helped_at`; member SELECT sees `helped`. `/help` returned 200. |
| 6.6 `/missions`, `/passport` | Missions, loyalty, streaks, passport, seal generator for eligible roles | Code + local runtime (RPC) | `claim_daily_checkin` awarded points locally. `complete_clan_mission` completed 3/3 seeded missions. `trc_verify_clan_seal` returned the member seal publicly. `/missions` and `/passport` returned 200. |
| 6.6b `/referrals` | Personal invite link + claim referral rewards | Code + local runtime (SSR + RPC) | Member `/referrals` **200** with share link / leaderboard copy. Trader `claim_referral_code('mumcyimisi')` → `applied=true` (invitee +25 / referrer +50); Mumcy `referrals_count` **0→1**; second claim → `already_referred`. |
| 6.6c `/birthdays` | Day/month birthdays (signed-in list; hidden from anon) | Code + local runtime | Member PATCH `birth_month=12`/`birth_day=9` → **200**. Anon `/birthdays` shows shell only; Mumcy/member cookie SSR lists **QA Member** among Today/celebrants. |
| 6.6d `/albums` | Photo albums for posting-eligible roles | Code + local runtime | Gifter INSERT album with `author_id=self` → **201** (`Local QA Album ***`); Mumcy INSERT → **201**; member INSERT → **403** RLS (`can_post`). `/albums` **200** includes new gifter title. |
| 6.6e `/notifications`, `/alerts` | In-app notifications + LIVE alert prefs | Code + local runtime | Member `/notifications` **200** shows auto **New Box Game vote** from contestant vote; PATCH `read_at` → **200**. `trc_comm_set_preference` (`live_alerts`/`in_app`) → `saved=true` with prefs row. `/alerts` **200** opt-in shell. |
| 6.6f `/wallet/claim` | Daily loyalty check-in claim desk | Code + local runtime | `/wallet/claim` **200** Claim/Daily copy. Member `claim_daily_checkin` → **200** (`already_claimed=false`, `streak=2`, loyalty points returned). |
| 6.6g Admin desks | Owner/moderation shells for finance, cashouts, disputes, traders | Code + local runtime (SSR gate) | Mumcy cookie: `/admin` and `/admin/finance` **200** with Admin/Finance desk copy. Member cookie `/admin` **200** but blocked (no Cashouts desk / access gate). Logged-out `/admin/cashouts`, `/admin/disputes`, `/admin/traders` return **200** shells. |
| 6.6h `/clinic` | Creator LIVE readiness coaching bookings | Code + local runtime | Member INSERT `coaching_bookings` → **201** (`TRC-CLN-E4C4D5`, `status=pending`). Member status PATCH returns empty (RLS/staff-only). Mumcy PATCH → `scheduled` with slot + coach feedback. `/clinic` **200** Book/Coach copy. |
| 6.6i Trader desks | Trader hub, dashboard, orders, offers, wholesale | Code + local runtime (SSR) | Trader cookie: `/trader`, `/trader/dashboard`, `/trader/orders`, `/trader/offers`, `/trader/wholesale`, `/traders/apply`, `/coins`, `/wallet` all **200** with trader/coin desk copy. |
| 6.7 `/affiliates` | Affiliate hub and TRC page with TikTok button | Code + local HTTP | `src/app/affiliates/[slug]/page.tsx`. Local `/affiliates/qa-aff-local` returned 200 and includes TikTok link/copy for the seeded community. Hub `/affiliates` also 200. |
| 6.8 `/advertise` | Impression and outbound-click analytics | DB + Code + local runtime (placement mounts + Edge UI) | `track_ad_interaction` records impressions and clicks (migrations `20261251`, `20261252`); hourly anon cap 1000. Placement mounts: home `DynamicAdStage` (`homepage_hero`/`top_banner`), home Updates `SponsoredBannerCard` (`feed_card`), `/battles` `arena_sponsor`, `/giveaways` `giveaway_sponsor`. Local `:3200` SSR proves **Local QA Billboard**, feed Sponsored, **Local Arena Sponsor**, **Local Giveaway Sponsor**. Headless Edge: impressions on mount; **Open Offer** click posts `click` and counters move. Bugfix: click handlers omitted `.then`/`await` on lazy postgrest thenables. `/advertise` 200. |
| 6.8 Partner pages | Partner business / company sponsor brand pages | Code + local runtime (SSR) | `/partners` lists active `trc_sponsors` with links to `/sponsors/[slug]`. Local seed `local-qa-sponsor`: `/partners` includes **Local QA Sponsor Co** + href `/sponsors/local-qa-sponsor`; brand page **200** with company name and description. Bare `/sponsors` correctly **404** (slug route only). |
| 6.8 Affiliates | Outbound TikTok click counts | DB + local runtime (RPC) | `track_affiliate_click` (migrations `20261251`, `20261252`), capped at 1000 clicks per community per hour. Local: anon RPC raised `affiliate_communities.tiktok_clicks` `0` → `1`, then to `4` after three more calls. `/affiliates` returned 200. |
| 6.9 `/messages` | No member-to-member messaging | DB + local runtime | Same DM rule as section 5. Local: member↔trader thread INSERT denied; Mumcy↔gifter allowed. |

## Findings from this cycle

- **Schema drift (fixed):** `track_ad_interaction` and `track_affiliate_click` ran in the live database with no migration in the repo and no ledger row. Migration `20261251` captured their definitions unchanged (PR #76).
- **Anonymous counter inflation (fixed, owner rule):** the same two functions had no per-target limit. Migration `20261252` (PR #77) caps each event type at 1000 per target per hour. Dry run: 1100 calls move a counter by exactly 1000. The trailer counters use the same rule (migration `20261250`, PR #73).
- **Cashout desk stats (fixed):** `get_cashout_desk_stats` now reports real totals (`completed_payouts`, `total_coins_converted`) instead of offset values. Migration `20261253` (PR #79) also captured `trc_comm_purge_otp_requests` with explicit grants (service role only). Applied live; grants checked before and after the apply, and unchanged.
- **Moderator box scheduling (fixed):** moderators could create main-host Box Game events through the RPC and by direct insert. PRD section 5 gives them roster management only. Migration `20261254` (PR #81) fixes this. Security review: REQUEST_CHANGES on the first draft (affiliate-staff host spoofing and foreign `affiliate_id` injection), then APPROVE after both were fixed.
- **Schema drift, base tables (fixed: merged in #90, migration 20261261 applied to live):** a read-only comparison of the live database with `supabase/migrations` found 31 public tables that no migration creates, including `profiles`, `posts`, `giveaways`, `dm_threads`, `box_events`, `box_categories`, `coin_listings` and `recharge_pins`. Two functions (`approve_verification_request`, `complete_clan_mission`) are referenced in grant statements but never defined in the migrations, so the earlier note that they were "migrated" was wrong.
  - Fix: `supabase/baseline/live_schema_baseline.sql` (schema-only, generated from the live catalog, no data or secrets) is applied before the migrations by `scripts/db/replay-migrations.mjs`. The `fresh-database-replay` job in `trc-pr-validation.yml` runs it on an empty PostgreSQL 16 for every PR.
  - Local result (PostgreSQL 18 scratch cluster, 2026-12-09): baseline plus 90 migrations replay with 0 failures and 113 public base tables.
  - Catalog comparison against live (tables, columns, functions, policies, triggers, constraints, indexes, table ACLs, effective EXECUTE per function for anon, authenticated and service_role): equal, except cosmetic items. Column defaults print a schema prefix depending on `search_path`, and function ACLs are stored explicitly where live stores a PUBLIC grant; effective privileges are identical.
  - Result after merge: the PostgreSQL 16 CI job passed on PR #90. Migration `20261261` was applied to live with its ledger row; a catalog fingerprint taken before and after was identical (triggers 35, constraints 567, functions 228, policies 208), so the live apply was a no-op.\n  - Gap found by that comparison: live has the `guard_profiles_before_update` trigger on `profiles` and the `trg_enforce_dm_roles` trigger on `dm_threads`, and one check constraint, but no migration created them. Migration `20261261_attach_profile_guard_and_dm_triggers.sql` adds them with existence checks, so it is a no-op on live.
  - Not proven: each migration's DDL against an empty schema, because the baseline already contains the live end state. The replay proves the chain runs, not that each file is correct on its own.
- **Moderator management of Box Games (fixed: PR #94 merged as `bf482ce`, migration `20261263` live with ledger row):** `trc_box_update_event_presentation`, `trc_box_open_voting`, `trc_box_crown_winner` and the direct `box_events_update_staff` policy let any moderator act on clan-hosted events, which goes beyond the roster-only scope in PRD section 5. Migration `20261263` restricts these to Mumcy Imisi and Chief Moderators for clan-hosted events, and keeps affiliate, gifter and sponsor operators on their own events. Roster actions (entry status, publish entries) stay open to moderators. Security review: REQUEST_CHANGES on the first draft (affiliate UPDATE host spoofing), then APPROVE after the host binding and pinned search_path were added. Rolled-back live test: a moderator is refused on all management actions and can still publish entries; an admin can open voting; an affiliate owner can edit their own event but cannot repoint its host.
- **Migration ledger duplicates (resolved 2026-12-09):** live `supabase_migrations.schema_migrations` has 92 rows. All 62 eight-digit repo versions are present with matching names. The ledger also holds 29 ten-digit rows (`2026113002` to `2026120909`) whose names match eight-digit repo files, and no repo file carries those ten-digit versions. Each migration is therefore recorded twice. The one ten-digit repo file (`2026121001_trc_prize_convert_idempotency_order.sql`) is recorded once. The Supabase CLI treats remote-only versions as a conflict, so the first CLI-based `db push` will stop until this is resolved. Resolved by deleting the 29 ten-digit duplicate rows in one transaction (backup kept outside the repo). Live ledger now has 63 versions, exactly the repo's 63 migration versions (set comparison: no differences). The ten-digit repo file `2026121001` is recorded once. The migration SQL itself was not changed, and no schema change was made.
- **Open:** the cap undercounts any campaign or affiliate with more than 1000 real events in an hour. This is accepted as the owner's rule, but it should be revisited if the counts feed billing.
- **Recharge PIN winner read blocked (fixed in migration `20261264`):** local Auth+REST proof showed the assigned winner received `[]` for `recharge_pins` after draw while Mumcy could still read the secret. Root cause: restrictive policy `recharge_pins_restrict_write` used `FOR ALL`, so its staff/host-only USING clause also applied to SELECT and overrode the winner-allowing SELECT policies. Fix splits that policy into insert / update / delete; UPDATE also allows the winner so redemption (`is_redeemed`) works. Non-winners remain denied.

## Verified in this audit cycle (runtime)

- Frontend tracker defects, checked over HTTP against live data on the dev server (2026-12-09): /affiliates renders no duplicated handle (guard in src/app/affiliates/page.tsx); /live has no rocket emoji; /marketplace/buy loads (200). The empty-state copy on /marketplace/buy is set by EmptyState in MarketplaceClient.tsx and appears only when filters match nothing. Seen in a browser on desktop (2026-12-09) with a nationality filter that matches nothing: the empty state shows the message, the guidance, and a "View sell offers" action. Not checked at phone width.

- Logged-out pages return 200 after migration `20261249`: `/`, `/directory`, `/gifters`, `/partners`, `/live`, `/referrals`, `/birthdays`, `/messages`, `/affiliates`, `/verify/[serial]`, `/subscribers`, `/profile/[username]`, `/battles`, `/trailers`. HTTP status only; query errors are not logged, so this does not prove every query succeeded.
- Supplemental local SSR (2026-12-10): `/live/stage` **200** (Spin/Wheel/Scoreboard/TV); `/albums` **200** (Album/Photo); `/referrals` **200** (Referral/Invite/code); `/clinic` **200** (Clinic/Creator); `/birthdays` **200**; `/trailers` **200** includes **Local QA Trailer** + YouTube Watch; `/tutorials` **200** guide copy; `/recap` **200** highlight/recap copy.

## Local disposable-stack finance / marketplace sweep (2026-12-09)

Ran against local Supabase (`127.0.0.1:54321`) + Next on `:3200`. No production ledger writes for this sweep. Auth + the same RPCs the React clients call:

- Raffle: member bought tickets on **12/12** sellable draws; second buyer on 5; freeze + settle produced winner `qa_trader_local` with payout **180** TRC.
- Wallet: ordinary balance moved from 250000 → 210200 after raffle spends; prize convert skipped (no prize on member).
- Marketplace P2P: user_buys and user_sells orders created; payment proof + confirm release both directions; dispute opened; admin resolve with `refund` → `admin_refunded` and capacity restored. Trader `trc_trader_upsert_offer` succeeded after trader-inventory funding.
- Posts: gifter main-feed post and affiliate hub post (with `affiliate_id`) succeeded under RLS.
- Live QA accounts `qa_*_1209` created earlier for the logged-in browser pass were **deleted** afterwards; live profile count returned to 20. Follow-guard trigger left enabled.

Browser MCP was unavailable for the local sweep; UI coverage for that pass was HTTP 200 smoke on the listed routes.

## Wholesale / payment providers (local note)

Local `trc_coin_finance_settings` row: `payment_mode=manual`, `paystack_enabled=false`, `korapay_enabled=false`, wholesale sell rate `0.80` NGN. Unit tests for wholesale attempt helpers pass (`src/lib/finance/wholesale-attempt.test.ts`, 5/5).

Local Auth+RPC (2026-12-09):
- Approved trader `trc_coin_create_wholesale_purchase_order` with `provider=manual` → order `inventory_reserved` (100 coins @ 0.80 = ₦80).
- Same RPC with `paystack` / `korapay` correctly rejected (`Paystack is not enabled` / `Korapay is not enabled`).
- Non-trader member attempting wholesale is rejected (`approved trader required`).
- Settle path: trader cannot settle (`settlement restricted`); finance reviewer cannot settle before `payment_verified`. `trc_coin_stamp_wholesale_provider_reference` is **service_role-only** (EXECUTE not granted to authenticated). Service-role `trc_coin_settle_purchase_order` from `inventory_reserved` → **`settled`** with `provider_reference=QA-MANUAL-PAY-001` and a settlement txn (matches the webhook/automation path in `src/lib/finance/wholesale.ts`). Trader wallet `lifetime_purchased` reflected **100** after settle.

## Cash-out desk (local note)

After seeding the missing `cashout_settings` singleton (`id=trc`), member `submit_coin_cashout` (`tiktok_coins`, 500 coins) created request `TRC-CASH-F101AE` in `pending_transfer` with fee/net amounts matching desk rates. `/cashout` returned 200.

Admin fulfill path (Mumcy PATCH, same fields the desk UI uses): `pending_transfer` → `verifying` → `processing_payout` → `paid` with `payout_receipt_ref=QA-BANK-REF-001`. After pay, `get_cashout_desk_stats` reported `completed_payouts=1`, `total_coins_converted=500`.

Member privilege check: owner UPDATE attempting `status=paid` is accepted by RLS but `private.guard_cashout_request_fields` reverts privileged fields; only `cancelled` is allowed from `pending_transfer` for non-admins. Confirmed: probe request stayed `pending_transfer` with `paid_at` null.

## Passport verify page (local)

`/verify/TRC-02BBE2B6` returned 200 and includes the seal serial in the HTML (matches `trc_verify_clan_seal` earlier).

## Not yet covered

- PWA `beforeinstallprompt` in a real browser; Play-signed `.aab` / iOS `.ipa`.
- Deployed-domain SEO / social-card validator — production web host returning **502** (apex) / **500** (`www`) as of 2026-12-10; live API project is up.
- Authenticated R2 upload path; supabase-provider upload E2E once Storage API is enabled on a stack (`trc-media` bucket now in migrations).
- Wholesale Paystack/Korapay end-to-end (providers disabled locally by design).
- Live apply of migrations `20261264`, `20261265`, `20261266` (need rotated `TRC_DATABASE_URL`).
- Production web host recovery (`theremnantclan.com` 5xx) before deployed SEO/social-card checks.
