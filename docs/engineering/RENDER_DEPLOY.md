# Render deploy (first web host)

TRC has **never** been production-deployed from this repo. This is the baseline for a first **Render Web Service** (Node). Blueprint: [`render.yaml`](../../render.yaml) at the repo root. Platform readiness rollup (parity bands + owner blockers): [`PLATFORM_STATUS.md`](./PLATFORM_STATUS.md).

## Build & start (Render Web Service)

| Field | Value |
| --- | --- |
| Runtime | Node |
| Node | `22.24.0` (`.node-version` + `NODE_VERSION` in Blueprint; matches CI) |
| Build | `npm ci && npm run build` |
| Start | `npm start` (`next start` — binds `0.0.0.0`, honors `PORT`) |
| Health check | `GET /api/health` → JSON `{ ok: true }` |

Local parity (same as CI app-validation job):

```bash
npm ci
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co \
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=ci-placeholder \
NEXT_PUBLIC_APP_URL=http://localhost:3000 \
npm run build
npm start
```

## Required env at first build

`NEXT_PUBLIC_*` values are **inlined at `next build`**. Set them on the Render service **before** the first successful deploy build (Blueprint marks them `sync: false`):

| Key | Notes |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Live TRC Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key (browser + SSR) |
| `NEXT_PUBLIC_APP_URL` | Public origin Render assigns (or custom domain), no trailing slash |

Optional public defaults are already in `render.yaml` (`NEXT_PUBLIC_CLAN_FOUNDER_HANDLE`, `NEXT_PUBLIC_CLAN_TIKTOK_URL`).

## Server secrets (owner ops — not agent work)

Placeholders only in git. Full lists: [`.env.example`](../../.env.example), [`.github/host-secrets.blueprint.yml`](../../.github/host-secrets.blueprint.yml).

Minimum for a usable first boot (beyond public keys):

- `SUPABASE_SERVICE_ROLE_KEY` — server/admin paths, LIVE bridge, comms workers
- Keep `TRC_ARENA_DB_ENABLED=0` (Blueprint default) until Arena schema/RPC is confirmed **and** `TRC_ARENA_RNG_SALT` is set on the Render service
- Leave payment / comms / VAPID / R2 / Cloudinary unset until those features go live

### Arena on live Render (owner — do not flip from agents)

Competitive Quiz Arena queue → match → complete → requeue needs **both**:

| Key | Why |
| --- | --- |
| `TRC_ARENA_RNG_SALT` | Fail-closed entropy for queued match creation / competitive RNG |
| `TRC_ARENA_DB_ENABLED=1` | Enables `SupabaseArenaStore`; without it queue/match APIs return 503 |

`render.yaml` keeps `TRC_ARENA_DB_ENABLED=0` and `TRC_ARENA_REHEARSAL_MODE=0`. Rehearsal / in-memory multi-account Vitest (`src/lib/arena/rehearsal-multi-account.test.ts`) and the disposable PG claim harness raise queue/persist evidence **without** enabling those live env values. Agents must not set `TRC_ARENA_DB_ENABLED=1` on Render.

After deploy, set GitHub Actions `TRC_APP_URL` to the Render origin if using wholesale recover cron.

## Owner checklist (Render Dashboard)

1. Create a Blueprint / Web Service from this repo (or paste build/start/health from the table above).
2. Set the three `NEXT_PUBLIC_*` values above, then trigger deploy.
3. Confirm `https://<service>.onrender.com/api/health` returns `ok: true`.
4. Confirm home `/` loads against live Supabase (auth/register smoke).
5. Paste remaining host secrets from the blueprint as features are enabled.
6. Point custom domain later; then update `NEXT_PUBLIC_APP_URL` and **redeploy** so the client bundle picks it up.
7. Store signing / Play / App Store are **out of scope** for this web service.

## Honesty bound

A green `npm run build` and a live Render URL mean the **web shell can host**. They do **not** mean the master product directive is complete, payments are live, or journeys are production-verified. See `docs/WHOLE_APPLICATION_INTEGRATION_MAP.md`.
