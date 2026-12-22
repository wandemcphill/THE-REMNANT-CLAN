// Raffle freeze versus purchase, against a DISPOSABLE replay database only.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay node scripts/db/raffle-freeze-race.test.mjs
//
// Deterministic race: one connection holds a draw's row lock inside an open transaction, and a
// second connection's call must block behind it. We confirm the block in pg_stat_activity, then
// release the lock. Two orderings are covered:
//   1. a purchase holds the lock, the freeze waits: the freeze snapshot must include that ticket;
//   2. a freeze holds the lock, a purchase waits: the purchase must be refused, leaving no ticket.
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("refusing non-loopback database");

const admin = new pg.Client({ connectionString: url });
await admin.connect();
await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
await admin.query("select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14)");

const sellable = (await admin.query(
  `select d.id from public.trc_raffle_draws d
    where d.status in ('scheduled','open') and d.seed_commit is not null
      and not exists (select 1 from public.trc_raffle_tickets t where t.draw_id = d.id)
      and exists (select 1 from private.trc_raffle_draw_secrets s where s.draw_id = d.id)
    order by d.sales_close_at limit 2`
)).rows;
if (sellable.length < 2) throw new Error("need two sellable draws with seeds");
const [drawA, drawB] = sellable.map((r) => r.id);

// Official platform identity must exist before any profile is created.
{
  const existing = await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (existing.rowCount === 0) {
    const pid = randomUUID();
    await admin.query("insert into auth.users (id, email) values ($1, $2)", [pid, `platform-${pid}@test.invalid`]);
    await admin.query("insert into public.profiles (id, username, display_name, role) values ($1, 'mumcyimisi', 'Mumcy Imisi', 'mumcy_imisi')", [pid]);
  }
}

