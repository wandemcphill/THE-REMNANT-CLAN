// Arena prize: reserve → post winner payout → withdrawable_prize + in-app notify.
// Disposable replay DB only — never production / remote.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay \
//   node scripts/db/arena-settle-prize.test.mjs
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

try {
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_arena", "mumcy_imisi");
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'"
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'Arena settle opening', $1)", [
        `open-arena-${randomUUID()}`,
      ])
    );
  }

  const winnerId = await makeUser("arena_winner");
  const prizeTrc = 25;
  const matchId = randomUUID();
  const eventId = `arena-event-${matchId.slice(0, 8)}`;

  await admin.query(
    `insert into public.trc_arena_matches (
       id, game_type, mode, status, broadcast_delay_ms, current_seq, round,
       winner_user_id, started_at, completed_at, created_by
     ) values (
       $1::uuid, 'quiz_arena', 'standard', 'completed', 0, 3, 2,
       $2::uuid, now() - interval '10 minutes', now() - interval '1 minute', $3::uuid
     )`,
    [matchId, winnerId, ownerId]
  );

  const settlementId = randomUUID();
  await admin.query(
    `insert into public.trc_ad_revenue_settlements (
       id, external_reference, currency, projected_ngn, earned_ngn, received_ngn,
       reconciled_ngn, status, reconciled_by, reconciled_at
     ) values (
       $1::uuid, $2, 'NGN', 1000, 1000, 1000, 1000, 'reconciled', $3::uuid, now()
     )`,
    [settlementId, `ad-recon-${randomUUID()}`, ownerId]
  );

  // Ensure treasury can fund the reserve debit.
  await admin.query(
    `update public.trc_coin_balance_projections p
        set balance = greatest(balance, $1::numeric)
       from public.trc_coin_accounts a
      where a.id = p.account_id
        and a.code = 'platform:trc_coin:treasury'`,
    [prizeTrc * 10]
  );

  const prizeBefore = await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`);

  const reserved = (
    await asService((c) =>
      c.query("select public.trc_arena_reserve_prize($1::jsonb) as r", [
        JSON.stringify({
          arena_match_id: matchId,
          settlement_id: settlementId,
          event_id: eventId,
          required_prize_trc: prizeTrc,
          amount_trc: prizeTrc,
          source_account_code: "platform:trc_coin:treasury",
        }),
      ])
    )
  ).rows[0].r;

  pass(
    "arena: reserve posts prize_funded",
    reserved?.ok === true && reserved?.funding_status === "prize_funded",
    `status=${reserved?.funding_status}, replayed=${reserved?.replayed}`
  );

  const posted = (
    await asService((c) =>
      c.query("select public.trc_arena_post_winner_payouts($1::jsonb) as r", [
        JSON.stringify({
          arena_match_id: matchId,
          event_id: eventId,
          payouts: [{ user_id: winnerId, amount_trc: prizeTrc }],
        }),
      ])
    )
  ).rows[0].r;

  const prizeAfter = await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`);
  pass(
    "arena: post credits withdrawable_prize with payout txn",
    posted?.ok === true &&
      posted?.funding_status === "payout_posted" &&
      Boolean(posted?.payout_ledger_txn_id) &&
      Math.abs(prizeAfter - prizeBefore - prizeTrc) < 0.0001,
    `status=${posted?.funding_status}, Δ=${prizeAfter - prizeBefore}, txn=${posted?.payout_ledger_txn_id ? "yes" : "no"}`
  );

  const replay = (
    await asService((c) =>
      c.query("select public.trc_arena_post_winner_payouts($1::jsonb) as r", [
        JSON.stringify({
          arena_match_id: matchId,
          event_id: eventId,
          payouts: [{ user_id: winnerId, amount_trc: prizeTrc }],
        }),
      ])
    )
  ).rows[0].r;
  const prizeReplay = await getBalance(`user:${winnerId}:trc_coin:withdrawable_prize`);
  pass(
    "arena: post replay is idempotent",
    replay?.ok === true &&
      replay?.replayed === true &&
      Math.abs(prizeReplay - prizeAfter) < 0.0001,
    `replayed=${replay?.replayed}, prize=${prizeReplay}`
  );

  const noteCount = Number(
    (
      await admin.query(
        `select count(*)::int as n
           from public.trc_notifications
          where recipient_user_id = $1
            and kind = 'arena_result'
            and context_id = $2
            and idempotency_key like 'arena-inapp:arena_winner:%'`,
        [winnerId, matchId]
      )
    ).rows[0].n
  );
  pass(
    "arena: winner got in-app arena_result notify",
    noteCount >= 1,
    `notes=${noteCount}`
  );

  const reserveStatus = (
    await admin.query(
      `select funding_status from public.trc_prize_funding_reserves
        where arena_match_id = $1 and funding_status <> 'cancelled_refunded'`,
      [matchId]
    )
  ).rows[0]?.funding_status;
  pass(
    "arena: reserve row is payout_posted",
    reserveStatus === "payout_posted",
    `funding_status=${reserveStatus}`
  );

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.error(`FAIL ${failed.length}/${results.length}`);
    process.exit(1);
  }
  console.log(`OK ${results.length}/${results.length}`);
} catch (err) {
  console.error(err);
  process.exit(1);
} finally {
  await admin.end();
}
