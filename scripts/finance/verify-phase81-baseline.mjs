/**
 * Phase 8.1 baseline DB verification against jjpuqygbteoqeutgvuab only.
 * Requires TRC_DATABASE_URL. Does not mutate data.
 */
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url) throw new Error("Set TRC_DATABASE_URL");
if (!url.includes(EXPECTED_REF)) {
  throw new Error(`Refusing: connection must target ${EXPECTED_REF}`);
}

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  const id = await client.query(
    `select current_database() db, inet_server_addr()::text host, current_setting('server_version') ver`
  );
  console.log("Connected:", id.rows[0]);

  const objs = await client.query(`
    select
      to_regclass('public.trc_raffle_purchases') purchases,
      to_regclass('public.trc_raffle_ticket_snapshots') snapshots,
      to_regclass('public.trc_raffle_templates') templates,
      to_regclass('public.trc_coin_treasury_pending_approvals') pending,
      (select count(*)::int from pg_proc where proname = 'trc_raffle_settle_draw') settle_fn,
      (select count(*)::int from pg_proc where proname = 'trc_p2p_expire_order') expire_fn,
      (select payment_mode from public.trc_coin_finance_settings where id = 'trc') payment_mode
  `);
  console.log("Phase8 objects:", objs.rows[0]);

  const seedPriv = await client.query(`
    select
      has_column_privilege('authenticated', 'public.trc_raffle_draws', 'seed_cipher', 'SELECT') as auth_seed_cipher_select,
      has_table_privilege('authenticated', 'public.trc_raffle_draws', 'SELECT') as auth_draws_select,
      exists(
        select 1 from information_schema.columns
        where table_schema='public' and table_name='trc_raffle_draws' and column_name='seed_cipher'
      ) as seed_cipher_exists
  `);
  console.log("Seed privilege probe:", seedPriv.rows[0]);

  const draws = await client.query(`
    select
      count(*)::int as draws,
      count(*) filter (where sales_close_at is null or draw_at is null)::int as missing_schedule,
      count(*) filter (where seed_cipher is not null)::int as with_seed_cipher,
      count(*) filter (where seed_commit is not null)::int as with_commit,
      count(*) filter (where status in ('scheduled','open') and (sales_close_at is null or draw_at is null))::int as open_missing_schedule
    from public.trc_raffle_draws
  `);
  console.log("Draw state:", draws.rows[0]);

  const rls = await client.query(`
    select c.relname, c.relrowsecurity as rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname like 'trc_%'
    order by c.relname
  `);
  console.log("RLS matrix:");
  for (const row of rls.rows) {
    console.log(`  ${row.relname}: rls=${row.rls}`);
  }

  const cron = await client.query(`
    select exists(select 1 from pg_extension where extname = 'pg_cron') as pg_cron
  `);
  console.log("pg_cron available:", cron.rows[0]);

  if (cron.rows[0].pg_cron) {
    const jobs = await client.query(`
      select jobid, jobname, schedule, active
      from cron.job
      where jobname ilike '%raffle%' or jobname ilike '%p2p%' or jobname ilike '%trc%'
      order by jobname
    `);
    console.log("Relevant cron jobs:", jobs.rows);
  }

  const freezeSrc = await client.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_raffle_freeze_draw'
  `);
  const def = freezeSrc.rows[0]?.def || "";
  console.log("freeze checks draw_at:", def.includes("draw_at"));
  console.log("freeze checks sales_close_at:", def.includes("sales_close_at"));
} finally {
  await client.end();
}
