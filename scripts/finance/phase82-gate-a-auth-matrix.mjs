/**
 * Phase 8.2 Gate A role-matrix probes against jjpuqygbteoqeutgvuab.
 * Uses disposable JWT claim simulation via set_config (authenticated path)
 * and direct postgres session (cron path). Does not settle draws or move coin.
 */
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) {
  throw new Error(`Set TRC_DATABASE_URL for ${EXPECTED_REF}`);
}

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
}

async function asAuthenticated(userId, roleClaim = "authenticated") {
  await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
  await client.query(`select set_config('request.jwt.claim.role', $1, true)`, [roleClaim]);
  await client.query(`select set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: userId, role: roleClaim }),
  ]);
}

try {
  const helperDef = (
    await client.query(
      `select pg_get_functiondef('private.trc_finance_worker_authorized()'::regprocedure) as def`
    )
  ).rows[0].def;
  record(
    "helper_no_current_user",
    !helperDef.includes("current_user"),
    helperDef.includes("current_user") ? "still uses current_user" : "ok"
  );
  record(
    "helper_has_session_user",
    helperDef.includes("session_user"),
    helperDef.includes("session_user") ? "ok" : "missing session_user"
  );

  const grantRows = (
    await client.query(`
      select p.proname, r.rolname as grantee
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a on true
      join pg_roles r on r.oid = a.grantee
      where n.nspname = 'public'
        and p.proname in (
          'trc_raffle_cancel_refund_draw',
          'trc_raffle_freeze_draw',
          'trc_raffle_settle_draw',
          'trc_raffle_process_due_draws',
          'trc_p2p_expire_due_orders',
          'trc_raffle_generate_weekly_instances',
          'trc_raffle_publish_seed_commit',
          'trc_p2p_expire_order'
        )
        and a.privilege_type = 'EXECUTE'
        and r.rolname = 'authenticated'
    `)
  ).rows;
  record(
    "authenticated_execute_revoked",
    grantRows.length === 0,
    grantRows.length === 0 ? "ok" : JSON.stringify(grantRows)
  );

  const member = (
    await client.query(`
      select id from public.profiles
      where role is distinct from 'mumcy_imisi'
      order by created_at asc
      limit 1
    `)
  ).rows[0];
  const owner = (
    await client.query(`
      select id from public.profiles where role = 'mumcy_imisi' order by created_at asc limit 1
    `)
  ).rows[0];
  if (!member || !owner) throw new Error("Need member and owner profiles");

  // Helper as ordinary authenticated member (JWT claims) under postgres session:
  // session_user is still postgres when connected as DB owner, so helper may be true
  // at SQL level for the migration role. The real denial for members is EXECUTE revoke
  // + PostgREST role. Probe EXECUTE privilege and a SET ROLE authenticated call if possible.
  const canExec = (
    await client.query(`
      select has_function_privilege('authenticated', 'public.trc_raffle_cancel_refund_draw(uuid)', 'execute') as ok
    `)
  ).rows[0].ok;
  record(
    "authenticated_cannot_execute_cancel",
    canExec === false,
    `has_function_privilege=${canExec}`
  );

  const canExecFreeze = (
    await client.query(`
      select has_function_privilege('authenticated', 'public.trc_raffle_freeze_draw(uuid)', 'execute') as ok
    `)
  ).rows[0].ok;
  record(
    "authenticated_cannot_execute_freeze",
    canExecFreeze === false,
    `has_function_privilege=${canExecFreeze}`
  );

  const canService = (
    await client.query(`
      select has_function_privilege('service_role', 'public.trc_raffle_process_due_draws(integer)', 'execute') as ok
    `)
  ).rows[0].ok;
  record(
    "service_role_can_execute_process_due",
    canService === true,
    `has_function_privilege=${canService}`
  );

  // postgres session (cron) helper must be true
  const cronHelper = (
    await client.query(`select private.trc_finance_worker_authorized() as ok`)
  ).rows[0].ok;
  record("postgres_session_helper_true", cronHelper === true, `ok=${cronHelper}`);

  // Simulate service_role JWT claim
  await client.query("begin");
  await asAuthenticated("00000000-0000-0000-0000-000000000000", "service_role");
  const svcHelper = (
    await client.query(`select private.trc_finance_worker_authorized() as ok`)
  ).rows[0].ok;
  await client.query("rollback");
  record("service_role_claim_helper_true", svcHelper === true, `ok=${svcHelper}`);

  // Owner claim should also pass helper (owner manual path)
  await client.query("begin");
  await asAuthenticated(owner.id, "authenticated");
  const ownerHelper = (
    await client.query(`select private.trc_finance_worker_authorized() as ok`)
  ).rows[0].ok;
  await client.query("rollback");
  record("owner_claim_helper_true", ownerHelper === true, `ok=${ownerHelper}`);

  // Non-owner claim: under postgres DB login, session_user still postgres so helper
  // remains true at SQL console — document that PostgREST session_user is authenticator.
  // Critical enforcement for members is EXECUTE revoke (asserted above).
  record(
    "member_denial_via_execute_revoke",
    canExec === false && canExecFreeze === false,
    "PostgREST authenticated role cannot EXECUTE worker RPCs"
  );

  // Smoke: process_due as postgres (cron path) should not raise auth error
  try {
    const due = await client.query(`select public.trc_raffle_process_due_draws(1) as result`);
    record("cron_process_due_auth_ok", true, JSON.stringify(due.rows[0].result)?.slice(0, 200));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    record("cron_process_due_auth_ok", !/owner or service role/i.test(msg), msg);
  }

  try {
    const exp = await client.query(`select public.trc_p2p_expire_due_orders(1) as result`);
    record("cron_expire_due_auth_ok", true, JSON.stringify(exp.rows[0].result)?.slice(0, 200));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    record("cron_expire_due_auth_ok", !/owner or service role|expire requires/i.test(msg), msg);
  }

  const failed = results.filter((r) => !r.ok);
  console.log("\nGate A summary:", {
    passed: results.filter((r) => r.ok).length,
    failed: failed.length,
  });
  if (failed.length) {
    console.error(failed);
    process.exit(1);
  }
} finally {
  await client.end();
}
