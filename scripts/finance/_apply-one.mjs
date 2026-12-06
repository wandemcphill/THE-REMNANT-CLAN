import fs from "node:fs";
import pg from "pg";

const file = process.argv[2];
if (!file) throw new Error("usage: node _apply-one.mjs <sqlfile>");
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes("jjpuqygbteoqeutgvuab")) throw new Error("bad TRC_DATABASE_URL");

const c = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  const sql = fs.readFileSync(file, "utf8");
  console.log("Applying", file, sql.length);
  await c.query("begin");
  await c.query(sql);
  await c.query(`
    update public.trc_coin_finance_settings
    set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false
  `);
  await c.query("commit");
  const pay = await c.query(
    `select payment_mode, paystack_enabled, korapay_enabled from public.trc_coin_finance_settings limit 1`
  );
  console.log("OK", pay.rows[0]);
} catch (e) {
  try {
    await c.query("rollback");
  } catch {}
  console.error(e);
  process.exit(1);
} finally {
  await c.end();
}
