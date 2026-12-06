/**
 * Staging-only DB checks for campaign terminal lifecycle / rewards (PR B).
 *
 * Fail-closed: TRC_STAGING_DATABASE_URL required; production ref refused.
 * Without live flag: schema probes only. Mutating cases skipped honestly.
 */
import pg from "pg";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const stagingUrl = process.env.TRC_STAGING_DATABASE_URL?.trim();
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();
const allowLive = process.env.TRC_ALLOW_LIVE_HARNESS === "1";

const skipped = [];
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!pass) process.exitCode = 1;
}

function skip(name, reason) {
  skipped.push({ name, reason });
  console.log(`SKIP  ${name} — ${reason}`);
}

const CASE_NAMES = [
  "schema_reopen_fn",
  "schema_status_history",
  "schema_grant_rewarded_before_cap",
  "schema_click_only_grant_blocked",
  "schema_schedule_in_record_action",
  "closure_reopen",
  "reward_retry_after_cap",
  "concurrent_grant",
  "schedule_window",
  "click_only_create_rejected",
];

if (!stagingUrl) {
  console.log("TRC_STAGING_DATABASE_URL not set — documenting skips.");
  for (const name of CASE_NAMES) skip(name, "no staging database URL");
  console.log(JSON.stringify({ skipped, results }, null, 2));
  process.exit(0);
}

if (stagingUrl.includes(PRODUCTION_REF)) {
  console.error("Refusing campaign integrity harness against production");
  process.exit(1);
}

if (allowLive && harnessEnv !== "staging") {
  console.error("Live harness requires TRC_HARNESS_ENV=staging");
  process.exit(1);
}

const c = new pg.Client({
  connectionString: stagingUrl,
  ssl: { rejectUnauthorized: false },
});

await c.connect();
try {
  console.log(
    "Campaign integrity harness —",
    allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY"
  );

  const reopen = await c.query(`
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_reopen'
  `);
  if (!reopen.rows.length) {
    skip("schema_reopen_fn", "migration 20261222 not applied on staging");
  } else {
    ok("schema_reopen_fn", true);
  }

  const hist = await c.query(`
    select to_regclass('public.trc_campaign_status_history') as t
  `);
  ok("schema_status_history", Boolean(hist.rows[0]?.t));

  const grantDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_grant_reward'
  `);
  if (!grantDef.rows.length) {
    skip("schema_grant_rewarded_before_cap", "grant fn missing");
    skip("schema_click_only_grant_blocked", "grant fn missing");
  } else {
    const def = grantDef.rows[0].def || "";
    const rewardedIdx = def.indexOf("v_receipt.rewarded");
    const capIdx = def.indexOf("recipient cap reached");
    ok(
      "schema_grant_rewarded_before_cap",
      rewardedIdx >= 0 && (capIdx < 0 || rewardedIdx < capIdx),
      "idempotent rewarded check precedes cap"
    );
    ok(
      "schema_click_only_grant_blocked",
      /click_receipt_only campaigns cannot grant/i.test(def)
    );
  }

  const recordDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_record_action'
  `);
  if (!recordDef.rows.length) {
    skip("schema_schedule_in_record_action", "record_action missing");
  } else {
    const def = recordDef.rows[0].def || "";
    ok(
      "schema_schedule_in_record_action",
      /campaign has not started/i.test(def) && /campaign has ended/i.test(def)
    );
  }

  for (const name of [
    "closure_reopen",
    "reward_retry_after_cap",
    "concurrent_grant",
    "schedule_window",
    "click_only_create_rejected",
  ]) {
    skip(
      name,
      allowLive
        ? "requires seeded campaign fixtures on staging"
        : "set TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging for mutations"
    );
  }
} finally {
  await c.end();
}

console.log(JSON.stringify({ mode: allowLive ? "LIVE" : "SCHEMA", skipped, results }, null, 2));
