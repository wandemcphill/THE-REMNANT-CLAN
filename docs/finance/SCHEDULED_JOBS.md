# TRC finance scheduled jobs

Installed via `pg_cron` on project `jjpuqygbteoqeutgvuab`.

| Job name | Schedule | Function |
|---|---|---|
| `trc-raffle-generate-weekly` | `15 0 * * *` | `trc_raffle_generate_weekly_instances` |
| `trc-raffle-process-due` | `*/5 * * * *` | `trc_raffle_process_due_draws` |
| `trc-p2p-expire-due` | `*/5 * * * *` | `trc_p2p_expire_due_orders` |
| `trc-sweep-expired-coin-subscriptions` | `*/15 * * * *` | legacy coin subscriptions |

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
