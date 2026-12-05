import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const MIGRATIONS = [
  "supabase/migrations/20261206_trc_raffle_purchase_atomicity.sql",
  "supabase/migrations/20261206_trc_raffle_draw_freeze_settle.sql",
  "supabase/migrations/20261206_trc_wallet_summary_trader.sql",
  "supabase/migrations/20261206_trc_offer_price_hardening.sql",
  "supabase/migrations/20261206_trc_escrow_expiry_rls.sql",
  "supabase/migrations/20261206_trc_delegation_rls_schedule.sql",
];

function loadDbUrl() {
  const url = process.env.TRC_DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "Set TRC_DATABASE_URL to the TRC Postgres connection string (project jjpuqygbteoqeutgvuab only)"
    );
  }
  if (!url.includes(EXPECTED_REF)) {
    throw new Error(`Refusing to migrate: connection does not target ${EXPECTED_REF}`);
  }
  return url;
}

async function main() {
  const url = loadDbUrl();
  console.log(`Target project ref verified: ${EXPECTED_REF}`);

  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();

  try {
    const id = await client.query(
      "select current_database() as db, current_setting('server_version') as version"
    );
    console.log("Connected:", id.rows[0]);

    for (const rel of MIGRATIONS) {
      const file = path.join(ROOT, rel);
      if (!fs.existsSync(file)) {
        console.log(`SKIP (missing): ${rel}`);
        continue;
      }
      const sql = fs.readFileSync(file, "utf8");
      console.log(`\n=== Applying ${rel} (${sql.length} bytes) ===`);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("commit");
        console.log(`OK: ${rel}`);
      } catch (err) {
        await client.query("rollback");
        console.error(`FAILED: ${rel}`);
        throw err;
      }
    }

    const check = await client.query(`
      select
        to_regclass('public.trc_raffle_purchases') as purchases,
        to_regclass('public.trc_raffle_ticket_snapshots') as snapshots,
        to_regclass('public.trc_raffle_templates') as templates,
        (select proname from pg_proc where proname = 'trc_raffle_settle_draw' limit 1) as settle_fn,
        (select proname from pg_proc where proname = 'trc_coin_wallet_summary' limit 1) as wallet_fn
    `);
    console.log("\nPost-migration verification:", check.rows[0]);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
