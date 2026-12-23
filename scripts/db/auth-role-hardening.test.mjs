// End-to-end Postgres verification for migration 20261282
// (profile role owner-lock + scoped username-reset approval).
// Runs ONLY against a FRESH disposable local replay database.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_auth node scripts/db/auth-role-hardening.test.mjs
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();

const results = [];
function pass(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
}

async function runAsAuth(userId, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await c.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

async function makeUser(label, role = "member") {
  const id = randomUUID();
  const username = `${label}_${id.slice(0, 8)}`;
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${label}-${id}@test.invalid`,
  ]);
  // Preserve explicit fixture roles through guard_profile_role_on_insert.
  // The trusted context is limited to this seed transaction; application guards stay enabled.
  await admin.query("begin");
  try {
    await admin.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ role: "service_role" })]
    );
    await admin.query(
      "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
      [id, username, label, role]
    );
    await admin.query("commit");
  } catch (err) {
    await admin.query("rollback").catch(() => {});
    throw err;
  }
  return { id, username };
}

async function roleOf(id) {
  const r = await admin.query("select role::text as role from public.profiles where id = $1", [
    id,
  ]);
  return r.rows[0]?.role ?? null;
}

try {
  const owner = await makeUser("owner", "mumcy_imisi");
  const chief = await makeUser("chief", "chief_moderator");
  const mod = await makeUser("mod", "moderator");
  const member = await makeUser("member", "member");

  // H1: chief cannot self-promote to platform owner
  await runAsAuth(chief.id, (c) =>
    c.query("update public.profiles set role = 'mumcy_imisi' where id = $1", [chief.id])
  );
  pass(
    "chief_cannot_self_promote",
    (await roleOf(chief.id)) === "chief_moderator",
    `role=${await roleOf(chief.id)}`
  );

  // H1: chief cannot appoint members into privileged roles
  await runAsAuth(chief.id, (c) =>
    c.query("update public.profiles set role = 'moderator' where id = $1", [member.id])
  );
  pass(
    "chief_cannot_assign_roles",
    (await roleOf(member.id)) === "member",
    `role=${await roleOf(member.id)}`
  );

  // H1: owner can still assign roles
  await runAsAuth(owner.id, (c) =>
    c.query("update public.profiles set role = 'gifter' where id = $1", [member.id])
  );
  pass(
    "owner_can_assign_roles",
    (await roleOf(member.id)) === "gifter",
    `role=${await roleOf(member.id)}`
  );

  // Chief can still flip operational badges
  await runAsAuth(chief.id, (c) =>
    c.query("update public.profiles set is_subscriber = true where id = $1", [member.id])
  );
  const sub = await admin.query(
    "select is_subscriber from public.profiles where id = $1",
    [member.id]
  );
  pass(
    "chief_can_set_subscriber_badge",
    sub.rows[0]?.is_subscriber === true,
    `is_subscriber=${sub.rows[0]?.is_subscriber}`
  );

  // H2: moderator cannot mint a reset code for the owner
  let ownerResetBlocked = false;
  try {
    await runAsAuth(mod.id, (c) =>
      c.query("select public.approve_username_reset($1)", [owner.username])
    );
  } catch (err) {
    ownerResetBlocked = /Mumcy Imisi|platform owner|only/i.test(String(err.message));
  }
  pass("mod_cannot_reset_owner", ownerResetBlocked, "approve_username_reset rejected");

  // H2: chief also cannot mint a reset code for the owner
  let chiefOwnerResetBlocked = false;
  try {
    await runAsAuth(chief.id, (c) =>
      c.query("select public.approve_username_reset($1)", [owner.username])
    );
  } catch (err) {
    chiefOwnerResetBlocked = /Mumcy Imisi|platform owner|only/i.test(String(err.message));
  }
  pass(
    "chief_cannot_reset_owner",
    chiefOwnerResetBlocked,
    "approve_username_reset rejected"
  );

  // H2: moderator cannot reset other staff
  let staffResetBlocked = false;
  try {
    await runAsAuth(mod.id, (c) =>
      c.query("select public.approve_username_reset($1)", [chief.username])
    );
  } catch (err) {
    staffResetBlocked = /Chief Moderator|staff accounts|only/i.test(String(err.message));
  }
  pass("mod_cannot_reset_staff", staffResetBlocked, "approve_username_reset rejected");

  // H2: moderator can still help ordinary members
  const memberReset = await runAsAuth(mod.id, (c) =>
    c.query("select public.approve_username_reset($1) as code", [member.username])
  );
  pass(
    "mod_can_reset_member",
    typeof memberReset.rows[0]?.code === "string" &&
      memberReset.rows[0].code.length === 8,
    `code_len=${String(memberReset.rows[0]?.code || "").length}`
  );

  // H2: owner can approve their own reset path (self-service via owner session)
  const ownerReset = await runAsAuth(owner.id, (c) =>
    c.query("select public.approve_username_reset($1) as code", [owner.username])
  );
  pass(
    "owner_can_reset_owner",
    typeof ownerReset.rows[0]?.code === "string" &&
      ownerReset.rows[0].code.length === 8,
    `code_len=${String(ownerReset.rows[0]?.code || "").length}`
  );

  // Contract: reset RPCs pin search_path to empty
  const paths = await admin.query(
    `select p.proname,
            (
              select cfg
              from unnest(coalesce(p.proconfig, array[]::text[])) as cfg
              where cfg like 'search_path=%'
              limit 1
            ) as search_path
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in (
          'request_username_reset',
          'approve_username_reset',
          'complete_username_reset'
        )
      order by p.proname`
  );
  const pinned = paths.rows.every((row) => {
    const cfg = String(row.search_path || "");
    return cfg === "search_path=" || cfg === 'search_path=""' || cfg === "search_path=''";
  });
  pass(
    "reset_rpcs_empty_search_path",
    pinned && paths.rows.length === 3,
    paths.rows.map((r) => `${r.proname}:${r.search_path}`).join(", ")
  );

  // Contract: guard still prefers platform owner before admin badge path
  const guardDef = await admin.query(
    `select pg_get_functiondef('private.guard_profile_privileged_fields()'::regprocedure) as def`
  );
  const def = String(guardDef.rows[0]?.def || "");
  pass(
    "guard_owner_before_admin",
    def.includes("is_platform_owner()") &&
      def.includes("new.role := old.role") &&
      /is_platform_owner[\s\S]*is_admin/.test(def),
    "owner check and role revert present"
  );
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(`\n${failed.length} auth-hardening check(s) failed`);
  process.exit(1);
}
console.log(`\nAll ${results.length} auth-hardening checks passed`);
