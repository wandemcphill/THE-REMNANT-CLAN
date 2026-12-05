import pg from "pg";
const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("bad url");
const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const jobs = await c.query(`
    select jobid, jobname, schedule, active
    from cron.job
    where jobname like 'trc-%'
    order by jobname
  `);
  console.log("cron jobs:", jobs.rows);
  const mode = await c.query(`select payment_mode from public.trc_coin_finance_settings where id='trc'`);
  console.log("payment_mode:", mode.rows[0]);
  const seed = await c.query(`
    select
      has_column_privilege('authenticated','public.trc_raffle_draws','seed_cipher','SELECT') as auth_seed,
      (select count(*)::int from public.trc_raffle_draws where status='scheduled' and seed_commit is not null) as committed_draws
  `);
  console.log("seed/draws:", seed.rows[0]);
} finally {
  await c.end();
}
