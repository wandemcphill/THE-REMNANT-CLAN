# TRC Feature Parity Register

**Classification:** A = production-ready evidence · B = integrated + automated tests · C = integrated, weak tests · D = partial / gated · E = UI-only or stub · F = missing · G = contradicting product rules  

**Scope date:** 2026-12-11 · Code base: `main` @ `bbdc218` (+ noted open PRs)

| ID | Capability | Class | Evidence | Gap / next |
|---|---|---|---|---|
| FP-AUTH | Username/password auth + staff resets | B | `/auth`, `clan-config`, `/admin/resets`, migrations | Role-matrix journey retest |
| FP-ROLES | Role hierarchy + DM boundary | B | RLS `can_dm_pair`, UI gates | Full forbidden-API matrix |
| FP-PRIVACY | Anon profile column privacy | B | `20261249`, public-profile helpers | Continuous grant audits |
| FP-LEDGER | Double-entry TRC Coin ledger | B | `trc_coin_post_transaction`, wallet summary RPC, unit tests | Live supply reconcile spot-check (owner) |
| FP-WALLETS | Ordinary / promo / prize buckets | B | phase4 classifications, wallet-rules tests, 20261270 fixes | — |
| FP-CLAIM | Daily 5 TRC manual claim | B | `/wallet/claim`, `trc_claim_daily_promotional` | Journey retest |
| FP-RAFFLE | 7 weekday draws + buy/settle | C | Templates + RPCs + harnesses in CI; member list filter (`raffle-listing`) | Journey retest; optional orphan DB cleanup TQ-09 |
| FP-GIVEAWAY | Recharge PIN / lucky draws | C | `/giveaways`, enter/draw RPCs | Separate from raffle — keep separate |
| FP-P2P | Trader marketplace escrow | B | marketplace pages, p2p RPCs, oversell harness | — |
| FP-WHOLESALE | Paystack/Korapay/manual | C | checkout + webhooks + recover route + Actions workflow (#258) | Owner secrets for live cron; sandbox/ops |
| FP-KYC | Trader KYC private storage | B | dedicated upload routes, server-only | — |
| FP-TREASURY | Owner + delegated permissions | C | treasury UI + RPCs | Confirm live permission rows |
| FP-BOX | Box Games / battles | C | `/battles`, box-games lib | Not Arena |
| FP-ARENA-ENGINES | Six game engines + rehearsal | B | `/admin/arena-preview`, vitest | — |
| FP-ARENA-PERSIST | DB store + atomic RPC | D | migrations `20261273+`; env gate off by default | Owner env flags |
| FP-ARENA-QUEUE | Matchmaking queue | D | tickets/claim on `main`; **release fix in #256** | Merge/deploy #256; multi-account |
| FP-ARENA-RT | Broadcast/Presence | C | `use-arena-realtime` | Needs enabled storage |
| FP-ADS | Ad telemetry + prize funding gate | B | telemetry route, prize-funding tests, PR #254 badge rule | — |
| FP-CAMPAIGNS | Campaigns + evidence | B | campaign harness in CI | — |
| FP-COMMS | Outbox + push/SMS/email/WA | C | worker routes + comms harness | Provider secrets owner |
| FP-NOTIF | Notifications inbox/badge | C | Realtime badge wiring | — |
| FP-MEDIA | Upload Cloudinary/R2/Supabase | B | `/api/upload`, media harness | — |
| FP-TIKTOK | LIVE bridge / sync | C | automation routes + bridge script | Token secrets |
| FP-MOBILE | PWA + Capacitor shells | C | `manifest`, `sw.js`, android/ios | Signed store builds |
| FP-CI | PR validation | B | 5-job workflow; #256 green | Docker-less agents rely on CI |

## Product-rule contradictions (G)

None newly verified this session. Preserve terminology: **affiliates** (not athletes), **box games** (not buzz games). Raffle entry amounts are TRC with ₦ face values (not a separate NGN charge).

## Open PR affecting parity

| PR | Effect |
|---|---|
| [#256](https://github.com/wandemcphill/THE-REMNANT-CLAN/pull/256) | Moves Arena queue from D→C/B once merged+deployed+multi-account tested; subscriber empty-handle copy |
