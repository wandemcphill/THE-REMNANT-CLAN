/**
 * Campaign lifecycle / reward / conversion integrity harness (PR #17).
 *
 * Connection:
 * - TRC_LOCAL_DATABASE_URL (preferred disposable local)
 * - TRC_STAGING_DATABASE_URL (isolated staging)
 * Refuses production. Local URL enables live mutations automatically.
 */
import pg from "pg";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ALLOWED_LOCAL_DBS = new Set(["trc_test", "trc_campaign_test"]);

const localUrl = process.env.TRC_LOCAL_DATABASE_URL?.trim();
const stagingUrl = process.env.TRC_STAGING_DATABASE_URL?.trim();
const dbUrl = localUrl || stagingUrl;
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();

function assertLocalDisposable(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("TRC_LOCAL_DATABASE_URL is not a valid URL");
  }
  if (!ALLOWED_LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(
      `Refusing non-loopback host for local harness: ${parsed.hostname}`
    );
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!ALLOWED_LOCAL_DBS.has(dbName)) {
    throw new Error(
      `Refusing non-allowlisted local database name: ${dbName || "<empty>"}`
    );
  }
  if (url.includes(PRODUCTION_REF)) {
    throw new Error("Refusing production project ref in local URL");
  }
  return dbName;
}

let allowLive = false;
if (localUrl) {
  if (harnessEnv !== "local") {
    console.error("Local live harness requires TRC_HARNESS_ENV=local");
    process.exit(1);
  }
  try {
    const dbName = assertLocalDisposable(localUrl);
    console.log("LOCAL DISPOSABLE DATABASE:", dbName, "@ loopback");
    console.log(
      "NOTE: ledger helpers in local bootstrap are test stubs, not production ledger acceptance."
    );
    allowLive = true;
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(1);
  }
} else if (process.env.TRC_ALLOW_LIVE_HARNESS === "1" && harnessEnv === "staging") {
  allowLive = true;
}

const skipped = [];
const results = [];

function ok(name, pass, detail = "") {
  results.push({ name, pass, detail: String(detail).slice(0, 500) });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!pass) process.exitCode = 1;
}

function skip(name, reason) {
  skipped.push({ name, reason });
  console.log(`SKIP  ${name} — ${reason}`);
}

function client(url = dbUrl) {
  return new pg.Client({
    connectionString: url,
    ssl: localUrl ? undefined : { rejectUnauthorized: false },
  });
}

async function asRole(c, role, userId = null, { session = false } = {}) {
  const local = session ? false : true;
  await c.query(`select set_config('request.jwt.claim.role', $1, $2)`, [role, local]);
  await c.query(`select set_config('request.jwt.claim.sub', $1, $2)`, [
    userId || "",
    local,
  ]);
}

async function expectReject(c, fn) {
  await c.query("savepoint harness_probe");
  try {
    await fn();
    await c.query("release savepoint harness_probe");
    return { rejected: false, message: "" };
  } catch (e) {
    await c.query("rollback to savepoint harness_probe");
    await c.query("release savepoint harness_probe");
    return { rejected: true, message: String(e.message || e) };
  }
}

if (!dbUrl) {
  console.log("No database URL — documenting skips.");
  for (const name of [
    "schema_schedule_order_constraint",
    "schedule_invalid_rejected",
    "reward_window",
    "reward_idempotency",
    "owner_conversion",
    "terminal_lifecycle",
    "lock_order_concurrency",
  ]) {
    skip(name, "no database URL");
  }
  console.log(JSON.stringify({ skipped, results }, null, 2));
  process.exit(0);
}

if (dbUrl.includes(PRODUCTION_REF)) {
  console.error("Refusing campaign integrity harness against production");
  process.exit(1);
}

const c = client();
await c.connect();

