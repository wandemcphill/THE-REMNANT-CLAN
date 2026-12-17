# TRC Connections: environment and deployment

Connections ships **OFF**. Nothing in this branch deploys itself, touches production data, or alters existing
wallet/ledger rows. Everything below is an owner action.

## 1. Environment variables

| Variable | Where | Default | Purpose |
|---|---|---|---|
| `TRC_CONNECTIONS_ENABLED` | Render (web) | `0` | Master switch. `1` opens `/api/connections/*`. While `0` every member endpoint returns HTTP 503 `unavailable`. Staff `admin/*` endpoints stay reachable so the desk can be prepared before launch. |
| `TRC_CONNECTIONS_PURCHASES` | Render (web) | `0` | Allows paid products (TRC Coin). Needs finance sign-off. While `0`, `POST /purchases` returns 503 `purchases_disabled` and `GET /products` reports `purchasesEnabled:false`. |
| `TRC_CONNECTIONS_MEDIA_BUCKET` | Render (web) | `connections-private` | Name of the **private** Supabase Storage bucket for ORIGINAL photos/videos. Must not be public. |
| `DIDIT_API_KEY` | Render (web), secret | empty | Didit server API key. Without it `POST /verification/start` returns 503 `verification_unavailable` (it never pretends to verify). |
| `DIDIT_WEBHOOK_SECRET` | Render (web), secret | empty | HMAC secret for `POST /api/webhooks/didit`. Without it the webhook answers 503 and processes nothing; a bad signature or stale timestamp answers 401. |
| `DIDIT_WORKFLOW_ID` | Render (web) | empty | Didit workflow used for identity + liveness. |
| `DIDIT_BASE_URL` | Render (web) | `https://verification.didit.me` | Override for sandbox. |
| `TRC_FINANCE_WORKER_SECRET` | Render **and** GitHub secret | existing | Reused (no new secret) to authenticate `POST /api/connections/process-due`. |
| `NEXT_PUBLIC_SITE_URL` | existing | existing | Used to build the Didit webhook callback URL. |

Reused, unchanged: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
No variable that already exists in production is replaced. Nothing here is read by client code (no `NEXT_PUBLIC_` additions).

A runtime flag `connections_settings` (table) also exists so Blueprint thresholds, caps and the Watch switch can be
changed from the admin console without a redeploy; the env flag remains the outer gate.

## 2. Database

Three additive, idempotent migrations (all `create table if not exists`, RLS deny-all, no drops, no data rewrites):

1. `supabase/migrations/20261370_trc_connections_core.sql`: settings, profiles, private DOB, sensitive attributes, contact, geo, question bank, answers, media, photo permissions, verification, webhook ledger, saved searches, audit.
2. `supabase/migrations/20261371_trc_connections_social.sql`: reactions, saved, views, matches, chat WhatsApp state, chat challenges, requests + interests, introductions, Wali links + audit, activities + RSVPs, reports, rate events.
3. `supabase/migrations/20261372_trc_connections_monetisation_blueprint.sql`: products, entitlements, purchases, Blueprints, candidates, deliveries, jobs.

Apply in order on **staging first**:

```bash
supabase db push            # or the repo's usual migration path
TRC_TEST_DATABASE_URL=postgres://localhost/throwaway node scripts/db/connections-migration.test.mjs   # loopback only
```

The CI job `trc-pr-validation.yml` replays the migrations on a clean Postgres and runs the same assertions.

Create the Storage bucket once (private):

```sql
insert into storage.buckets (id, name, public) values ('connections-private', 'connections-private', false)
on conflict (id) do nothing;
```

## 3. Worker (Blueprint Watch, digests, expiry)

`.github/workflows/trc-connections-sweep.yml` calls `POST {TRC_APP_URL}/api/connections/process-due` every 5 minutes with
header `x-trc-worker-secret`. Add the GitHub secrets `TRC_APP_URL` and `TRC_FINANCE_WORKER_SECRET` (the latter already
exists for finance). Scheduled runs exit cleanly while the feature is gated.

Each tick: schedules hourly reconciliation and 15-minute expiry, claims due jobs (`FOR UPDATE SKIP LOCKED` in SQL),
retries with exponential backoff (30 s doubling, capped at 1 h), and dead-letters after 5 attempts.
Overlapping runs are safe: every step is idempotent and de-duplicated by `connections_blueprint_deliveries`.

## 4. Didit

1. Create a Didit workflow (ID + liveness) and an API key.
2. Set `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID`, `DIDIT_WEBHOOK_SECRET`.
3. Register `https://<site>/api/webhooks/didit` as the webhook in the Didit console.
4. Verify against the Didit sandbox before production. **The webhook header names and signature canonicalisation were
   written from public documentation and have not been exercised against a live Didit account.** See the final report.

Fallback: members can request a manual review (`POST /verification/manual`); a staff reviewer must record a reason.

## 5. Rollout order

1. Merge with the flag off. Confirm the existing site is unaffected (`/connections` shows "not open yet").
2. Apply migrations to staging, run the SQL test, create the bucket.
3. Set staging env, `TRC_CONNECTIONS_ENABLED=1`, run through the checklist in `REPORT.md`.
4. Add Didit credentials in staging, run a sandbox verification end to end.
5. Production: apply migrations, create bucket, set env, enable the flag, add sweep secrets.
6. Purchases last: only after finance reviews the product prices and refund rules, set `TRC_CONNECTIONS_PURCHASES=1`.

Rollback: set `TRC_CONNECTIONS_ENABLED=0`. All data stays; nothing is dropped. The migrations are additive, so no down
migration is required.
