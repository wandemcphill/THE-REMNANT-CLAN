import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url) {
  throw new Error("Set TRC_DATABASE_URL for project jjpuqygbteoqeutgvuab");
}
if (!url.includes(EXPECTED_REF)) {
  throw new Error(`Refusing verify: connection does not target ${EXPECTED_REF}`);
}

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
const r = await client.query(`
select
  (select count(*)::int from trc_coin_accounts) as accounts,
  (select count(*)::int from trc_raffle_draws) as draws,
  (select exists(
     select 1 from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'trc_coin_post_transaction'
  )) as post_txn,
  (select exists(
     select 1 from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'trc_coin_wallet_summary'
  )) as wallet_summary,
  (select exists(
     select 1 from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'trc_p2p_create_order'
  )) as p2p_create,
  (select wholesale_sell_rate_ngn::text from trc_coin_finance_settings where id = 'trc') as sell_rate,
  (select payment_mode from trc_coin_finance_settings where id = 'trc') as payment_mode,
  (select count(*)::int from trc_coin_opening_inventory) as opening_rows
`);
console.log(JSON.stringify(r.rows[0], null, 2));
await client.end();
