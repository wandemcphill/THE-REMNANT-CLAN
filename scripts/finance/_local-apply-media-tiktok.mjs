/**
 * Apply bootstrap + PR #16 function bodies to a disposable local Postgres.
 * Does not touch remote/production databases.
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
const ALLOWED_LOCAL_DBS = new Set(["trc_test", "trc_media_test"]);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const url = process.env.TRC_LOCAL_DATABASE_URL?.trim();

if (!url) {
  console.error("TRC_LOCAL_DATABASE_URL required");
  process.exit(1);
}
if ((process.env.TRC_HARNESS_ENV || "").trim().toLowerCase() !== "local") {
  console.error("Local media apply requires TRC_HARNESS_ENV=local");
  process.exit(1);
}
if (url.includes(PRODUCTION_REF)) {
  console.error("Refusing local apply against production ref");
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(url);
} catch {
  console.error("TRC_LOCAL_DATABASE_URL is not a valid PostgreSQL URL");
  process.exit(1);
}
const parsedHost = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
  console.error("TRC_LOCAL_DATABASE_URL must use postgres:// or postgresql://");
  process.exit(1);
}
if (!ALLOWED_LOCAL_HOSTS.has(parsedHost)) {
  console.error("Refusing non-loopback host for local media apply:", parsed.hostname);
  process.exit(1);
}
const requestedDb = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
if (!ALLOWED_LOCAL_DBS.has(requestedDb)) {
  console.error("Refusing non-allowlisted local media database:", requestedDb || "<empty>");
  process.exit(1);
}
console.log("LOCAL DISPOSABLE DATABASE:", requestedDb, "@ loopback");

function extractFunction(sql, startMarker, endMarker) {
  const start = sql.indexOf(startMarker);
  if (start < 0) throw new Error(`missing marker: ${startMarker}`);
  const end = sql.indexOf(endMarker, start);
  if (end < 0) throw new Error(`missing end marker: ${endMarker}`);
  return sql.slice(start, end);
}

const c = new pg.Client({ connectionString: url });
await c.connect();
try {
  const server = await c.query(`
    select current_database() as database_name,
           inet_server_addr()::text as server_address,
           inet_client_addr()::text as client_address,
           current_user as database_user
  `);
  const serverAddress = (server.rows[0]?.server_address || "").replace(/^::ffff:/i, "").split("/")[0];
  const clientAddress = (server.rows[0]?.client_address || "").replace(/^::ffff:/i, "").split("/")[0];
  const actualDb = server.rows[0]?.database_name;
  assertConnectedDisposable({
    connectionUrl: url,
    serverAddress,
    clientAddress,
    databaseUser: server.rows[0]?.database_user,
    actualDb,
    requestedDb,
  });
  console.log("Verified PostgreSQL server:", serverAddress, "database:", actualDb);
  await c.query(
    fs.readFileSync(
      path.join(ROOT, "scripts/finance/_local-bootstrap-media-tiktok.sql"),
      "utf8"
    )
  );
  console.log("bootstrap ok");

  const m21 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261221_trc_media_verification_server_only_tiktok_durable.sql"
    ),
    "utf8"
  );
  const m23 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261223_trc_tiktok_replay_identity_guard.sql"
    ),
    "utf8"
  );
  const m25 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261225_trc_tiktok_sender_handle_replay_guard.sql"
    ),
    "utf8"
  );

  // Media record + grants + consume from 20261221 (exclude submit_entry and finance update)
  const recordBlock = extractFunction(
    m21,
    "create or replace function public.trc_media_record_verification",
    "-- Strict URL match"
  );
  const consumeBlock = extractFunction(
    m21,
    "create or replace function private.trc_media_consume_verification",
    "-- Submit: upsert first"
  );
  await c.query(recordBlock);
  console.log("applied trc_media_record_verification");

  // Exact URL helper from 20261223
  const urlMatch = extractFunction(
    m23,
    "create or replace function private.trc_media_urls_match",
    "-- Fail safely if historical rows"
  );
  await c.query(urlMatch);
  console.log("applied trc_media_urls_match (exact)");

  await c.query(consumeBlock);
  console.log("applied trc_media_consume_verification");

  // Unique index verification/create from 20261223
  const indexBlock = extractFunction(
    m23,
    "-- Fail safely if historical rows",
    "-- Strictly bind one canonical gift"
  );
  await c.query(indexBlock);
  console.log("applied unique index guard");

  // Final repaired ingest
  await c.query(m25);
  console.log("applied 20261225 ingest repair");

  const m27 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261227_trc_media_intent_photo_text_column_guard.sql"
    ),
    "utf8"
  );
  await c.query(m27);
  console.log("applied 20261227 media security follow-up");

  const m28 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261228_trc_media_photo_insert_guard.sql"
    ),
    "utf8"
  );
  await c.query(m28);
  console.log("applied 20261228 media photo/insert guard");

  const m30 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261230_trc_trader_kyc_storage_server_only.sql"
    ),
    "utf8"
  );
  await c.query(m30);
  console.log("applied 20261230 KYC server-only storage guard");

  const m31 = fs.readFileSync(
    path.join(
      ROOT,
      "supabase/migrations/20261231_trc_trader_kyc_attach_requires_stored_object.sql"
    ),
    "utf8"
  );
  await c.query(m31);
  console.log("applied 20261231 KYC attachment object-existence guard");

  const probe = await c.query(`
    select
      to_regclass('public.box_support_events_external_uidx') is not null as has_index,
      exists (
        select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'trc_box_ingest_tiktok_support'
      ) as has_ingest,
      exists (
        select 1 from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'trc_media_record_verification'
      ) as has_record,
      exists (
        select 1 from pg_trigger
        where tgname = 'trc_box_applications_guard_media_columns'
      ) as has_media_guard
  `);
  console.log(JSON.stringify(probe.rows[0]));
} finally {
  await c.end();
}
