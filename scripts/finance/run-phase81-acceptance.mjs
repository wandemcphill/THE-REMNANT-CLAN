import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("Set TRC_DATABASE_URL");

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
try {
  const seed = await client.query(`
    select
      has_column_privilege('authenticated', 'public.trc_raffle_draws', 'seed_cipher', 'SELECT') as auth_can_read_seed_cipher,
      has_table_privilege('authenticated', 'private.trc_raffle_draw_secrets', 'SELECT') as auth_can_read_private_seeds
  `);
  console.log("seed privileges:", seed.rows[0]);

  const schedule = await client.query(`
    select
      count(*) filter (where status in ('scheduled', 'open') and (sales_close_at is null or draw_at is null))::int as open_missing_schedule,
      count(*) filter (where status = 'scheduled' and seed_commit is null)::int as scheduled_missing_commit,
      count(*) filter (
        where status = 'scheduled'
          and sales_close_at is distinct from (draw_at - interval '1 hour')
      )::int as scheduled_bad_close_offset
    from public.trc_raffle_draws
  `);
  console.log("schedule integrity:", schedule.rows[0]);

  const sample = await client.query(`
    select count(*)::int as accepted_in_range
    from (
      select
        n,
        private.trc_raffle_sample_index_v2(
          'acceptance-seed',
          '00000000-0000-4000-8000-000000000099'::uuid,
          ctr,
          n
        ) as idx
      from (values (2), (3), (4), (7), (8), (16)) as pools(n)
      cross join generate_series(0, 63) as ctr
    ) s
    where idx is not null and idx >= 0 and idx < n
  `);
  console.log("sample v2:", sample.rows[0]);

  const mode = await client.query(
    `select payment_mode from public.trc_coin_finance_settings where id = 'trc'`
  );
  console.log("payment_mode:", mode.rows[0]);

  const jobs = await client.query(`
    select jobname, schedule, active
    from cron.job
    where jobname like 'trc-raffle%' or jobname like 'trc-p2p%'
    order by jobname
  `);
  console.log("cron:", jobs.rows);

  const bad =
    seed.rows[0].auth_can_read_seed_cipher ||
    seed.rows[0].auth_can_read_private_seeds ||
    schedule.rows[0].open_missing_schedule > 0 ||
    schedule.rows[0].scheduled_missing_commit > 0 ||
    schedule.rows[0].scheduled_bad_close_offset > 0 ||
    mode.rows[0].payment_mode !== "paused" ||
    jobs.rows.length < 3;

  if (bad) {
    console.error("ACCEPTANCE FAILED");
    process.exit(1);
  }
  console.log("ACCEPTANCE OK");
} finally {
  await client.end();
}
