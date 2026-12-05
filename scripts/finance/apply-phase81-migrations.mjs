import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const MIGRATIONS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "supabase/migrations/20261207_trc_raffle_phase81_security.sql",
      "supabase/migrations/20261207_trc_p2p_marketplace_phase81.sql",
      "supabase/migrations/20261207_trc_treasury_payments_phase81.sql",
      "supabase/migrations/20261207_trc_kyc_scheduler_phase81.sql",
    ];

function loadDbUrl() {
  const url = process.env.TRC_DATABASE_URL?.trim();
  if (!url) throw new Error("Set TRC_DATABASE_URL");
  if (!url.includes(EXPECTED_REF)) {
    throw new Error(`Refusing: connection does not target ${EXPECTED_REF}`);
  }
  return url;
}

async function main() {
  const client = new pg.Client({
    connectionString: loadDbUrl(),
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    console.log("Target:", EXPECTED_REF);
    for (const rel of MIGRATIONS) {
      const file = path.join(ROOT, rel);
      if (!fs.existsSync(file)) {
        console.log("SKIP missing:", rel);
        continue;
      }
      const sql = fs.readFileSync(file, "utf8");
      console.log(`\n=== Applying ${rel} (${sql.length} bytes) ===`);
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("commit");
        console.log("OK:", rel);
      } catch (err) {
        await client.query("rollback");
        console.error("FAILED:", rel);
        throw err;
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
