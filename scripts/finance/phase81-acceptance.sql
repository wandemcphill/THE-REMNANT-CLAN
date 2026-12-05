-- Phase 8.1 non-destructive acceptance probes for jjpuqygbteoqeutgvuab
-- Safe to run repeatedly. Does not mint, transfer, or purchase.

-- 1) Seed confidentiality
select
  has_column_privilege('authenticated', 'public.trc_raffle_draws', 'seed_cipher', 'SELECT') as auth_can_read_seed_cipher,
  has_table_privilege('authenticated', 'private.trc_raffle_draw_secrets', 'SELECT') as auth_can_read_private_seeds;

-- 2) Schedule integrity for purchasable draws
select
  count(*) filter (where status in ('scheduled', 'open') and (sales_close_at is null or draw_at is null)) as open_missing_schedule,
  count(*) filter (where status = 'scheduled' and seed_commit is null) as scheduled_missing_commit,
  count(*) filter (
    where status = 'scheduled'
      and sales_close_at is distinct from (draw_at - interval '1 hour')
  ) as scheduled_bad_close_offset
from public.trc_raffle_draws;

-- 3) Selection helper: power-of-two and odd pools stay in range when accepted
select
  n,
  private.trc_raffle_sample_index_v2(
    'acceptance-seed',
    '00000000-0000-4000-8000-000000000099'::uuid,
    ctr,
    n
  ) as idx
from (values (2), (3), (4), (7), (8), (16)) as pools(n)
cross join generate_series(0, 31) as ctr
where private.trc_raffle_sample_index_v2(
  'acceptance-seed',
  '00000000-0000-4000-8000-000000000099'::uuid,
  ctr,
  n
) is not null
limit 50;

-- 4) Expire worker query shape excludes proof_submitted
select count(*)::int as proof_submitted_due_would_be_skipped
from public.trc_p2p_orders
where status = 'proof_submitted'
  and payment_window_expires_at is not null
  and payment_window_expires_at <= now();

-- 5) Payment mode still paused
select payment_mode from public.trc_coin_finance_settings where id = 'trc';

-- 6) Cron jobs present
select jobname, schedule, active
from cron.job
where jobname like 'trc-raffle%' or jobname like 'trc-p2p%'
order by jobname;
