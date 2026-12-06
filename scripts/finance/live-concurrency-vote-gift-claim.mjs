/**
 * Concurrency checks for vote / gift / daily claim.
 *
 * SAFETY (fail-closed):
 * - Live financial mutation NEVER runs against production project ref
 * - Live mutation requires TRC_ALLOW_LIVE_HARNESS=1 + TRC_HARNESS_ENV=staging
 *   + TRC_STAGING_DATABASE_URL that does not contain the production ref
 * - Schema-only mode also refuses production unless TRC_ALLOW_PROD_SCHEMA_READ=1
 * - Requires explicit isolated profile IDs in trc_finance_test_accounts
 * - Never deletes claim rows or ledger transactions
 */
import pg from "pg";
import crypto from "node:crypto";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const stagingUrl = process.env.TRC_STAGING_DATABASE_URL?.trim();
const prodUrl = process.env.TRC_DATABASE_URL?.trim();
const harnessEnv = (process.env.TRC_HARNESS_ENV || "").trim().toLowerCase();
const allowLive = process.env.TRC_ALLOW_LIVE_HARNESS === "1";
const allowProdSchemaRead = process.env.TRC_ALLOW_PROD_SCHEMA_READ === "1";
const voterA = process.env.TRC_HARNESS_USER_A?.trim();
const voterB = process.env.TRC_HARNESS_USER_B?.trim();
const beneficiary = process.env.TRC_HARNESS_BENEFICIARY?.trim() || voterB;

// Prefer staging for all harness work. Production is fail-closed by default.
const url = allowLive
  ? stagingUrl
  : stagingUrl || (allowProdSchemaRead ? prodUrl : null);
if (!url) {
  throw new Error(
    allowLive
      ? "Set TRC_STAGING_DATABASE_URL for live harness (production is forbidden)"
      : "Set TRC_STAGING_DATABASE_URL (or TRC_ALLOW_PROD_SCHEMA_READ=1 with TRC_DATABASE_URL for schema-only)"
  );
}
if (url.includes(PRODUCTION_REF)) {
  if (allowLive) {
    throw new Error("Refusing live financial harness against production project");
  }
  if (!allowProdSchemaRead) {
    throw new Error(
      "Refusing harness connection to production project without TRC_ALLOW_PROD_SCHEMA_READ=1"
    );
  }
}
if (allowLive) {
  if (harnessEnv !== "staging") {
    throw new Error("Live harness requires TRC_HARNESS_ENV=staging");
  }
  if (!stagingUrl) {
    throw new Error("Live harness requires TRC_STAGING_DATABASE_URL");
  }
}

const results = [];
function ok(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);
  if (!pass) process.exitCode = 1;
}

function client() {
  return new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
}

async function withAuth(c, uid, fn) {
  await c.query("begin");
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    await c.query(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    try {
      await c.query("rollback");
    } catch {}
    throw e;
  }
}

async function postAsFinance(c, payload) {
  await c.query("begin");
  try {
    await c.query(`select set_config('trc.finance_rpc', '1', true)`);
    const r = await c.query(`select public.trc_coin_post_transaction($1::jsonb) as r`, [
      JSON.stringify(payload),
    ]);
    await c.query("commit");
    return r.rows[0].r;
  } catch (e) {
    try {
      await c.query("rollback");
    } catch {}
    throw e;
  }
}

