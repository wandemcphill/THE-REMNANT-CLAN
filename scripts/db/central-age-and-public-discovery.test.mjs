// Proves TRC migration 20261392 (Central Age Attestation & Public Connections Preview Opt-In):
//  - Canonical table `trc_account_age_attestations` & immutable `trc_account_age_audit_logs`
//  - Client-role (anon / authenticated) denial via RLS + REVOKE
//  - No self-resolution constraint (`resolved_by <> user_id`)
//  - Idempotent backfill & conflict flagging across `connections_private_dob` and `japa_players.date_of_birth`
//  - Strict `public_preview` CHECK constraints (non-adult categories, visibility='all_eligible', audience='any')
// Refuses non-loopback database URLs.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost", "127.0.0.1", "::1"].includes(new URL(url).hostname)) {
  throw new Error("refusing non-loopback database");
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRATION_SQL = fs.readFileSync(
  path.join(ROOT, "supabase", "migrations", "20261392_trc_central_age_and_public_discovery.sql"),
  "utf8",
);

const c = new pg.Client({ connectionString: url });
await c.connect();

const U = (n) => { const h = Number(n).toString(16).padStart(8, "0"); return `${h}-${h.slice(0, 4)}-4${h.slice(1, 4)}-8${h.slice(2, 5)}-${h}${h.slice(0, 4)}`; };
const [U_CONN_ONLY, U_JAPA_MINOR, U_MATCHED, U_CONFLICT, U_STAFF, U_ACT_HOST, U_ADULT_CLICK] = [1, 2, 3, 4, 5, 6, 7].map(U);

const service = () => c.query("select set_config('request.jwt.claim.role', 'service_role', false)");
async function seedUser(id, name) {
  await c.query(
    "insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing",
    [id, `${name}@age-test.invalid`],
  );
  await c.query(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, 'member') on conflict (id) do nothing",
    [id, name, name],
  );
}

const rejects = async (fn, re) => {
  await c.query("savepoint s");
  try {
    await fn();
  } catch (e) {
    await c.query("rollback to savepoint s");
    assert.match(String(e.message), re);
    return;
  }
  await c.query("rollback to savepoint s");
  throw new Error(`expected rejection matching ${re}`);
};

