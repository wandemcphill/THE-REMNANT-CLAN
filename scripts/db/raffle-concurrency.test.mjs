// Concurrent raffle purchase tests against a DISPOSABLE local replay database only.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:55434/trc_replay node raffle-concurrency.mjs
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("refusing non-loopback database");

const admin = new pg.Client({ connectionString: url });
await admin.connect();

// Service-role context for fixtures and the generator (finance worker gate accepts service_role JWT).
await admin.query("select set_config('request.jwt.claim.role', 'service_role', false)");
await admin.query("select public.trc_raffle_generate_weekly_instances((timezone('Africa/Lagos', now()))::date, 14)");

const draw = (await admin.query(
  `select d.* from public.trc_raffle_draws d
    where d.status in ('scheduled','open') and d.sales_close_at > now() + interval '1 day'
      and d.seed_commit is not null
    order by d.sales_close_at limit 1`
)).rows[0];
if (!draw) throw new Error("no sellable draw after generator run");
const price = Number(draw.ticket_price);

// Official platform identity (Mumcy Imisi) must exist before any profile is created.
{
  const existing = await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (existing.rowCount === 0) {
    const pid = randomUUID();
    await admin.query("insert into auth.users (id, email) values ($1, $2)", [pid, `platform-${pid}@test.invalid`]);
    await admin.query(
      `insert into public.profiles (id, username, display_name, role) values ($1, 'mumcyimisi', 'Mumcy Imisi', 'mumcy_imisi')`,
      [pid]
    );
  }
}

async function makeUser(label, coins) {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${label}-${id}@test.invalid`]);
  await admin.query(
    `insert into public.profiles (id, username, display_name) values ($1, $2, $3)`,
    [id, `${label}${id.slice(0, 8)}`, label]
  );
  await admin.query(
    "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
    [id]
  );
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [id]);
  // Fixture funding (local test only): set the ordinary balance projection directly.
  await admin.query(
    `update public.trc_coin_balance_projections p set balance = $2
       from public.trc_coin_accounts a
      where a.id = p.account_id and a.code = 'user:' || $1::text || ':trc_coin'`,
    [id, coins]
  );
  const check = await admin.query(
    `select p.balance from public.trc_coin_accounts a join public.trc_coin_balance_projections p on p.account_id=a.id
      where a.code = 'user:' || $1::text || ':trc_coin'`, [id]
  );
  if (Number(check.rows[0]?.balance) !== Number(coins)) throw new Error(`funding fixture failed for ${label}`);
  return id;
}

// One buy in its own connection and transaction, as the authenticated user.
async function buy(uid, tickets, key) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    const r = await c.query(
      "select public.trc_raffle_buy_tickets($1::uuid, $2::int, true, true, $3::text, 0) as res",
      [draw.id, tickets, key]
    );
    await c.query("commit");
    return { ok: true, res: r.rows[0].res };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    return { ok: false, err: e.message };
  } finally {
    await c.end();
  }
}

// Run a set of buys at the same moment, each on its own connection.
const race = (jobs) => Promise.all(jobs.map((j) => buy(...j)));

const results = [];
function check(name, pass, detail) {
  results.push(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  -- " + detail : ""}`);
}

// Test 1: one user, two concurrent 6-ticket buys with different keys -> cap of 10 holds (exactly one succeeds).
{
  const u = await makeUser("capuser", 1000000);
  const [a, b] = await race([[u, 6, `k-${randomUUID()}`], [u, 6, `k-${randomUUID()}`]]);
  const okCount = [a, b].filter((x) => x.ok).length;
  const failMsg = [a, b].find((x) => !x.ok)?.err ?? "";
  const tickets = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_tickets where draw_id=$1 and user_id=$2", [draw.id, u]
  )).rows[0].n);
  check("per-user cap: two concurrent 6-ticket buys", okCount === 1 && failMsg.includes("maximum 10 tickets") && tickets === 6,
    `successes=${okCount}, error="${failMsg}", tickets=${tickets}`);
}

// Test 2: same idempotency key sent twice at once -> one purchase, one replay, tickets counted once.
{
  const u = await makeUser("dupuser", 1000000);
  const key = `dup-${randomUUID()}`;
  const [a, b] = await race([[u, 2, key], [u, 2, key]]);
  const purchases = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_purchases where idempotency_key=$1", [key]
  )).rows[0].n);
  const tickets = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_tickets where draw_id=$1 and user_id=$2", [draw.id, u]
  )).rows[0].n);
  const replayed = [a, b].filter((x) => x.ok && x.res?.replayed === true).length;
  const ok = [a, b].filter((x) => x.ok).length;
  check("idempotency: same key twice, concurrently", purchases === 1 && tickets === 2 && ok === 2 && replayed === 1,
    `purchases=${purchases}, tickets=${tickets}, ok=${ok}, replayed=${replayed}`);
}

// Test 3: double-spend. Balance covers exactly one 5-ticket buy; two concurrent 5-ticket buys -> one succeeds.
{
  const u = await makeUser("spender", 5 * price);
  const [a, b] = await race([[u, 5, `s-${randomUUID()}`], [u, 5, `s-${randomUUID()}`]]);
  const okCount = [a, b].filter((x) => x.ok).length;
  const failMsg = [a, b].find((x) => !x.ok)?.err ?? "";
  const bal = Number((await admin.query(
    `select p.balance from public.trc_coin_accounts a join public.trc_coin_balance_projections p on p.account_id=a.id
      where a.code = 'user:' || $1::text || ':trc_coin'`, [u]
  )).rows[0].balance);
  check("double-spend: two concurrent buys, funds for one", okCount === 1 && failMsg.includes("insufficient") && bal === 0,
    `successes=${okCount}, error="${failMsg}", balance=${bal}`);
}

// Test 4: several users buying at once -> draw totals match purchases (no lost or double-counted money or tickets).
{
  const users = [];
  for (let i = 0; i < 4; i++) users.push(await makeUser(`multi${i}`, 1000000));
  const results4 = await race(users.map((u) => [u, 3, `m-${randomUUID()}`]));
  const okAll = results4.every((x) => x.ok);
  const sums = (await admin.query(
    `select coalesce(sum(total_amount),0)::numeric as total, coalesce(sum(ticket_count),0)::int as tickets
       from public.trc_raffle_purchases where draw_id = $1`, [draw.id]
  )).rows[0];
  const d = (await admin.query("select gross_pool from public.trc_raffle_draws where id=$1", [draw.id])).rows[0];
  const ticketRows = Number((await admin.query(
    "select count(*)::int as n from public.trc_raffle_tickets where draw_id=$1", [draw.id]
  )).rows[0].n);
  const dupNumbers = Number((await admin.query(
    `select count(*)::int as n from (select user_id, ticket_number from public.trc_raffle_tickets where draw_id=$1
      group by user_id, ticket_number having count(*) > 1) x`, [draw.id]
  )).rows[0].n);
  check("multi-user: totals and ticket numbers consistent after concurrent buys",
    okAll && Number(sums.total) === Number(d.gross_pool) && sums.tickets === ticketRows && dupNumbers === 0,
    `ok=${okAll}, purchasesTotal=${sums.total}, grossPool=${d.gross_pool}, purchaseTickets=${sums.tickets}, ticketRows=${ticketRows}, duplicateTicketNumbers=${dupNumbers}`);
}

console.log(`draw ${draw.id}, ticket price ${price}`);
console.log(results.join("\n"));
const failed = results.filter((r) => r.startsWith("FAIL")).length;
await admin.end();
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
