# TRC Platform Status — first Render readiness

**As of:** 2026-12-11 12:20 Africa/Lagos  
**Code base:** `main` @ `8c35dfe` (evidence wave through **#290**)  
**Migrations:** repo + live ledger through `20261286` (TRC-13 verified) · next free id **`20261287+`**  
**Companion registers:** [`TRC_FEATURE_PARITY.md`](./TRC_FEATURE_PARITY.md) · [`RENDER_DEPLOY.md`](./RENDER_DEPLOY.md) · [`.github/host-secrets.blueprint.yml`](../../.github/host-secrets.blueprint.yml)

## Verdict

| Plane | Status |
|---|---|
| **Code / CI** | **Ready for first Render web shell** — production build + health route + Blueprint on `main` (#284); journey + frontend evidence #285–#290 merged |
| **Product complete** | **No** — owner env/secrets + store signing remain; Arena live storage still fail-closed |
| **Agent-blocked work** | None material for first host boot |

Honesty: a green build and a Render URL mean the **web shell can host**. They do **not** mean payments, push/SMS/email/WA, or Arena competitive play are live-verified.

## Classification snapshot (parity)

| Band | Capabilities |
|---|---|
| **B** (integrated + automated tests) | AUTH, ROLES, PRIVACY, LEDGER, WALLETS, CLAIM, RAFFLE, **GIVEAWAY** (#285), P2P, **WHOLESALE** (#286), KYC, TREASURY, **BOX** (#287), ARENA-ENGINES, ADS, CAMPAIGNS, MEDIA, TIKTOK, ADMIN, CI — plus `#290` frontend empty/error/admin-gate coverage on auth/claim/raffle/marketplace |
| **C** (integrated, weak / provider-gated tests) | ARENA-RT, **COMMS** / **NOTIF** (#275/#289 deepen; no live provider acceptance), MOBILE (#279 shell; no store signing) |
| **D** (partial / env-gated) | **ARENA-PERSIST**, **ARENA-QUEUE** — rehearsal multi-account Vitest (#288) on `main`; live Render still needs owner `TRC_ARENA_DB_ENABLED=1` + `TRC_ARENA_RNG_SALT` |

## Evidence wave on `main`

| PR | Focus | Parity effect |
|---|---|---|
| #285 | Giveaway PIN / lucky-draw journeys | FP-GIVEAWAY **C→B** |
| #286 | Wholesale checkout / webhook / recover fixtures | FP-WHOLESALE **C→B** (live secrets still owner) |
| #287 | Box Games entry / denial / result Vitest | FP-BOX **C→B** |
| #288 | Arena rehearsal multi-account queue→requeue | FP-ARENA-QUEUE evidence ↑; class stays **D** (live env) |
| #289 | Comms worker-route delivery Vitest | FP-COMMS / FP-NOTIF evidence ↑; class stays **C** (providers) |
| #290 | Frontend critical auth→wallet→raffle→marketplace | UI empty/error/admin-gate + Testing Library; bands already B for those surfaces |
| #284 | Render Blueprint + `/api/health` + deploy docs | First-host baseline |

## Owner-only blockers (checklist)

Do these outside agents. Order matches first useful host → feature enablement.

1. **Rotate Supabase DB password** — credentials were exposed in chat during TRC-13 (TQ-06).
2. **Render Dashboard first boot** — create Web Service / Blueprint; set before first build: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`; confirm `GET /api/health` → `{ ok: true }` (see [`RENDER_DEPLOY.md`](./RENDER_DEPLOY.md)).
3. **Render / host secrets** (from blueprint; placeholders only in git):
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `TRC_FINANCE_WORKER_SECRET` (+ Actions `TRC_APP_URL` for wholesale recover cron) — TQ-12
   - Keep `TRC_ARENA_DB_ENABLED=0` until ready; then set `TRC_ARENA_RNG_SALT` **and** `TRC_ARENA_DB_ENABLED=1` — TQ-07 (**Arena stays D until this**)
   - `TRC_LIVE_BRIDGE_TOKEN` when LIVE bridge is enabled
4. **Provider secrets** — communications + payments go-live: `docs/communications/SETUP.md` (Meta WA, Termii/AT, Resend+Svix, VAPID, Hub `worker_url` / Vault / pg_cron) + Paystack/Korapay — TQ-14.
5. **Store signing / release artifacts** — Android keystore / Play AAB + iOS certs / IPA after `#279` shell — TQ-25 (out of scope for Render web service).

## What agents must not do

- Flip live `TRC_ARENA_DB_ENABLED` or paste real secrets into git / chat
- Apply new SQL to production without an explicit live-apply task (next id `20261287+`)
- Claim FP **A** or “product complete” without production smoke evidence