try {
  console.log(
    "Campaign integrity harness —",
    localUrl ? "LOCAL" : "STAGING",
    allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY"
  );

  const constraint = await c.query(`
    select pg_get_constraintdef(oid) as definition
    from pg_constraint
    where conrelid = 'public.trc_promotional_campaigns'::regclass
      and conname = 'trc_promo_campaigns_schedule_order_chk'
      and contype = 'c'
  `);
  if (!constraint.rows.length) {
    ok("schema_schedule_order_constraint", false, "missing");
  } else {
    const normalized = (constraint.rows[0].definition || "")
      .replace(/[()\s]/g, "")
      .toLowerCase();
    ok(
      "schema_schedule_order_constraint",
      normalized.includes("starts_atisnull") &&
        normalized.includes("ends_atisnull") &&
        normalized.includes("starts_at<ends_at"),
      constraint.rows[0].definition
    );
  }

  const grantDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_grant_reward' and p.pronargs = 2
  `);
  if (!grantDef.rows.length) {
    ok("schema_grant_rewarded_before_cap", false, "grant missing");
  } else {
    const def = grantDef.rows[0].def || "";
    const rewardedIdx = def.indexOf("if v_receipt.rewarded then");
    const capIdx = def.indexOf("campaign recipient cap reached");
    const startsIdx = def.indexOf("v_camp.starts_at is not null");
    ok(
      "schema_grant_rewarded_before_cap",
      rewardedIdx >= 0 && (capIdx < 0 || rewardedIdx < capIdx),
      "idempotent before cap"
    );
    ok(
      "schema_reward_window_enforced",
      rewardedIdx >= 0 &&
        startsIdx > rewardedIdx &&
        /campaign has not started/i.test(def) &&
        /campaign has ended/i.test(def),
      "window after idempotent short-circuit"
    );
    ok(
      "schema_grant_allows_owner",
      /is_platform_owner\(\)/i.test(def),
      "owner authorized for grant"
    );
  }

  const conversions = await c.query(`
    select p.pronargs, pg_get_functiondef(p.oid) as def
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'trc_campaign_convert_to_manual_evidence'
  `);
  const fourArg = conversions.rows.find((r) => Number(r.pronargs) === 4);
  const oldThree = conversions.rows.some((r) => Number(r.pronargs) === 3);
  ok(
    "schema_owner_only_legacy_conversion",
    Boolean(fourArg) &&
      !oldThree &&
      /is_platform_owner\(\)/i.test(fourArg?.def || "") &&
      /conversion reason required/i.test(fourArg?.def || ""),
    `four=${Boolean(fourArg)} three=${oldThree}`
  );

  const reviewDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.proname='trc_campaign_review_submission'
  `);
  if (reviewDef.rows.length) {
    const def = (reviewDef.rows[0].def || "").replace(/\s+/g, " ").toLowerCase();
    const campaignLock = def.indexOf(
      "from public.trc_promotional_campaigns where id = v_campaign_id for update"
    );
    const receiptLock = def.indexOf(
      "from public.trc_promotional_campaign_receipts where campaign_id = v_campaign_id and user_id = v_user_id for update"
    );
    const missingReceipt = def.indexOf("action receipt required before reward");
    const submissionLock = def.indexOf(
      "from public.trc_campaign_submissions where id = v_sub_id for update"
    );
    ok(
      "schema_review_lock_order",
      campaignLock >= 0 &&
        receiptLock > campaignLock &&
        missingReceipt > receiptLock &&
        submissionLock > missingReceipt,
      `c=${campaignLock},r=${receiptLock},miss=${missingReceipt},s=${submissionLock}`
    );
  } else {
    ok("schema_review_lock_order", false, "review missing");
  }

  const submitDef = await c.query(`
    select pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname='public' and p.proname='trc_campaign_submit_evidence'
  `);
  if (submitDef.rows.length) {
    const def = (submitDef.rows[0].def || "").replace(/\s+/g, " ").toLowerCase();
    const camp = def.indexOf(
      "from public.trc_promotional_campaigns where id = v_campaign_id for update"
    );
    const receipt = def.indexOf("from public.trc_promotional_campaign_receipts");
    ok(
      "schema_submit_locks_campaign",
      camp >= 0 && receipt > camp,
      `campaign_for_update=${camp}`
    );
  } else {
    ok("schema_submit_locks_campaign", false, "submit missing");
  }

  if (!allowLive) {
    for (const name of [
      "schedule_invalid_rejected",
      "reward_before_start_denied",
      "reward_after_end_denied",
      "reward_idempotent_after_expiry",
      "owner_conversion_ok",
      "staff_conversion_denied",
      "terminal_reopen_owner_only",
      "reject_after_reward_denied",
      "concurrent_double_grant",
    ]) {
      skip(name, "live mutations disabled");
    }
  } else {
    const ownerId = crypto.randomUUID();
    const staffId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const userId2 = crypto.randomUUID();

    await c.query("begin");
    try {
      await c.query(
        `insert into public.profiles (id, role, handle) values
           ($1,'mumcy_imisi','owner'),
           ($2,'staff','staff'),
           ($3,'member','member'),
           ($4,'member','member2')`,
        [ownerId, staffId, userId, userId2]
      );

      // Schedule constraint cases
      const validNulls = await c.query(
        `insert into public.trc_promotional_campaigns
           (code,title,reward_amount,budget_total,max_recipients,status,starts_at,ends_at)
         values ('sched-nulls','t',10,100,10,'draft',null,null)
         returning id`
      );
      ok("schedule_both_null_ok", Boolean(validNulls.rows[0].id));

      const equal = await expectReject(c, () =>
        c.query(
          `insert into public.trc_promotional_campaigns
             (code,title,reward_amount,budget_total,max_recipients,status,starts_at,ends_at)
           values ('sched-equal','t',10,100,10,'draft', now(), now())`
        )
      );
      ok(
        "schedule_equal_rejected",
        equal.rejected && /trc_promo_campaigns_schedule_order_chk|check/i.test(equal.message),
        equal.message
      );

      const inverted = await expectReject(c, () =>
        c.query(
          `insert into public.trc_promotional_campaigns
             (code,title,reward_amount,budget_total,max_recipients,status,starts_at,ends_at)
           values ('sched-bad','t',10,100,10,'draft', now() + interval '1 day', now())`
        )
      );
      ok(
        "schedule_invalid_rejected",
        inverted.rejected,
        inverted.message
      );

      const campId = crypto.randomUUID();
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method, recipients_funded, budget_reserved
         ) values (
           $1, 'reward-window', 'Reward Window', 25, 1000, 50, 'active',
           now() - interval '1 hour', now() + interval '1 day', 'manual_evidence', 0, 0
         )`,
        [campId]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id, action_kind)
         values ($1, $2, 'click')`,
        [campId, userId]
      );
      await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id, user_id, status, evidence_text)
         values ($1, $2, 'approved', 'done')`,
        [campId, userId]
      );

      await asRole(c, "authenticated", ownerId);
      const beforeStartCamp = crypto.randomUUID();
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method
         ) values (
           $1, 'not-started', 'NS', 10, 100, 5, 'active',
           now() + interval '1 day', now() + interval '2 day', 'manual_evidence'
         )`,
        [beforeStartCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id)
         values ($1, $2)`,
        [beforeStartCamp, userId]
      );
      await c.query(
        `insert into public.trc_campaign_submissions (campaign_id, user_id, status, evidence_text)
         values ($1, $2, 'approved', 'x')`,
        [beforeStartCamp, userId]
      );
      const beforeStart = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1, $2)`, [
          beforeStartCamp,
          userId,
        ])
      );
      ok(
        "reward_before_start_denied",
        beforeStart.rejected && /has not started/i.test(beforeStart.message),
        beforeStart.message
      );

      // End campaign and ensure new reward denied; then mark rewarded and prove idempotent
      await c.query(
        `update public.trc_promotional_campaigns
         set ends_at = now() - interval '1 minute'
         where id = $1`,
        [campId]
      );
      const afterEnd = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1, $2)`, [campId, userId])
      );
      ok(
        "reward_after_end_denied",
        afterEnd.rejected && /has ended/i.test(afterEnd.message),
        afterEnd.message
      );

      // Restore window, grant once
      await c.query(
        `update public.trc_promotional_campaigns
         set ends_at = now() + interval '1 day'
         where id = $1`,
        [campId]
      );
      const grant1 = await c.query(
        `select public.trc_campaign_grant_reward($1, $2) as r`,
        [campId, userId]
      );
      ok(
        "reward_legitimate_inside_window",
        grant1.rows[0].r.rewarded === true && !grant1.rows[0].r.idempotent,
        JSON.stringify(grant1.rows[0].r)
      );
      const funded1 = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [campId]
      );

      // Expire and retry — must stay idempotent without increasing counters
      await c.query(
        `update public.trc_promotional_campaigns set ends_at = now() - interval '1 minute' where id=$1`,
        [campId]
      );
      const grant2 = await c.query(
        `select public.trc_campaign_grant_reward($1, $2) as r`,
        [campId, userId]
      );
      const funded2 = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [campId]
      );
      ok(
        "reward_idempotent_after_expiry",
        grant2.rows[0].r.idempotent === true &&
          Number(funded2.rows[0].recipients_funded) ===
            Number(funded1.rows[0].recipients_funded) &&
          Number(funded2.rows[0].budget_reserved) ===
            Number(funded1.rows[0].budget_reserved),
        JSON.stringify({ grant: grant2.rows[0].r, funded: funded2.rows[0] })
      );

      // Reject after reward denied
      const sub = await c.query(
        `select id from public.trc_campaign_submissions where campaign_id=$1 and user_id=$2`,
        [campId, userId]
      );
      const rejectAfter = await expectReject(c, () =>
        c.query(`select public.trc_campaign_review_submission($1::jsonb)`, [
          JSON.stringify({
            submission_id: sub.rows[0].id,
            decision: "reject",
            review_notes: "too late",
          }),
        ])
      );
      ok(
        "reject_after_reward_denied",
        rejectAfter.rejected && /cannot reject after reward/i.test(rejectAfter.message),
        rejectAfter.message
      );

      // Conversion auth
      const clickCamp = crypto.randomUUID();
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           verification_method, starts_at, ends_at
         ) values (
           $1, 'click-only', 'Click', 5, 50, 5, 'active',
           'click_receipt_only', now() - interval '1 hour', now() + interval '1 day'
         )`,
        [clickCamp]
      );

      await asRole(c, "authenticated", staffId);
      const staffConv = await expectReject(c, () =>
        c.query(
          `select public.trc_campaign_convert_to_manual_evidence($1,$2,$3,$4)`,
          [clickCamp, "do this", "screenshot", "legacy cleanup"]
        )
      );
      ok(
        "staff_conversion_denied",
        staffConv.rejected && /platform owner/i.test(staffConv.message),
        staffConv.message
      );

      await asRole(c, "authenticated", ownerId);
      const ownerConv = await c.query(
        `select public.trc_campaign_convert_to_manual_evidence($1,$2,$3,$4) as r`,
        [clickCamp, "do this", "screenshot", "legacy cleanup"]
      );
      const hist = await c.query(
        `select reason from public.trc_campaign_status_history
         where campaign_id=$1 order by created_at desc limit 1`,
        [clickCamp]
      );
      ok(
        "owner_conversion_ok",
        ownerConv.rows[0].r.verification_method === "manual_evidence" &&
          /legacy cleanup/i.test(hist.rows[0]?.reason || ""),
        JSON.stringify({ conv: ownerConv.rows[0].r, hist: hist.rows[0] })
      );

      // Terminal lifecycle
      await c.query(
        `select public.trc_campaign_set_status($1, 'closed')`,
        [clickCamp]
      );
      await asRole(c, "authenticated", staffId);
      const staffReopen = await expectReject(c, () =>
        c.query(`select public.trc_campaign_reopen($1, $2)`, [
          clickCamp,
          "staff attempt",
        ])
      );
      ok(
        "terminal_reopen_staff_denied",
        staffReopen.rejected && /platform owner/i.test(staffReopen.message),
        staffReopen.message
      );
      await asRole(c, "authenticated", ownerId);
      const ownerReopen = await c.query(
        `select public.trc_campaign_reopen($1, $2) as r`,
        [clickCamp, "owner reopen for correction"]
      );
      ok(
        "terminal_reopen_owner_only",
        ownerReopen.rows[0].r.status === "draft",
        JSON.stringify(ownerReopen.rows[0].r)
      );

      // Concurrent double grant
      const concCamp = crypto.randomUUID();
      const concUser = userId2;
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method
         ) values (
           $1, 'conc-grant', 'Concurrent', 15, 15, 1, 'active',
           now() - interval '1 hour', now() + interval '1 day', 'manual_evidence'
         )`,
        [concCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id)
         values ($1, $2)`,
        [concCamp, concUser]
      );
      await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id, user_id, status, evidence_text)
         values ($1, $2, 'approved', 'ok')`,
        [concCamp, concUser]
      );
      await c.query("commit");

      const c1 = client();
      const c2 = client();
      await c1.connect();
      await c2.connect();
      await asRole(c1, "authenticated", ownerId, { session: true });
      await asRole(c2, "authenticated", ownerId, { session: true });
      const settled = await Promise.allSettled([
        c1.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          concCamp,
          concUser,
        ]),
        c2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          concCamp,
          concUser,
        ]),
      ]);
      await c1.end();
      await c2.end();

      const successes = settled
        .filter((s) => s.status === "fulfilled")
        .map((s) => s.value.rows[0].r);
      const campState = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [concCamp]
      );
      const txnCount = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions
         where reference = $1`,
        [`campaign-reward:${concCamp}:${concUser}`]
      );
      ok(
        "concurrent_double_grant",
        successes.length >= 1 &&
          Number(campState.rows[0].recipients_funded) === 1 &&
          Number(campState.rows[0].budget_reserved) === 15 &&
          txnCount.rows[0].c === 1,
        JSON.stringify({
          successes,
          failures: settled
            .filter((s) => s.status === "rejected")
            .map((s) => String(s.reason?.message || s.reason)),
          campState: campState.rows[0],
          txns: txnCount.rows[0].c,
        })
      );

      // Concurrent races need committed fixtures visible to other sessions.
      // Last budget slot race between two different users
      const budgetCamp = crypto.randomUUID();
      const uA = crypto.randomUUID();
      const uB = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values
           ($1,'member',$3), ($2,'member',$4)
         on conflict (id) do nothing`,
        [uA, uB, `ua-${uA.slice(0, 8)}`, `ub-${uB.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method
         ) values (
           $1, 'budget-race', 'Budget Race', 10, 10, 5, 'active',
           now() - interval '1 hour', now() + interval '1 day', 'manual_evidence'
         )`,
        [budgetCamp]
      );
      for (const uid of [uA, uB]) {
        await c.query(
          `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id) values ($1,$2)`,
          [budgetCamp, uid]
        );
        await c.query(
          `insert into public.trc_campaign_submissions (campaign_id, user_id, status, evidence_text)
           values ($1,$2,'approved','ok')`,
          [budgetCamp, uid]
        );
      }
      const b1 = client();
      const b2 = client();
      await b1.connect();
      await b2.connect();
      await asRole(b1, "authenticated", ownerId, { session: true });
      await asRole(b2, "authenticated", ownerId, { session: true });
      const budgetRace = await Promise.allSettled([
        b1.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          budgetCamp,
          uA,
        ]),
        b2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          budgetCamp,
          uB,
        ]),
      ]);
      await b1.end();
      await b2.end();
      const budgetCampState = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [budgetCamp]
      );
      const budgetFulfilled = budgetRace.filter(
        (s) => s.status === "fulfilled"
      ).length;
      ok(
        "concurrent_budget_race",
        Number(budgetCampState.rows[0].recipients_funded) === 1 &&
          Number(budgetCampState.rows[0].budget_reserved) === 10 &&
          budgetFulfilled === 1,
        JSON.stringify({
          camp: budgetCampState.rows[0],
          fulfilled: budgetFulfilled,
          rejected: budgetRace
            .filter((s) => s.status === "rejected")
            .map((s) => String(s.reason?.message || s.reason).slice(0, 120)),
        })
      );

      // Concurrent close × reward (owner may close; staff may not)
      const closeCamp = crypto.randomUUID();
      const closeUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)
         on conflict (id) do nothing`,
        [closeUser, `closeu-${closeUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method
         ) values (
           $1, 'close-race', 'Close Race', 8, 80, 5, 'active',
           now() - interval '1 hour', now() + interval '1 day', 'manual_evidence'
         )`,
        [closeCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id) values ($1,$2)`,
        [closeCamp, closeUser]
      );
      await c.query(
        `insert into public.trc_campaign_submissions (campaign_id, user_id, status, evidence_text)
         values ($1,$2,'approved','ok')`,
        [closeCamp, closeUser]
      );
      const cl1 = client();
      const cl2 = client();
      await cl1.connect();
      await cl2.connect();
      await asRole(cl1, "authenticated", ownerId, { session: true });
      await asRole(cl2, "authenticated", ownerId, { session: true });
      const closeRace = await Promise.allSettled([
        cl1.query(`select public.trc_campaign_set_status($1,'closed') as r`, [
          closeCamp,
        ]),
        cl2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          closeCamp,
          closeUser,
        ]),
      ]);
      await cl1.end();
      await cl2.end();
      const closeState = await c.query(
        `select status, recipients_funded from public.trc_promotional_campaigns where id=$1`,
        [closeCamp]
      );
      const closeTx = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions
         where reference = $1`,
        [`campaign-reward:${closeCamp}:${closeUser}`]
      );
      const closeOk =
        (closeState.rows[0].status === "closed" ||
          Number(closeState.rows[0].recipients_funded) === 1) &&
        !(
          closeState.rows[0].status === "closed" &&
          Number(closeState.rows[0].recipients_funded) === 1 &&
          closeTx.rows[0].c !== 1
        ) &&
        closeTx.rows[0].c <= 1 &&
        ((Number(closeState.rows[0].recipients_funded) === 1 &&
          closeTx.rows[0].c === 1) ||
          (Number(closeState.rows[0].recipients_funded) === 0 &&
            closeTx.rows[0].c === 0));
      ok(
        "concurrent_close_reward",
        closeOk &&
          closeRace.filter((s) => s.status === "fulfilled").length >= 1,
        JSON.stringify({
          camp: closeState.rows[0],
          txns: closeTx.rows[0].c,
          outcomes: closeRace.map((s) =>
            s.status === "fulfilled"
              ? "ok"
              : String(s.reason?.message || s.reason).slice(0, 100)
          ),
        })
      );

      // Concurrent reject × reward on same submission
      const rrCamp = crypto.randomUUID();
      const rrUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)
         on conflict (id) do nothing`,
        [rrUser, `rru-${rrUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           starts_at, ends_at, verification_method
         ) values (
           $1, 'reject-race', 'Reject Race', 7, 70, 5, 'active',
           now() - interval '1 hour', now() + interval '1 day', 'manual_evidence'
         )`,
        [rrCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id) values ($1,$2)`,
        [rrCamp, rrUser]
      );
      const rrSub = await c.query(
        `insert into public.trc_campaign_submissions (campaign_id, user_id, status, evidence_text)
         values ($1,$2,'approved','ok') returning id`,
        [rrCamp, rrUser]
      );
      const r1 = client();
      const r2 = client();
      await r1.connect();
      await r2.connect();
      await asRole(r1, "authenticated", staffId, { session: true });
      await asRole(r2, "authenticated", ownerId, { session: true });
      const rejectRace = await Promise.allSettled([
        r1.query(
          `select public.trc_campaign_review_submission($1::jsonb) as r`,
          [
            JSON.stringify({
              submission_id: rrSub.rows[0].id,
              decision: "reject",
              review_notes: "race",
            }),
          ]
        ),
        r2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          rrCamp,
          rrUser,
        ]),
      ]);
      await r1.end();
      await r2.end();
      const rrSubState = await c.query(
        `select status, reward_granted as rewarded
         from public.trc_campaign_submissions where id=$1`,
        [rrSub.rows[0].id]
      );
      const rrTx = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions
         where reference = $1`,
        [`campaign-reward:${rrCamp}:${rrUser}`]
      );
      const rrConsistent =
        (rrSubState.rows[0].status === "rejected" &&
          !rrSubState.rows[0].rewarded &&
          rrTx.rows[0].c === 0) ||
        (Boolean(rrSubState.rows[0].rewarded) && rrTx.rows[0].c === 1);
      ok(
        "concurrent_reject_reward",
        rrConsistent,
        JSON.stringify({
          sub: rrSubState.rows[0],
          txns: rrTx.rows[0].c,
          outcomes: rejectRace.map((s) =>
            s.status === "fulfilled"
              ? "ok"
              : String(s.reason?.message || s.reason).slice(0, 100)
          ),
        })
      );

      // Resume a transaction for savepoint-based probes.
      await c.query("begin");

      // Unauthenticated conversion denied
      await asRole(c, "authenticated", "");
      const unauthConv = await expectReject(c, () =>
        c.query(
          `select public.trc_campaign_convert_to_manual_evidence($1,$2,$3,$4)`,
          [crypto.randomUUID(), "a", "b", "c"]
        )
      );
      ok(
        "unauthenticated_conversion_denied",
        unauthConv.rejected,
        unauthConv.message
      );

      // Closed cannot reopen via set_status
      const closedCamp = crypto.randomUUID();
      await c.query(
        `insert into public.trc_promotional_campaigns (
           id, code, title, reward_amount, budget_total, max_recipients, status,
           verification_method
         ) values ($1,'closed-term','Closed',5,50,5,'closed','manual_evidence')`,
        [closedCamp]
      );
      await asRole(c, "authenticated", staffId);
      const setStatusReopen = await expectReject(c, () =>
        c.query(`select public.trc_campaign_set_status($1,'active')`, [
          closedCamp,
        ])
      );
      ok(
        "closed_set_status_reopen_denied",
        setStatusReopen.rejected &&
          /terminal|reopen/i.test(setStatusReopen.message),
        setStatusReopen.message
      );

      // Migration idempotency
      await c.query(
        fs.readFileSync(
          path.join(
            ROOT,
            "supabase/migrations/20261226_trc_campaign_grant_owner_lock_repair.sql"
          ),
          "utf8"
        )
      );
      ok("migration_20261226_idempotent", true, "reapplied");
    } catch (e) {
      try {
        await c.query("rollback");
      } catch {}
      ok("live_fixture_suite", false, String(e.message || e));
    }
  }
} finally {
  await c.end();
}

console.log(
  JSON.stringify(
    {
      mode: allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY",
      env: localUrl ? "local" : "staging",
      skipped,
      results,
      failed: results.filter((r) => !r.pass).map((r) => r.name),
    },
    null,
    2
  )
);
