import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("Set TRC_DATABASE_URL for jjpuqygbteoqeutgvuab");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  const objs = await c.query(`
    select
      to_regclass('public.trc_page_follows') as follows,
      to_regclass('public.box_entry_features') as features,
      to_regclass('public.trc_notifications') as notifications,
      to_regclass('public.trc_gifts') as gifts,
      to_regclass('public.trc_sponsors') as sponsors,
      to_regclass('public.trc_daily_promotional_claims') as claims,
      to_regclass('public.trc_promotional_campaigns') as campaigns,
      to_regprocedure('public.trc_box_cast_vote(uuid,uuid)') as vote_rpc,
      to_regprocedure('public.trc_send_gift(jsonb)') as gift_rpc,
      to_regprocedure('public.trc_claim_daily_promotional()') as claim_rpc,
      to_regprocedure('public.trc_coin_convert_prize_to_ordinary(numeric,text)') as convert_rpc,
      to_regprocedure('public.trc_follow_page(text,uuid)') as follow_rpc
  `);
  const kinds = await c.query(`
    select distinct account_kind
    from public.trc_coin_accounts
    where account_kind in ('user_promotional','user_withdrawable_prize','promotional_allocation')
    order by 1
  `);
  const financeRpc = await c.query(`
    select pg_get_functiondef('public.trc_send_gift(jsonb)'::regprocedure) as def
  `);
  const hasFinanceRpcGuard = (financeRpc.rows[0]?.def || "").includes("trc.finance_rpc");

  console.log(
    JSON.stringify(
      {
        project: EXPECTED_REF,
        payment: pay.rows[0],
        objects: objs.rows[0],
        account_kinds: kinds.rows.map((r) => r.account_kind),
        gift_rpc_has_finance_rpc_guard: hasFinanceRpcGuard,
      },
      null,
      2
    )
  );
} finally {
  await c.end();
}
