// Assert incomplete raffle seeds cannot stay open after 20261280.
// Requires a fresh replayed database (baseline + all migrations).
import pg from "pg";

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

try {
  const openMissing = await admin.query(`
    select count(*)::int as n
    from public.trc_raffle_draws
    where status in ('scheduled', 'open')
      and (sales_close_at is null or draw_at is null)
  `);
  pass(
    "no active draws missing schedule",
    openMissing.rows[0].n === 0,
    `count=${openMissing.rows[0].n}`
  );

  const constraint = await admin.query(`
    select 1
    from pg_constraint
    where conname = 'trc_raffle_draws_schedule_required_when_active'
  `);
  pass(
    "schedule_required_when_active constraint present",
    constraint.rowCount === 1,
    `rows=${constraint.rowCount}`
  );

  let rejected = false;
  try {
    await admin.query("begin");
    await admin.query(`
      insert into public.trc_raffle_draws (weekday, ticket_price, winner_count, draw_time_local, status)
      values (1, 100, 1, '20:00', 'scheduled')
    `);
    await admin.query("commit");
  } catch (err) {
    rejected = /trc_raffle_draws_schedule_required_when_active|check constraint/i.test(
      String(err.message || err)
    );
    await admin.query("rollback").catch(() => {});
  }
  pass(
    "rejects incomplete scheduled insert",
    rejected,
    rejected ? "check fired" : "insert unexpectedly succeeded"
  );
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(JSON.stringify({ failed }, null, 2));
  process.exit(1);
}
console.log(JSON.stringify({ ok: true, passed: results.length }));