const c = client();
await c.connect();
try {
  console.log("Concurrency harness —", allowLive ? "staging" : "schema-check");
  console.log("mode:", allowLive ? "LIVE_MUTATION" : "SCHEMA_ONLY");
  if (allowLive && url.includes(PRODUCTION_REF)) {
    ok("production_blocked", false, "staging URL still points at production");
    process.exit(1);
  }

  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  ok(
    "payment_mode_paused",
    pay.rows[0]?.payment_mode === "paused" &&
      pay.rows[0]?.paystack_enabled === false &&
      pay.rows[0]?.korapay_enabled === false,
    JSON.stringify(pay.rows[0])
  );

  const objs = await c.query(`
    select
      to_regprocedure('public.trc_box_cast_vote(uuid,uuid)') vote_rpc,
      to_regprocedure('public.trc_send_gift(jsonb)') gift_rpc,
      to_regprocedure('public.trc_claim_daily_promotional()') claim_rpc,
      to_regclass('public.trc_page_follows') follows
  `);
  ok(
    "schema_ready",
    !!(objs.rows[0].vote_rpc && objs.rows[0].gift_rpc && objs.rows[0].claim_rpc && objs.rows[0].follows)
  );

  if (!allowLive) {
    ok(
      "live_mutation_blocked",
      true,
      "Set TRC_ALLOW_LIVE_HARNESS=1 and TRC_HARNESS_USER_A/B (isolated test profiles) to run money mutations"
    );
    console.log(`\nSummary: ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`);
    process.exit(process.exitCode || 0);
  }

  if (!voterA || !voterB) {
    ok("isolated_profiles_required", false, "TRC_HARNESS_USER_A and TRC_HARNESS_USER_B required");
    process.exit(1);
  }

  // Refuse seeded staff usernames commonly used by earliest-profile selection
  const named = await c.query(
    `select id, username from public.profiles where id = any($1::uuid[])`,
    [[voterA, voterB, beneficiary]]
  );
  const blocked = named.rows.filter((r) =>
    ["chiefmod_ade", "chiefmod_blessing", "mod_tunde", "gifter_bayo", "partner_apex", "affiliate_kash"].includes(
      r.username
    )
  );
  ok(
    "not_using_seed_staff_accounts",
    blocked.length === 0,
    blocked.length ? `blocked=${blocked.map((b) => b.username).join(",")}` : "ok"
  );
  if (blocked.length) process.exit(1);

  const marked = await c.query(
    `select user_id from public.trc_finance_test_accounts where user_id = any($1::uuid[])`,
    [[voterA, voterB, beneficiary]]
  );
  ok(
    "profiles_are_marked_test_accounts",
    marked.rows.length === 3 ||
      (marked.rows.length >= 2 &&
        marked.rows.some((r) => r.user_id === voterA) &&
        marked.rows.some((r) => r.user_id === voterB)),
    `marked=${marked.rows.length}`
  );
  if (process.exitCode) process.exit(1);

  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [voterA]);
  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [voterB]);
  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [beneficiary]);

  // -------- VOTE --------
  const cat = await c.query(
    `select id from public.box_categories where is_active = true order by sort_order nulls last limit 1`
  );
  const categoryId = cat.rows[0]?.id;
  const eventIns = await c.query(
    `insert into public.box_events (
      category_id, created_by, title, description, starts_at, status, host_page_type, host_page_id, winner_rule
    ) values ($1,$2,'Harness Vote Probe','ephemeral',now(),'voting','main',$2,'votes')
    returning id`,
    [categoryId, voterA]
  );
  const eventId = eventIns.rows[0].id;
  const appA = (
    await c.query(
      `insert into public.box_applications (
        event_id, user_id, full_name, tiktok_handle, status, intro_mode, intro_text, beneficiary_profile_id, is_published
      ) values ($1,$2,'Probe A','@probe_a','approved','photo_text','A',$2,true) returning id`,
      [eventId, voterA]
    )
  ).rows[0].id;
  const appB = (
    await c.query(
      `insert into public.box_applications (
        event_id, user_id, full_name, tiktok_handle, status, intro_mode, intro_text, beneficiary_profile_id, is_published
      ) values ($1,$2,'Probe B','@probe_b','approved','photo_text','B',$2,true) returning id`,
      [eventId, voterB]
    )
  ).rows[0].id;

  const c1 = client();
  const c2 = client();
  await c1.connect();
  await c2.connect();
  let voteR1 = null;
  let voteR2 = null;
  let voteE1 = null;
  let voteE2 = null;
  try {
    await Promise.all([
      (async () => {
        try {
          voteR1 = await withAuth(c1, voterA, async (cx) => {
            return (
              await cx.query(`select public.trc_box_cast_vote($1,$2) as r`, [eventId, appA])
            ).rows[0].r;
          });
        } catch (e) {
          voteE1 = e;
        }
      })(),
      (async () => {
        try {
          voteR2 = await withAuth(c2, voterA, async (cx) => {
            return (
              await cx.query(`select public.trc_box_cast_vote($1,$2) as r`, [eventId, appB])
            ).rows[0].r;
          });
        } catch (e) {
          voteE2 = e;
        }
      })(),
    ]);
  } finally {
    await c1.end();
    await c2.end();
  }

  const voteCount = await c.query(
    `select count(*)::int n from public.box_votes where event_id=$1 and voter_id=$2`,
    [eventId, voterA]
  );
  ok(
    "vote_concurrent_one_wins",
    [voteR1, voteR2].filter(Boolean).length === 1 &&
      [voteE1, voteE2].filter(Boolean).length === 1 &&
      voteCount.rows[0].n === 1,
    `rows=${voteCount.rows[0].n}`
  );

  // Cleanup vote fixtures only (never delete ledger)
  await c.query(`delete from public.box_votes where event_id=$1`, [eventId]);
  await c.query(`delete from public.box_applications where event_id=$1`, [eventId]);
  await c.query(`delete from public.box_events where id=$1`, [eventId]);

  // -------- CLAIM (no prior claim delete) --------
  const day = (await c.query(`select public.trc_lagos_today() d`)).rows[0].d;
  const existingClaim = await c.query(
    `select id from public.trc_daily_promotional_claims where user_id=$1 and claim_day=$2`,
    [voterA, day]
  );
  if (existingClaim.rows[0]) {
    ok(
      "claim_concurrent_skipped_existing",
      true,
      "profile already claimed today — will not delete history; skip mutation"
    );
  } else {
    await postAsFinance(c, {
      reference: `harness-promo-fund-${crypto.randomUUID()}`,
      idempotency_key: `harness-promo-fund-${crypto.randomUUID()}`,
      reason: "promotional_allocation_fund_probe",
      actor_user_id: voterA,
      postings: [
        { account_code: "platform:trc_coin:opening_contra", amount: -5, reason: "promo_alloc_fund" },
        {
          account_code: "platform:trc_coin:promotional_allocation",
          amount: 5,
          reason: "promo_alloc_fund",
        },
      ],
    });

    const claimClients = [client(), client()];
    await Promise.all(claimClients.map((x) => x.connect()));
    const claimOut = await Promise.all(
      claimClients.map(async (cx) => {
        try {
          const r = await withAuth(cx, voterA, async (db) => {
            return (await db.query(`select public.trc_claim_daily_promotional() as r`)).rows[0].r;
          });
          return { ok: true, r };
        } catch (e) {
          return { ok: false, err: e.message };
        } finally {
          await cx.end();
        }
      })
    );
    const claimRows = await c.query(
      `select count(*)::int n from public.trc_daily_promotional_claims where user_id=$1 and claim_day=$2`,
      [voterA, day]
    );
    ok(
      "claim_concurrent_one_wins",
      claimOut.filter((x) => x.ok).length === 1 && claimRows.rows[0].n === 1,
      JSON.stringify({ claimOut, rows: claimRows.rows[0].n })
    );
  }

  // -------- GIFT --------
  await postAsFinance(c, {
    reference: `harness-ordinary-${crypto.randomUUID()}`,
    idempotency_key: `harness-ordinary-${crypto.randomUUID()}`,
    reason: "concurrency_probe_fund",
    actor_user_id: voterA,
    postings: [
      { account_code: "platform:trc_coin:treasury", amount: -10, reason: "probe_fund" },
      { account_code: `user:${voterA}:trc_coin`, amount: 10, reason: "probe_fund" },
    ],
  });

  const giftKey = `gift-harness-${crypto.randomUUID()}`;
  const giftPayload = {
    amount: 10,
    // beneficiary derived server-side when box_application_id provided; for plain gift still required
    beneficiary_profile_id: beneficiary,
    idempotency_key: giftKey,
    programme_code: "standard_member_gift",
  };
  const giftClients = [client(), client()];
  await Promise.all(giftClients.map((x) => x.connect()));
  const giftOut = await Promise.all(
    giftClients.map(async (cx) => {
      try {
        const r = await withAuth(cx, voterA, async (db) => {
          return (
            await db.query(`select public.trc_send_gift($1::jsonb) as r`, [JSON.stringify(giftPayload)])
          ).rows[0].r;
        });
        return { ok: true, r };
      } catch (e) {
        return { ok: false, err: e.message };
      } finally {
        await cx.end();
      }
    })
  );
  const giftRows = await c.query(
    `select count(*)::int n, coalesce(sum(gross_amount),0)::float8 gross
     from public.trc_gifts where idempotency_key=$1`,
    [giftKey]
  );
  ok(
    "gift_concurrent_idempotent",
    giftRows.rows[0].n === 1 && Number(giftRows.rows[0].gross) === 10,
    JSON.stringify(giftRows.rows[0])
  );

  const payEnd = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  ok("payment_still_paused", payEnd.rows[0]?.payment_mode === "paused", JSON.stringify(payEnd.rows[0]));

  console.log(`\nSummary: ${results.filter((r) => r.pass).length} passed, ${results.filter((r) => !r.pass).length} failed`);
  console.log("NOTE: financial probe rows are retained; compensate only with owner-approved ledger postings.");
} finally {
  await c.end();
}
