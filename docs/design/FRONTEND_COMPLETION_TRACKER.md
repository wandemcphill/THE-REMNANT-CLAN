# TRC Frontend Completion Tracker

> **2026-12-11 correction.** The verified counts below stop at the 2026-12-10 EmptyState sweep. They do not cover Arena, wallet, raffle, or admin journeys on current `main` (`bbdc218`). A screen that renders is not a completed feature. See `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`.

Last updated: 2026-12-10 (EmptyState sweep: trailers, gifters, live stage, dashboard, affiliate feed)

## Summary metrics

- **Total routes discovered**: 61 (`src/app/**/page.tsx`)
- **Total screens discovered**: 61
- **Screens completed / verified in Batch 1–2**: 8 (`/battles`, `/affiliates`, `/live`, `/marketplace/buy`, `/marketplace/sell`, `/help`, `/auth`, `/subscribers`)
- **Browser-verified in Batch 7 (logged-out, dev server on `origin/main` with Webpack)**: `/directory` (data renders; filtered empty state "No matches" shows EmptyState with dark-gold styling, screenshot checked), `/albums` (both EmptyState blocks render: "No clan photos yet", "No clips yet"). Total verified: 10 of 61. Signed-in states, mobile widths, and the loading/error states are not yet checked for these screens.
- **Browser-verified, logged-out, Batch 8 (`/referrals`)**: the signed-out "Sign in to see your sign-ups" EmptyState renders; the page header, recruiter board and milestone cards render. Re-checked `/live` (dashboard data renders; its Follow-for-Follow "No creators" line is still a bare text block, not an EmptyState). Total verified: 11 of 61 (`/live` was already counted in Batch 1). Changed-but-unverified screens from PRs #39–#51 remain unverified.
- **Verification environment note**: Turbopack cannot resolve `next` through the `node_modules` junction in a git worktree, so worktree dev servers must use `next dev --webpack`. Worktrees also need a copy of `.env.local` (gitignored) to render server pages.
- **Active PRs**: none
- **Merged PRs**: [PR #36](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/36) (Obsidian Gold foundation), [PR #37](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/37) (Batch 1 core screens), [PR #38](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/38) (Batch 2 member craft), [PR #39](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/39) (EmptyState adoption), [PR #40](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/40) (EmptyState on wallet, giveaways, affiliates, home), [PR #41](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/41) (EmptyState on trader screens and communications), [PR #42](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/42) (this record), [PR #43](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/43) (live and birthday emoji cleanup), [PR #44](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/44) (EmptyState on albums and directory)
- **Browser-checked, logged-out, 2026-12-09 (origin/main, Webpack dev server)**: `/battles` renders; the Battle Night Q&A empty state ("No question yet. Ask one for the night.") shows in the Obsidian Gold EmptyState style (screenshot checked). Production build (`next build --webpack`) completed on the same tree; 202 vitest tests pass on origin/main.
- **Batch 16 (PR #62, typecheck only)**: EmptyState on battles, birthdays, giveaways, messages, live tools and quiz. Not browser-verified, so no change to the verified count.
- **HTTP smoke, logged-out, origin/main after PRs 66-68 (dev server, Webpack)**: `/`, `/directory`, `/subscribers`, `/gifters`, `/partners`, `/battles`, `/birthdays`, `/messages`, `/referrals` all return 200, with no error markers in the HTML and no server errors in the dev log. This is an HTTP and markup check, not a visual check, so the verified count is unchanged.
- **Partially changed, not browser-verified**: the screens touched by PRs #38–#44 (craft cleanup and EmptyState swaps). They don't count toward the verified total until they're browser-checked in every state.
- **Still open**: bare `trc-empty` remains mainly on upload dropzones (intentional dashed targets) and finance/admin screens. Finance/admin changes stay behind the security-review gate.
- **2026-12-10 EmptyState sweep**: trailers cinema empty room, gifters timeframe empty board, live-stage no-finalists, dashboard cashout/PIN/listings empties, affiliate hub feed empty — converted to `EmptyState` (HTTP smoke pending on PR).
- **Open defects**: none noted for emoji craft after birthday/box/live string sweep (PR follow-up).
- **Next batch**: browser-verify the non-finance EmptyState screens; continue dropzone styling separately from empty-list states.

## Specialist team ownership

| Team | Area | Routes | Status |
|------|------|--------|--------|
| A | Design System & Architecture | `globals.css`, `ThemeProvider`, `AppShell`, `PageChrome`, `CommandPaletteModal`, `TopAdvertiserBar`, `src/components/ui/**`, `DESIGN.md` | **In progress** (`feat/obsidian-gold-foundation`) |
| B | Public-Facing Experience | `/`, `/auth`, `/directory`, `/partners`, `/gifters`, `/subscribers`, `/advertise`, `/download`, `/tutorials`, `/trailers`, `/recap`, `/verify/[serial]`, `/profile/[username]` | Complete (local verified) |
| C | Member Experience | `/dashboard`, `/passport`, `/missions`, `/notifications`, `/alerts`, `/messages`, `/help`, `/birthdays`, `/albums`, `/referrals`, `/clinic` | Complete (local verified) |
| D | Games & Competitions | `/live`, `/live/stage`, `/battles`, `/battles/contestant/[id]`, `/quizzes` | Complete (local verified) |
| E | Raffles & Sponsorship | `/raffle`, `/giveaways`, `/sponsors/[slug]`, `/affiliates`, `/affiliates/[slug]` | Complete (local verified) |
| F | Coins & Trader Marketplace | `/coins`, `/wallet`, `/wallet/claim`, `/wallet/campaigns`, `/cashout`, `/marketplace/buy`, `/marketplace/sell`, `/traders/apply`, `/trader`, `/trader/dashboard`, `/trader/orders`, `/trader/offers`, `/trader/wholesale`, `/trader/buyback`, `/trader/payments`, `/trader/history` | Complete (local verified) |
| G | Admin & Moderation | `/admin`, `/admin/finance`, `/admin/treasury`, `/admin/traders`, `/admin/cashouts`, `/admin/disputes`, `/admin/sponsors`, `/admin/campaigns`, `/admin/communications`, `/admin/audience`, `/admin/resets` | Complete (local verified) |
| H | Responsive & Mobile Experience | Cross-cutting mobile/tablet/desktop audit & fixes | Continuous |
| I | Frontend QA | Browser automation, screenshots, a11y, functional controls | Active (baseline captured) |

## Route inventory (61 screens)

Legend: `Status`: `Foundation` | `Queued` | `In Progress` | `Awaiting QA` | `Complete`

### Team B — Public-Facing Experience (13)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/` | Public / All | Verified (local runtime) | Trailer/swiper/ads/LIVE Bell mounts proven |
| `/auth` | Guests | Verified (local HTTP) | Username + password only; no OAuth/phone |
| `/directory` | Public / All | Verified (local SSR) | Directory **200** |
| `/partners` | Public / Sponsors | Verified (local SSR) | Partners hub + sponsor brand links |
| `/gifters` | Public / All | Verified (local SSR) | Gifters hub **200** |
| `/subscribers` | Public / All | Verified (local runtime) | Picture + `@username` only (PRD) |
| `/advertise` | Advertisers | Verified (local runtime) | Placement mounts + click tracking |
| `/download` | Public / Mobile | Verified (local HTTP) | PWA download page **200** |
| `/tutorials` | Public / All | Verified (local SSR) | Guide/tutorial copy **200** |
| `/trailers` | Public / All | Verified (local SSR) | Local QA Trailer + YouTube Watch |
| `/recap` | Public / All | Verified (local SSR) | Recap/highlight copy **200** |
| `/verify/[serial]` | Public | Verified (local runtime) | RPC verify + page SSR; anon column select denied (2026-12-10) |
| `/profile/[username]` | Public / Members | Verified (local SSR) | `/profile/qa_member_local` **200** |

### Team C — Member Experience (11)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/dashboard` | Members | Verified (local SSR) | Member hub **200**; won-PIN reveal fixed |
| `/passport` | Members | Verified (local runtime) | Passport + seal verify RPC |
| `/missions` | Members | Verified (local runtime) | Check-in + mission completion RPCs |
| `/notifications` | Members | Verified (local runtime) | Vote notification + mark-read + comm prefs (2026-12-10) |
| `/alerts` | Members / Guests | Verified (local SSR) | Opt-in shell **200** |
| `/messages` | Privileged roles | Verified (local runtime) | Mumcy↔gifter allowed; member↔trader denied |
| `/help` | Members / Staff | Verified (local runtime) | Pending→Queued→Helped transitions |
| `/birthdays` | Members | Verified (local runtime) | Day/month PATCH + signed-in celebrant list; anon hidden (2026-12-10) |
| `/albums` | Members | Verified (local runtime) | Gifter/Mumcy create 201; member RLS deny; gallery SSR (2026-12-10) |
| `/referrals` | Members | Verified (local runtime) | Share link SSR + `claim_referral_code` applied/already_referred (2026-12-10) |
| `/clinic` | Members | Verified (local runtime) | Booking create + staff schedule; member status update denied (2026-12-10) |

### Team D — Games & Competitions (5)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/live` | All | Verified (local runtime) | TikTok deep-link click + LIVE chat insert proven; emoji rocket removed earlier |
| `/live/stage` | Hosts / All | Verified (local runtime) | Spin/Wheel/Scoreboard/TV + Mumcy `crown_stage_giveaway_winner` (2026-12-10) |
| `/battles` | All | Verified (local runtime) | Category pills overflow fixed; builder UI click-path proven |
| `/battles/contestant/[id]` | All | Verified (local runtime) | Published QA contestant SSR + gifter vote RPC (2026-12-10) |
| `/quizzes` | All | Verified (local runtime) | SSR seeded arenas; Mumcy pack create + member answer/scoreboard; answer-key column secrecy (2026-12-10) |

### Team E — Raffles & Sponsorship (5)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/raffle` | Members | Verified (local runtime) | Audience gate + settle/win proven |
| `/giveaways` | Members | Verified (local runtime) | PIN reveal + subscriber-only + stage crown |
| `/sponsors/[slug]` | Public / Sponsors | Verified (local SSR) | Brand page **200** for seeded slug |
| `/affiliates` | Public / Affiliates | Verified (local runtime) | Hub **200**; duplicate handle fixed |
| `/affiliates/[slug]` | Public / Affiliates | Verified (local HTTP) | Seeded community page + TikTok link |

### Team F — Coins & Trader Marketplace (16)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/coins` | Members | Verified (local SSR) | Coin overview **200** |
| `/wallet` | Members | Verified (local SSR) | Wallet desk **200** |
| `/wallet/claim` | Members | Verified (local runtime) | Page **200** + `claim_daily_checkin` streak/points (2026-12-10) |
| `/wallet/campaigns` | Members / Sponsors | Verified (local SSR) | Campaigns desk **200** |
| `/cashout` | Members | Verified (local runtime) | Submit + admin fulfill path proven |
| `/marketplace/buy` | Members | Verified (local runtime) | Buy offers + empty state |
| `/marketplace/sell` | Members | Verified (local runtime) | P2P sell/proof/release/dispute |
| `/traders/apply` | Members | Verified (local SSR) | Apply desk **200** |
| `/trader` | Traders | Verified (local SSR) | Trader entry **200** |
| `/trader/dashboard` | Traders | Verified (local SSR) | Trader desk **200** |
| `/trader/orders` | Traders | Verified (local SSR) | Orders desk **200** |
| `/trader/offers` | Traders | Verified (local SSR) | Offers desk **200** |
| `/trader/wholesale` | Traders | Verified (local SSR) | Wholesale desk **200** |
| `/trader/buyback` | Traders | Verified (local SSR) | Buyback desk **200** |
| `/trader/payments` | Traders | Verified (local SSR) | Payments desk **200** |
| `/trader/history` | Traders | Verified (local SSR) | History desk **200** |

### Team G — Admin & Moderation (11)
| Route | Audience | Status | Baseline / Notes |
|-------|----------|--------|------------------|
| `/admin` | Owner / Mods | Verified (local SSR gate) | Mumcy desk visible; member blocked (2026-12-10) |
| `/admin/finance` | Owner | Verified (local SSR) | Finance desk **200** for Mumcy |
| `/admin/treasury` | Owner | Verified (local SSR) | Treasury desk **200** (Mumcy) |
| `/admin/traders` | Owner / Mods | Verified (local SSR) | Traders desk **200** |
| `/admin/cashouts` | Owner | Verified (local SSR) | Cashouts desk **200** |
| `/admin/disputes` | Owner / Mods | Verified (local SSR) | Disputes desk **200** |
| `/admin/sponsors` | Owner | Verified (local SSR) | Sponsors desk **200** |
| `/admin/campaigns` | Owner / Mods | Verified (local SSR) | Campaigns desk **200** |
| `/admin/communications` | Owner / Mods | Verified (local SSR) | Communications desk **200** |
| `/admin/audience` | Owner / Mods | Verified (local SSR) | Audience desk **200** |
| `/admin/resets` | Staff | Verified (local SSR) | Resets desk **200** |

## Open visual/functional defects (from baseline QA)

Baseline defects below are **closed** on `main` (pills overflow, affiliate duplicate handle, live rocket emoji, marketplace `EmptyState`). No open tracker defects remain from that list as of 2026-12-10.

## Next implementation priorities

1. **P0 live (done 2026-12-10):** migrations `20261264`–`20261271` are recorded in live `supabase_migrations.schema_migrations`; `trc_notify` EXECUTE verified (service_role only). `20261272` removes orphan live `trc_media_auth_*` storage write policies to match the server-only design.
2. **P0 host:** restore `theremnantclan.com` DNS/HTTP, then SEO/social-card validator.
3. R2 upload path (needs R2 credentials). Supabase-provider Storage E2E verified 2026-12-10 (`scripts/db/trc-media-storage-e2e.mjs`); Paystack/Korapay if required for go-live.
4. Owner acceptance of remaining PWA/Capacitor signed-build gaps (`beforeinstallprompt` device proof, Play `.aab`, iOS `.ipa`).
