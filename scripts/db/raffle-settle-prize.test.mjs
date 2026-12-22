// R1 (+ C2): settle → withdrawable_prize credit + convert prize → ordinary.
// Also asserts N1 in-app notify on settle (no channel prefs required).
// Disposable replay DB only — never production / remote.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay \
//   node scripts/db/raffle-settle-prize.test.mjs
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();

const results = [];
function pass(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
}

async function runAsAuth(userId, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await c.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

async function asService(fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('request.jwt.claim.role', 'service_role', true)");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

async function makeUser(label, role = "member") {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${label}-${id}@test.invalid`,
  ]);
  await admin.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
    [id, `${label}_${id.slice(0, 8)}`, label, role]
  );
  await admin.query(
    "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
    [id]
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
}

async function getBalance(code) {
  const r = await admin.query(
    `select coalesce(p.balance, 0)::numeric as b
     from public.trc_coin_accounts a
     join public.trc_coin_balance_projections p on p.account_id = a.id
     where a.code = $1`,
    [code]
  );
  return Number(r.rows[0]?.b ?? 0);
}

async function fundOrdinary(userId, coins) {
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [userId]);
  await admin.query(
    `update public.trc_coin_balance_projections p set balance = $2
       from public.trc_coin_accounts a
      where a.id = p.account_id and a.code = 'user:' || $1::text || ':trc_coin'`,
    [userId, coins]
  );
}

try {
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_owner", "mumcy_imisi");
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'"
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'R1 opening', $1)", [
        `open-r1-${randomUUID()}`,
      ])
    );
  }

  await asService((c) =>
    c.query(
      "select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14)"
    )
  );

  const sellable = (
    await admin.query(
      `select d.id, d.ticket_price, d.winner_count
         from public.trc_raffle_draws d
        where d.status in ('scheduled','open')
          and d.seed_commit is not null
          and exists (select 1 from private.trc_raffle_draw_secrets s where s.draw_id = d.id)
          and not exists (select 1 from public.trc_raffle_tickets t where t.draw_id = d.id)
        order by d.sales_close_at
        limit 1`
    )
  ).rows[0];
  if (!sellable) throw new Error("no sellable raffle draw with seed");

  const drawId = sellable.id;
  const price = Number(sellable.ticket_price);

  // Single winner keeps fixture small; two distinct buyers satisfy distinct-account gate.
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_raffle_set_winner_count($1::uuid, 1)", [drawId])
  );

  const buyerA = await makeUser("settle_a");
  const buyerB = await makeUser("settle_b");
  await fundOrdinary(buyerA, price * 5);
  await fundOrdinary(buyerB, price * 5);

  await runAsAuth(buyerA, (c) =>
    c.query(
      "select public.trc_raffle_buy_tickets($1::uuid, 2, true, true, $2::text, 0) as r",
      [drawId, `r1-buy-a-${randomUUID()}`]
    )
  );
  await runAsAuth(buyerB, (c) =>
    c.query(
      "select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2::text, 0) as r",
      [drawId, `r1-buy-b-${randomUUID()}`]
    )
  );

  const ticketCount = Number(
    (
      await admin.query(
        "select count(*)::int as n from public.trc_raffle_tickets where draw_id = $1",
        [drawId]
      )
    ).rows[0].n
  );
  pass("settle: buyers hold tickets before freeze", ticketCount === 3, `tickets=${ticketCount}`);

  // Schedule: sales closed, draw_at reached (draw_at = sales_close + 1h rule preserved).
  await admin.query(
    `update public.trc_raffle_draws
        set sales_close_at = now() - interval '2 hours',
            draw_at = now() - interval '1 hour'
      where id = $1`,
    [drawId]
  );

  const freeze = (
    await asService((c) =>
      c.query("select public.trc_raffle_freeze_draw($1::uuid) as r", [drawId])
    )
  ).rows[0].r;
  pass(
    "settle: freeze closes draw with snapshot",
    freeze?.ok === true && freeze?.status === "closed" && Boolean(freeze?.snapshot_hash),
    `status=${freeze?.status}, hash=${freeze?.snapshot_hash ? "yes" : "no"}, tickets=${freeze?.ticket_count}`
  );

  const prizeBefore = {
    a: await getBalance(`user:${buyerA}:trc_coin:withdrawable_prize`),
    b: await getBalance(`user:${buyerB}:trc_coin:withdrawable_prize`),
  };

  const settle = (
    await asService((c) =>
      c.query("select public.trc_raffle_settle_draw($1::uuid) as r", [drawId])
    )
  ).rows[0].r;
  pass(
    "settle: settle marks draw settled with winners",
    settle?.ok === true && settle?.status === "settled" && Array.isArray(settle?.winners) && settle.winners.length === 1,
    `status=${settle?.status}, winners=${settle?.winners?.length}, replayed=${settle?.replayed}`
  );

  const result = (
    await admin.query(
      `select winner_user_id::text as uid, payout_amount::numeric as amount, payout_txn_id
         from public.trc_raffle_results
        where draw_id = $1
        order by rank
        limit 1`,
      [drawId]
    )
  ).rows[0];
  const winnerId = result?.uid;
  const payout = Number(result?.amount ?? 0);
  const prizeAfterWinner = winnerId
    ? await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`)
    : 0;
  const prizeDelta =
    winnerId === buyerA
      ? prizeAfterWinner - prizeBefore.a
      : winnerId === buyerB
        ? prizeAfterWinner - prizeBefore.b
        : -1;

  pass(
    "settle: winner credited withdrawable_prize with payout_txn_id",
    Boolean(result?.payout_txn_id) &&
      payout > 0 &&
      Math.abs(prizeDelta - payout) < 0.0001 &&
      (winnerId === buyerA || winnerId === buyerB),
    `winner=${winnerId?.slice(0, 8)}, payout=${payout}, delta=${prizeDelta}, txn=${result?.payout_txn_id ? "yes" : "no"}`
  );

  const settleReplay = (
    await asService((c) =>
      c.query("select public.trc_raffle_settle_draw($1::uuid) as r", [drawId])
    )
  ).rows[0].r;
  const prizeAfterReplay = await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`);
  pass(
    "settle: settle replay is idempotent (no double credit)",
    settleReplay?.ok === true &&
      settleReplay?.replayed === true &&
      settleReplay?.status === "settled" &&
      Math.abs(prizeAfterReplay - prizeAfterWinner) < 0.0001,
    `replayed=${settleReplay?.replayed}, prize=${prizeAfterReplay}`
  );

  const noteCount = Number(
    (
      await admin.query(
        `select count(*)::int as n
           from public.trc_notifications
          where recipient_user_id = $1
            and kind = 'raffle_result'
            and context_id = $2
            and idempotency_key like 'raffle-inapp:%'`,
        [winnerId, drawId]
      )
    ).rows[0].n
  );
  pass(
    "settle: winner got in-app raffle_result notify without channel prefs",
    noteCount >= 1,
    `notes=${noteCount}`
  );

  // C2: convert prize → ordinary
  const ordinaryBefore = await getBalance(`user:${winnerId}:trc_coin`);
  const convert = (
    await runAsAuth(winnerId, (c) =>
      c.query("select public.trc_coin_convert_prize_to_ordinary($1::numeric, $2::text) as r", [
        payout,
        `r1-convert-${randomUUID()}`,
      ])
    )
  ).rows[0].r;
  const ordinaryAfter = await getBalance(`user:${winnerId}:trc_coin`);
  const prizeAfterConvert = await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`);
  pass(
    "convert: prize → ordinary credits ordinary 1:1 and clears prize",
    Number(convert?.converted) === payout &&
      Math.abs(ordinaryAfter - ordinaryBefore - payout) < 0.0001 &&
      Math.abs(prizeAfterConvert) < 0.0001,
    `ordinaryΔ=${ordinaryAfter - ordinaryBefore}, prize=${prizeAfterConvert}, converted=${convert?.converted}`
  );

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.error(`FAIL ${failed.length}/${results.length}`);
    process.exit(1);
  }
  console.log(`OK ${results.length}/${results.length}`);
} finally {
  await admin.end();
}
