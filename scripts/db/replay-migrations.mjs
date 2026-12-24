/**
 * Build a fresh database from the repo: Supabase-like bootstrap, then the live schema
 * baseline, then every file in supabase/migrations. Historical files may reference objects
 * added by later migrations, so only PostgreSQL missing-dependency errors are deferred and
 * retried after the remaining files run. All other errors fail immediately. Unresolved
 * dependencies fail the replay; no migration is silently skipped.
 *
 * Disposable use only. The target must be a loopback host (localhost, 127.0.0.1, ::1);
 * anything else is refused so this cannot be pointed at production.
 *
 *   TRC_REPLAY_DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/trc_replay node scripts/db/replay-migrations.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isIP } from "node:net";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const LEGACY_MIGRATIONS_DIR = path.join(ROOT, "supabase", "legacy-migrations");
const BASELINE = path.join(ROOT, "supabase", "baseline", "live_schema_baseline.sql");
const MIN_PUBLIC_TABLES = 100;

// Stands in for what Supabase provides: roles, auth/storage/cron/net stubs, and the
// extensions a stock postgres image may lack. Mirrors the Supabase surface the migrations use.
const BOOTSTRAP = `
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'postgres') then create role postgres nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select 1 from pg_roles where rolname = 'supabase_admin') then create role supabase_admin nologin; end if;
end $$;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists cron;
create schema if not exists net;
create schema if not exists private;
create schema if not exists public;
do $$ begin if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then create publication supabase_realtime; end if; end $$;
grant usage on schema public, extensions to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text, phone text, raw_user_meta_data jsonb default '{}'::jsonb,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid, metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now());
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select string_to_array(name, '/') $$;
create table if not exists cron.job (jobid bigint, jobname text, schedule text, command text, active boolean default true);
create or replace function cron.schedule(job_name text, schedule text, command text) returns bigint language sql as $$ select 1::bigint $$;
create or replace function cron.schedule(schedule text, command text) returns bigint language sql as $$ select 1::bigint $$;
create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ select true $$;
create or replace function cron.unschedule(job_id bigint) returns boolean language sql as $$ select true $$;
create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb, headers jsonb default '{}'::jsonb, timeout_milliseconds int default 5000) returns bigint language sql as $$ select 1::bigint $$;
`;

// Builds an explicit pg client config from the URL. The connection string is never handed to
// pg: pg-connection-string lets a query parameter (?host=...) or a socket: scheme override the
// hostname we checked, which would bypass the loopback guard.
function loopbackClientConfig(raw) {
  if (!raw) throw new Error("TRC_REPLAY_DATABASE_URL is not set");
  const url = new URL(raw);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`refusing replay target with protocol ${url.protocol}`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const loopback = host === "localhost" || (isIP(host) === 4 && host.startsWith("127.")) || host === "::1";
  if (!loopback) throw new Error(`refusing non-loopback replay target host: ${host}`);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!database) throw new Error("replay target database name is empty");
  return {
    host,
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username || "postgres"),
    password: decodeURIComponent(url.password || ""),
    database,
    ssl: false,
  };
}

// Same ordering as the Supabase CLI: numeric prefix first, then full filename.
function migrationFiles() {
  const key = (file) => path.basename(file).match(/^\d+/)?.[0] ?? "";
  const files = [MIGRATIONS_DIR, LEGACY_MIGRATIONS_DIR].flatMap((dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((file) => file.endsWith(".sql"))
      .map((file) => path.join(dir, file));
  });

  // Keep the original filename ordering across both directories so the legacy
  // replay remains deterministic after archived files leave Supabase CLI's scan path.
  return files.sort((a, b) => {
    const nameA = path.basename(a);
    const nameB = path.basename(b);
    return key(a) === key(b)
      ? nameA < nameB ? -1 : nameA > nameB ? 1 : 0
      : key(a) < key(b) ? -1 : 1;
  });
}

// pg_cron is not available on a stock postgres image; cron calls are stubbed by BOOTSTRAP.
function prepareSql(sql) {
  return sql.replace(/create\s+extension\s+(if\s+not\s+exists\s+)?pg_cron[^;]*;/gi, "select 1;");
}

async function runStatement(client, sql) {
  await client.query("begin");
  try {
    await client.query(sql);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  }
}

async function main() {
  const client = new pg.Client(loopbackClientConfig(process.env.TRC_REPLAY_DATABASE_URL));
  await client.connect();
  const failures = [];
  try {
    await client.query(BOOTSTRAP);
    console.log("bootstrap: ok");

    await runStatement(client, prepareSql(fs.readFileSync(BASELINE, "utf8")));
    console.log("baseline: ok");

    const files = migrationFiles();
    const dependencySqlStates = new Set([
      "42P01", // undefined_table
      "42703", // undefined_column
      "42704", // undefined_object (for example, a not-yet-created function or type)
      "42883", // undefined_function
    ]);
    let pending = files.map((migrationPath) => ({
      migrationPath,
      file: path.relative(ROOT, migrationPath).split(path.sep).join("/"),
    }));
    let applied = 0;
    let pass = 0;

    while (pending.length > 0) {
      pass++;
      let appliedThisPass = 0;
      const deferred = [];

      for (const item of pending) {
        try {
          await runStatement(
            client,
            prepareSql(fs.readFileSync(item.migrationPath, "utf8")),
          );
          applied++;
          appliedThisPass++;
        } catch (err) {
          if (dependencySqlStates.has(err.code)) {
            deferred.push({ ...item, error: err.message });
          } else {
            failures.push({ file: item.file, error: err.message });
            console.log(`FAIL ${item.file}: ${err.message}`);
          }
        }
      }

      if (deferred.length === 0) break;

      if (appliedThisPass === 0) {
        for (const item of deferred) {
          failures.push({ file: item.file, error: item.error });
          console.log(`FAIL ${item.file}: unresolved dependency after ${pass} replay pass(es): ${item.error}`);
        }
        break;
      }

      console.log(
        `replay pass ${pass}: ${appliedThisPass} applied; ${deferred.length} waiting on later schema dependencies`,
      );
      pending = deferred.map(({ migrationPath, file }) => ({ migrationPath, file }));
    }

    console.log(`migrations: ${applied}/${files.length} applied, ${failures.length} failed`);

    const { rows } = await client.query(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
    );
    const publicTables = rows[0].n;
    console.log(`public base tables: ${publicTables}`);
    if (publicTables < MIN_PUBLIC_TABLES) failures.push({ file: "(schema)", error: `only ${publicTables} public tables` });
  } finally {
    await client.end();
  }

  if (failures.length > 0) {
    console.error(`replay FAILED with ${failures.length} problem(s)`);
    process.exit(1);
  }
  console.log("replay OK");
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
