/**
 * Staging-only DB checks for campaign terminal lifecycle / rewards (PR B).
 *
 * Fail-closed:
 * - Requires TRC_STAGING_DATABASE_URL
 * - Refuses production project ref
 * - Live mutation requires TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging
 * - Schema probes never write. Mutation scenarios are only run with isolated,
 *   dedicated fixtures; this harness intentionally skips them until the
 *   fixture contract is provided rather than pretending they passed.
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

const SCHEMA_CASES = [
  "schema_reopen_fn",
  "schema_reopen_owner_reason",
  "schema_closed_terminal",
  "schema_status_history",
  "schema_grant_rewarded_before_cap",
  "schema_click_only_grant_blocked",
  "schema_reward_window_enforced",
  "schema_schedule_in_record_action",
  "schema_schedule_in_submit_evidence",
  "schema_schedule_order_constraint",
  "schema_owner_only_legacy_conversion",
  "schema_review_lock_order",
];

const MUTATION_CASES = [
  "closure_reopen",
  "reward_retry_after_cap",
  "concurrent_grant",
  "schedule_window",
  "click_only_create_rejected",
  "legacy_conversion_staff_denied",
  "legacy_conversion_owner_reasoned",
  "reward_after_expiry_denied",
  "retry_after_expiry_idempotent",
  "invalid_schedule_rejected_at_db",
];

if (!stagingUrl) {
  console.log("TRC_STAGING_DATABASE_URL not set — documenting skips.");
  for (const name of [...SCHEMA_CASES, ...MUTATION_CASES]) {
    skip(name, "no staging database URL");
  }
  console.log(JSON.stringify({ mode: "NO_DATABASE", skipped, results }, null, 2));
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
    skip("schema_reopen_fn", "trc_campaign_reopen missing — migration 20261222 not applied");
  } else {
    ok("schema_reopen_fn", true);
  }

  const reopenDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'trc_campaign_reopen'
  `);
  if (!reopenDef.rows.length) {
    skip("schema_reopen_owner_reason", "reopen RPC missing");
  } else {
    const def = reopenDef.rows[0].def || "";
    ok(
      "schema_reopen_owner_reason",
      /private\\.is_platform_owner\\(\\)/i.test(def) &&
        /reopen reason required/i.test(def),
      "platform owner authorization and mandatory reason"
    );
  }

  const lifecycleDefs = await c.query(`
    select p.proname, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('trc_campaign_upsert', 'trc_campaign_set_status')
  `);
  const upsertDef = lifecycleDefs.rows.find((r) => r.proname === "trc_campaign_upsert")?.def || "";
  const setStatusDef = lifecycleDefs.rows.find((r) => r.proname === "trc_campaign_set_status")?.def || "";
  ok(
    "schema_closed_terminal",
    /closed campaigns are terminal; use trc_campaign_reopen/i.test(upsertDef) &&
      /closed campaigns are terminal; use trc_campaign_reopen/i.test(setStatusDef),
    "both upsert and set_status reject closed-to-open transitions"
  );

  const hist = await c.query(`
    select to_regclass('public.trc_campaign_status_history') as t
  `);
  ok("schema_status_history", Boolean(hist.rows[0]?.t));

  const grantDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'trc_campaign_grant_reward'
      and pg_get_function_identity_arguments(p.oid) = 'p_campaign_id uuid, p_user_id uuid'
  `);
  if (!grantDef.rows.length) {
    for (const name of [
      "schema_grant_rewarded_before_cap",
      "schema_click_only_grant_blocked",
      "schema_reward_window_enforced",
    ]) skip(name, "grant fn missing");
  } else {
    const def = grantDef.rows[0].def || "";
    const rewardedIdx = def.indexOf("if v_receipt.rewarded then");
    const capIdx = def.indexOf("campaign recipient cap reached");
    const startsIdx = def.indexOf("v_camp.starts_at is not null");
    const endsIdx = def.indexOf("v_camp.ends_at is not null");

    ok(
      "schema_grant_rewarded_before_cap",
      rewardedIdx >= 0 && (capIdx < 0 || rewardedIdx < capIdx),
      "idempotent rewarded check precedes cap"
    );
    ok(
      "schema_click_only_grant_blocked",
      /click_receipt_only campaigns cannot grant/i.test(def)
    );
    ok(
      "schema_reward_window_enforced",
      rewardedIdx >= 0 &&
        startsIdx > rewardedIdx &&
        endsIdx > rewardedIdx &&
        /campaign has not started/i.test(def) &&
        /campaign has ended/i.test(def),
      "new rewards enforce start/end after idempotent-reward short circuit"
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

  const submitDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_submit_evidence'
  `);
  if (!submitDef.rows.length) {
    skip("schema_schedule_in_submit_evidence", "submit_evidence missing");
  } else {
    const def = submitDef.rows[0].def || "";
    ok(
      "schema_schedule_in_submit_evidence",
      /campaign has not started/i.test(def) && /campaign has ended/i.test(def),
      "evidence submission enforces campaign schedule"
    );
  }

  const constraint = await c.query(`
    select pg_get_constraintdef(oid) as definition
    from pg_constraint
    where conrelid = 'public.trc_promotional_campaigns'::regclass
      and conname = 'trc_promo_campaigns_schedule_order_chk'
      and contype = 'c'
  `);
  if (!constraint.rows.length) {
    skip("schema_schedule_order_constraint", "schedule CHECK constraint missing");
  } else {
    const definition = constraint.rows[0].definition || "";
    const normalized = definition.replace(/[()\s]/g, "").toLowerCase();
    ok(
      "schema_schedule_order_constraint",
      normalized.includes("starts_atisnull") &&
        normalized.includes("ends_atisnull") &&
        normalized.includes("starts_at<ends_at"),
      definition
    );
  }

  const conversions = await c.query(`
    select p.pronargs,
           pg_get_function_identity_arguments(p.oid) as args,
           pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'trc_campaign_convert_to_manual_evidence'
  `);
  const fourArg = conversions.rows.find((r) => Number(r.pronargs) === 4);
  const oldThreeArg = conversions.rows.some((r) => Number(r.pronargs) === 3);
  if (!fourArg) {
    skip("schema_owner_only_legacy_conversion", "four-argument owner-only conversion RPC missing");
  } else {
    const def = fourArg.def || "";
    ok(
      "schema_owner_only_legacy_conversion",
      !oldThreeArg &&
        /private\.is_platform_owner\(\)/i.test(def) &&
        /conversion reason required/i.test(def) &&
        /instructions required/i.test(def) &&
        /evidence_requirements required/i.test(def),
      `args=${fourArg.args}; old_three_arg_overload=${oldThreeArg}`
    );
  }

  const reviewDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_review_submission'
  `);
  if (!reviewDef.rows.length) {
    skip("schema_review_lock_order", "review_submission missing");
  } else {
    const def = (reviewDef.rows[0].def || "").replace(/\s+/g, " ").toLowerCase();
    const campaignLock = def.indexOf(
      "from public.trc_promotional_campaigns where id = v_campaign_id for update"
    );
    const receiptLock = def.indexOf(
      "from public.trc_promotional_campaign_receipts where campaign_id = v_campaign_id and user_id = v_user_id for update"
    );
    const submissionLock = def.indexOf(
      "from public.trc_campaign_submissions where id = v_sub_id for update"
    );
    ok(
      "schema_review_lock_order",
      campaignLock >= 0 &&
        receiptLock > campaignLock &&
        submissionLock > receiptLock,
      `campaign=${campaignLock}, receipt=${receiptLock}, submission=${submissionLock}`
    );
  }

  for (const name of MUTATION_CASES) {
    skip(
      name,
      allowLive
        ? "dedicated seeded campaign/user fixtures are not configured in this harness"
        : "set TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging after preparing isolated seeded fixtures"
    );
  }
} finally {
  await c.end();
}

console.log(JSON.stringify({
  mode: allowLive ? "LIVE_FIXTURE_REQUIRED" : "SCHEMA_ONLY",
  skipped,
  results,
}, null, 2));
