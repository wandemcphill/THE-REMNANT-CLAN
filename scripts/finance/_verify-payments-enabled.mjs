import pg from "pg";

const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes("jjpuqygbteoqeutgvuab")) throw new Error("bad TRC_DATABASE_URL");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  const gift = await c.query(
    `select pg_get_functiondef('public.trc_send_gift(jsonb)'::regprocedure) as def`
  );
  const def = gift.rows[0]?.def || "";
  const freeze = await c.query(
    `select pg_get_functiondef('public.trc_raffle_freeze_fee(uuid)'::regprocedure) as def`
  );
  const fdef = freeze.rows[0]?.def || "";
  console.log(
    JSON.stringify(
      {
        payment: pay.rows[0],
        gift_affiliate_only_host_share: def.includes("host_page_type = 'affiliate'"),
        gift_has_advisory_lock: def.includes("pg_advisory_xact_lock"),
        raffle_freeze_allocates: fdef.includes("ledger_allocated_gross"),
        campaign_list: await c
          .query(`select to_regprocedure('public.trc_campaign_list_active()') as p`)
          .then((r) => r.rows[0].p),
      },
      null,
      2
    )
  );
} finally {
  await c.end();
}
