/**
 * Apply bootstrap + PR #17 campaign function bodies to disposable local Postgres.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { isIP } from "node:net";

function isLoopbackAddress(address) {
  const ip = String(address || "").split("/")[0];
  return ip === "::1" || (isIP(ip) === 4 && ip.startsWith("127."));
}

function assertConnectedDisposable({
  connectionUrl,
  serverAddress,
  clientAddress,
  databaseUser,
  actualDb,
  requestedDb,
}) {
  if (actualDb !== requestedDb || !ALLOWED_LOCAL_DBS.has(actualDb)) {
    throw new Error(`Refusing database ${actualDb || "<empty>"}`);
  }
  if (isLoopbackAddress(serverAddress)) return;
  const parsed = new URL(connectionUrl);
  const port = parsed.port || "5432";
  const user = decodeURIComponent(parsed.username || "");
  const serverIp = String(serverAddress || "").split("/")[0];
  const clientIp = String(clientAddress || "").split("/")[0];
  if (
    port === "55432" &&
    user === "trc" &&
    databaseUser === "trc" &&
    serverIp.startsWith("172.17.") &&
    clientIp.startsWith("172.17.")
  ) {
    return;
  }
  throw new Error(
    `Refusing PostgreSQL endpoint (database=${actualDb}, server=${serverAddress || "unknown"}, client=${clientAddress || "unknown"}, user=${databaseUser || "unknown"})`
  );
}

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ALLOWED_LOCAL_DBS = new Set(["trc_test", "trc_campaign_test"]);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const url = process.env.TRC_LOCAL_DATABASE_URL?.trim();

if (!url) {
  console.error("TRC_LOCAL_DATABASE_URL required");
  process.exit(1);
}
if ((process.env.TRC_HARNESS_ENV || "").trim().toLowerCase() !== "local") {
  console.error("Local apply requires TRC_HARNESS_ENV=local");
  process.exit(1);
}
if (url.includes(PRODUCTION_REF)) {
  console.error("Refusing local apply against production");
  process.exit(1);
}
let requestedDb;
{
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    console.error("TRC_LOCAL_DATABASE_URL is not a valid URL");
    process.exit(1);
  }
  const parsedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    console.error("Local apply requires postgres:// or postgresql://");
    process.exit(1);
  }
  if (!ALLOWED_LOCAL_HOSTS.has(parsedHost)) {
    console.error("Refusing non-loopback host for local apply:", parsed.hostname);
    process.exit(1);
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!ALLOWED_LOCAL_DBS.has(dbName)) {
    console.error("Refusing non-allowlisted local database name:", dbName);
    process.exit(1);
  }
  requestedDb = dbName;
  console.log("LOCAL DISPOSABLE DATABASE:", dbName, "@ loopback");
}

function sliceBetween(sql, startMarker, endMarker) {
  const start = sql.indexOf(startMarker);
  if (start < 0) throw new Error(`missing start: ${startMarker}`);
  const end = endMarker ? sql.indexOf(endMarker, start) : sql.length;
  if (end < 0) throw new Error(`missing end: ${endMarker}`);
  return sql.slice(start, end);
}

const c = new pg.Client({ connectionString: url });
await c.connect();
try {
  const endpoint = await c.query(`
    select current_database() as database_name,
           inet_server_addr()::text as server_address,
           inet_client_addr()::text as client_address,
           current_user as database_user
  `);
  const serverAddress = (endpoint.rows[0]?.server_address || "").replace(/^::ffff:/i, "").split("/")[0];
  const clientAddress = (endpoint.rows[0]?.client_address || "").replace(/^::ffff:/i, "").split("/")[0];
  const actualDb = endpoint.rows[0]?.database_name;
  assertConnectedDisposable({
    connectionUrl: url,
    serverAddress,
    clientAddress,
    databaseUser: endpoint.rows[0]?.database_user,
    actualDb,
    requestedDb,
  });
  console.log("Verified PostgreSQL server:", serverAddress, "database:", actualDb);
  await c.query(
    fs.readFileSync(
      path.join(ROOT, "scripts/finance/_local-bootstrap-campaign.sql"),
      "utf8"
    )
  );
  console.log("bootstrap ok");

  // Load the exact production ledger posting function body into the disposable
  // test schema. The table bootstrap supplies only the columns this function
  // needs; the function source itself is extracted from the canonical migration.
  const ledgerFoundation = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261205_trc_coin_ledger_foundation.sql"),
    "utf8"
  );
  await c.query(
    sliceBetween(
      ledgerFoundation,
      "create or replace function public.trc_coin_post_transaction",
      "-- Opening inventory (owner only; single shot)"
    )
  );
  console.log("production 20261205 trc_coin_post_transaction installed");

  const m22 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261222_trc_campaign_terminal_lifecycle_reward_idempotency.sql"
    ),
    "utf8"
  );
  const m24 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261224_trc_campaign_reward_window_owner_conversion.sql"
    ),
    "utf8"
  );
  const m26 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261226_trc_campaign_grant_owner_lock_repair.sql"
    ),
    "utf8"
  );

  await c.query(
    sliceBetween(
      m22,
      "create or replace function private.trc_campaign_append_status_history",
      "-- Upsert: terminal close"
    )
  );
  console.log("append_status_history");

  await c.query(
    sliceBetween(
      m22,
      "create or replace function public.trc_campaign_set_status",
      "create or replace function public.trc_campaign_reopen"
    )
  );
  console.log("set_status");

  await c.query(
    sliceBetween(
      m22,
      "create or replace function public.trc_campaign_reopen",
      "-- Convert legacy click-only"
    )
  );
  console.log("reopen");

  // Schedule constraint + conversion from 20261224
  await c.query(
    sliceBetween(
      m24,
      "-- B1: Database-level schedule relationship.",
      "-- B2: Replace the 3-argument conversion"
    )
  );
  console.log("schedule constraint");

  await c.query(
    sliceBetween(
      m24,
      "drop function if exists public.trc_campaign_convert_to_manual_evidence",
      "-- B3: Consistent review lock order"
    )
  );
  console.log("owner conversion");

  // Final repaired grant/review/submit
  await c.query(m26);
  console.log("20261226 grant/owner/lock repair");

  const m28 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261229_trc_campaign_reward_ledger_pointer_guard.sql"
    ),
    "utf8"
  );
  await c.query(m28);
  console.log("20261229 reward ledger pointer guard");

  const probe = await c.query(`
    select
      exists (
        select 1 from pg_constraint
        where conname = 'trc_promo_campaigns_schedule_order_chk'
      ) as has_schedule_chk,
      exists (
        select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname='public' and p.proname='trc_campaign_grant_reward'
      ) as has_grant,
      exists (
        select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname='public' and p.proname='trc_campaign_convert_to_manual_evidence'
          and p.pronargs = 4
      ) as has_convert4
  `);
  console.log(JSON.stringify(probe.rows[0]));
} finally {
  await c.end();
}
