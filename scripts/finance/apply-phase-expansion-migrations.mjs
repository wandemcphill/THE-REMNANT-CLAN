import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const MIGRATIONS = [
  "supabase/migrations/20261209_trc_phase1_follows_identity.sql",
  "supabase/migrations/20261209_trc_phase2_box_games_entries.sql",
  "supabase/migrations/20261209_trc_phase3_interactions_notifications.sql",
  "supabase/migrations/20261209_trc_phase4_wallet_classifications.sql",
  "supabase/migrations/20261209_trc_phase4b_raffle_prize_withdrawable.sql",
  "supabase/migrations/20261209_trc_phase5_gifting_splits.sql",
  "supabase/migrations/20261209_trc_phase6_sponsors_raffle_fee.sql",
  "supabase/migrations/20261209_trc_phase7_daily_claims_campaigns.sql",
  "supabase/migrations/20261209_trc_phase5_7_finance_rpc_guard.sql",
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
    const id = await client.query(
      `select current_database() db, current_setting('server_version') ver`
    );
    console.log("Target:", EXPECTED_REF, id.rows[0]);

    const pay = await client.query(
      `select payment_mode, paystack_enabled, korapay_enabled
       from public.trc_coin_finance_settings
       order by updated_at desc nulls last
       limit 1`
    );
    console.log("payment_settings_before:", pay.rows[0] || null);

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

    // Safety: keep payments paused after expansion migrations
    await client.query(`
      update public.trc_coin_finance_settings
      set payment_mode = 'paused',
          paystack_enabled = false,
          korapay_enabled = false
      where true
    `);
    const payAfter = await client.query(
      `select payment_mode, paystack_enabled, korapay_enabled
       from public.trc_coin_finance_settings
       order by updated_at desc nulls last
       limit 1`
    );
    console.log("payment_settings_after:", payAfter.rows[0] || null);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
