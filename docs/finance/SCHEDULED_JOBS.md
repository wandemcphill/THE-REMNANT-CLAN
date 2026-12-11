# TRC finance scheduled jobs

Installed via `pg_cron` on project `jjpuqygbteoqeutgvuab`.

| Job name | Schedule | Function |
|---|---|---|
| `trc-raffle-generate-weekly` | `15 0 * * *` | `trc_raffle_generate_weekly_instances` |
| `trc-raffle-process-due` | `*/5 * * * *` | `trc_raffle_process_due_draws` |
| `trc-p2p-expire-due` | `*/5 * * * *` | `trc_p2p_expire_due_orders` |
| `trc-sweep-expired-coin-subscriptions` | `*/15 * * * *` | legacy coin subscriptions |

## App-hosted wholesale recover (not pg_cron)

Stale unpaid wholesale checkout reservations are released by the Next.js route
`POST /api/finance/wholesale/recover` (`recoverStaleWholesaleOrders`). That path
needs the service role inside the app process, so it is **not** a Postgres RPC
cron. Wire it with one of:

| Mechanism | Schedule | Auth |
|---|---|---|
| GitHub Actions `.github/workflows/trc-wholesale-recover.yml` | `17 * * * *` UTC + `workflow_dispatch` | Actions secrets `TRC_APP_URL` + `TRC_FINANCE_WORKER_SECRET` (header `x-trc-worker-secret`) |
| Manual / ops | as needed | `node scripts/finance/call-wholesale-recover.mjs` with the same env vars, or an owner session |

Owner setup (no production apply from agents):

1. Use `.github/host-secrets.blueprint.yml` for the placeholder map (also covers Arena `TRC_ARENA_*` host vars).
2. Set host env `TRC_FINANCE_WORKER_SECRET` on the deployed app.
3. Set repository Actions secrets `TRC_APP_URL` and `TRC_FINANCE_WORKER_SECRET` to matching values.
4. Confirm a `workflow_dispatch` run returns HTTP 200 with `{ ok: true, scanned, released }`.
5. Scheduled runs skip cleanly until both secrets exist.

## Communications scheduler (separate)

`trc-comm-reminders` / `trc-comm-dispatch` are installed by communications migrations (`20261239`). Owner setup (Vault `trc_comm_worker_secret`, Hub `worker_url`, extensions): `docs/communications/SETUP.md`. Do not confuse with finance jobs above.

## Inspect

```sql
select jobid, jobname, schedule, active from cron.job where jobname like 'trc-%';
select * from cron.job_run_details where jobid in (
  select jobid from cron.job where jobname like 'trc-raffle%' or jobname like 'trc-p2p%'
) order by start_time desc limit 20;
```

## Disable

```sql
select cron.unschedule('trc-raffle-process-due');
```

Jobs are idempotent; safe to re-run generators and expire workers.

## Phase 8.2 observability

Workers also write `public.trc_finance_job_runs` (owner-selectable):

```sql
select job_name, started_at, finished_at, ok, detail, error_text
from public.trc_finance_job_runs
order by started_at desc
limit 50;
```

Authorisation uses `private.trc_finance_worker_authorized()` with `session_user` for cron (see `WORKER_AUTHORIZATION_MODEL.md`).
