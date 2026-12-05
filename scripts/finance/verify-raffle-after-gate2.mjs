import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("bad TRC_DATABASE_URL");

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const priv = await client.query(`
    select
      has_column_privilege('authenticated','public.trc_raffle_draws','seed_cipher','SELECT') as auth_seed_cipher,
      has_table_privilege('authenticated','private.trc_raffle_draw_secrets','SELECT') as auth_private_secrets,
      (select count(*)::int from public.trc_raffle_draws where status='cancelled_refunded') as cancelled,
      (select count(*)::int from public.trc_raffle_draws where status in ('scheduled','open')) as openish
  `);
  console.log("privileges/state:", priv.rows[0]);

  const gen = await client.query(
    `select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14) as result`
  );
  console.log("generate:", gen.rows[0].result);

  const draws = await client.query(`
    select count(*)::int as n,
      count(*) filter (where seed_commit is not null)::int as with_commit,
      count(*) filter (where sales_close_at is not null and draw_at is not null)::int as scheduled_ok,
      count(*) filter (where exists (
        select 1 from private.trc_raffle_draw_secrets s where s.draw_id = d.id
      ))::int as private_seeds
    from public.trc_raffle_draws d
    where status = 'scheduled'
  `);
  console.log("scheduled draws:", draws.rows[0]);
} finally {
  await client.end();
}
