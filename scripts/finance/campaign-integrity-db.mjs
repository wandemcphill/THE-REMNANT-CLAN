/**
 * Campaign lifecycle / reward / conversion integrity harness (PR #17).
 *
 * Connection:
 * - TRC_LOCAL_DATABASE_URL (disposable local only)
 * Remote/staging URLs are not supported. Database tests fail closed when a
 * disposable local database is absent or does not pass endpoint verification.
 */
import pg from "pg";
import { isIP } from "node:net";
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
const dbUrl = localUrl;
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();

function isLoopbackAddress(address) {
  const ip = String(address || "").split("/")[0];
  return ip === "::1" || (isIP(ip) === 4 && ip.startsWith("127."));
}

function assertConnectedDisposable({
  connectionUrl,
  serverAddress,
  clientAddress,
  databaseUser,
  actualDb,
  requestedDb,
}) {
  if (actualDb !== requestedDb || !ALLOWED_LOCAL_DBS.has(actualDb)) {
    throw new Error(`Refusing database ${actualDb || "<empty>"}`);
  }
  if (isLoopbackAddress(serverAddress)) return;
  const parsed = new URL(connectionUrl);
  const port = parsed.port || "5432";
  const user = decodeURIComponent(parsed.username || "");
  const serverIp = String(serverAddress || "").split("/")[0];
  const clientIp = String(clientAddress || "").split("/")[0];
  if (
    port === "55432" &&
    user === "trc" &&
    databaseUser === "trc" &&
    serverIp.startsWith("172.17.") &&
    clientIp.startsWith("172.17.")
  ) {
    return;
  }
  throw new Error(
    `Refusing PostgreSQL endpoint (database=${actualDb}, server=${serverAddress || "unknown"}, client=${clientAddress || "unknown"}, user=${databaseUser || "unknown"})`
  );
}

function assertLocalDisposable(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("TRC_LOCAL_DATABASE_URL is not a valid URL");
  }
  const parsedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("TRC_LOCAL_DATABASE_URL must use postgres:// or postgresql://");
  }
  if (!ALLOWED_LOCAL_HOSTS.has(parsedHost)) {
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
if (!localUrl) {
  console.error("TRC_LOCAL_DATABASE_URL is required; remote/staging databases are not supported");
  process.exit(1);
}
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
}

const skipped = [];
const results = [];
const runTag = crypto.randomUUID().replace(/-/g, "").slice(0, 10);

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

