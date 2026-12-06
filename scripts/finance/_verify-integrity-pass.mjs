import pg from "pg";

const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes("jjpuqygbteoqeutgvuab")) throw new Error("bad TRC_DATABASE_URL");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  const procs = await c.query(`
    select p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'trc_sponsor_upsert','trc_campaign_upsert','trc_campaign_set_status',
        'trc_box_ingest_tiktok_support','trc_box_create_hosted_event',
        'trc_raffle_buy_tickets','trc_send_gift','trc_raffle_sponsor_contribute'
      )
    order by 1
  `);
  const buy = await c.query(`
    select pg_get_function_identity_arguments(oid) as args
    from pg_proc
    where proname = 'trc_raffle_buy_tickets'
  `);
  const gift = await c.query(
    `select pg_get_functiondef('public.trc_send_gift(jsonb)'::regprocedure) as def`
  );
  const def = gift.rows[0]?.def || "";
  const policies = await c.query(`
    select policyname, qual::text
    from pg_policies
    where tablename = 'trc_gifts'
  `);
  const cols = await c.query(`
    select column_name
    from information_schema.columns
    where table_name = 'trc_raffle_purchases'
      and column_name in ('ordinary_amount','promotional_amount')
    order by 1
  `);

  console.log(
    JSON.stringify(
      {
        payment: pay.rows[0],
        procs: procs.rows.map((r) => r.proname),
        buy_args: buy.rows.map((r) => r.args),
        gift_ignores_client_host: def.includes("client_host_ignored"),
        gift_company_sponsor_host: def.includes("trc_sponsor_operators"),
        gift_policies: policies.rows,
        purchase_split_cols: cols.rows.map((r) => r.column_name),
      },
      null,
      2
    )
  );
} finally {
  await c.end();
}
