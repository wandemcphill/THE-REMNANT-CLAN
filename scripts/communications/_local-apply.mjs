/**
 * Apply the communications migrations to a disposable local Postgres database.
 * Refuses any URL that is not loopback or the known local Docker bridge.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { isIP } from "node:net";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ALLOWED_LOCAL_DBS = new Set(["trc_test", "trc_comm_test"]);
const MIGRATIONS = [
  "20261230_trc_communications_preferences.sql",
  "20261231_trc_communications_outbox.sql",
  "20261232_trc_push_subscriptions.sql",
  "20261233_trc_comm_event_fanout.sql",
  "20261234_trc_comm_event_triggers.sql",
  "20261235_trc_comm_consent_authority.sql",
  "20261236_trc_comm_phone_otp.sql",
  "20261237_trc_comm_dispatch_safety.sql",
  "20261238_trc_comm_events_inbox.sql",
  "20261239_trc_comm_scheduler.sql",
  "20261240_trc_comm_live_routing_and_limits.sql",
];

function isLoopbackAddress(address) {
  const ip = String(address || "").split("/")[0];
  return ip === "::1" || (isIP(ip) === 4 && ip.startsWith("127."));
}

function assertConnectedDisposable({ connectionUrl, serverAddress, clientAddress, databaseUser, actualDb, requestedDb }) {
  if (actualDb !== requestedDb || !ALLOWED_LOCAL_DBS.has(actualDb)) {
    throw new Error(`Refusing database ${actualDb || "<empty>"}`);
  }
  if (isLoopbackAddress(serverAddress)) return;
  const parsed = new URL(connectionUrl);
  const port = parsed.port || "5432";
  const user = decodeURIComponent(parsed.username || "");
  const serverIp = String(serverAddress || "").split("/")[0];
  const clientIp = String(clientAddress || "").split("/")[0];
  if (port === "55432" && user === "trc" && databaseUser === "trc" && serverIp.startsWith("172.17.") && clientIp.startsWith("172.17.")) {
    return;
  }
  throw new Error(`Refusing PostgreSQL endpoint (database=${actualDb}, server=${serverAddress || "unknown"})`);
}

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

const parsed = new URL(url);
const parsedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
if (!["postgres:", "postgresql:"].includes(parsed.protocol)) process.exit(1);
if (!ALLOWED_LOCAL_HOSTS.has(parsedHost)) {
  console.error("Refusing non-loopback host for local apply:", parsed.hostname);
  process.exit(1);
}
const requestedDb = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
if (!ALLOWED_LOCAL_DBS.has(requestedDb)) {
  console.error("Refusing non-allowlisted local database name:", requestedDb);
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const endpoint = await client.query(`
    select current_database() as database_name,
           inet_server_addr()::text as server_address,
           inet_client_addr()::text as client_address,
           current_user as database_user
  `);
  const serverAddress = (endpoint.rows[0]?.server_address || "").replace(/^::ffff:/i, "").split("/")[0];
  const clientAddress = (endpoint.rows[0]?.client_address || "").replace(/^::ffff:/i, "").split("/")[0];
  assertConnectedDisposable({
    connectionUrl: url,
    serverAddress,
    clientAddress,
    databaseUser: endpoint.rows[0]?.database_user,
    actualDb: endpoint.rows[0]?.database_name,
    requestedDb,
  });
  console.log("Verified PostgreSQL server:", serverAddress, "database:", endpoint.rows[0]?.database_name);
  const bootstrap = fs.readFileSync(path.join(__dirname, "_local-bootstrap.sql"), "utf8");
  const sqlFiles = MIGRATIONS.map((name) => ({
    name,
    sql: fs.readFileSync(path.join(root, "supabase/migrations", name), "utf8"),
  }));
  for (const pass of [1, 2]) {
    await client.query(bootstrap);
    for (const file of sqlFiles) {
      await client.query(file.sql);
      console.log(`pass ${pass} applied ${file.name}`);
    }
  }
  console.log("communications migrations applied twice");
} finally {
  await client.end();
}