async function seedCampaignLedger(c, spec) {
  const campaignId = spec.campaignId;
  const userId = spec.userId;
  const amount = Number(spec.amount);
  const reference = spec.reference || `campaign-reward:${campaignId}:${userId}`;
  const metadata = spec.metadata || {
    campaign_id: campaignId,
    verification_method: spec.verificationMethod || "manual_evidence",
    ...(spec.submissionId ? { submission_id: spec.submissionId } : {}),
  };
  const txn = await c.query(
    `insert into public.trc_coin_transactions
       (reference, idempotency_key, status, reason, actor_user_id, counterparty_user_id,
        source_tag, external_reference, metadata, created_at, committed_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,
             coalesce($10::timestamptz, now()),
             case when $3 = 'committed' and not $11::boolean
                  then coalesce($12::timestamptz, coalesce($10::timestamptz, now()))
                  else null end)
     returning id`,
    [
      reference,
      spec.idempotencyKey || reference,
      spec.status || "committed",
      spec.reason || "campaign_promotional_reward",
      spec.actorId === undefined ? userId : spec.actorId,
      spec.counterpartyId || null,
      spec.sourceTag || null,
      spec.externalReference || null,
      JSON.stringify(metadata),
      spec.createdAt || null,
      Boolean(spec.forceMissingCommittedAt),
      spec.committedAt || null,
    ]
  );
  const txnId = txn.rows[0].id;
  async function accountId(code) {
    const row = await c.query(
      `insert into public.trc_coin_accounts (code) values ($1)
       on conflict (code) do update set code = excluded.code
       returning id`,
      [code]
    );
    return row.rows[0].id;
  }
  if (!spec.omitDebit) {
    await c.query(
      `insert into public.trc_coin_entries
         (transaction_id, account_id, asset_unit, amount, reason)
       values ($1,$2,$3,$4,$5)`,
      [
        txnId,
        await accountId(spec.debitCode || "platform:trc_coin:promotional_allocation"),
        spec.assetUnit || "trc_coin",
        spec.debitAmount ?? -amount,
        spec.debitReason || "campaign_promotional_debit",
      ]
    );
  }
  if (!spec.omitCredit) {
    await c.query(
      `insert into public.trc_coin_entries
         (transaction_id, account_id, asset_unit, amount, reason)
       values ($1,$2,$3,$4,$5)`,
      [
        txnId,
        await accountId(spec.creditCode || `user:${userId}:trc_coin:promotional`),
        spec.assetUnit || "trc_coin",
        spec.creditAmount ?? amount,
        spec.creditReason || "campaign_promotional_reward",
      ]
    );
  }
  if (spec.extraEntry) {
    await c.query(
      `insert into public.trc_coin_entries
         (transaction_id, account_id, asset_unit, amount, reason)
       values ($1,$2,'trc_coin',1,'unexpected')`,
      [txnId, await accountId("platform:trc_coin:promotional_allocation")]
    );
  }
  return txnId;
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

// All operations are released from one JS barrier so they contend on the same
// initial scheduling boundary rather than being started sequentially.
async function raceAtBarrier(tasks) {
  let ready = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  return Promise.allSettled(
    tasks.map(async (task) => {
      ready += 1;
      if (ready === tasks.length) release();
      await gate;
      return task();
    })
  );
}

if (!dbUrl) {
  console.error("TRC_LOCAL_DATABASE_URL is required; refusing to report skipped database tests as success.");
  for (const name of [
    "schema_schedule_order_constraint",
    "schedule_invalid_rejected",
    "reward_window",
    "reward_idempotency",
    "owner_conversion",
    "terminal_lifecycle",
    "lock_order_concurrency",
  ]) {
    skip(name, "local disposable database URL missing");
  }
  console.log(JSON.stringify({ skipped, results }, null, 2));
  process.exit(1);
}

if (dbUrl.includes(PRODUCTION_REF)) {
  console.error("Refusing campaign integrity harness against production");
  process.exit(1);
}

const c = client();
await c.connect();

try {
  if (localUrl) {
    const endpoint = await c.query(`
      select current_database() as database_name,
             inet_server_addr()::text as server_address,
             inet_client_addr()::text as client_address,
             current_user as database_user
    `);
    const serverAddress = (endpoint.rows[0]?.server_address || "").replace(/^::ffff:/i, "").split("/")[0];
    const clientAddress = (endpoint.rows[0]?.client_address || "").replace(/^::ffff:/i, "").split("/")[0];
    const actualDb = endpoint.rows[0]?.database_name;
    assertConnectedDisposable({
      connectionUrl: localUrl,
      serverAddress,
      clientAddress,
      databaseUser: endpoint.rows[0]?.database_user,
      actualDb,
      requestedDb: assertLocalDisposable(localUrl),
    });
    console.log("Verified PostgreSQL server:", serverAddress, "database:", actualDb);
  }

  console.log(
    "Campaign integrity harness —",
    "LOCAL",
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
    const helperDef = await c.query(`
      select pg_get_functiondef(p.oid) as def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and p.proname = 'trc_campaign_reward_ledger_matches'
    `);
    const ledgerDef = `${def}\n${helperDef.rows[0]?.def || ""}`;
    ok(
      "schema_rewarded_receipt_requires_ledger",
      /receipt marked rewarded but canonical ledger transaction is missing/i.test(ledgerDef) &&
        /ledger pointer does not match a committed canonical campaign reward/i.test(ledgerDef) &&
        /does not match the reward posting/i.test(ledgerDef) &&
        /counterparty_user_id is not null/i.test(ledgerDef) &&
        /committed_at is null/i.test(ledgerDef) &&
        /committed_at < v_txn\.created_at/i.test(ledgerDef) &&
        /campaign_promotional_debit/i.test(ledgerDef) &&
        /trc_coin:promotional/i.test(ledgerDef),
      "rewarded receipt validates canonical ledger identity and postings"
    );

    const posterDef = await c.query(`
      select pg_get_functiondef(p.oid) as def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'trc_coin_post_transaction'
        and p.pronargs = 1
    `);
    const poster = posterDef.rows[0]?.def || "";
    ok(
      "schema_production_coin_poster_loaded",
      /v_account\.is_active/i.test(poster) &&
        /v_account\.allow_negative/i.test(poster) &&
        /stable lock order/i.test(poster) &&
        /committed_at = now\(\)/i.test(poster),
      "production 20261205 ledger poster body is installed"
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
         values ('sched-nulls-${runTag}','t',10,100,10,'draft',null,null)
         returning id`
      );
      ok("schedule_both_null_ok", Boolean(validNulls.rows[0].id));

      const equal = await expectReject(c, () =>
        c.query(
          `insert into public.trc_promotional_campaigns
             (code,title,reward_amount,budget_total,max_recipients,status,starts_at,ends_at)
           values ('sched-equal-${runTag}','t',10,100,10,'draft', now(), now())`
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
           values ('sched-bad-${runTag}','t',10,100,10,'draft', now() + interval '1 day', now())`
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
           $1, 'reward-window-${runTag}', 'Reward Window', 25, 1000, 50, 'active',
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
           $1, 'not-started-${runTag}', 'NS', 10, 100, 5, 'active',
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
      const balancesBeforePost = await c.query(
        `select
           coalesce((select p.balance
                     from public.trc_coin_accounts a
                     left join public.trc_coin_balance_projections p on p.account_id = a.id
                     where a.code = 'platform:trc_coin:promotional_allocation'), 0) as allocation,
           coalesce((select p.balance
                     from public.trc_coin_accounts a
                     left join public.trc_coin_balance_projections p on p.account_id = a.id
                     where a.code = 'user:' || $1::text || ':trc_coin:promotional'), 0) as recipient`,
        [userId]
      );
      const grant1 = await c.query(
        `select public.trc_campaign_grant_reward($1, $2) as r`,
        [campId, userId]
      );
      const postedProof = await c.query(
        `select t.id, t.status, t.reason, t.actor_user_id, t.counterparty_user_id,
                t.source_tag, t.external_reference, t.created_at, t.committed_at,
                t.metadata,
                count(e.id)::int as entry_count,
                count(e.id) filter (
                  where a.code = 'platform:trc_coin:promotional_allocation'
                    and e.asset_unit = 'trc_coin'
                    and e.amount = -25
                    and e.reason = 'campaign_promotional_debit'
                )::int as debit_count,
                count(e.id) filter (
                  where a.code = 'user:' || $2::text || ':trc_coin:promotional'
                    and e.asset_unit = 'trc_coin'
                    and e.amount = 25
                    and e.reason = 'campaign_promotional_reward'
                )::int as credit_count,
                coalesce(sum(e.amount), 0)::numeric as entry_sum
         from public.trc_coin_transactions t
         left join public.trc_coin_entries e on e.transaction_id = t.id
         left join public.trc_coin_accounts a on a.id = e.account_id
         where t.reference = $1
         group by t.id`,
        [`campaign-reward:${campId}:${userId}`, userId]
      );
      const postedBalancesAfter = await c.query(
        `select
           coalesce((select p.balance
                     from public.trc_coin_accounts a
                     left join public.trc_coin_balance_projections p on p.account_id = a.id
                     where a.code = 'platform:trc_coin:promotional_allocation'), 0) as allocation,
           coalesce((select p.balance
                     from public.trc_coin_accounts a
                     left join public.trc_coin_balance_projections p on p.account_id = a.id
                     where a.code = 'user:' || $1::text || ':trc_coin:promotional'), 0) as recipient`,
        [userId]
      );
      const posted = postedProof.rows[0];
      const postedBalancesValid =
        Number(postedBalancesAfter.rows[0].allocation) === Number(balancesBeforePost.rows[0].allocation) - 25 &&
        Number(postedBalancesAfter.rows[0].recipient) === Number(balancesBeforePost.rows[0].recipient) + 25;
      ok(
        "reward_legitimate_inside_window",
        grant1.rows[0].r.rewarded === true &&
          !grant1.rows[0].r.idempotent &&
          posted?.status === "committed" &&
          posted?.reason === "campaign_promotional_reward" &&
          posted?.actor_user_id === userId &&
          posted?.counterparty_user_id == null &&
          posted?.source_tag == null &&
          posted?.external_reference == null &&
          posted?.committed_at &&
          new Date(posted.committed_at) >= new Date(posted.created_at) &&
          posted.metadata?.campaign_id === campId &&
          posted.metadata?.verification_method === "manual_evidence" &&
          posted?.entry_count === 2 &&
          posted?.debit_count === 1 &&
          posted?.credit_count === 1 &&
          Number(posted?.entry_sum) === 0 &&
          postedBalancesValid,
        JSON.stringify({ grant: grant1.rows[0].r, posted, postedBalances: postedBalancesAfter.rows[0] })
      );
      const funded1 = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [campId]
      );

      // Expire and retry — clear only the receipt pointer to simulate a
      // recoverable legacy partial state; stable ledger reference must heal it.
      await c.query(
        `update public.trc_promotional_campaigns set ends_at = now() - interval '1 minute' where id=$1`,
        [campId]
      );
      const canonicalRewardTxn = await c.query(
        `select id from public.trc_coin_transactions where reference=$1`,
        [`campaign-reward:${campId}:${userId}`]
      );
      await c.query(
        `update public.trc_promotional_campaign_receipts
         set ledger_transaction_id = null
         where campaign_id=$1 and user_id=$2`,
        [campId, userId]
      );
      await c.query(
        `update public.trc_campaign_submissions
         set reward_granted = false
         where campaign_id=$1 and user_id=$2`,
        [campId, userId]
      );
      const grant2 = await c.query(
        `select public.trc_campaign_grant_reward($1, $2) as r`,
        [campId, userId]
      );
      const funded2 = await c.query(
        `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
        [campId]
      );
      const repairedPointer = await c.query(
        `select ledger_transaction_id from public.trc_promotional_campaign_receipts
         where campaign_id=$1 and user_id=$2`,
        [campId, userId]
      );
      const repairedSubmission = await c.query(
        `select reward_granted from public.trc_campaign_submissions
         where campaign_id=$1 and user_id=$2`,
        [campId, userId]
      );
      ok(
        "reward_idempotent_after_expiry",
        grant2.rows[0].r.idempotent === true &&
          Number(funded2.rows[0].recipients_funded) ===
            Number(funded1.rows[0].recipients_funded) &&
          Number(funded2.rows[0].budget_reserved) ===
            Number(funded1.rows[0].budget_reserved) &&
          repairedPointer.rows[0].ledger_transaction_id === canonicalRewardTxn.rows[0]?.id &&
          grant2.rows[0].r.transaction_id === canonicalRewardTxn.rows[0]?.id &&
          repairedSubmission.rows[0].reward_granted === true,
        JSON.stringify({
          grant: grant2.rows[0].r,
          funded: funded2.rows[0],
          canonicalTxn: canonicalRewardTxn.rows[0]?.id,
          repairedPointer: repairedPointer.rows[0]?.ledger_transaction_id,
          submissionRewarded: repairedSubmission.rows[0]?.reward_granted,
        })
      );

      // A rewarded flag without a canonical ledger row must not return success.
      const orphanCamp = crypto.randomUUID();
      const orphanUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [orphanUser, `orphan-${orphanUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status)
         values ($1, 'orphan-${runTag}', 'Orphan receipt', 25, 100, 5, 'closed')`,
        [orphanCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts
           (campaign_id, user_id, rewarded, reward_amount, ledger_transaction_id)
         values ($1,$2,true,25,null)`,
        [orphanCamp, orphanUser]
      );
      const orphanAttempt = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1,$2)`, [orphanCamp, orphanUser])
      );
      ok(
        "rewarded_receipt_missing_ledger_rejected",
        orphanAttempt.rejected && /canonical ledger transaction is missing/i.test(orphanAttempt.message),
        orphanAttempt.message
      );

      const unrelatedTxn = await c.query(
        `insert into public.trc_coin_transactions (reference, idempotency_key)
         values ($1,$1) returning id`,
        [`unrelated-${runTag}`]
      );
      await c.query(
        `update public.trc_promotional_campaign_receipts
         set ledger_transaction_id=$3
         where campaign_id=$1 and user_id=$2`,
        [orphanCamp, orphanUser, unrelatedTxn.rows[0].id]
      );
      const wrongPointerAttempt = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1,$2)`, [orphanCamp, orphanUser])
      );
      ok(
        "rewarded_receipt_wrong_ledger_rejected",
        wrongPointerAttempt.rejected &&
          /does not match a committed canonical campaign reward/i.test(wrongPointerAttempt.message),
        wrongPointerAttempt.message
      );

      const pendingCanonicalTxn = await c.query(
        `insert into public.trc_coin_transactions (reference, idempotency_key, status)
         values ($1,$1,'pending') returning id`,
        [`campaign-reward:${orphanCamp}:${orphanUser}`]
      );
      await c.query(
        `update public.trc_promotional_campaign_receipts
         set ledger_transaction_id=$3
         where campaign_id=$1 and user_id=$2`,
        [orphanCamp, orphanUser, pendingCanonicalTxn.rows[0].id]
      );
      const pendingPointerAttempt = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1,$2)`, [orphanCamp, orphanUser])
      );
      ok(
        "rewarded_receipt_pending_ledger_rejected",
        pendingPointerAttempt.rejected && /does not match a committed canonical campaign reward/i.test(pendingPointerAttempt.message),
        pendingPointerAttempt.message
      );

      await c.query(
        `update public.trc_coin_transactions set status = 'failed' where id = $1`,
        [pendingCanonicalTxn.rows[0].id]
      );
      const failedPointerAttempt = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1,$2)`, [orphanCamp, orphanUser])
      );
      ok(
        "rewarded_receipt_failed_ledger_rejected",
        failedPointerAttempt.rejected &&
          /does not match a committed canonical campaign reward/i.test(failedPointerAttempt.message),
        failedPointerAttempt.message
      );

      const pendingOnlyCamp = crypto.randomUUID();
      const pendingOnlyUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [pendingOnlyUser, `pend-${pendingOnlyUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            starts_at, ends_at, verification_method)
         values ($1,$2,'Pending only',10,100,5,'active',
                 now() - interval '1 hour', now() + interval '1 day', 'manual_evidence')`,
        [pendingOnlyCamp, `pend-${runTag}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id, user_id, rewarded)
         values ($1,$2,false)`,
        [pendingOnlyCamp, pendingOnlyUser]
      );
      await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id, user_id, status, evidence_text)
         values ($1,$2,'approved','ok')`,
        [pendingOnlyCamp, pendingOnlyUser]
      );
      await c.query(
        `insert into public.trc_coin_transactions (reference, idempotency_key, status)
         values ($1,$1,'pending')`,
        [`campaign-reward:${pendingOnlyCamp}:${pendingOnlyUser}`]
      );
      const unrewardedPending = await expectReject(c, () =>
        c.query(`select public.trc_campaign_grant_reward($1,$2)`, [
          pendingOnlyCamp,
          pendingOnlyUser,
        ])
      );
      const pendingTxnCount = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions where reference = $1`,
        [`campaign-reward:${pendingOnlyCamp}:${pendingOnlyUser}`]
      );
      ok(
        "unrewarded_receipt_pending_ledger_rejected",
        unrewardedPending.rejected &&
          /not committed/i.test(unrewardedPending.message) &&
          pendingTxnCount.rows[0].c === 1,
        unrewardedPending.message
      );

      const healCamp = crypto.randomUUID();
      const healUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [healUser, `heal-${healUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            recipients_funded, budget_reserved, verification_method)
         values ($1,$2,'Heal',12,120,5,'active',1,12,'manual_evidence')`,
        [healCamp, `heal-${runTag}`]
      );
      const healReceipt = await c.query(
        `insert into public.trc_promotional_campaign_receipts
           (campaign_id, user_id, rewarded, reward_amount)
         values ($1,$2,false,null)
         returning id`,
        [healCamp, healUser]
      );
      const healSubmission = await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id, user_id, receipt_id, status, evidence_text, reward_granted)
         values ($1,$2,$3,'approved','legacy',false)
         returning id`,
        [healCamp, healUser, healReceipt.rows[0].id]
      );
      const healTxn = { rows: [{ id: await seedCampaignLedger(c, {
        campaignId: healCamp,
        userId: healUser,
        amount: 12,
        submissionId: healSubmission.rows[0].id,
      }) }] };
      const healGrant = await c.query(
        `select public.trc_campaign_grant_reward($1,$2) as r`,
        [healCamp, healUser]
      );
      const healAgain = await c.query(
        `select public.trc_campaign_grant_reward($1,$2) as r`,
        [healCamp, healUser]
      );
      const healState = await c.query(
        `select c.recipients_funded, c.budget_reserved,
                r.rewarded, r.ledger_transaction_id, s.reward_granted,
                (select count(*)::int from public.trc_coin_transactions t where t.reference = $3) as txns
         from public.trc_promotional_campaigns c
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id = c.id and r.user_id = $2
         join public.trc_campaign_submissions s
           on s.campaign_id = c.id and s.user_id = $2
         where c.id = $1`,
        [healCamp, healUser, `campaign-reward:${healCamp}:${healUser}`]
      );
      ok(
        "unrewarded_receipt_committed_ledger_healed",
        healGrant.rows[0].r.idempotent === true &&
          healAgain.rows[0].r.idempotent === true &&
          healGrant.rows[0].r.transaction_id === healTxn.rows[0].id &&
          healState.rows[0].rewarded === true &&
          healState.rows[0].reward_granted === true &&
          healState.rows[0].ledger_transaction_id === healTxn.rows[0].id &&
          Number(healState.rows[0].recipients_funded) === 1 &&
          Number(healState.rows[0].budget_reserved) === 12 &&
          healState.rows[0].txns === 1,
        JSON.stringify({ first: healGrant.rows[0].r, second: healAgain.rows[0].r, state: healState.rows[0] })
      );

      async function assertMalformed(name, spec) {
        const camp = crypto.randomUUID();
        const user = crypto.randomUUID();
        const stranger = crypto.randomUUID();
        await c.query(
          `insert into public.profiles (id, role, handle) values
             ($1,'member',$2), ($3,'member',$4)`,
          [user, `bad-${user.slice(0, 8)}`, stranger, `str-${stranger.slice(0, 8)}`]
        );
        await c.query(
          `insert into public.trc_promotional_campaigns
             (id, code, title, reward_amount, budget_total, max_recipients, status,
              recipients_funded, budget_reserved, verification_method)
           values ($1,$2,'Malformed',20,200,5,'closed',1,20,'manual_evidence')`,
          [camp, `bad-${camp.slice(0, 8)}`]
        );
        const submission = await c.query(
          `insert into public.trc_campaign_submissions
             (campaign_id, user_id, status, evidence_text, reward_granted)
           values ($1,$2,'approved','legacy',$3) returning id`,
          [camp, user, spec.rewarded !== false]
        );
        const ledger = { ...(spec.ledger || {}) };
        if (ledger.counterpartyId === "stranger") {
          ledger.counterpartyId = stranger;
        }
        if (spec.badCampaign) {
          ledger.metadata = {
            campaign_id: crypto.randomUUID(),
            submission_id: submission.rows[0].id,
          };
        }
        if (spec.badSubmission) {
          ledger.metadata = {
            campaign_id: camp,
            verification_method: "manual_evidence",
            submission_id: crypto.randomUUID(),
          };
        }
        if (spec.ledger?.metadata) {
          ledger.metadata = {
            ...spec.ledger.metadata,
            campaign_id: camp,
          };
        }
        const txnId = await seedCampaignLedger(c, {
          campaignId: camp,
          userId: user,
          amount: 20,
          submissionId: submission.rows[0].id,
          actorId: spec.actorId === "stranger" ? stranger : spec.actorId,
          ...ledger,
        });
        await c.query(
          `insert into public.trc_promotional_campaign_receipts
             (campaign_id, user_id, rewarded, reward_amount, ledger_transaction_id)
           values ($1,$2,$3,20,$4)`,
          [camp, user, spec.rewarded !== false, spec.nullPointer ? null : (spec.pointer || txnId)]
        );
        const before = await c.query(
          `select recipients_funded, budget_reserved from public.trc_promotional_campaigns where id=$1`,
          [camp]
        );
        const attempt = await expectReject(c, () =>
          c.query(`select public.trc_campaign_grant_reward($1,$2)`, [camp, user])
        );
        const after = await c.query(
          `select c.recipients_funded, c.budget_reserved, r.rewarded, r.ledger_transaction_id,
                  (select count(*)::int from public.trc_coin_transactions t
                    where t.reference = $3) as txns
           from public.trc_promotional_campaigns c
           join public.trc_promotional_campaign_receipts r
             on r.campaign_id = c.id and r.user_id = $2
           where c.id = $1`,
          [camp, user, `campaign-reward:${camp}:${user}`]
        );
        ok(
          name,
          attempt.rejected &&
            /manual reconciliation required/i.test(attempt.message) &&
            Number(after.rows[0].recipients_funded) === Number(before.rows[0].recipients_funded) &&
            Number(after.rows[0].budget_reserved) === Number(before.rows[0].budget_reserved) &&
            after.rows[0].txns === 1 &&
            (spec.nullPointer
              ? after.rows[0].ledger_transaction_id == null
              : after.rows[0].ledger_transaction_id === (spec.pointer || txnId)),
          attempt.message
        );
      }

      await assertMalformed("ledger_wrong_actor_rejected", { actorId: "stranger" });
      await assertMalformed("ledger_wrong_counterparty_rejected", {
        ledger: { counterpartyId: "stranger" },
      });
      await assertMalformed("ledger_unexpected_source_tag_rejected", {
        ledger: { sourceTag: "unrelated_posting_source" },
      });
      await assertMalformed("ledger_unexpected_external_reference_rejected", {
        ledger: { externalReference: "unrelated-external-reference" },
      });
      await assertMalformed("ledger_missing_committed_at_rejected", {
        ledger: { forceMissingCommittedAt: true },
      });
      await assertMalformed("ledger_commit_before_creation_rejected", {
        ledger: {
          createdAt: "2026-12-20T00:00:00.000Z",
          committedAt: "2026-12-19T23:59:59.000Z",
        },
      });
      await assertMalformed("ledger_wrong_reason_rejected", { ledger: { reason: "other_reason" } });
      await assertMalformed("ledger_wrong_campaign_metadata_rejected", { badCampaign: true });
      await assertMalformed("ledger_wrong_submission_metadata_rejected", { badSubmission: true });
      await assertMalformed("ledger_recent_manual_reward_missing_submission_rejected", {
        ledger: {
          metadata: { verification_method: "manual_evidence" },
          createdAt: "2026-12-20T00:00:01.000Z",
        },
      });
      await assertMalformed("ledger_post_cutover_click_receipt_missing_submission_rejected", {
        ledger: {
          metadata: { verification_method: "click_receipt_only", submission_id: null },
          createdAt: "2026-12-29T00:00:01.000Z",
        },
      });
      await assertMalformed("ledger_pre_cutover_manual_missing_submission_rejected", {
        ledger: {
          metadata: { verification_method: "manual_evidence" },
          createdAt: "2026-12-19T23:59:59.000Z",
        },
      });
      await assertMalformed("ledger_wrong_recipient_account_rejected", {
        ledger: { creditCode: `user:${crypto.randomUUID()}:trc_coin:promotional` },
      });
      await assertMalformed("ledger_wrong_debit_amount_rejected", { ledger: { debitAmount: -5 } });
      await assertMalformed("ledger_wrong_credit_amount_rejected", { ledger: { creditAmount: 5 } });
      await assertMalformed("ledger_missing_debit_rejected", { ledger: { omitDebit: true } });
      await assertMalformed("ledger_missing_credit_rejected", { ledger: { omitCredit: true } });
      await assertMalformed("ledger_extra_posting_rejected", { ledger: { extraEntry: true } });
      await assertMalformed("ledger_wrong_asset_unit_rejected", { ledger: { assetUnit: "video_coin" } });
      await assertMalformed("ledger_unbalanced_rejected", {
        ledger: { debitAmount: -10, creditAmount: 12 },
      });
      const otherCamp = crypto.randomUUID();
      const otherUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [otherUser, `oth-${otherUser.slice(0, 8)}`]
      );
      const foreignTxn = await seedCampaignLedger(c, {
        campaignId: otherCamp,
        userId: otherUser,
        amount: 20,
        metadata: { campaign_id: otherCamp },
      });
      await assertMalformed("ledger_foreign_pointer_rejected", { pointer: foreignTxn });
      await assertMalformed("ledger_null_pointer_malformed_rejected", {
        rewarded: false,
        nullPointer: true,
        ledger: { omitCredit: true, metadata: { campaign_id: null } },
      });

      const histCamp = crypto.randomUUID();
      const histUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [histUser, `hist-${histUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            recipients_funded, budget_reserved, created_at)
         values ($1,$2,'Historical',9,90,4,'closed',1,9,'2026-12-19T23:59:59.000Z')`,
        [histCamp, `hist-${histCamp.slice(0, 8)}`]
      );
      const histTxn = await seedCampaignLedger(c, {
        campaignId: histCamp,
        userId: histUser,
        amount: 9,
        // Exact legacy metadata written by the original 20261209 grant RPC.
        metadata: { campaign_id: histCamp },
        createdAt: "2026-12-19T23:59:59.000Z",
      });
      await c.query(
        `insert into public.trc_promotional_campaign_receipts
           (campaign_id, user_id, rewarded, reward_amount, ledger_transaction_id, created_at)
         values ($1,$2,true,9,null,'2026-12-19T23:59:59.000Z')`,
        [histCamp, histUser]
      );
      const histPreconditions = await c.query(
        `select t.created_at as transaction_created_at,
                c.created_at as campaign_created_at,
                r.created_at as receipt_created_at,
                t.metadata,
                (t.metadata ? 'verification_method') as has_verification_method,
                t.created_at < timestamptz '2026-12-20 00:00:00+00'
                  and c.created_at < timestamptz '2026-12-20 00:00:00+00'
                  and r.created_at < timestamptz '2026-12-20 00:00:00+00' as legacy_ok
         from public.trc_coin_transactions t
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id = $1 and r.user_id = $2
         join public.trc_promotional_campaigns c on c.id = $1
         where t.id = $3`,
        [histCamp, histUser, histTxn]
      );
      console.log("legacy 20261209 fixture probe", JSON.stringify(histPreconditions.rows[0]));
      const histGrant = await c.query(
        `select public.trc_campaign_grant_reward($1,$2) as r`,
        [histCamp, histUser]
      );
      const histState = await c.query(
        `select recipients_funded, budget_reserved, ledger_transaction_id
         from public.trc_promotional_campaigns c
         join public.trc_promotional_campaign_receipts r on r.campaign_id = c.id
         where c.id = $1`,
        [histCamp]
      );
      ok(
        "ledger_pre_cutover_original_metadata_without_method_valid",
        histGrant.rows[0].r.idempotent === true &&
          histGrant.rows[0].r.transaction_id === histTxn &&
          histState.rows[0].ledger_transaction_id === histTxn &&
          Number(histState.rows[0].recipients_funded) === 1 &&
          Number(histState.rows[0].budget_reserved) === 9,
        JSON.stringify({ grant: histGrant.rows[0].r, state: histState.rows[0] })
      );

      // Valid click-receipt-only rewards issued by the 20261220 function
      // before the 20261229 guard cutover carried a null submission_id marker.
      const midCutoverCamp = crypto.randomUUID();
      const midCutoverUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [midCutoverUser, `mid-${midCutoverUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            recipients_funded, budget_reserved, verification_method, created_at)
         values ($1,$2,'Legacy click receipt',9,90,4,'closed',1,9,
                 'click_receipt_only','2026-12-27T00:00:00.000Z')`,
        [midCutoverCamp, `mid-${midCutoverCamp.slice(0, 8)}`]
      );
      const midCutoverTxn = await seedCampaignLedger(c, {
        campaignId: midCutoverCamp,
        userId: midCutoverUser,
        amount: 9,
        metadata: {
          campaign_id: midCutoverCamp,
          verification_method: "click_receipt_only",
          submission_id: null,
        },
        createdAt: "2026-12-28T00:00:00.000Z",
      });
      await c.query(
        `insert into public.trc_promotional_campaign_receipts
           (campaign_id, user_id, action_kind, rewarded, reward_amount,
            ledger_transaction_id, created_at)
         values ($1,$2,'click',true,9,null,'2026-12-27T00:00:00.000Z')`,
        [midCutoverCamp, midCutoverUser]
      );
      const midCutoverPreconditions = await c.query(
        `select t.created_at as transaction_created_at,
                c.created_at as campaign_created_at,
                r.created_at as receipt_created_at,
                t.metadata,
                (t.metadata ? 'verification_method') as has_verification_method,
                t.metadata->>'verification_method' as verification_method,
                t.created_at < timestamptz '2026-12-29 00:00:00+00'
                  and c.created_at <= t.created_at
                  and r.created_at <= t.created_at as legacy_ok
         from public.trc_coin_transactions t
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id = $1 and r.user_id = $2
         join public.trc_promotional_campaigns c on c.id = $1
         where t.id = $3`,
        [midCutoverCamp, midCutoverUser, midCutoverTxn]
      );
      console.log("legacy 20261220 fixture probe", JSON.stringify(midCutoverPreconditions.rows[0]));
      const midCutoverGrant = await c.query(
        `select public.trc_campaign_grant_reward($1,$2) as r`,
        [midCutoverCamp, midCutoverUser]
      );
      const midCutoverState = await c.query(
        `select c.recipients_funded, c.budget_reserved, r.ledger_transaction_id
         from public.trc_promotional_campaigns c
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id = c.id and r.user_id = $2
         where c.id = $1`,
        [midCutoverCamp, midCutoverUser]
      );
      ok(
        "ledger_20261220_click_only_legacy_metadata_valid",
        midCutoverGrant.rows[0].r.idempotent === true &&
          midCutoverGrant.rows[0].r.transaction_id === midCutoverTxn &&
          midCutoverState.rows[0].ledger_transaction_id === midCutoverTxn &&
          Number(midCutoverState.rows[0].recipients_funded) === 1 &&
          Number(midCutoverState.rows[0].budget_reserved) === 9,
        JSON.stringify({ grant: midCutoverGrant.rows[0].r, state: midCutoverState.rows[0] })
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
           $1, 'click-only-${runTag}', 'Click', 5, 50, 5, 'active',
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
           $1, 'conc-grant-${runTag}', 'Concurrent', 15, 15, 1, 'active',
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
      const settled = await raceAtBarrier([
        () => c1.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          concCamp,
          concUser,
        ]),
        () => c2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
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
        `select count(*)::int as c,
                (select count(*)::int from public.trc_coin_entries e
                  where e.transaction_id = t.id) as entries
         from public.trc_coin_transactions t
         where t.reference = $1
         group by t.id`,
        [`campaign-reward:${concCamp}:${concUser}`]
      );
      const userBal = await c.query(
        `select coalesce(p.balance, 0) as balance
         from public.trc_coin_accounts a
         left join public.trc_coin_balance_projections p on p.account_id = a.id
         where a.code = $1`,
        [`user:${concUser}:trc_coin:promotional`]
      );
      ok(
        "concurrent_double_grant",
        successes.length >= 1 &&
          Number(campState.rows[0].recipients_funded) === 1 &&
          Number(campState.rows[0].budget_reserved) === 15 &&
          txnCount.rows.length === 1 &&
          txnCount.rows[0].c === 1 &&
          txnCount.rows[0].entries === 2 &&
          Number(userBal.rows[0]?.balance) === 15,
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
           $1, 'budget-race-${runTag}', 'Budget Race', 10, 10, 5, 'active',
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
      const budgetRace = await raceAtBarrier([
        () => b1.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
          budgetCamp,
          uA,
        ]),
        () => b2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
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
           $1, 'close-race-${runTag}', 'Close Race', 8, 80, 5, 'active',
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
      const closeRace = await raceAtBarrier([
        () => cl1.query(`select public.trc_campaign_set_status($1,'closed') as r`, [
          closeCamp,
        ]),
        () => cl2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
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
           $1, 'reject-race-${runTag}', 'Reject Race', 7, 70, 5, 'active',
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
      const rejectRace = await raceAtBarrier([
        () => r1.query(
          `select public.trc_campaign_review_submission($1::jsonb) as r`,
          [
            JSON.stringify({
              submission_id: rrSub.rows[0].id,
              decision: "reject",
              review_notes: "race",
            }),
          ]
        ),
        () => r2.query(`select public.trc_campaign_grant_reward($1,$2) as r`, [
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

      // Two reviewers approving the same pending submission concurrently.
      const approvalCamp = crypto.randomUUID();
      const approvalUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [approvalUser, `approval-${approvalUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            starts_at, ends_at, verification_method)
         values ($1, 'approval-race-${runTag}', 'Approval race', 9, 90, 5, 'active',
                 now()-interval '1 hour', now()+interval '1 day', 'manual_evidence')`,
        [approvalCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id,user_id) values ($1,$2)`,
        [approvalCamp, approvalUser]
      );
      const approvalSub = await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id,user_id,status,evidence_text) values ($1,$2,'pending','proof') returning id`,
        [approvalCamp, approvalUser]
      );
      const ap1 = client();
      const ap2 = client();
      await ap1.connect();
      await ap2.connect();
      await asRole(ap1, "authenticated", staffId, { session: true });
      await asRole(ap2, "authenticated", ownerId, { session: true });
      const approvalRace = await raceAtBarrier([
        () => ap1.query(
          `select public.trc_campaign_review_submission($1::jsonb) as r`,
          [JSON.stringify({ submission_id: approvalSub.rows[0].id, decision: "approve" })]
        ),
        () => ap2.query(
          `select public.trc_campaign_review_submission($1::jsonb) as r`,
          [JSON.stringify({ submission_id: approvalSub.rows[0].id, decision: "approve" })]
        ),
      ]);
      await ap1.end();
      await ap2.end();
      const approvalFinal = await c.query(
        `select s.status, s.reward_granted, r.rewarded, r.ledger_transaction_id,
                camp.recipients_funded, camp.budget_reserved
         from public.trc_campaign_submissions s
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id=s.campaign_id and r.user_id=s.user_id
         join public.trc_promotional_campaigns camp on camp.id=s.campaign_id
         where s.id=$1`,
        [approvalSub.rows[0].id]
      );
      const approvalLedger = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions where reference=$1`,
        [`campaign-reward:${approvalCamp}:${approvalUser}`]
      );
      const approvalEvents = await c.query(
        `select count(*)::int as c from public.trc_campaign_review_events
         where submission_id=$1 and event_type='approve'`,
        [approvalSub.rows[0].id]
      );
      const af = approvalFinal.rows[0];
      ok(
        "concurrent_double_approval",
        approvalRace.some(x => x.status === "fulfilled") &&
          af.status === "approved" && af.reward_granted === true &&
          af.rewarded === true && Boolean(af.ledger_transaction_id) &&
          Number(af.recipients_funded) === 1 && Number(af.budget_reserved) === 9 &&
          approvalLedger.rows[0].c === 1 && approvalEvents.rows[0].c === 1,
        JSON.stringify({ final: af, ledger: approvalLedger.rows[0].c, approvalEvents: approvalEvents.rows[0].c,
          outcomes: approvalRace.map(x => x.status) })
      );

      // Evidence resubmission racing with review must end in one coherent
      // approved/rewarded state or fail closed after review has rewarded it.
      const evidenceCamp = crypto.randomUUID();
      const evidenceUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [evidenceUser, `evidence-${evidenceUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            starts_at, ends_at, verification_method)
         values ($1, 'evidence-race-${runTag}', 'Evidence race', 11, 110, 5, 'active',
                 now()-interval '1 hour', now()+interval '1 day', 'manual_evidence')`,
        [evidenceCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id,user_id) values ($1,$2)`,
        [evidenceCamp, evidenceUser]
      );
      const evidenceSub = await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id,user_id,status,evidence_text) values ($1,$2,'pending','old proof') returning id`,
        [evidenceCamp, evidenceUser]
      );
      const ev1 = client();
      const ev2 = client();
      await ev1.connect();
      await ev2.connect();
      await asRole(ev1, "authenticated", evidenceUser, { session: true });
      await asRole(ev2, "authenticated", staffId, { session: true });
      const evidenceRace = await raceAtBarrier([
        () => ev1.query(
          `select public.trc_campaign_submit_evidence($1::jsonb) as r`,
          [JSON.stringify({ campaign_id: evidenceCamp, evidence_text: "updated proof" })]
        ),
        () => ev2.query(
          `select public.trc_campaign_review_submission($1::jsonb) as r`,
          [JSON.stringify({ submission_id: evidenceSub.rows[0].id, decision: "approve" })]
        ),
      ]);
      await ev1.end();
      await ev2.end();
      const evidenceFinal = await c.query(
        `select s.status, s.reward_granted, r.rewarded, camp.recipients_funded
         from public.trc_campaign_submissions s
         join public.trc_promotional_campaign_receipts r
           on r.campaign_id=s.campaign_id and r.user_id=s.user_id
         join public.trc_promotional_campaigns camp on camp.id=s.campaign_id
         where s.id=$1`,
        [evidenceSub.rows[0].id]
      );
      const evidenceLedger = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions where reference=$1`,
        [`campaign-reward:${evidenceCamp}:${evidenceUser}`]
      );
      const ef = evidenceFinal.rows[0];
      ok(
        "concurrent_evidence_review",
        ef.status === "approved" && ef.reward_granted === true &&
          ef.rewarded === true && Number(ef.recipients_funded) === 1 &&
          evidenceLedger.rows[0].c === 1 &&
          evidenceRace.some(x => x.status === "fulfilled"),
        JSON.stringify({ final: ef, ledger: evidenceLedger.rows[0].c, outcomes:
          evidenceRace.map(x => x.status === "fulfilled" ? "ok" : String(x.reason?.message || x.reason).slice(0,100)) })
      );

      // Schedule end update races with reward. Either expiry wins and no reward
      // posts, or reward wins while in-window and all ledger/receipt/counters agree.
      const scheduleRaceCamp = crypto.randomUUID();
      const scheduleRaceUser = crypto.randomUUID();
      await c.query(
        `insert into public.profiles (id, role, handle) values ($1,'member',$2)`,
        [scheduleRaceUser, `schedule-${scheduleRaceUser.slice(0, 8)}`]
      );
      await c.query(
        `insert into public.trc_promotional_campaigns
           (id, code, title, reward_amount, budget_total, max_recipients, status,
            starts_at, ends_at, verification_method)
         values ($1, 'schedule-race-${runTag}', 'Schedule race', 6, 60, 5, 'active',
                 now()-interval '1 hour', now()+interval '1 day', 'manual_evidence')`,
        [scheduleRaceCamp]
      );
      await c.query(
        `insert into public.trc_promotional_campaign_receipts (campaign_id,user_id) values ($1,$2)`,
        [scheduleRaceCamp, scheduleRaceUser]
      );
      await c.query(
        `insert into public.trc_campaign_submissions
           (campaign_id,user_id,status,evidence_text) values ($1,$2,'approved','proof')`,
        [scheduleRaceCamp, scheduleRaceUser]
      );
      const sc1 = client();
      const sc2 = client();
      await sc1.connect();
      await sc2.connect();
      await asRole(sc2, "authenticated", ownerId, { session: true });
      const scheduleRace = await raceAtBarrier([
        () => sc1.query(
          `update public.trc_promotional_campaigns
           set ends_at=now()-interval '1 minute' where id=$1`,
          [scheduleRaceCamp]
        ),
        () => sc2.query(
          `select public.trc_campaign_grant_reward($1,$2) as r`,
          [scheduleRaceCamp, scheduleRaceUser]
        ),
      ]);
      await sc1.end();
      await sc2.end();
      const scheduleFinal = await c.query(
        `select camp.ends_at, camp.recipients_funded, r.rewarded, r.ledger_transaction_id
         from public.trc_promotional_campaigns camp
         join public.trc_promotional_campaign_receipts r on r.campaign_id=camp.id
         where camp.id=$1`,
        [scheduleRaceCamp]
      );
      const scheduleLedger = await c.query(
        `select count(*)::int as c from public.trc_coin_transactions where reference=$1`,
        [`campaign-reward:${scheduleRaceCamp}:${scheduleRaceUser}`]
      );
      const sf = scheduleFinal.rows[0];
      const scheduleSafe =
        (scheduleLedger.rows[0].c === 0 && sf.rewarded === false &&
          Number(sf.recipients_funded) === 0 && new Date(sf.ends_at).getTime() < Date.now()) ||
        (scheduleLedger.rows[0].c === 1 && sf.rewarded === true &&
          Boolean(sf.ledger_transaction_id) && Number(sf.recipients_funded) === 1);
      ok(
        "concurrent_schedule_update_reward",
        scheduleSafe,
        JSON.stringify({ final: sf, ledger: scheduleLedger.rows[0].c,
          outcomes: scheduleRace.map(x => x.status === "fulfilled" ? "ok" : String(x.reason?.message || x.reason).slice(0,100)) })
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
         ) values ($1,'closed-term-${runTag}','Closed',5,50,5,'closed','manual_evidence')`,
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
      await c.query(
        fs.readFileSync(
          path.join(
            ROOT,
            "supabase/migrations/20261229_trc_campaign_reward_ledger_pointer_guard.sql"
          ),
          "utf8"
        )
      );
      ok("migration_20261229_idempotent", true, "reapplied");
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
      env: "local",
      skipped,
      results,
      failed: results.filter((r) => !r.pass).map((r) => r.name),
    },
    null,
    2
  )
);
