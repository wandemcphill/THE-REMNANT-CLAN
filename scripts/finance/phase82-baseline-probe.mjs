/**
 * Phase 8.2 baseline probe + safety pause of payment mode.
 * Does not alter opening inventory or ledger balances except releasing
 * abandoned sandbox payment_pending wholesale reservations when --release-sandbox-pos.
 */
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) {
  throw new Error(`Set TRC_DATABASE_URL for ${EXPECTED_REF}`);
}

const pause = process.argv.includes("--pause-payments");
const releaseSandbox = process.argv.includes("--release-sandbox-pos");

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

try {
  const settings = await client.query(`
    select payment_mode, paystack_enabled, korapay_enabled, wholesale_sell_rate_ngn
    from public.trc_coin_finance_settings where id = 'trc'
  `);
  console.log("settings:", settings.rows[0]);

  const helper = await client.query(`
    select pg_get_functiondef('private.trc_finance_worker_authorized()'::regprocedure) as def
  `);
  const helperDef = helper.rows[0]?.def || "";
  console.log("helper_uses_current_user:", helperDef.includes("current_user"));
  console.log("helper_uses_session_user:", helperDef.includes("session_user"));

  const procs = await client.query(`
    select p.proname,
           pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'trc_raffle_freeze_draw',
        'trc_raffle_settle_draw',
        'trc_raffle_cancel_refund_draw',
        'trc_raffle_publish_seed_commit',
        'trc_raffle_generate_weekly_instances',
        'trc_raffle_process_due_draws',
        'trc_p2p_expire_order',
        'trc_p2p_expire_due_orders'
      )
    order by p.proname
  `);
  for (const row of procs.rows) {
    const usesHelper = row.def.includes("trc_finance_worker_authorized");
    const usesCurrentUser = row.def.includes("current_user");
    const usesAuthRole = row.def.includes("auth.role()");
    console.log(`proc ${row.proname}: helper=${usesHelper} current_user=${usesCurrentUser} auth.role=${usesAuthRole}`);
  }

  const grants = await client.query(`
    select p.proname, r.rolname as grantee
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a on true
    join pg_roles r on r.oid = a.grantee
    where n.nspname = 'public'
      and p.proname in (
        'trc_raffle_freeze_draw',
        'trc_raffle_settle_draw',
        'trc_raffle_cancel_refund_draw',
        'trc_raffle_process_due_draws',
        'trc_p2p_expire_due_orders'
      )
      and a.privilege_type = 'EXECUTE'
    order by 1, 2
  `);
  console.log("execute_grants:", grants.rows);

  const cron = await client.query(`
    select jobid, jobname, schedule, command, active
    from cron.job
    where jobname like 'trc-%'
    order by jobname
  `).catch((e) => ({ rows: [{ error: e.message }] }));
  console.log("cron_jobs:", cron.rows);

  const pendingPos = await client.query(`
    select id, status, internal_reference, coin_qty, provider_reference, created_at
    from public.trc_coin_purchase_orders
    where status in ('payment_pending', 'inventory_reserved')
    order by created_at desc
    limit 20
  `);
  console.log("open_purchase_orders:", pendingPos.rows);

  if (pause) {
    await client.query(`
      update public.trc_coin_finance_settings
      set payment_mode = 'paused',
          paystack_enabled = false,
          korapay_enabled = false,
          updated_at = now()
      where id = 'trc'
    `);
    await client.query(`
      insert into public.trc_coin_audit_events (event_type, entity_type, entity_id, detail)
      values (
        'phase82_payment_mode_paused',
        'trc_coin_finance_settings',
        'trc',
        jsonb_build_object(
          'reason', 'Phase 8.2 non-negotiable: restore paused after sandbox drift',
          'paystack_enabled', false,
          'korapay_enabled', false
        )
      )
    `);
    const after = await client.query(`
      select payment_mode, paystack_enabled, korapay_enabled
      from public.trc_coin_finance_settings where id = 'trc'
    `);
    console.log("settings_after_pause:", after.rows[0]);
  }

  if (releaseSandbox) {
    for (const po of pendingPos.rows) {
      const trader = await client.query(
        `select trader_user_id from public.trc_coin_purchase_orders where id = $1`,
        [po.id]
      );
      const uid = trader.rows[0]?.trader_user_id;
      await client.query("begin");
      await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
      await client.query(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: uid, role: "authenticated" }),
      ]);
      const rel = await client.query(
        `select status from public.trc_coin_release_purchase_reservation($1::uuid, 'expired')`,
        [po.id]
      );
      await client.query("commit");
      console.log("released:", po.internal_reference, rel.rows[0]);
    }
  }
} finally {
  await client.end();
}
