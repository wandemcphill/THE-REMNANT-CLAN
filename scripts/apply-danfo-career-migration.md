# Apply TRC Danfo career migration

Do **not** run this until a TRC host owner explicitly approves.

## What it creates

- `public.trc_danfo_careers` — cloud career JSON (naira ledger stays here; not TRC Coins)
- `public.trc_danfo_season_results` — season profit rankings
- RLS: authenticated users read/write only their own rows

Source file: `supabase/migrations/20261307_trc_danfo_career.sql`

## Option A — Supabase SQL editor

1. Open the TRC project in the Supabase dashboard.
2. SQL → New query.
3. Paste the full contents of `supabase/migrations/20261307_trc_danfo_career.sql`.
4. Run.
5. Verify:

```sql
select to_regclass('public.trc_danfo_careers') as careers,
       to_regclass('public.trc_danfo_season_results') as seasons;
```

Both columns should be non-null.

## Option B — Supabase CLI (linked project)

From `C:\Users\ayomc\Desktop\TRC`:

```bash
npx supabase db push
```

Or push only this file via the dashboard / migration history after `npx supabase link`.

## After apply — proof

From `C:\Users\ayomc\Desktop\TRC` (dev server on `:3001`):

```bash
node scripts/verify-danfo-platform.mjs http://localhost:3001
```

Expect `health` → **READY**. Then:

1. Sign into TRC and open `/danfo` (no second account), **or** run the automated proof:

```bash
# PowerShell
$env:DANFO_E2E_EMAIL="you@example.com"
$env:DANFO_E2E_PASSWORD="your-password"
node --env-file=.env.local scripts/smoke-danfo-signed-in.mjs
```

2. Expect `/api/danfo/career` → `200` (save null or existing), not `503 MIGRATION_REQUIRED`.
3. Save career in-game → toast “Career saved to your TRC account.”
4. Wallet remains read-only TRC Coins; gifts still use `/api/gifts/*`.

Pre-migration, `verify-danfo-platform.mjs` should pass with `health` = `MIGRATION_REQUIRED` and unsigned auth gates intact. The signed-in smoke **exits early** until health is READY.

## Proven after apply (15 Dec 2026 evening)

- `GET /api/danfo/health` → `200` `{ ok: true, code: "READY" }` (both tables present)
- Signed-in smoke (`DANFO_E2E_USERNAME` / `DANFO_E2E_PASSWORD`): `/danfo` loads, no migration banner, career/wallet/rankings 200, cloud career PUT/GET round-trip OK
- Pre-apply: health was `503 MIGRATION_REQUIRED` / PostgREST `PGRST205` until SQL ran on the live project