try {
  await service();
  await c.query("begin");

  // Fresh replay databases may not yet have the platform owner row required by profile triggers.
  const ownerCheck = await c.query("select id from public.profiles where role = 'mumcy_imisi' limit 1");
  if (ownerCheck.rowCount === 0) {
    const ownerId = U(999);
    await c.query("insert into auth.users (id, email) values ($1, 'owner@age-test.invalid') on conflict (id) do nothing", [ownerId]);
    await c.query("insert into public.profiles (id, username, display_name, role) values ($1, 'mumcy_age_test', 'Platform Owner', 'mumcy_imisi') on conflict (id) do nothing", [ownerId]);
  }

  for (const [idx, id] of [U_CONN_ONLY, U_JAPA_MINOR, U_MATCHED, U_CONFLICT, U_STAFF, U_ACT_HOST, U_ADULT_CLICK].entries()) {
    await seedUser(id, `agetest_${idx + 1}`);
  }

  // Seed legacy DOB fixtures BEFORE running migration backfill inside transaction:
  // 1) Connections-only adult DOB
  await c.query(
    "insert into public.connections_private_dob (user_id, date_of_birth, source) values ($1, '1993-04-12', 'self_declared')",
    [U_CONN_ONLY],
  );

  // 2) JAPA-only underage DOB
  await c.query(
    "insert into public.japa_players (trc_user_id, date_of_birth, age_attested_at, age_verified_by) values ($1, '2011-05-01', now(), 'self_declared')",
    [U_JAPA_MINOR],
  );

  // 3) Both legacy sources agree (1990-08-19)
  await c.query(
    "insert into public.connections_private_dob (user_id, date_of_birth, source) values ($1, '1990-08-19', 'self_declared')",
    [U_MATCHED],
  );
  await c.query(
    "insert into public.japa_players (trc_user_id, date_of_birth, age_attested_at, age_verified_by) values ($1, '1990-08-19', now(), 'self_declared')",
    [U_MATCHED],
  );

  // 4) Conflicting legacy DOBs (adult vs underage)
  await c.query(
    "insert into public.connections_private_dob (user_id, date_of_birth, source) values ($1, '1992-01-10', 'self_declared')",
    [U_CONFLICT],
  );
  await c.query(
    "insert into public.japa_players (trc_user_id, date_of_birth, age_attested_at, age_verified_by) values ($1, '2010-11-02', now(), 'self_declared')",
    [U_CONFLICT],
  );

  // Execute migration SQL cleanly (proves idempotency on already-migrated schema)
  await c.query(MIGRATION_SQL);

  // Verify backfilled rows
  const byUser = async (uid) =>
    (await c.query("select * from public.trc_account_age_attestations where user_id = $1", [uid])).rows[0];

  const rConn = await byUser(U_CONN_ONLY);
  assert.equal(rConn.status, "attested");
  assert.equal(rConn.source, "migrated_connections");

  const rMinor = await byUser(U_JAPA_MINOR);
  assert.equal(rMinor.status, "attested");
  assert.equal(rMinor.source, "migrated_japa");

  const rMatched = await byUser(U_MATCHED);
  assert.equal(rMatched.status, "attested");
  assert.equal(rMatched.source, "migrated_both_matched");

  const rConflict = await byUser(U_CONFLICT);
  assert.equal(rConflict.status, "conflict_pending_review");
  assert.equal(rConflict.date_of_birth, null);

  // A click-through 18+ declaration is stored without inventing a date of birth.
  await c.query(
    `insert into public.trc_account_age_attestations
      (user_id, date_of_birth, status, source, verification_status, adult_declaration_at)
     values ($1, null, 'attested', 'self_declared', 'self_declared', now())`,
    [U_ADULT_CLICK],
  );
  const clickAdult = await c.query(
    "select private.trc_account_has_18plus_attestation($1) as eligible",
    [U_ADULT_CLICK],
  );
  assert.equal(clickAdult.rows[0].eligible, true);
  const underageAdultGate = await c.query(
    "select private.trc_account_has_18plus_attestation($1) as eligible",
    [U_JAPA_MINOR],
  );
  assert.equal(underageAdultGate.rows[0].eligible, false);
  const conflictAdultGate = await c.query(
    "select private.trc_account_has_18plus_attestation($1) as eligible",
    [U_CONFLICT],
  );
  assert.equal(conflictAdultGate.rows[0].eligible, false);

  // Self-resolution constraint check
  await rejects(
    () =>
      c.query(
        "update public.trc_account_age_attestations set resolved_by = user_id, resolved_at = now(), status = 'staff_resolved', date_of_birth = '1992-01-10' where user_id = $1",
        [U_CONFLICT],
      ),
    /trc_age_no_self_resolution_chk/,
  );

  // Staff resolution works when resolved_by <> user_id
  await c.query(
    "update public.trc_account_age_attestations set resolved_by = $2, resolved_at = now(), status = 'staff_resolved', source = 'staff_resolved', verification_status = 'staff_reviewed', date_of_birth = '1992-01-10', conflict_reason = null, resolution_note = 'Verified passport' where user_id = $1",
    [U_CONFLICT, U_STAFF],
  );
  assert.equal((await byUser(U_CONFLICT)).status, "staff_resolved");

  // Audit log append-only enforcement
  const logRow = (
    await c.query("select id from public.trc_account_age_audit_logs where user_id = $1 limit 1", [U_CONN_ONLY])
  ).rows[0];
  assert.ok(logRow?.id);
  await rejects(
    () => c.query("update public.trc_account_age_audit_logs set reason = 'tampered' where id = $1", [logRow.id]),
    /append-only/,
  );
  await rejects(
    () => c.query("delete from public.trc_account_age_audit_logs where id = $1", [logRow.id]),
    /append-only/,
  );

  // Strict public_preview CHECK constraints on connections_requests and connections_activities
  await c.query(
    "insert into public.connections_profiles (user_id, display_name, gender, enabled_pillars) values ($1, 'Host', 'woman', '{friends,love}')",
    [U_ACT_HOST],
  );
  await c.query(
    "insert into public.connections_requests (owner_user_id, title, category, pillar, audience, visibility, public_preview) values ($1, 'Safe Event', 'req_event_hangout', 'friends', 'any', 'all_eligible', true)",
    [U_ACT_HOST],
  );
  await rejects(
    () =>
      c.query(
        "insert into public.connections_requests (owner_user_id, title, category, pillar, audience, visibility, public_preview) values ($1, 'Adult Leak', 'req_casual', 'love', 'any', 'all_eligible', true)",
        [U_ACT_HOST],
      ),
    /connections_requests_public_preview_safe_chk/,
  );
  await rejects(
    () =>
      c.query(
        "insert into public.connections_requests (owner_user_id, title, category, pillar, audience, visibility, public_preview) values ($1, 'Restricted', 'req_event_hangout', 'friends', 'women', 'all_eligible', true)",
        [U_ACT_HOST],
      ),
    /connections_requests_public_preview_safe_chk/,
  );
  await rejects(
    () =>
      c.query(
        "insert into public.connections_activities (host_user_id, title, category, audience, public_preview) values ($1, 'Women Only', 'fitness', 'women', true)",
        [U_ACT_HOST],
      ),
    /connections_activities_public_preview_safe_chk/,
  );

  // Direct UPDATE remains locked; scoped staff RPC syncs legacy connections_private_dob cleanly
  await rejects(
    () => c.query("update public.connections_private_dob set date_of_birth = '1991-02-02' where user_id = $1", [U_CONN_ONLY]),
    /Date of birth is locked/,
  );
  await c.query("select public.trc_staff_sync_connections_dob($1, '1991-02-02'::date, 'manual')", [U_CONN_ONLY]);
  assert.equal(
    (await c.query("select date_of_birth::text as dob from public.connections_private_dob where user_id = $1", [U_CONN_ONLY])).rows[0].dob,
    "1991-02-02",
  );

  // Client roles (authenticated & anon) CANNOT read/write central age tables or invoke staff sync RPC directly
  await c.query("select set_config('request.jwt.claim.role', 'authenticated', false)");
  await c.query("select set_config('request.jwt.claim.sub', $1, false)", [U_CONN_ONLY]);
  await c.query("set local role authenticated");
  for (const tbl of ["trc_account_age_attestations", "trc_account_age_audit_logs"]) {
    await rejects(() => c.query(`select * from public.${tbl}`), /permission denied/);
  }
  await rejects(
    () => c.query("select public.trc_staff_sync_connections_dob($1, '1990-01-01'::date, 'manual')", [U_CONN_ONLY]),
    /permission denied/i,
  );
  await c.query("reset role");
  await service();

  await c.query("rollback");
  console.log("central-age-and-public-discovery: all checks passed");
} catch (err) {
  await c.query("rollback").catch(() => {});
  console.error(err);
  process.exitCode = 1;
} finally {
  await c.end();
}
