/**
 * Live concurrency checks for vote / gift / daily claim on jjpuqygbteoqeutgvuab.
 * Keeps payment_mode paused. Does not alter opening inventory mint policy beyond
 * temporary balanced probe postings that fund test wallets from treasury/contra.
 */
import pg from "pg";
import crypto from "node:crypto";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("Set TRC_DATABASE_URL for jjpuqygbteoqeutgvuab");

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
  console.log("Live concurrency harness —", EXPECTED_REF);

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
  ok("schema_ready", !!(objs.rows[0].vote_rpc && objs.rows[0].gift_rpc && objs.rows[0].claim_rpc && objs.rows[0].follows));

  const users = await c.query(`
    select id from public.profiles
    where role is distinct from 'mumcy_imisi'
    order by created_at asc nulls last
    limit 3
  `);
  ok("seed_users", users.rows.length >= 2, `n=${users.rows.length}`);
  const voterA = users.rows[0].id;
  const voterB = users.rows[1].id;
  const beneficiary = users.rows[Math.min(2, users.rows.length - 1)].id;

  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [voterA]);
  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [voterB]);
  await c.query(`select public.trc_coin_ensure_member_classifications($1)`, [beneficiary]);

  // -------- VOTE: seed ephemeral event + two approved entries --------
  const cat = await c.query(
    `select id from public.box_categories where is_active = true order by sort_order nulls last, created_at nulls last limit 1`
  );
  let categoryId = cat.rows[0]?.id;
  if (!categoryId) {
    const created = await c.query(`
      insert into public.box_categories (slug, name, subtitle, description, is_active, sort_order)
      values ('concurrency-probe', 'Concurrency Probe', 'probe', 'probe', true, 9999)
      on conflict do nothing
      returning id
    `);
    categoryId =
      created.rows[0]?.id ||
      (
        await c.query(`select id from public.box_categories where slug = 'concurrency-probe'`)
      ).rows[0]?.id;
  }

  const eventIns = await c.query(
    `
    insert into public.box_events (
      category_id, created_by, title, description, starts_at, status,
      host_page_type, host_page_id, winner_rule
    ) values (
      $1, $2, 'Concurrency Vote Probe', 'ephemeral', now(), 'voting',
      'main', $2, 'votes'
    ) returning id
  `,
    [categoryId, voterA]
  );
  const eventId = eventIns.rows[0].id;

  const app1 = await c.query(
    `
    insert into public.box_applications (
      event_id, user_id, full_name, tiktok_handle, status, intro_mode,
      intro_text, beneficiary_profile_id, is_published
    ) values ($1, $2, 'Probe A', '@probe_a', 'approved', 'photo_text', 'A', $2, true)
    returning id
  `,
    [eventId, voterA]
  );
  const app2 = await c.query(
    `
    insert into public.box_applications (
      event_id, user_id, full_name, tiktok_handle, status, intro_mode,
      intro_text, beneficiary_profile_id, is_published
    ) values ($1, $2, 'Probe B', '@probe_b', 'approved', 'photo_text', 'B', $2, true)
    returning id
  `,
    [eventId, voterB]
  );
  const appA = app1.rows[0].id;
  const appB = app2.rows[0].id;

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
            const r = await cx.query(`select public.trc_box_cast_vote($1,$2) as r`, [
              eventId,
              appA,
            ]);
            return r.rows[0].r;
          });
        } catch (e) {
          voteE1 = e;
        }
      })(),
      (async () => {
        try {
          voteR2 = await withAuth(c2, voterA, async (cx) => {
            const r = await cx.query(`select public.trc_box_cast_vote($1,$2) as r`, [
              eventId,
              appB,
            ]);
            return r.rows[0].r;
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

  const voteSuccesses = [voteR1, voteR2].filter(Boolean).length;
  const voteFailures = [voteE1, voteE2].filter(Boolean).length;
  const voteCount = await c.query(
    `select count(*)::int n from public.box_votes where event_id=$1 and voter_id=$2`,
    [eventId, voterA]
  );
  ok(
    "vote_concurrent_one_wins",
    voteSuccesses === 1 && voteFailures === 1 && voteCount.rows[0].n === 1,
    `ok=${voteSuccesses} fail=${voteFailures} rows=${voteCount.rows[0].n} e1=${voteE1?.message || ""} e2=${voteE2?.message || ""}`
  );

  let switchErr = null;
  try {
    await withAuth(c, voterA, async (cx) => {
      const chosen = (
        await cx.query(
          `select application_id from public.box_votes where event_id=$1 and voter_id=$2`,
          [eventId, voterA]
        )
      ).rows[0].application_id;
      const other = chosen === appA ? appB : appA;
      await cx.query(`select public.trc_box_cast_vote($1,$2)`, [eventId, other]);
    });
  } catch (e) {
    switchErr = e;
  }
  ok(
    "vote_switch_rejected",
    !!switchErr && /already voted/i.test(switchErr.message),
    switchErr?.message || "no error"
  );

  // -------- CLAIM concurrency --------
  const day = (await c.query(`select public.trc_lagos_today() d`)).rows[0].d;
  await c.query(
    `delete from public.trc_daily_promotional_claims where user_id=$1 and claim_day=$2`,
    [voterA, day]
  );
  await c.query(`delete from public.trc_coin_transactions where idempotency_key=$1`, [
    `daily-promo:${voterA}:${day}`,
  ]);

  try {
    await postAsFinance(c, {
      reference: `probe-promo-fund-${crypto.randomUUID()}`,
      idempotency_key: `probe-promo-fund-${crypto.randomUUID()}`,
      reason: "promotional_allocation_fund_probe",
      actor_user_id: voterA,
      postings: [
        {
          account_code: "platform:trc_coin:opening_contra",
          amount: -10,
          reason: "promo_alloc_fund",
        },
        {
          account_code: "platform:trc_coin:promotional_allocation",
          amount: 10,
          reason: "promo_alloc_fund",
        },
      ],
    });
    ok("promo_allocation_funded", true);
  } catch (e) {
    ok("promo_allocation_funded", false, e.message);
  }

  const claimClients = [client(), client()];
  await Promise.all(claimClients.map((x) => x.connect()));
  const claimOut = await Promise.all(
    claimClients.map(async (cx) => {
      try {
        const r = await withAuth(cx, voterA, async (db) => {
          const q = await db.query(`select public.trc_claim_daily_promotional() as r`);
          return q.rows[0].r;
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
    claimOut.filter((x) => x.ok).length === 1 &&
      claimOut.filter((x) => !x.ok).length === 1 &&
      claimRows.rows[0].n === 1,
    JSON.stringify({ claimOut, rows: claimRows.rows[0].n })
  );

  // -------- GIFT concurrent same idempotency key --------
  try {
    await postAsFinance(c, {
      reference: `probe-ordinary-${crypto.randomUUID()}`,
      idempotency_key: `probe-ordinary-${crypto.randomUUID()}`,
      reason: "concurrency_probe_fund",
      actor_user_id: voterA,
      postings: [
        { account_code: "platform:trc_coin:treasury", amount: -20, reason: "probe_fund" },
        { account_code: `user:${voterA}:trc_coin`, amount: 20, reason: "probe_fund" },
      ],
    });
    ok("ordinary_funded_for_gift_probe", true);
  } catch (e) {
    ok("ordinary_funded_for_gift_probe", false, e.message);
  }

  const giftKey = `gift-concurrency-${crypto.randomUUID()}`;
  const giftBeneficiary = beneficiary === voterA ? voterB : beneficiary;
  const giftPayload = {
    amount: 10,
    beneficiary_profile_id: giftBeneficiary,
    idempotency_key: giftKey,
    programme_code: "standard_member_gift",
  };

  const giftClients = [client(), client()];
  await Promise.all(giftClients.map((x) => x.connect()));
  const giftOut = await Promise.all(
    giftClients.map(async (cx) => {
      try {
        const r = await withAuth(cx, voterA, async (db) => {
          const q = await db.query(`select public.trc_send_gift($1::jsonb) as r`, [
            JSON.stringify(giftPayload),
          ]);
          return q.rows[0].r;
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
  const giftOkCount = giftOut.filter((x) => x.ok).length;
  ok(
    "gift_concurrent_idempotent",
    giftRows.rows[0].n === 1 && Number(giftRows.rows[0].gross) === 10 && giftOkCount >= 1,
    JSON.stringify({ giftOut, rows: giftRows.rows[0] })
  );

  // Split check on successful gift
  if (giftRows.rows[0].n === 1) {
    const g = await c.query(
      `select platform_fee_amount::float8, beneficiary_amount::float8, host_amount::float8, gross_amount::float8
       from public.trc_gifts where idempotency_key=$1`,
      [giftKey]
    );
    const row = g.rows[0];
    ok(
      "gift_split_30_70",
      row.platform_fee_amount === 3 &&
        row.beneficiary_amount === 7 &&
        row.host_amount === 0 &&
        row.gross_amount === 10,
      JSON.stringify(row)
    );
  }

  // Platform unfollow blocked
  const platformId = (await c.query(`select public.trc_official_platform_profile_id() id`))
    .rows[0].id;
  await c.query(`select public.trc_ensure_official_platform_follow($1)`, [voterA]);
  let unfollowErr = null;
  try {
    await withAuth(c, voterA, async (db) => {
      await db.query(`select public.trc_unfollow_page('platform', $1)`, [platformId]);
    });
  } catch (e) {
    unfollowErr = e;
  }
  ok(
    "platform_unfollow_blocked",
    !!unfollowErr && /cannot be removed/i.test(unfollowErr.message),
    unfollowErr?.message || "no error"
  );

  // Cleanup ephemeral vote event (keep ledger gifts/claims as audit evidence)
  await c.query(`delete from public.box_votes where event_id=$1`, [eventId]);
  await c.query(`delete from public.box_applications where event_id=$1`, [eventId]);
  await c.query(`delete from public.box_events where id=$1`, [eventId]);

  const payEnd = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  ok(
    "payment_still_paused",
    payEnd.rows[0]?.payment_mode === "paused" &&
      payEnd.rows[0]?.paystack_enabled === false &&
      payEnd.rows[0]?.korapay_enabled === false,
    JSON.stringify(payEnd.rows[0])
  );

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
} finally {
  await c.end();
}
