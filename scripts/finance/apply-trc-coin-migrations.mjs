import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const MIGRATIONS = [
  "supabase/migrations/20261205_trc_coin_ledger_foundation.sql",
  "supabase/migrations/20261205_trc_coin_traders_treasury.sql",
  "supabase/migrations/20261205_trc_coin_purchase_orders.sql",
  "supabase/migrations/20261205_trc_coin_marketplace_escrow_raffle.sql",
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

    const probe = await client.query(
      "select to_regclass('public.profiles') as profiles, to_regclass('public.coin_listings') as coin_listings"
    );
    if (!probe.rows[0].profiles) {
      throw new Error("Aborting: public.profiles missing — wrong database");
    }
    console.log("TRC probe OK:", probe.rows[0]);

    for (const rel of MIGRATIONS) {
      const file = path.join(ROOT, rel);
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
        to_regclass('public.trc_coin_accounts') as accounts,
        to_regclass('public.trc_coin_transactions') as txns,
        to_regclass('public.trc_trader_profiles') as traders,
        to_regclass('public.trc_coin_purchase_orders') as purchase_orders,
        to_regclass('public.trc_p2p_orders') as p2p,
        to_regclass('public.trc_raffle_draws') as raffle,
        (select count(*)::int from public.trc_coin_accounts where code like 'platform:trc_coin:%') as system_accounts,
        (select count(*)::int from public.trc_raffle_draws) as raffle_draws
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
