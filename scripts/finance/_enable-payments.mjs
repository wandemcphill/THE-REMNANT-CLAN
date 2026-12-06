import pg from "pg";

const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes("jjpuqygbteoqeutgvuab")) throw new Error("bad TRC_DATABASE_URL");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  await c.query("begin");
  const before = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  await c.query(`
    update public.trc_coin_finance_settings
    set payment_mode = 'automatic',
        paystack_enabled = true,
        korapay_enabled = true
    where true
  `);
  const after = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  await c.query("commit");
  console.log(JSON.stringify({ before: before.rows[0], after: after.rows[0] }, null, 2));
} catch (e) {
  try {
    await c.query("rollback");
  } catch {}
  console.error(e);
  process.exit(1);
} finally {
  await c.end();
}
