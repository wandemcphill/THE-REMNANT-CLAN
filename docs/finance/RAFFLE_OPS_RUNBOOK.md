# Raffle operational runbook

## Normal weekly flow

1. Cron `trc-raffle-generate-weekly` (00:15 UTC) creates look-ahead instances with `draw_at`, `sales_close_at = draw_at - 1h`, and published seed commit.
2. Members enter via `/raffle` (stable idempotency key; DB enforces max 10, consent, schedule, commit).
3. Cron `trc-raffle-process-due` every 5 minutes freezes due draws and settles or refunds.

## Manual owner actions

- Generate: `POST /api/finance/raffle/generate` or `select trc_raffle_generate_weekly_instances(...)`.
- Process due: `POST /api/finance/raffle/process-due` with optional `{ "limit": 20 }` (same path as cron `trc_raffle_process_due_draws`).
- Draw one id: `POST /api/finance/raffle/draw` with `{ "drawId": "..." }` (calls publish→freeze→settle).
- Finance desk (`/admin/finance#raffle-draws`) also exposes Process due, orphan-seed banner, and commit-reveal auditor (`#raffle-auditor`).

## Failure handling

- Inspect `trc_coin_audit_events` for `raffle_auto_process` / `raffle_auto_process_failed`.
- Inspect `cron.job_run_details` for job failures.
- Re-running process/settle is idempotent for settled/cancelled draws.
- Never regenerate seed after tickets exist.
