/**
 * Patch raffle/p2p worker RPCs to accept postgres/cron via private.trc_finance_worker_authorized().
 * Does not alter business logic — only the authorization predicate.
 */
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("bad TRC_DATABASE_URL");

const TARGETS = [
  "trc_raffle_freeze_draw",
  "trc_raffle_settle_draw",
  "trc_raffle_cancel_refund_draw",
  "trc_p2p_expire_order",
];

const OLD = `if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'owner or service role required';
  end if;`;

const OLD2 = `if auth.role() is distinct from 'service_role' and not private.is_platform_owner() then
    raise exception 'expire requires owner or service role';
  end if;`;

const NEW = `if not private.trc_finance_worker_authorized() then
    raise exception 'owner or service role required';
  end if;`;

const NEW2 = `if not private.trc_finance_worker_authorized() then
    raise exception 'expire requires owner or service role';
  end if;`;

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  for (const name of TARGETS) {
    const { rows } = await client.query(
      `select pg_get_functiondef(p.oid) as def
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = $1
       limit 1`,
      [name]
    );
    if (!rows[0]) {
      console.log("missing", name);
      continue;
    }
    let def = rows[0].def;
    const before = def;
    def = def.replace(OLD, NEW).replace(OLD2, NEW2);
    if (def === before) {
      console.log("no auth pattern match:", name);
      // show snippet
      const idx = def.indexOf("auth.role()");
      console.log(def.slice(Math.max(0, idx - 40), idx + 120));
      continue;
    }
    await client.query(def);
    console.log("patched", name);
  }
} finally {
  await client.end();
}
