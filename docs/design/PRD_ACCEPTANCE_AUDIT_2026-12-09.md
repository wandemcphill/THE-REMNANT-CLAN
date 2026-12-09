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
| Web access with SEO and OpenGraph previews | Open | Metadata not yet checked. |
| PWA one-tap install (`beforeinstallprompt`), iOS guide, `.apk` | Code | `src/components/pwa/InstallAppModal.tsx`, `src/app/manifest.ts`, `public/sw.js`. Install prompt not exercised. |
| Capacitor Android and iOS wrapper | Code | `capacitor.config.ts`, `android/`, `ios/` present. Signed `.aab` and `.ipa` builds not verified. |

## 3. Core principles

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| Cloudflare R2 presigned media uploads with Supabase fallback | Code | `src/app/api/upload/route.ts` references presign and R2. End-to-end upload not exercised. |

## 4. Registration and authentication

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| Username and password only; no email, phone, or OAuth | Code | `src/app/auth/page.tsx` states "Username and password only" and has no OAuth or OTP calls. |

## 5. Roles and permissions

| Requirement | Status | Evidence / gap |
| --- | --- | --- |
| DM pairs: Mumcy ↔ Chief Moderator, Moderator, Gifter, Partner, Affiliate Owner only | DB | `private.can_dm_pair`, migration `20261246` (PR #66). Community members and subscribers have no DM pair. |
| RLS enforces DM pairs | Open | The function is verified. That `dm_threads` RLS calls it was not re-checked in this audit. |
| Subscribers page shows picture and `@username` only | Code | `src/app/subscribers/page.tsx` selects `id, username, tiktok_handle, avatar_url`. |
| Affiliate owners show community member count as a number only | Open | The owner studio lists members. Public-page rendering not checked. |

## 6. Feature modules

| Module | Requirement | Status | Evidence / gap |
| --- | --- | --- | --- |
| 6.1 Home HQ | Live registered-member counter, leadership showcase, gifters and partners showcase, media feed | Code | `src/app/page.tsx` present. Counter values not checked against live data. |
| 6.2 `/live` | TikTok deep-link, box-game register, voting, giveaways, community chat, announcements, missions, top gifters | Code | `src/components/live/LiveDashboardClient.tsx`. Not exercised. |
| 6.3 `/battles` | Eight flagship box games | Open | Game names not checked one by one against seed data. |
| 6.3 `/battles` | Box Game builder for Mumcy and Chief Moderators | Open | Not checked. |
| 6.4 `/giveaways` | Recharge PINs masked until draw, revealed only to the winner | Open | Not checked. |
| 6.4 `/giveaways` | Subscriber-only toggle | Open | Not checked. |
| 6.5 `/help` | Pending Review → Queued → Helped | Code | `src/components/help/HelpSegmentClient.tsx`. |
| 6.6 `/missions`, `/passport` | Missions, loyalty, streaks, passport, seal generator for eligible roles | Code | Components present. Not exercised. |
| 6.7 `/affiliates` | Affiliate hub and TRC page with TikTok button | Code | `src/app/affiliates/[slug]/page.tsx`. Not exercised. |
| 6.8 `/advertise` | Impression and outbound-click analytics | Open | Components present. Event tracking not verified. |
| 6.9 `/messages` | No member-to-member messaging | DB | Same DM rule as section 5. |

## Verified in this audit cycle (runtime)

- Logged-out pages return 200 after migration `20261249`: `/`, `/directory`, `/gifters`, `/partners`, `/live`, `/referrals`, `/birthdays`, `/messages`, `/affiliates`, `/verify/[serial]`, `/subscribers`, `/profile/[username]`, `/battles`, `/trailers`. HTTP status only; query errors are not logged, so this does not prove every query succeeded.

## Not yet covered

Finance, wallet, and trader flows are covered by `docs/security/FINANCE_ADMIN_REVIEW_2026-12-09.md`. Browser journeys, the box-game builder, giveaways, and the advertiser analytics are still open.
