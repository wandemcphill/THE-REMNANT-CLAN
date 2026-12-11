# TRC Feature Parity Register

**Classification:** A = production-ready evidence · B = integrated + automated tests · C = integrated, weak tests · D = partial / gated · E = UI-only or stub · F = missing · G = contradicting product rules  

**Scope date:** 2026-12-11 · Code base: `main` @ `8c35dfe` (merged #256–#290)  
**Migrations on `main`:** through `20261286` · Next free id: **`20261287+`**  
**Live DB:** `20261279`–`20261286` **verified present** on live ledger (TRC-13; session-pooler spot-checks; no new SQL applied). Owner should **rotate DB password** (credentials exposed in chat).  
**Host / Render:** Blueprint `#277` + first-host baseline `#284` (`render.yaml`, `/api/health`, [`RENDER_DEPLOY.md`](./RENDER_DEPLOY.md)) — live secret values still owner. Readiness rollup: [`PLATFORM_STATUS.md`](./PLATFORM_STATUS.md).

| ID | Capability | Class | Evidence | Gap / next |
|---|---|---|---|---|
| FP-AUTH | Username/password auth + staff resets | B | `/auth`, `clan-config`, `/admin/resets`, `#264` role/reset hardening (`20261282`); `#271` forbidden-role API gates; `#290` credential error UI + Vitest | — |
| FP-ROLES | Role hierarchy + DM boundary | B | RLS `can_dm_pair`, UI gates, `#264` ClanRole lock, `#269` admin RLS align (`20261286`); `#271` finance/Arena staff create matrix | — |
| FP-PRIVACY | Anon profile column privacy | B | `20261249`, public-profile helpers | Continuous grant audits |
| FP-LEDGER | Double-entry TRC Coin ledger | B | `trc_coin_post_transaction`, wallet summary RPC, `#260` integrity guards (`20261280`); live ledger verified | Owner supply reconcile spot-check |
| FP-WALLETS | Ordinary / promo / prize buckets | B | phase4 classifications, wallet-rules + integrity tests | — |
| FP-CLAIM | Daily 5 TRC manual claim | B | `/wallet/claim`, `trc_claim_daily_promotional` (advisory lock via `#260`); `#272` journey harness; `#290` empty/error UI + Testing Library | — |
| FP-RAFFLE | 7 weekday draws + buy/settle | B | Templates + RPCs + harnesses; listing filter (`#257`); orphan lock (`#262` / `20261281`); owner cancel (`#268`); `#272` journeys; `#290` buy-gate UI tests; live schema verified | — |
| FP-GIVEAWAY | Recharge PIN / lucky draws | B | `/giveaways`, enter/draw RPCs; `#273` copy/nav separation from paid raffle; `#285` Vitest + `scripts/db/giveaway-journeys.test.mjs` enter/draw/denial (PIN assign, ticket/subscriber/inactive/non-admin) | Keep separate from raffle |
| FP-P2P | Trader marketplace escrow | B | marketplace pages, p2p RPCs, oversell harness; `#269` owner expire UI; `#272` happy-path journey; `#290` marketplace empty/error UI | — |
| FP-WHOLESALE | Paystack/Korapay/manual | B | checkout + webhooks + recover + Actions (`#258`); host secrets blueprint (`#277`); `#286` Vitest journey fixtures (checkout gates, webhook signature denials, recover worker-secret gate) | Owner: set live `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` |
| FP-KYC | Trader KYC private storage | B | dedicated upload routes, server-only; `#271` document-url gate | — |
| FP-TREASURY | Owner + delegated permissions | B | treasury UI + RPCs; `#265` sponsor grant audit; `#278` owner/delegated permission matrix (Vitest + DB harness); `#280` jsonb search harness fix | Owner: confirm live permission rows |
| FP-BOX | Box Games / battles | B | `/battles`, box-games lib; `#265` live-wheel prize isolation; `#276` terminology; `#287` Vitest journey harness (`src/lib/box-games/journeys*`) entry / denial / result | Keep separate from Arena |
| FP-ARENA-ENGINES | Six game engines + rehearsal | B | `/admin/arena-preview`, vitest | — |
| FP-ARENA-PERSIST | DB store + atomic RPC | D | migrations `20261273+` on `main` + live through `20261286` verified; env gate off by default; blueprint `#277`; Render keeps `TRC_ARENA_DB_ENABLED=0` | Owner: set live `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` |
| FP-ARENA-QUEUE | Matchmaking queue | D | `#256` release + `#266` stuck-live abandon + `#274` multi-question complete→requeue; `#288` rehearsal multi-account Vitest (queue→match→complete/cancel/timeout→requeue, 1v1+3P) | Code + rehearsal evidence; **still D** until live Render Arena env (owner-only) |
| FP-ARENA-RT | Broadcast/Presence | C | `use-arena-realtime` | Needs enabled storage |
| FP-ADS | Ad inventory + prize funding gate | B | telemetry, prize-funding tests, `#267` inventory/review (`20261284`); live schema verified | — |
| FP-CAMPAIGNS | Campaigns + evidence | B | campaign harness in CI; evidence-review helpers | — |
| FP-COMMS | Outbox + push/SMS/email/WA | C | worker routes + `#261` delivery truth + `#268` admin auth (`20261285`) + `#275` failure/retry/consent deepen + `#289` worker-route Vitest (auth/claim/consent/mark visibility); owner checklist `docs/communications/SETUP.md` | Owner: provider secrets + Hub worker_url / Vault / pg_cron |
| FP-NOTIF | Notifications inbox/badge | C | Realtime badge + `#261`/`#275`/`#289` truthful send + failure visibility + Hub terminal/pending notes via worker evidence | Provider acceptance before `sent` |
| FP-MEDIA | Upload Cloudinary/R2/Supabase | B | `/api/upload`, media harness | — |
| FP-TIKTOK | LIVE bridge / sync | B | automation routes + bridge script; `#282` fail-closed auth helpers + Vitest denials | Owner: set `TRC_LIVE_BRIDGE_TOKEN` + service role on host |
| FP-MOBILE | PWA + Capacitor shells | C | `manifest`, `sw.js`, android/ios; `#279` shell polish + integrity tests | Owner: store signing / release artifacts |
| FP-ADMIN | Admin command + auth gates | B | `#268`/`#269` owner controls; `#271` forbidden-role gates; `#290` AccessDenied / admin page gate UI + tests; live schema verified | — |
| FP-CI | PR validation | B | 5-job workflow; merge wave green; claim/raffle/P2P + giveaway + treasury + arena rehearsal + frontend component harnesses in CI | Docker-less agents rely on CI |

## Product-rule contradictions (G)

None newly verified this session. Preserve terminology: **affiliates** (not athletes), **box games** (not buzz games) — `#276`. Raffle entry amounts are TRC with ₦ face values (not a separate NGN charge). Giveaways ≠ paid weekday raffle (`#273` / `#285`).

## Open PR affecting parity

None. Evidence wave **#285–#290** is on `main`.

## Merged wave (code on `main`; live ledger verified through `20261286`)

| PR | Title (short) |
|---|---|
| #256 | Arena queue assignment release |
| #257 | Engineering workspace + raffle listing filter |
| #258 | Wholesale recover Actions scheduler |
| #259 | npm audit remediation |
| #260 | Wallet/ledger integrity guards |
| #261 | Notification delivery truth |
| #262 | Raffle orphan seed schedule lock |
| #264 | Auth role + staff reset hardening |
| #265 | Box/stage prize isolation + sponsor audit |
| #266 | Arena stuck-live abandon |
| #267 | Ads inventory + inquiry review |
| #268 | Admin auth gaps + raffle owner controls |
| #269 | Admin extras — RLS align, owner nav, P2P expire (`20261286`) |
| #270 | Engineering docs refresh (post-#269 / TRC-13 verified) |
| #271 | Forbidden-role API matrix (finance + Arena staff) |
| #272 | Claim / raffle / P2P journey coverage (TQ-10) |
| #273 | Giveaways kept separate from paid TRC Coin raffle |
| #274 | Quiz Arena multi-question complete → requeue |
| #275 | Notifications delivery deepen (failure / retry / consent) |
| #276 | Affiliates + box games terminology |
| #277 | Arena + finance host secrets blueprint |
| #278 | FP-TREASURY owner + delegated permission evidence |
| #279 | Mobile PWA + Capacitor shell polish |
| #280 | Treasury permission matrix jsonb search fix |
| #281 | Engineering docs refresh after #270–#279 |
| #282 | TikTok LIVE bridge fail-closed auth |
| #283 | Comms Wave 3 provider go-live owner checklist |
| #284 | Render web service baseline (Blueprint + health) |
| #285 | Giveaway PIN / lucky-draw journey evidence (FP-GIVEAWAY → B) |
| #286 | Wholesale journey fixtures (FP-WHOLESALE → B) |
| #287 | Box Games journey harness (FP-BOX → B) |
| #288 | Arena rehearsal multi-account queue→requeue (stays D live) |
| #289 | Comms worker-route delivery evidence (COMMS/NOTIF stay C) |
| #290 | Frontend critical auth→wallet→raffle→marketplace UI coverage |
