# TRC Feature Parity Register

**Classification:** A = production-ready evidence · B = integrated + automated tests · C = integrated, weak tests · D = partial / gated · E = UI-only or stub · F = missing · G = contradicting product rules  

**Scope date:** 2026-12-11 · Code base: `main` @ `24bdf1f` (merged #256–#269)  
**Migrations on `main`:** through `20261286` · Next free id: **`20261287+`**  
**Live DB:** `20261279`–`20261286` **verified present** on live ledger (TRC-13; session-pooler spot-checks; no new SQL applied). Owner should **rotate DB password** (credentials exposed in chat).

| ID | Capability | Class | Evidence | Gap / next |
|---|---|---|---|---|
| FP-AUTH | Username/password auth + staff resets | B | `/auth`, `clan-config`, `/admin/resets`, `#264` role/reset hardening (`20261282`) | Role-matrix journey retest |
| FP-ROLES | Role hierarchy + DM boundary | B | RLS `can_dm_pair`, UI gates, `#264` ClanRole lock, `#269` admin RLS align (`20261286`) | Full forbidden-API matrix |
| FP-PRIVACY | Anon profile column privacy | B | `20261249`, public-profile helpers | Continuous grant audits |
| FP-LEDGER | Double-entry TRC Coin ledger | B | `trc_coin_post_transaction`, wallet summary RPC, `#260` integrity guards (`20261280`); live ledger verified | Owner supply reconcile spot-check |
| FP-WALLETS | Ordinary / promo / prize buckets | B | phase4 classifications, wallet-rules + integrity tests | — |
| FP-CLAIM | Daily 5 TRC manual claim | B | `/wallet/claim`, `trc_claim_daily_promotional` (advisory lock via `#260`) | Journey retest |
| FP-RAFFLE | 7 weekday draws + buy/settle | B | Templates + RPCs + harnesses; listing filter (`#257`); orphan lock (`#262` / `20261281`); owner cancel (`#268`); live schema verified | Journey retest |
| FP-GIVEAWAY | Recharge PIN / lucky draws | C | `/giveaways`, enter/draw RPCs | Separate from raffle — keep separate |
| FP-P2P | Trader marketplace escrow | B | marketplace pages, p2p RPCs, oversell harness; `#269` owner expire UI | — |
| FP-WHOLESALE | Paystack/Korapay/manual | C | checkout + webhooks + recover route + Actions workflow (`#258`) | Owner: `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` for live cron |
| FP-KYC | Trader KYC private storage | B | dedicated upload routes, server-only | — |
| FP-TREASURY | Owner + delegated permissions | C | treasury UI + RPCs; `#265` sponsor grant audit | Confirm live permission rows |
| FP-BOX | Box Games / battles | C | `/battles`, box-games lib; `#265` live-wheel prize isolation | Not Arena |
| FP-ARENA-ENGINES | Six game engines + rehearsal | B | `/admin/arena-preview`, vitest | — |
| FP-ARENA-PERSIST | DB store + atomic RPC | D | migrations `20261273+` on `main` + live through `20261286` verified; env gate off by default | Owner: `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` |
| FP-ARENA-QUEUE | Matchmaking queue | D | `#256` release + `#266` stuck-live abandon on `main`; cancel route | Code landed; still D until live env + multi-account |
| FP-ARENA-RT | Broadcast/Presence | C | `use-arena-realtime` | Needs enabled storage |
| FP-ADS | Ad inventory + prize funding gate | B | telemetry, prize-funding tests, `#267` inventory/review (`20261284`); live schema verified | — |
| FP-CAMPAIGNS | Campaigns + evidence | B | campaign harness in CI; evidence-review helpers | — |
| FP-COMMS | Outbox + push/SMS/email/WA | C | worker routes + `#261` delivery truth + `#268` admin auth (`20261285`); live schema verified | Provider secrets owner |
| FP-NOTIF | Notifications inbox/badge | C | Realtime badge + `#261` truthful send status | Provider acceptance before `sent` |
| FP-MEDIA | Upload Cloudinary/R2/Supabase | B | `/api/upload`, media harness | — |
| FP-TIKTOK | LIVE bridge / sync | C | automation routes + bridge script | Token secrets |
| FP-MOBILE | PWA + Capacitor shells | C | `manifest`, `sw.js`, android/ios | Signed store builds |
| FP-ADMIN | Admin command + auth gates | B | `#268` comm/quiz/raffle owner controls; `#269` RLS/nav/P2P expire (`20261286`); live schema verified | — |
| FP-CI | PR validation | B | 5-job workflow; merge wave green | Docker-less agents rely on CI |

## Product-rule contradictions (G)

None newly verified this session. Preserve terminology: **affiliates** (not athletes), **box games** (not buzz games). Raffle entry amounts are TRC with ₦ face values (not a separate NGN charge).

## Open PR affecting parity

None. Wave #256–#269 is on `main`.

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
