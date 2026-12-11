# TRC System Map

**Verified against code on:** `main` @ `8c35dfe` (2026-12-11, post-merge #256–#290)  
**Hints only (do not treat as current truth):** root `TRC_*.md`, older `docs/AUTONOMOUS_*`.  
**Companion:** `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md` — deeper journey detail; readiness rollup [`PLATFORM_STATUS.md`](./PLATFORM_STATUS.md); this file remains the engineering workspace map.

## 1. Runtime topology

```
Browser / PWA / Capacitor WebView
  → src/proxy.ts (Supabase cookie refresh; no auth redirects)
  → Next.js App Router RSC pages + Route Handlers
  → @supabase/ssr user client | service_role (server-only)
  → Supabase Postgres (RLS + SECURITY DEFINER RPCs)
  → External: Paystack, Korapay, Cloudinary, R2, Resend, Termii, Africa's Talking, Meta WA, Web Push
```

## 2. Auth & roles

| Concern | Implementation |
|---|---|
| Sign-up / sign-in | Username + password → internal email `@members.theremnantclan.local` (`/auth`) |
| Session | Supabase Auth cookies; `getServerAuthUser()` RSC memoization |
| Roles | `profiles.role`: `mumcy_imisi`, `chief_moderator`, `moderator`, `gifter`, `partner`, `affiliate`, `member` |
| Admin helper | `isClanAdmin()` = owner \|\| chief_moderator — **not** treasury authority |
| Owner finance | `mumcy_imisi` / `isPlatformOwnerRole`; delegation via `trc_coin_treasury_permissions` |
| Role lock | `#264` / `20261282` — ClanRole changes + staff password resets hardened |
| API gates | `#271` — shared `api-role-gates` + forbidden-role matrix (finance + Arena staff create) |
| DMs | DB `private.can_dm_pair` — Mumcy ↔ privileged roles only |
| Public profiles | Column grants / `PUBLIC_PROFILE_FIELDS`; seal verify RPC |

## 3. Route inventory (pages)

66 App Router pages under `src/app/**/page.tsx`. Major surfaces:

| Domain | Routes |
|---|---|
| Identity | `/auth`, `/profile/[username]`, `/directory`, `/passport`, `/verify/[serial]` |
| Engagement | `/`, `/dashboard`, `/albums`, `/live`, `/live/stage`, `/followers` via API, `/subscribers`, `/gifters`, `/partners`, `/affiliates`, `/messages`, `/notifications`, `/alerts`, `/help`, `/birthdays`, `/clinic`, `/recap`, `/tutorials`, `/trailers`, `/download` |
| Economy | `/wallet`, `/wallet/claim`, `/wallet/campaigns`, `/coins`, `/raffle`, `/giveaways`, `/cashout`, `/marketplace/*`, `/trader/*`, `/traders/apply` |
| Competitions | `/battles`, `/battles/contestant/[id]`, `/arena`, `/arena/[matchId]`, `/quizzes` |
| Ads / campaigns | `/advertise`, `/campaigns`, `/sponsors/[slug]` |
| Admin | `/admin`, `/admin/{finance,treasury,traders,disputes,cashouts,campaigns,sponsors,audience,communications,resets,arena-preview}` |

## 4. API inventory

35 route handlers. Clusters:

- **Arena:** `/api/arena/queue`, `/api/arena/matches`, `/api/arena/matches/[matchId]/{actions,cancel,snapshot,replay}`, `/api/arena/ads/telemetry`
- **Finance:** wholesale checkout/recover, raffle draw/generate/cancel, p2p expire, opening inventory, KYC upload/document-url, Paystack/Korapay webhooks
- **Communications:** dispatch, worker, push subscribe, phone, provider webhooks
- **Automation:** go-live-blast, live-gift, sync-tiktok, tiktok-publish
- **Media / misc:** `/api/upload`, verify-battle-video, follows, gifts/send, quizzes/create-pack

## 5. Data & migrations

| Layer | Notes |
|---|---|
| Baseline | `supabase/baseline` + ordered migrations |
| On `main` | Through `20261286` (no newer migration in #270–#279 wave) |
| Next free id | **`20261287+`** |
| Live apply | `20261279`–`20261286` **verified** on live ledger (TRC-13; session-pooler spot-checks; no new SQL). Rotate DB password (exposed in chat). |
| Host secrets | `.github/host-secrets.blueprint.yml` (#277) — placeholders; owner sets live Arena/finance/comms values; communications checklist `docs/communications/SETUP.md` |
| Draft (not migrations) | `docs/expansion/*.sql` still present; Arena schema already promoted as `20261273+` on `main` |
| Ledger | Double-entry `trc_coin_*`; wallet classifications ordinary / promotional / withdrawable_prize; `#260` integrity guards; `#272` claim/raffle/P2P journeys |
| Raffles | Templates Mon–Sun prices `100…10000` TRC (₦ face values); generator + commit-reveal settle; orphan schedule lock `#262`; giveaways kept separate `#273` |
| Arena | `trc_arena_*` tables + atomic commit RPC; queue release `#256` + stuck-live abandon `#266` + Quiz complete→requeue `#274`; gated by `TRC_ARENA_DB_ENABLED` |
| Treasury | Owner + delegated permissions; `#278` matrix evidence (Vitest + DB harness) |
| Mobile | PWA manifest/SW + Capacitor shells; `#279` polish — store signing still owner |

## 6. Major journeys (code-traced)

| Journey | Entry → Authority | Status |
|---|---|---|
| Register / login | `/auth` → Supabase Auth | INTEGRATED (not multi-account retested here) |
| Daily 5 TRC claim | `/wallet/claim` → `trc_claim_daily_promotional` | INTEGRATED (+ advisory lock `#260`; journey `#272`) |
| Raffle enter | `/raffle` → `trc_raffle_buy_tickets` | INTEGRATED; member listing filtered (`#257`); orphan lock (`#262`); journey `#272` |
| P2P sell prize | `/marketplace/sell` → p2p RPCs using withdrawable_prize | INTEGRATED (post-20261270; journey `#272`) |
| Wholesale buy | `/trader/wholesale` → checkout + webhooks | INTEGRATED; recover Actions wired (`#258`); live cron needs secrets (`#277` blueprint) |
| Arena queue | `/arena` → `/api/arena/queue` → claim RPC | Code on `main` (#256/#266/#274); gated until owner env |
| Box games | `/battles` → box RPCs | INTEGRATED (separate from Arena; `#265` wheel isolation; `#276` copy) |
| Giveaways | `/giveaways` → enter/draw RPCs | INTEGRATED (separate from raffle; `#273`) |
| Ads / prize badge | telemetry + `canAdvertisePrizePool` + inventory (`#267`) | INTEGRATED; badge requires reconciled settlement |

## 7. CI / what can be tested here

| Check | This VM | CI |
|---|---|---|
| `npm test` / `npm run lint` / `npm run build` | Yes | Yes |
| Disposable Postgres harnesses | No (no Docker) | Yes |
| Live Supabase / production host | No (policy + no claim without evidence) | N/A |
| Browser multi-account | Optional via automation; not claimed | N/A |

## 8. Product rules (preserve)

1. Seven weekday raffles: 100 / 500 / 700 / 1000 / 3000 / 5000 / 10000 TRC (₦ face), 20:00 Africa/Lagos, sales close T−1h, max 10 tickets, 18+ consent.
2. Wholesale ₦0.80 to approved traders only; Paystack + Korapay + manual fallback.
3. Members trade via authorised traders (P2P); no invented user↔platform buyback.
4. Daily manual claim = 5 promotional TRC.
5. Raffle winnings → `withdrawable_prize`.
6. Default raffle fee 10% (1000 bps), owner-configurable {500,1000,1500,2000}, freeze on first ticket.
7. Owner vs treasury delegation vs `isClanAdmin()` boundary.
8. Username+password auth; affiliates ≠ athletes; box games ≠ buzz games; raffle ≠ giveaway ≠ live wheel.