async function makeUser(label, coins) {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${label}-${id}@test.invalid`]);
  await admin.query("insert into public.profiles (id, username, display_name) values ($1, $2, $3)", [id, `${label}${id.slice(0, 8)}`, label]);
  await admin.query(
    "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
    [id]
  );
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [id]);
  await admin.query(
    `update public.trc_coin_balance_projections p set balance = $2 from public.trc_coin_accounts a
      where a.id = p.account_id and a.code = 'user:' || $1::text || ':trc_coin'`, [id, coins]
  );
  return id;
}

const lines = [];
const pass = (name, ok, detail) => lines.push(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);

// Wait (up to 15s) until some backend is blocked on a lock inside the given function name.
async function waitForLockWait(fnName) {
  for (let i = 0; i < 150; i++) {
    const r = await admin.query(
      `select count(*)::int as n from pg_stat_activity
        where wait_event_type = 'Lock' and query ilike $1 and pid <> pg_backend_pid()`,
      [`%${fnName}%`]
    );
    if (r.rows[0].n > 0) return true;
    await new Promise((res) => setTimeout(res, 100));
  }
  return false;
}

async function openTx(uid, claimRole) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("begin");
  if (claimRole) {
    await c.query("select set_config('request.jwt.claim.role', 'service_role', true)");
  } else {
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
  }
  return c;
}

async function ticketCounts(drawId, uid) {
  const tickets = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_tickets where draw_id = $1 and ($2::uuid is null or user_id = $2)",
    [drawId, uid ?? null]
  )).rows[0].n);
  const snaps = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_ticket_snapshots where draw_id = $1", [drawId]
  )).rows[0].n);
  return { tickets, snaps };
}

// Fixture timing. The schedule rule requires draw_at = sales_close_at + 1 hour. Draw A is open
// (sales close in 2 minutes); draw B is already past its draw time.
await admin.query(
  `update public.trc_raffle_draws set sales_close_at = now() + interval '2 minutes',
                                     draw_at = now() + interval '1 hour 2 minutes' where id = $1`, [drawA]
);
await admin.query(
  `update public.trc_raffle_draws set sales_close_at = now() - interval '2 hours',
                                     draw_at = now() - interval '1 hour' where id = $1`, [drawB]
);

// Ordering 1: purchase holds draw A's lock; freeze must wait, then snapshot the purchase.
{
  const buyer = await makeUser("freezebuyer", 1000000);
  const price = Number((await admin.query("select ticket_price from public.trc_raffle_draws where id=$1", [drawA])).rows[0].ticket_price);
  const buy = await openTx(buyer, false);
  const buyRes = await buy.query(
    "select public.trc_raffle_buy_tickets($1::uuid, 2, true, true, $2::text, 0) as r",
    [drawA, `race1-${randomUUID()}`]
  );
  // Simulated passage of time, applied inside the purchase transaction that holds draw A's lock, so no
  // other session sees it before commit. Sales close and the draw time pass; the freeze is then allowed.
  await buy.query("reset role");
  await buy.query("update public.trc_raffle_draws set sales_close_at = now() - interval '2 hours', draw_at = now() - interval '1 hour' where id = $1", [drawA]);
  await buy.query("set local role authenticated");

  const freezer = await openTx(null, true);
  const frozen = freezer.query("select public.trc_raffle_freeze_draw($1::uuid) as r", [drawA]);
  const blocked = await waitForLockWait("trc_raffle_freeze_draw");
  await buy.query("commit");
  let freezeOk = true;
  let freezeErr = "";
  let freezeRes = null;
  try {
    freezeRes = (await frozen).rows[0].r;
    await freezer.query("commit");
  } catch (e) {
    freezeOk = false;
    freezeErr = e.message;
    await freezer.query("rollback").catch(() => {});
  }
  await buy.end();
  await freezer.end();
  const { tickets, snaps } = await ticketCounts(drawA, buyer);
  pass("freeze waits behind an open purchase", blocked, `lock wait observed=${blocked}`);
  pass("freeze snapshot includes the purchase made before it",
    freezeOk && snaps === tickets && tickets === 2 && freezeRes?.ticket_count === 2,
    `freezeOk=${freezeOk}${freezeErr ? " err=" + freezeErr : ""}, purchaseTickets=${tickets}, snapshots=${snaps}, snapshotCount=${freezeRes?.ticket_count}`);
  void buyRes; void price;
}

// Ordering 2: freeze holds draw B's lock; a purchase must wait and then be refused.
{
  const buyer = await makeUser("blockedbuyer", 1000000);
  const freezer = await openTx(null, true);
  const frozen = freezer.query("select public.trc_raffle_freeze_draw($1::uuid) as r", [drawB]);
  // The freeze runs inside the open transaction, so it holds the lock until commit.
  const buy = await openTx(buyer, false);
  const attempt = buy.query("select public.trc_raffle_buy_tickets($1::uuid, 1, true, true, $2::text, 0) as r", [drawB, `race2-${randomUUID()}`])
    .then(() => ({ ok: true }), (e) => ({ ok: false, err: e.message }));
  const blocked = await waitForLockWait("trc_raffle_buy_tickets");
  await freezer.query("commit");
  await frozen;
  const outcome = await attempt;
  await buy.query("rollback").catch(() => {});
  await buy.end();
  await freezer.end();
  const { tickets: buyerTickets } = await ticketCounts(drawB, buyer);
  const { tickets, snaps } = await ticketCounts(drawB, null);
  pass("purchase waits behind an open freeze", blocked, `lock wait observed=${blocked}`);
  pass("purchase after freeze is refused, no ticket for the buyer",
    !outcome.ok && /not open for sales|sales closed/.test(outcome.err || "") && buyerTickets === 0,
    `ok=${outcome.ok}, error="${outcome.err ?? ""}", buyerTickets=${buyerTickets}`);
  pass("snapshot count equals ticket count after freeze", snaps === tickets, `snapshots=${snaps}, tickets=${tickets}`);
}

console.log(lines.join("\n"));
const failed = lines.filter((l) => l.startsWith("FAIL")).length;
await admin.end();
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
