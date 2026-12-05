# Raffle operational runbook

## Normal weekly flow

1. Cron `trc-raffle-generate-weekly` (00:15 UTC) creates look-ahead instances with `draw_at`, `sales_close_at = draw_at - 1h`, and published seed commit.
2. Members enter via `/raffle` (stable idempotency key; DB enforces max 10, consent, schedule, commit).
3. Cron `trc-raffle-process-due` every 5 minutes freezes due draws and settles or refunds.

## Manual owner actions

- Generate: `POST /api/finance/raffle/generate` or `select trc_raffle_generate_weekly_instances(...)`.
- Draw one id: `POST /api/finance/raffle/draw` with `{ "drawId": "..." }` (calls publish→freeze→settle).

## Failure handling

- Inspect `trc_coin_audit_events` for `raffle_auto_process` / `raffle_auto_process_failed`.
- Inspect `cron.job_run_details` for job failures.
- Re-running process/settle is idempotent for settled/cancelled draws.
- Never regenerate seed after tickets exist.
